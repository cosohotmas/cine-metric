import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";
import { ragEngine, normalizeWorkKey, type RagCandidateWork } from "./server/ragEngine";
import { fetchNetflixKoreaTop10 } from "./server/netflixTop10";
import { streamParseKmdbJson } from "./server/kmdbStreamParser";
import {
  getExportableNsmcTaggedRecords,
  getNsmcProgressSummary,
  loadNsmcDatasetAndValidate,
  tagNsmcBatches,
} from "./server/nsmcTagger";
import {
  buildHeroScenesFromKobis,
  enrichHeroScenesWithTrailers,
  getHeroScenesState,
  saveHeroScenes,
  timingSafeBearerCheck,
  type TrailerResolverDeps,
} from "./server/heroSync";
import type { GenreOption, MediaItem, PlatformName, RagEvidenceRef } from "./src/types/media";

const __filename =
  typeof import.meta !== "undefined" && typeof import.meta.url === "string" && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.resolve(process.cwd(), "server.ts");
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";
const FALLBACK_MODEL_NAME = "gemini-3.5-flash-lite";
const TTS_MODEL_NAME = "gemini-3.8-flash-lite-tts";

let cachedTtsClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets에서 API 키를 확인해 주세요.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getAiClientSafe(): GoogleGenAI | undefined {
  try {
    return getAiClient();
  } catch {
    return undefined;
  }
}

function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets에서 API 키를 확인해 주세요.");
  }
  if (!cachedTtsClient) {
    // speechMetadata and speechConfig require v1beta
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsClient;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

interface GroundingSource {
  title: string;
  uri: string;
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = res?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        uri,
        title: title || uri,
      });
    }
  }
  return sources.slice(0, 6);
}

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("high demand") ||
    raw.includes("500") ||
    raw.includes("INTERNAL") ||
    raw.includes("429") ||
    raw.includes("ECONNRESET") ||
    raw.includes("fetch failed")
  );
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED");
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: GenerateContentParameters
): Promise<GenerateContentResponse> {
  const delays = [600, 1400];
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      // On 429 rate-limit, stop retrying the same model immediately and try fallback bucket once
      if (isRateLimitError(err) || !isTransientGeminiError(err) || attempt === delays.length) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }

  // Fallback to fast lite model on temporary high-demand 503 or 429 spikes
  // Strip tools (googleSearch) and thinkingConfig so Search-grounding quota limits don't block the fallback model
  if (isTransientGeminiError(lastError) && params.model !== FALLBACK_MODEL_NAME) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const fallbackConfig = params.config ? { ...params.config } : undefined;
    if (fallbackConfig) {
      if ("thinkingConfig" in fallbackConfig) {
        delete fallbackConfig.thinkingConfig;
      }
      if ("tools" in fallbackConfig) {
        delete fallbackConfig.tools;
      }
    }
    return await ai.models.generateContent({
      ...params,
      model: FALLBACK_MODEL_NAME,
      config: fallbackConfig,
    });
  }

  throw lastError;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY")) {
    return { status: 400, message: raw };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Gemini API 키 인증에 실패했습니다. Settings > Secrets 패널에서 API 키를 확인해 주세요.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand")) {
    return {
      status: 503,
      message: "현재 AI 모델에 요청이 일시적으로 몰려 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.",
    };
  }
  return {
    status: 500,
    message: "AI 분석 요청 처리 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
  };
}

const posterCache = new Map<string, { contentType: string; buffer: Buffer }>();

const ALLOWED_POSTER_HOSTS = new Set([
  "static.tvmaze.com",
  "upload.wikimedia.org",
  "www.kobis.or.kr",
  "image.tmdb.org",
]);

interface KobisRawMovie {
  startDate?: string;
  showDt?: string;
  movieCd?: string;
  thumbUrl?: string;
  movieNm?: string;
  movieNmEn?: string;
  synop?: string;
  prdtYear?: string;
  showTm?: string;
  director?: string;
  genre?: string;
  openDt?: string;
  audiCnt?: number;
  totalAudiCnt?: number;
  scrnCnt?: number;
  showCnt?: number;
  rank?: number;
  rankInten?: number;
}

function mapKobisGenre(rawGenre: string): "범죄·액션" | "스릴러·오컬트" | "드라마·휴먼" | "로맨스·코미디" | "판타지·SF" | "서바이벌·예능" {
  if (/액션|범죄|느와르|전쟁/.test(rawGenre)) return "범죄·액션";
  if (/스릴러|미스터리|공포|호러|서스펜스/.test(rawGenre)) return "스릴러·오컬트";
  if (/SF|판타지|어드벤처|애니메이션/.test(rawGenre)) return "판타지·SF";
  if (/로맨스|멜로|코미디|뮤지컬/.test(rawGenre)) return "로맨스·코미디";
  return "드라마·휴먼";
}

function formatKobisDate(raw?: string): string {
  if (!raw) return "상영 중";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return raw;
}

function deriveAxesFromKobis(rawGenre: string, rank: number) {
  const base = Math.max(74, 94 - rank * 1.5);
  const isThriller = /스릴러|미스터리|공포|범죄|액션/.test(rawGenre);
  const isComedy = /코미디|로맨스|멜로|가족|애니메이션/.test(rawGenre);
  const isDrama = /드라마|역사|다큐/.test(rawGenre);

  return {
    funScore: Math.round(base),
    axes: {
      immersion: Math.round(Math.min(96, base + (isThriller ? 4 : 1))),
      tension: Math.round(isThriller ? Math.min(96, base + 5) : 56),
      humor: Math.round(isComedy ? 84 : 38),
      emotion: Math.round(isDrama ? 88 : isComedy ? 74 : 58),
      rewatch: Math.round(base - 4),
      pacing: Math.round(isThriller ? 89 : 80),
    },
    moods: (isThriller
      ? ["짜릿한 긴장감", "두뇌 회전·추리"]
      : isComedy
      ? ["가볍고 유쾌한", "설레는 로맨스"]
      : ["깊은 여운·감동", "통쾌한 카타르시스"]) as MediaItem["moods"],
    situations: (isComedy
      ? ["가족 다 같이", "퇴근 후 가볍게 1편", "연인·친구와 함께"]
      : ["주말 밤 정주행", "연인·친구와 함께", "혼자 야식 먹으며"]) as MediaItem["situations"],
  };
}

function getKstDateString(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

const KOBIS_SYNC_TTL_MS = 6 * 60 * 60 * 1000;

interface KobisMovieDetail {
  director?: string;
  showTm?: string;
  genreNm?: string;
  movieNmEn?: string;
  prdtYear?: string;
}

const kobisMovieDetailCache = new Map<string, KobisMovieDetail>();

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

async function fetchKobisMovieDetail(movieCd?: string): Promise<KobisMovieDetail | null> {
  const kobisKey = process.env.KOBIS_API_KEY?.trim();
  if (!kobisKey || kobisKey === "MY_KOBIS_API_KEY") return null;
  const cleanCd = (movieCd ?? "").trim();
  if (!/^\d{4,12}$/.test(cleanCd)) return null;
  if (kobisMovieDetailCache.has(cleanCd)) {
    return kobisMovieDetailCache.get(cleanCd) ?? null;
  }
  try {
    const res = await fetch(
      `https://www.kobis.or.kr/kobisopenapi/webservice/rest/movie/searchMovieInfo.json?key=${encodeURIComponent(
        kobisKey
      )}&movieCd=${encodeURIComponent(cleanCd)}`
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      movieInfoResult?: {
        movieInfo?: {
          movieNmEn?: string;
          showTm?: string;
          prdtYear?: string;
          genres?: Array<{ genreNm?: string }>;
          directors?: Array<{ peopleNm?: string }>;
        };
      };
    };
    const info = json.movieInfoResult?.movieInfo;
    if (!info) return null;
    const detail: KobisMovieDetail = {
      director: (info.directors ?? [])
        .map((d) => d.peopleNm?.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(", "),
      showTm: info.showTm?.trim() || undefined,
      genreNm: (info.genres ?? [])
        .map((g) => g.genreNm?.trim())
        .filter(Boolean)
        .join(", "),
      movieNmEn: info.movieNmEn?.trim() || undefined,
      prdtYear: info.prdtYear?.trim() || undefined,
    };
    if (kobisMovieDetailCache.size < 400) {
      kobisMovieDetailCache.set(cleanCd, detail);
    }
    return detail;
  } catch {
    return null;
  }
}

let kobisCache: {
  fetchedAt: number;
  syncedAt: string;
  kstDate: string;
  targetDate: string;
  items: unknown[];
} | null = null;
let kobisInFlight: Promise<{
  fetchedAt: number;
  syncedAt: string;
  kstDate: string;
  targetDate: string;
  items: unknown[];
}> | null = null;

function getHeroTrailerDeps(): TrailerResolverDeps {
  return {
    getAiClient: () => {
      const client = getAiClientSafe();
      if (!client) return undefined;
      return client as unknown as ReturnType<NonNullable<TrailerResolverDeps["getAiClient"]>>;
    },
    resolveTmdbTrailer: async (item: MediaItem) => {
      const tmdbId = item.tmdbMeta?.tmdbId;
      if (!tmdbId || !getTmdbAuth()) return null;
      const kind = item.tmdbMeta?.mediaType === "tv" ? "tv" : "movie";
      for (const lang of ["ko-KR", "en-US"]) {
        const data = await fetchTmdbJson<{
          results?: Array<{
            key?: string;
            site?: string;
            type?: string;
            official?: boolean;
          }>;
        }>(`/${kind}/${tmdbId}/videos`, { language: lang });
        const results = data?.results ?? [];
        const picked =
          results.find((v) => v.site === "YouTube" && v.official && v.type === "Trailer" && v.key) ||
          results.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.key) ||
          results.find((v) => v.site === "YouTube" && v.type === "Teaser" && v.key);
        if (picked?.key) {
          return {
            youtubeId: picked.key,
            channelLabel: lang === "ko-KR" ? "TMDB 공식 예고편 (KR)" : "TMDB Official Trailer",
          };
        }
      }
      return null;
    },
  };
}

async function syncKobisDaily(force = false) {
  const todayKst = getKstDateString();
  if (
    !force &&
    kobisCache &&
    kobisCache.kstDate === todayKst &&
    Date.now() - kobisCache.fetchedAt < KOBIS_SYNC_TTL_MS
  ) {
    return { ...kobisCache, cached: true };
  }

  if (kobisInFlight && !force) {
    const result = await kobisInFlight;
    return { ...result, cached: false };
  }

  const getKstCompactOffset = (daysAgo: number): string => {
    const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000 - daysAgo * 24 * 60 * 60 * 1000);
    return kstNow.toISOString().slice(0, 10).replace(/-/g, "");
  };

  const fetchOfficialKobisFallback = async (mode: "daily" | "weekly"): Promise<{
    rawList: KobisRawMovie[];
    targetDate: string;
  } | null> => {
    const kobisKey = process.env.KOBIS_API_KEY?.trim();
    if (!kobisKey || kobisKey === "MY_KOBIS_API_KEY") return null;
    const targetDt = getKstCompactOffset(mode === "daily" ? 1 : 7);
    const endpoint =
      mode === "daily"
        ? "searchDailyBoxOfficeList.json"
        : "searchWeeklyBoxOfficeList.json";
    const extra = mode === "weekly" ? "&weekGb=0" : "";
    try {
      const openRes = await fetch(
        `https://www.kobis.or.kr/kobisopenapi/webservice/rest/boxoffice/${endpoint}?key=${encodeURIComponent(
          kobisKey
        )}&targetDt=${targetDt}${extra}`
      );
      if (!openRes.ok) return null;
      const json = (await openRes.json()) as {
        boxOfficeResult?: {
          dailyBoxOfficeList?: Array<{
            rank?: string;
            rankInten?: string;
            movieCd?: string;
            movieNm?: string;
            openDt?: string;
            audiCnt?: string;
            audiAcc?: string;
            scrnCnt?: string;
            showCnt?: string;
          }>;
          weeklyBoxOfficeList?: Array<{
            rank?: string;
            rankInten?: string;
            movieCd?: string;
            movieNm?: string;
            openDt?: string;
            audiCnt?: string;
            audiAcc?: string;
            scrnCnt?: string;
            showCnt?: string;
          }>;
        };
      };
      const list =
        (mode === "daily"
          ? json.boxOfficeResult?.dailyBoxOfficeList
          : json.boxOfficeResult?.weeklyBoxOfficeList) ?? [];
      if (list.length === 0) return null;
      return {
        targetDate: `${targetDt.slice(0, 4)}-${targetDt.slice(4, 6)}-${targetDt.slice(6, 8)}`,
        rawList: list.map((m) => ({
          movieCd: m.movieCd,
          movieNm: m.movieNm,
          openDt: m.openDt,
          rank: Number(m.rank) || 0,
          rankInten: Number(m.rankInten) || 0,
          audiCnt: Number(m.audiCnt) || 0,
          totalAudiCnt: Number(m.audiAcc) || 0,
          scrnCnt: Number(m.scrnCnt) || 0,
          showCnt: Number(m.showCnt) || 0,
        })),
      };
    } catch {
      return null;
    }
  };

  const runSync = async () => {
    let rawList: KobisRawMovie[] = [];
    let fallbackTargetDate: string | undefined;

    try {
      const kobisRes = await fetch(
        "https://www.kobis.or.kr/kobis/business/main/searchMainDailyBoxOffice.do",
        {
          method: "POST",
          headers: {
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
            "X-Requested-With": "XMLHttpRequest",
            Referer: "https://www.kobis.or.kr/kobis/business/stat/boxs/findDailyBoxOfficeList.do",
          },
        }
      );

      if (kobisRes.ok) {
        const parsed = (await kobisRes.json()) as KobisRawMovie[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          rawList = parsed;
        }
      }
    } catch {
      // Fall through to official KOBIS_API_KEY REST fallback if configured
    }

    if (rawList.length === 0) {
      const fallback = await fetchOfficialKobisFallback("daily");
      if (fallback) {
        rawList = fallback.rawList;
        fallbackTargetDate = fallback.targetDate;
      }
    }

    // Also pull weekly box office via official KOBIS_API_KEY to capture weekend / additional theatrical films
    if (process.env.KOBIS_API_KEY?.trim()) {
      const weekly = await fetchOfficialKobisFallback("weekly");
      if (weekly && weekly.rawList.length > 0) {
        const seenCodes = new Set(rawList.map((m) => m.movieCd).filter(Boolean));
        const seenTitles = new Set(rawList.map((m) => normalizeWorkKey(m.movieNm || "")));
        let extraRank = rawList.length;
        for (const wm of weekly.rawList) {
          const titleKey = normalizeWorkKey(wm.movieNm || "");
          if ((wm.movieCd && seenCodes.has(wm.movieCd)) || (titleKey && seenTitles.has(titleKey))) {
            continue;
          }
          extraRank += 1;
          rawList.push({ ...wm, rank: extraRank });
          if (wm.movieCd) seenCodes.add(wm.movieCd);
          if (titleKey) seenTitles.add(titleKey);
        }
      }
    }

    if (rawList.length === 0) {
      throw new Error("KOBIS 박스오피스 데이터를 불러오지 못했습니다.");
    }

    // Enrich missing KOBIS movie details (director, genre, runtime) via official searchMovieInfo.json
    if (process.env.KOBIS_API_KEY?.trim()) {
      const details = await mapWithConcurrency(rawList, 5, async (m) =>
        !m.director || !m.genre || !m.showTm ? fetchKobisMovieDetail(m.movieCd) : null
      );
      rawList = rawList.map((m, idx) => {
        const det = details[idx];
        if (!det) return m;
        return {
          ...m,
          director: m.director || det.director,
          showTm: m.showTm || det.showTm,
          genre: m.genre || det.genreNm || "드라마",
          movieNmEn: m.movieNmEn || det.movieNmEn,
          prdtYear: m.prdtYear || det.prdtYear,
        };
      });
    }

    const totalDayAudi = rawList.reduce((sum, m) => sum + (Number(m.audiCnt) || 0), 0) || 1;
    const targetDate = rawList[0]?.startDate || rawList[0]?.showDt || fallbackTargetDate || "실시간";

    const baseItems: MediaItem[] = rawList.map((m, index) => {
      const rank = Number(m.rank) || index + 1;
      const audiCnt = Number(m.audiCnt) || 0;
      const totalAudiCnt = Number(m.totalAudiCnt) || 0;
      const sharePct = Number(((audiCnt / totalDayAudi) * 100).toFixed(1));
      const rawGenre = m.genre || "드라마";
      const mappedGenre = mapKobisGenre(rawGenre);
      const derived = deriveAxesFromKobis(rawGenre, rank);
      const thumbPoster = m.thumbUrl
        ? `https://www.kobis.or.kr${m.thumbUrl.startsWith("/") ? "" : "/"}${m.thumbUrl}`
        : undefined;
      const fullPoster = thumbPoster
        ? thumbPoster.replace(/\/thumb\/thn_/i, "/")
        : undefined;
      const yearNum =
        m.openDt && m.openDt.length >= 4
          ? Number(m.openDt.slice(0, 4))
          : Number(m.prdtYear) || 2026;

      const cleanSynop = (m.synop || "")
        .replace(/\r?\n+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180);

      const accLabel =
        totalAudiCnt >= 10000
          ? `${(totalAudiCnt / 10000).toFixed(1)}만명`
          : `${totalAudiCnt.toLocaleString()}명`;

      const openDtLabel = formatKobisDate(m.openDt);
      const scrnCntNum = Number(m.scrnCnt || 0);
      const showCntNum = Number(m.showCnt || 0);

      return {
        id: `kobis-${m.movieCd || index}`,
        title: m.movieNm || "제목 미상",
        originalTitle: m.movieNmEn || m.movieNm || "",
        type: "영화",
        year: yearNum,
        platforms: ["극장"],
        genre: mappedGenre,
        runtimeLabel: m.showTm ? `${m.showTm}분` : "극장 상영",
        posterUrl: fullPoster
          ? `/api/poster-proxy?url=${encodeURIComponent(fullPoster)}${
              thumbPoster && thumbPoster !== fullPoster
                ? `&fallback=${encodeURIComponent(thumbPoster)}`
                : ""
            }`
          : undefined,
        posterLicenseNote: fullPoster ? "KOBIS 공식 포스터" : "에디토리얼 포스터",
        viewershipMetric: `KOBIS ${rank}위 · 일 ${audiCnt.toLocaleString()}명 · 누적 ${accLabel}`,
        popularityIndex: Math.max(76, Math.min(99, Math.round(99 - (rank - 1) * 1.8))),
        ratingPercent: sharePct,
        rankDelta: Number(m.rankInten) || 0,
        funScore: derived.funScore,
        axes: derived.axes,
        moods: derived.moods,
        situations: derived.situations,
        criticSummary: cleanSynop
          ? `${cleanSynop}${cleanSynop.length >= 180 ? "…" : ""}`
          : `영화진흥위원회(KOBIS) ${targetDate} 기준 박스오피스 ${rank}위 상영작 (${rawGenre}).`,
        pros: [
          `KOBIS 박스오피스 ${rank}위 · 일일 관객 ${audiCnt.toLocaleString()}명 (누적 ${accLabel})`,
          `개봉일 ${openDtLabel} · 원장르 ${rawGenre} · 감독 ${m.director || "정보 미상"}`,
        ],
        cons: [
          scrnCntNum > 0
            ? `상영 규모: 전국 ${scrnCntNum.toLocaleString()}개 스크린 · 일 ${showCntNum.toLocaleString()}회 상영 (관객 점유율 ${sharePct}%)`
            : `상영 규모: 일 ${showCntNum.toLocaleString()}회 상영 (박스오피스 관객 점유율 ${sharePct}%)`,
        ],
        sampleReviews: [],
        verifiedAt: getKstDateString(),
        sourceSummary: `KOBIS 박스오피스 ${rank}위 · ${targetDate}`,
        kobisMeta: {
          movieCd: m.movieCd || "",
          rank,
          audiCnt,
          totalAudiCnt,
          scrnCnt: Number(m.scrnCnt) || 0,
          showCnt: Number(m.showCnt) || 0,
          openDt: m.openDt || "",
          director: m.director || "",
          targetDate,
          rawGenre,
        },
      };
    });

    // Cross-enrich KOBIS items with TMDB (high-res poster fallback, KR OTT watch providers, vote rating)
    const tmdbMatches = getTmdbAuth()
      ? await mapWithConcurrency(baseItems, 5, async (item) =>
          lookupTmdbMetadata(item.title, item.originalTitle, "영화")
        )
      : [];

    const items = baseItems.map((item, idx) => {
      const tmdb = tmdbMatches[idx];
      if (!tmdb) return item;
      const mergedPlatforms = Array.from(
        new Set<PlatformName>(["극장", ...tmdb.krPlatforms])
      );
      const tmdbMetricNote =
        tmdb.voteAverage && tmdb.voteCount
          ? `TMDB 평점 ★${tmdb.voteAverage}/10 (${tmdb.voteCount.toLocaleString()}명)`
          : null;
      return {
        ...item,
        originalTitle: item.originalTitle || tmdb.originalTitle || item.title,
        platforms: mergedPlatforms,
        posterUrl: item.posterUrl || tmdb.posterUrl,
        posterLicenseNote: item.posterUrl
          ? item.posterLicenseNote
          : tmdb.posterLicenseNote || item.posterLicenseNote,
        criticSummary:
          item.criticSummary.startsWith("영화진흥위원회(KOBIS)") && tmdb.overview
            ? tmdb.overview.slice(0, 220)
            : item.criticSummary,
        pros: tmdbMetricNote ? [...item.pros, tmdbMetricNote] : item.pros,
        sourceSummary: tmdb.voteAverage
          ? `KOBIS ${item.kobisMeta?.rank}위 · TMDB ★${tmdb.voteAverage}`
          : item.sourceSummary,
        groundingSources: [{ title: `TMDB (${tmdb.title})`, uri: tmdb.tmdbUrl }],
        tmdbMeta: {
          tmdbId: tmdb.tmdbId,
          mediaType: tmdb.mediaType,
          voteAverage: tmdb.voteAverage ?? 0,
          voteCount: tmdb.voteCount ?? 0,
          popularity: tmdb.popularity ?? 0,
          releaseDate: tmdb.releaseDate,
          tmdbUrl: tmdb.tmdbUrl,
        },
      };
    });

    const todayKstSynced = getKstDateString();
    ragEngine.upsertManyWorks(items, getAiClientSafe());
    ragEngine.recordDailySnapshots(items.slice(0, 10), todayKstSynced, "KOBIS 일별 박스오피스");

    const snapshot = {
      fetchedAt: Date.now(),
      syncedAt: new Date().toISOString(),
      kstDate: todayKstSynced,
      targetDate,
      items,
    };
    kobisCache = snapshot;
    const heroScenes = buildHeroScenesFromKobis(items, targetDate);
    if (heroScenes.length > 0) {
      saveHeroScenes(heroScenes, targetDate, snapshot.syncedAt, "kobis_live");
      void enrichHeroScenesWithTrailers(heroScenes, items, getHeroTrailerDeps())
        .then((withTrailers) => {
          saveHeroScenes(withTrailers, targetDate, snapshot.syncedAt, "kobis_live");
        })
        .catch(() => {
          // Keep poster-only hero scenes if trailer enrichment temporarily fails
        });
    }
    return snapshot;
  };

  kobisInFlight = runSync().finally(() => {
    kobisInFlight = null;
  });

  const result = await kobisInFlight;
  return { ...result, cached: false };
}

function getTmdbAuth(): { mode: "bearer" | "apiKey"; value: string } | null {
  const raw = process.env.TMDB_API_KEY?.trim();
  if (!raw || raw === "MY_TMDB_API_KEY") return null;
  if (raw.startsWith("eyJ") || raw.includes(".")) {
    return { mode: "bearer", value: raw };
  }
  return { mode: "apiKey", value: raw };
}

async function fetchTmdbJson<T = Record<string, unknown>>(
  apiPath: string,
  params: Record<string, string> = {}
): Promise<T | null> {
  const auth = getTmdbAuth();
  if (!auth) return null;

  const url = new URL(`https://api.themoviedb.org/3${apiPath}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "CineMetricApp/1.0",
  };
  if (auth.mode === "bearer") {
    headers.Authorization = `Bearer ${auth.value}`;
  } else {
    url.searchParams.set("api_key", auth.value);
  }

  try {
    const res = await fetch(url.toString(), { headers });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function mapTmdbKrProviderName(providerId?: number, providerName?: string): PlatformName | null {
  const name = (providerName ?? "").toLowerCase();
  if (providerId === 8 || name.includes("netflix")) return "Netflix";
  if (providerId === 337 || name.includes("disney")) return "Disney+";
  if (providerId === 356 || name.includes("wavve")) return "Wavve";
  if (providerId === 1883 || name.includes("tving")) return "TVING";
  if (name.includes("coupang")) return "Coupang Play";
  return null;
}

interface TmdbEnrichmentResult {
  tmdbId: number;
  mediaType: "movie" | "tv";
  title: string;
  originalTitle?: string;
  year?: number;
  releaseDate?: string;
  posterUrl?: string;
  posterLicenseNote?: string;
  krPlatforms: PlatformName[];
  voteAverage?: number;
  voteCount?: number;
  popularity?: number;
  overview?: string;
  genreIds?: number[];
  tmdbUrl: string;
}

const tmdbLookupCache = new Map<string, TmdbEnrichmentResult | null>();

async function lookupTmdbMetadata(
  title: string,
  originalTitle?: string,
  preferredType?: "영화" | "OTT 시리즈"
): Promise<TmdbEnrichmentResult | null> {
  if (!getTmdbAuth()) return null;
  const cacheKey = `${title.trim().toLowerCase()}__${(originalTitle ?? "").trim().toLowerCase()}__${preferredType ?? ""}`;
  if (tmdbLookupCache.has(cacheKey)) {
    return tmdbLookupCache.get(cacheKey) ?? null;
  }

  const queries = [title, originalTitle].filter((v): v is string => Boolean(v && v.trim()));
  let chosen: {
    id: number;
    media_type?: string;
    poster_path?: string;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
    vote_count?: number;
    popularity?: number;
    overview?: string;
  } | null = null;

  for (const q of queries) {
    const searchEndpoint =
      preferredType === "영화"
        ? "/search/movie"
        : preferredType === "OTT 시리즈"
        ? "/search/tv"
        : "/search/multi";

    const searchLang = /[a-zA-Z]/.test(q) && !/[가-힣]/.test(q) ? "en-US" : "ko-KR";
    const rawSearch = await fetchTmdbJson<{
      results?: Array<{
        id?: number;
        media_type?: string;
        poster_path?: string;
        title?: string;
        name?: string;
        original_title?: string;
        original_name?: string;
        release_date?: string;
        first_air_date?: string;
        vote_average?: number;
        vote_count?: number;
        popularity?: number;
        overview?: string;
        genre_ids?: number[];
        origin_country?: string[];
        original_language?: string;
      }>;
    }>(searchEndpoint, {
      query: q,
      language: searchLang,
      include_adult: "false",
    });

    const wantType = preferredType === "영화" ? "movie" : preferredType === "OTT 시리즈" ? "tv" : null;
    let filtered = (rawSearch?.results ?? [])
      .map((r) => ({ ...r, media_type: r.media_type ?? wantType ?? undefined }))
      .filter(
        (r): r is typeof r & { id: number } =>
          typeof r.id === "number" && (r.media_type === "movie" || r.media_type === "tv")
      );

    if (filtered.length === 0 && searchEndpoint !== "/search/multi") {
      const multiRes = await fetchTmdbJson<{ results?: typeof filtered }>("/search/multi", {
        query: q,
        language: searchLang,
        include_adult: "false",
      });
      filtered = (multiRes?.results ?? []).filter(
        (r): r is typeof r & { id: number } =>
          typeof r.id === "number" && (r.media_type === "movie" || r.media_type === "tv")
      );
    }
    if (filtered.length === 0) continue;

    const normQ = normalizeWorkKey(q);
    const scoreCandidate = (r: (typeof filtered)[number]) => {
      const dStr = r.release_date || r.first_air_date || "";
      const yr = /^\d{4}/.test(dStr) ? Number(dStr.slice(0, 4)) : 0;
      const isKr = r.original_language === "ko" || (r.origin_country ?? []).includes("KR");
      const normTitle = normalizeWorkKey(r.title || r.name || "");
      const normOrig = normalizeWorkKey(r.original_title || r.original_name || "");
      const exactMatch = normTitle === normQ || normOrig === normQ;
      return (
        (exactMatch ? 75 : 0) +
        (!wantType || r.media_type === wantType ? 40 : 0) +
        (r.poster_path ? 25 : 0) +
        (yr >= 2025 ? 28 : yr >= 2023 ? 18 : yr >= 2020 ? 8 : 0) +
        (isKr ? 16 : 0) +
        Math.min(15, Math.log10(Math.max(1, r.popularity ?? 1)) * 5)
      );
    };
    chosen = [...filtered].sort((a, b) => scoreCandidate(b) - scoreCandidate(a))[0];
    if (chosen) break;
  }

  if (!chosen) {
    if (tmdbLookupCache.size < 400) tmdbLookupCache.set(cacheKey, null);
    return null;
  }

  const mediaType: "movie" | "tv" =
    chosen.media_type === "tv" || preferredType === "OTT 시리즈" ? "tv" : "movie";
  const detail = await fetchTmdbJson<{
    id?: number;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    poster_path?: string;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
    vote_count?: number;
    popularity?: number;
    overview?: string;
    genres?: Array<{ id?: number; name?: string }>;
    "watch/providers"?: {
      results?: {
        KR?: {
          flatrate?: Array<{ provider_id?: number; provider_name?: string }>;
        };
      };
    };
  }>(`/${mediaType}/${chosen.id}`, {
    language: "ko-KR",
    append_to_response: "watch/providers",
  });

  const posterPath = detail?.poster_path || chosen.poster_path;
  const rawImgUrl = posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : undefined;
  const krProvidersRaw = detail?.["watch/providers"]?.results?.KR?.flatrate ?? [];
  const krPlatforms: PlatformName[] = [];
  for (const p of krProvidersRaw) {
    const mapped = mapTmdbKrProviderName(p.provider_id, p.provider_name);
    if (mapped && !krPlatforms.includes(mapped)) {
      krPlatforms.push(mapped);
    }
  }

  const dateStr = detail?.release_date || detail?.first_air_date || chosen.release_date || chosen.first_air_date || "";
  const yearNum = /^\d{4}/.test(dateStr) ? Number(dateStr.slice(0, 4)) : undefined;
  const detailGenreIds = Array.isArray(detail?.genres)
    ? detail.genres.map((g) => g.id).filter((id): id is number => typeof id === "number")
    : [];

  const result: TmdbEnrichmentResult = {
    tmdbId: chosen.id,
    mediaType,
    title: detail?.title || detail?.name || chosen.title || chosen.name || title,
    originalTitle: detail?.original_title || detail?.original_name || chosen.original_title || chosen.original_name,
    year: yearNum,
    releaseDate: dateStr || undefined,
    posterUrl: rawImgUrl ? `/api/poster-proxy?url=${encodeURIComponent(rawImgUrl)}` : undefined,
    posterLicenseNote: rawImgUrl ? "TMDB 공식 포스터" : undefined,
    krPlatforms,
    voteAverage: typeof detail?.vote_average === "number" ? Math.round(detail.vote_average * 10) / 10 : undefined,
    voteCount: typeof detail?.vote_count === "number" ? detail.vote_count : undefined,
    popularity: typeof detail?.popularity === "number" ? Math.round(detail.popularity) : chosen.popularity ? Math.round(chosen.popularity) : undefined,
    overview: typeof detail?.overview === "string" && detail.overview.trim() ? detail.overview.trim() : undefined,
    genreIds: detailGenreIds,
    tmdbUrl: `https://www.themoviedb.org/${mediaType}/${chosen.id}`,
  };

  if (tmdbLookupCache.size < 400) {
    tmdbLookupCache.set(cacheKey, result);
  }
  return result;
}

async function resolveTvMazePoster(
  title: string,
  originalTitle?: string
): Promise<{ posterUrl?: string; posterLicenseNote?: string }> {
  const candidates = [originalTitle, title].filter((v): v is string => Boolean(v && v.trim()));
  for (const q of candidates) {
    try {
      const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
      if (!res.ok) continue;
      const list = (await res.json()) as Array<{
        show?: { language?: string; image?: { original?: string; medium?: string } };
      }>;
      const koreanMatch = list.find(
        (entry) => entry.show?.language === "Korean" && (entry.show?.image?.medium || entry.show?.image?.original)
      );
      const imgUrl = koreanMatch?.show?.image?.original || koreanMatch?.show?.image?.medium;
      if (imgUrl) {
        return {
          posterUrl: `/api/poster-proxy?url=${encodeURIComponent(imgUrl)}`,
          posterLicenseNote: "TVMaze HD 포스터",
        };
      }
    } catch {
      // Ignore network errors during optional poster enrichment
    }
  }
  return {};
}

async function resolveLicensedPoster(
  title: string,
  originalTitle?: string,
  preferredType?: "영화" | "OTT 시리즈"
): Promise<{ posterUrl?: string; posterLicenseNote?: string }> {
  const tmdb = await lookupTmdbMetadata(title, originalTitle, preferredType);
  if (tmdb?.posterUrl) {
    return {
      posterUrl: tmdb.posterUrl,
      posterLicenseNote: tmdb.posterLicenseNote,
    };
  }
  return resolveTvMazePoster(title, originalTitle);
}

interface TmdbDiscoverRow {
  id?: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  origin_country?: string[];
  original_language?: string;
  adult?: boolean;
}

function mapTmdbGenreIds(genreIds: number[]): Exclude<GenreOption, "전체"> {
  const set = new Set(genreIds);
  if (set.has(10764)) return "서바이벌·예능";
  if (set.has(53) || set.has(9648) || set.has(27)) return "스릴러·오컬트";
  if (set.has(28) || set.has(80) || set.has(10752) || set.has(10759) || set.has(10768)) {
    return "범죄·액션";
  }
  if (set.has(878) || set.has(14) || set.has(16) || set.has(10765)) return "판타지·SF";
  if (set.has(10749) || set.has(35)) return "로맨스·코미디";
  return "드라마·휴먼";
}

function deriveFactMetricsFromTmdb(
  genreIds: number[],
  voteAverage: number,
  voteCount: number,
  popularity: number,
  releaseYear?: number,
  isKorean?: boolean
) {
  const set = new Set(genreIds);
  const isThriller = set.has(53) || set.has(9648) || set.has(27);
  const isAction = set.has(28) || set.has(80) || set.has(10759);
  const isComedy = set.has(35) || set.has(10749);
  const isDrama = set.has(18) || set.has(99) || set.has(10751) || set.has(36);
  const isSciFi = set.has(878) || set.has(14) || set.has(10765);

  const ratingBase =
    voteCount >= 10 && voteAverage > 0
      ? Math.round(Math.max(66, Math.min(96, voteAverage * 10 + (voteCount >= 500 ? 4 : 1))))
      : 79;
  const rawPopScore = Math.round(
    Math.max(70, Math.min(98, 66 + Math.log10(Math.max(10, popularity)) * 12))
  );
  const currentYear = Number(getKstDateString().slice(0, 4));
  let popScore = rawPopScore;
  if (typeof releaseYear === "number") {
    if (releaseYear >= currentYear) {
      popScore = Math.min(96, Math.max(rawPopScore, 88) + (isKorean ? 4 : 2));
    } else if (releaseYear < currentYear - 3) {
      popScore = Math.min(isKorean ? 84 : 80, rawPopScore);
    }
  }

  return {
    funScore: ratingBase,
    popularityIndex: popScore,
    axes: {
      immersion: Math.round(Math.min(97, ratingBase + (isThriller || isDrama ? 4 : 1))),
      tension: Math.round(isThriller ? Math.min(96, ratingBase + 6) : isAction ? Math.min(94, ratingBase + 4) : 58),
      humor: Math.round(isComedy ? Math.min(94, ratingBase + 6) : 42),
      emotion: Math.round(isDrama ? Math.min(95, ratingBase + 5) : isComedy ? 74 : 62),
      rewatch: Math.round(Math.max(68, ratingBase - 3 + (voteCount >= 1000 ? 4 : 0))),
      pacing: Math.round(isAction || isThriller || isSciFi ? Math.min(95, ratingBase + 4) : 78),
    },
    moods: (isThriller
      ? ["짜릿한 긴장감", "두뇌 회전·추리"]
      : isAction
      ? ["통쾌한 카타르시스", "짜릿한 긴장감"]
      : isComedy
      ? ["가볍고 유쾌한", "설레는 로맨스"]
      : ["깊은 여운·감동", "두뇌 회전·추리"]) as MediaItem["moods"],
    situations: (isComedy
      ? ["퇴근 후 가볍게 1편", "연인·친구와 함께", "가족 다 같이"]
      : ["주말 밤 정주행", "혼자 야식 먹으며", "연인·친구와 함께"]) as MediaItem["situations"],
  };
}

let tmdbCatalogCache: {
  fetchedAt: number;
  syncedAt: string;
  kstDate: string;
  liveItemsCount: number;
} | null = null;
let tmdbCatalogInFlight: Promise<{
  fetchedAt: number;
  syncedAt: string;
  kstDate: string;
  liveItemsCount: number;
}> | null = null;

async function syncTmdbLiveCatalog(force = false) {
  const todayKst = getKstDateString();
  if (
    !force &&
    tmdbCatalogCache &&
    tmdbCatalogCache.kstDate === todayKst &&
    Date.now() - tmdbCatalogCache.fetchedAt < KOBIS_SYNC_TTL_MS
  ) {
    return { ...tmdbCatalogCache, cached: true };
  }

  if (tmdbCatalogInFlight && !force) {
    const res = await tmdbCatalogInFlight;
    return { ...res, cached: false };
  }

  const runSync = async () => {
    if (!getTmdbAuth()) {
      return {
        fetchedAt: Date.now(),
        syncedAt: new Date().toISOString(),
        kstDate: todayKst,
        liveItemsCount: 0,
      };
    }

    const currentYearPrefix = `${todayKst.slice(0, 4)}-01-01`;
    const feedSpecs: Array<{
      path: string;
      params: Record<string, string>;
      mediaType: "movie" | "tv";
      tagPlatform?: PlatformName;
      isTheatrical?: boolean;
    }> = [
      { path: "/movie/now_playing", params: { language: "ko-KR", region: "KR", page: "1" }, mediaType: "movie", tagPlatform: "극장", isTheatrical: true },
      { path: "/movie/now_playing", params: { language: "ko-KR", region: "KR", page: "2" }, mediaType: "movie", tagPlatform: "극장", isTheatrical: true },
      { path: "/trending/movie/day", params: { language: "ko-KR", page: "1" }, mediaType: "movie" },
      { path: "/trending/tv/day", params: { language: "ko-KR", page: "1" }, mediaType: "tv" },
      { path: "/trending/movie/week", params: { language: "ko-KR", page: "1" }, mediaType: "movie" },
      { path: "/trending/tv/week", params: { language: "ko-KR", page: "1" }, mediaType: "tv" },
      { path: "/discover/movie", params: { language: "ko-KR", with_origin_country: "KR", "primary_release_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "movie" },
      { path: "/discover/movie", params: { language: "ko-KR", with_origin_country: "KR", sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "movie" },
      { path: "/discover/movie", params: { language: "ko-KR", with_origin_country: "KR", sort_by: "vote_average.desc", "vote_count.gte": "300", include_adult: "false", page: "1" }, mediaType: "movie" },
      { path: "/discover/tv", params: { language: "ko-KR", with_origin_country: "KR", "first_air_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv" },
      { path: "/discover/tv", params: { language: "ko-KR", with_origin_country: "KR", sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv" },
      { path: "/discover/tv", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "8", "first_air_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv", tagPlatform: "Netflix" },
      { path: "/discover/tv", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "8", "first_air_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "2" }, mediaType: "tv", tagPlatform: "Netflix" },
      { path: "/discover/tv", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "8", sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv", tagPlatform: "Netflix" },
      { path: "/discover/tv", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "1883", "first_air_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv", tagPlatform: "TVING" },
      { path: "/discover/tv", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "337", "first_air_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv", tagPlatform: "Disney+" },
      { path: "/discover/tv", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "356", "first_air_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "tv", tagPlatform: "Wavve" },
      { path: "/discover/movie", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "8", "primary_release_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "movie", tagPlatform: "Netflix" },
      { path: "/discover/movie", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "8", "primary_release_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "2" }, mediaType: "movie", tagPlatform: "Netflix" },
      { path: "/discover/movie", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "8", sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "movie", tagPlatform: "Netflix" },
      { path: "/discover/movie", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "1883", "primary_release_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "movie", tagPlatform: "TVING" },
      { path: "/discover/movie", params: { language: "ko-KR", watch_region: "KR", with_watch_providers: "337", "primary_release_date.gte": currentYearPrefix, sort_by: "popularity.desc", include_adult: "false", page: "1" }, mediaType: "movie", tagPlatform: "Disney+" },
    ];

    const feedResponses = await mapWithConcurrency(feedSpecs, 11, async (spec) => {
      const data = await fetchTmdbJson<{ results?: TmdbDiscoverRow[] }>(spec.path, spec.params);
      return { spec, rows: data?.results ?? [] };
    });

    const aggregated = new Map<
      string,
      {
        row: TmdbDiscoverRow;
        mediaType: "movie" | "tv";
        platforms: Set<PlatformName>;
        isTheatrical: boolean;
      }
    >();

    for (const { spec, rows } of feedResponses) {
      for (const row of rows) {
        if (!row.id || row.adult) continue;
        const title = (row.title || row.name || "").trim();
        if (!title || (!row.poster_path && (row.vote_count ?? 0) < 10)) continue;
        const key = `${spec.mediaType}:${row.id}`;
        const existing = aggregated.get(key);
        if (existing) {
          if (spec.tagPlatform) existing.platforms.add(spec.tagPlatform);
          if (spec.isTheatrical) existing.isTheatrical = true;
          if (!existing.row.overview && row.overview) existing.row.overview = row.overview;
        } else {
          const platforms = new Set<PlatformName>();
          if (spec.tagPlatform) platforms.add(spec.tagPlatform);
          aggregated.set(key, {
            row,
            mediaType: spec.mediaType,
            platforms,
            isTheatrical: Boolean(spec.isTheatrical),
          });
        }
      }
    }

    // Resolve actual KR watch/providers, enrich unenriched core works, and fetch Netflix Top 10 concurrently
    const untaggedRecent = Array.from(aggregated.values())
      .filter((e) => {
        if (e.platforms.size > 0) return false;
        const d = (e.row.release_date || e.row.first_air_date || "").trim();
        const yr = /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : 0;
        return yr >= 2025;
      })
      .slice(0, process.env.VERCEL ? 16 : 24);

    const unenrichedCore = ragEngine
      .getAllWorks()
      .filter((w) => !w.tmdbMeta && !w.id.startsWith("tmdb-"))
      .slice(0, process.env.VERCEL ? 18 : 36);

    const [, coreEnrichedList, tudumEntries] = await Promise.all([
      untaggedRecent.length > 0
        ? mapWithConcurrency(untaggedRecent, 8, async (entry) => {
            const provData = await fetchTmdbJson<{
              results?: { KR?: { flatrate?: Array<{ provider_id?: number; provider_name?: string }> } };
            }>(`/${entry.mediaType}/${entry.row.id}/watch/providers`);
            for (const p of provData?.results?.KR?.flatrate ?? []) {
              const mapped = mapTmdbKrProviderName(p.provider_id, p.provider_name);
              if (mapped) entry.platforms.add(mapped);
            }
          })
        : Promise.resolve([]),
      unenrichedCore.length > 0
        ? mapWithConcurrency(unenrichedCore, 10, async (w) => {
            const tmdb = await lookupTmdbMetadata(w.title, w.originalTitle, w.type);
            if (!tmdb) return null;
            const mergedPlatforms = Array.from(
              new Set<PlatformName>([...w.platforms, ...tmdb.krPlatforms])
            );
            const updated: MediaItem = {
              ...w,
              posterUrl: w.posterUrl || tmdb.posterUrl,
              posterLicenseNote: w.posterUrl ? w.posterLicenseNote : tmdb.posterLicenseNote,
              platforms: mergedPlatforms,
              groundingSources: Array.from(
                new Map(
                  [...(w.groundingSources ?? []), { title: `TMDB (${tmdb.title})`, uri: tmdb.tmdbUrl }].map(
                    (s) => [s.uri, s]
                  )
                ).values()
              ),
              tmdbMeta: {
                tmdbId: tmdb.tmdbId,
                mediaType: tmdb.mediaType,
                voteAverage: tmdb.voteAverage ?? 0,
                voteCount: tmdb.voteCount ?? 0,
                popularity: tmdb.popularity ?? 0,
                releaseDate: tmdb.releaseDate,
                tmdbUrl: tmdb.tmdbUrl,
              },
              verifiedAt: w.verifiedAt,
            };
            return updated;
          })
        : Promise.resolve([]),
      fetchNetflixKoreaTop10().catch(() => []),
    ]);

    const liveItems: MediaItem[] = [];
    for (const entry of aggregated.values()) {
      const { row, mediaType, platforms, isTheatrical } = entry;
      const title = (row.title || row.name || "").trim();
      const origTitle = (row.original_title || row.original_name || title).trim();
      const dateStr = (row.release_date || row.first_air_date || "").trim();
      const yearNum = /^\d{4}/.test(dateStr) ? Number(dateStr.slice(0, 4)) : 2025;
      const voteAvg = Math.round((Number(row.vote_average) || 0) * 10) / 10;
      const voteCnt = Math.round(Number(row.vote_count) || 0);
      const popVal = Math.round(Number(row.popularity) || 0);
      const genreIds = Array.isArray(row.genre_ids) ? row.genre_ids : [];
      const mappedGenre = mapTmdbGenreIds(genreIds);
      const isKorean =
        row.original_language === "ko" || (row.origin_country ?? []).includes("KR");
      const derived = deriveFactMetricsFromTmdb(
        genreIds,
        voteAvg,
        voteCnt,
        popVal,
        yearNum,
        isKorean
      );

      if (platforms.size === 0) {
        if (mediaType === "movie" && (isTheatrical || yearNum >= 2025)) {
          platforms.add("극장");
        } else {
          platforms.add("Netflix");
        }
      }
      const finalPlatforms = Array.from(platforms);
      const rawPoster = row.poster_path ? `https://image.tmdb.org/t/p/w500${row.poster_path}` : undefined;
      const posterUrl = rawPoster ? `/api/poster-proxy?url=${encodeURIComponent(rawPoster)}` : undefined;
      const tmdbUrl = `https://www.themoviedb.org/${mediaType}/${row.id}`;
      const metricText =
        voteCnt > 0 && voteAvg > 0
          ? `TMDB ★${voteAvg}/10 · 평가 ${voteCnt.toLocaleString()}명`
          : `TMDB 화제도 ${popVal} · ${dateStr || `${yearNum}년`}`;

      liveItems.push({
        id: `tmdb-${mediaType}-${row.id}`,
        title,
        originalTitle: origTitle,
        type: mediaType === "movie" ? "영화" : "OTT 시리즈",
        year: yearNum,
        platforms: finalPlatforms,
        genre: mappedGenre,
        runtimeLabel: mediaType === "movie" ? (dateStr ? `${dateStr.slice(0, 7)} 개봉` : "영화") : "OTT 시리즈",
        posterUrl,
        posterLicenseNote: posterUrl ? "TMDB 공식 포스터" : undefined,
        viewershipMetric: metricText,
        popularityIndex: derived.popularityIndex,
        ratingPercent: voteAvg > 0 ? Number((voteAvg * 10).toFixed(1)) : 75,
        rankDelta: 0,
        funScore: derived.funScore,
        axes: derived.axes,
        moods: derived.moods,
        situations: derived.situations,
        criticSummary:
          row.overview?.trim() ||
          `TMDB 공식 등록 ${mediaType === "movie" ? "영화" : "시리즈"} (${yearNum}) · 평점 ★${voteAvg}/10 (${voteCnt.toLocaleString()}명 참여).`,
        pros: [
          `TMDB 공식 평점 ★${voteAvg}/10 (실참여자 ${voteCnt.toLocaleString()}명) · 인기도 ${popVal}`,
          `한국 시청 가능: ${finalPlatforms.join(" · ")}${dateStr ? ` · 공개일 ${dateStr}` : ""}`,
        ],
        cons: [
          `TMDB 메타·장르 기반 6축 지표 (실관람 상세 리뷰는 웹 리뷰 검색으로 즉시 조회 가능)`,
        ],
        sampleReviews: [],
        groundingSources: [{ title: `TMDB 공식 DB (${title})`, uri: tmdbUrl }],
        sourceSummary:
          voteCnt > 0
            ? `TMDB ★${voteAvg}/10 · 평가 ${voteCnt.toLocaleString()}명`
            : `TMDB 공식 메타 · ${todayKst}`,
        verifiedAt: todayKst,
        tmdbMeta: {
          tmdbId: row.id!,
          mediaType,
          voteAverage: voteAvg,
          voteCount: voteCnt,
          popularity: popVal,
          releaseDate: dateStr || undefined,
          tmdbUrl,
        },
      });
    }

    const validEnriched = coreEnrichedList.filter((x): x is MediaItem => Boolean(x));
    if (validEnriched.length > 0) {
      ragEngine.upsertManyWorks(validEnriched, getAiClientSafe());
    }

    if (liveItems.length > 0) {
      ragEngine.upsertManyWorks(liveItems, getAiClientSafe());
    }

    // Sync official Netflix Tudum South Korea Top 10 (Movies & TV Shows)
    if (tudumEntries.length > 0) {
      const existingByKey = new Map<string, MediaItem>();
      for (const w of ragEngine.getAllWorks()) {
        existingByKey.set(normalizeWorkKey(w.title), w);
        if (w.originalTitle) existingByKey.set(normalizeWorkKey(w.originalTitle), w);
      }

      const top10Items = await mapWithConcurrency(tudumEntries, 5, async (entry): Promise<MediaItem | null> => {
        let matched: MediaItem | undefined;
        for (const q of entry.searchQueries) {
          matched = existingByKey.get(normalizeWorkKey(q));
          if (matched) break;
        }

        let tmdb: TmdbEnrichmentResult | null = null;
        for (const q of entry.searchQueries) {
          tmdb = await lookupTmdbMetadata(q, entry.rawTitle, entry.category);
          if (tmdb) break;
        }

        const resolvedTitle = matched?.title || tmdb?.title || entry.rawTitle;
        const resolvedGenreIds = tmdb?.genreIds ?? [];
        const derived = deriveFactMetricsFromTmdb(
          resolvedGenreIds,
          tmdb?.voteAverage ?? matched?.tmdbMeta?.voteAverage ?? 7.5,
          tmdb?.voteCount ?? matched?.tmdbMeta?.voteCount ?? 50,
          tmdb?.popularity ?? matched?.tmdbMeta?.popularity ?? 50,
          tmdb?.year ?? matched?.year ?? Number(todayKst.slice(0, 4)),
          true
        );

        const rankPop = Math.max(derived.popularityIndex, 99 - (entry.rank - 1));
        const rankMetric = `Netflix 한국 TOP 10 · ${entry.category === "영화" ? "영화" : "시리즈"} ${entry.rank}위 (${entry.weeksInTop10}주 연속)`;
        const nfMeta = {
          category: entry.category,
          rank: entry.rank,
          weeksInTop10: entry.weeksInTop10,
          sourceUrl: entry.sourceUrl,
          fetchedAt: todayKst,
        };

        if (matched) {
          const mergedPlatforms = Array.from(
            new Set<PlatformName>(["Netflix", ...matched.platforms, ...(tmdb?.krPlatforms ?? [])])
          );
          return {
            ...matched,
            platforms: mergedPlatforms,
            posterUrl: matched.posterUrl || tmdb?.posterUrl,
            posterLicenseNote: matched.posterLicenseNote || tmdb?.posterLicenseNote,
            popularityIndex: Math.max(matched.popularityIndex, rankPop),
            viewershipMetric: matched.kobisMeta ? matched.viewershipMetric : rankMetric,
            sourceSummary: `Netflix Tudum 공식 TOP 10 · ${entry.category} ${entry.rank}위`,
            verifiedAt: todayKst,
            tmdbMeta: matched.tmdbMeta ?? (tmdb ? {
              tmdbId: tmdb.tmdbId,
              mediaType: tmdb.mediaType,
              voteAverage: tmdb.voteAverage ?? 0,
              voteCount: tmdb.voteCount ?? 0,
              popularity: tmdb.popularity ?? 0,
              releaseDate: tmdb.releaseDate,
              tmdbUrl: tmdb.tmdbUrl,
            } : undefined),
            netflixTop10Meta: nfMeta,
          };
        }

        if (!tmdb) return null;

        const yearNum = tmdb.year ?? Number(todayKst.slice(0, 4));
        const platforms = Array.from(new Set<PlatformName>(["Netflix", ...tmdb.krPlatforms]));
        return {
          id: `tmdb-${tmdb.mediaType}-${tmdb.tmdbId}`,
          title: resolvedTitle,
          originalTitle: tmdb.originalTitle || entry.rawTitle,
          type: entry.category,
          year: yearNum,
          platforms,
          genre: mapTmdbGenreIds(resolvedGenreIds),
          runtimeLabel: entry.category === "영화" ? (tmdb.releaseDate ? `${tmdb.releaseDate.slice(0, 7)} 개봉` : "영화") : "OTT 시리즈",
          posterUrl: tmdb.posterUrl,
          posterLicenseNote: tmdb.posterLicenseNote,
          viewershipMetric: rankMetric,
          popularityIndex: rankPop,
          ratingPercent: tmdb.voteAverage && tmdb.voteAverage > 0 ? Number((tmdb.voteAverage * 10).toFixed(1)) : 80,
          rankDelta: 0,
          funScore: derived.funScore,
          axes: derived.axes,
          moods: derived.moods,
          situations: derived.situations,
          criticSummary:
            tmdb.overview ||
            `Netflix 한국 공식 TOP 10 (${entry.category} ${entry.rank}위 · ${entry.weeksInTop10}주 연속 진입).`,
          pros: [
            rankMetric,
            tmdb.voteAverage && tmdb.voteAverage > 0
              ? `TMDB 평점 ★${tmdb.voteAverage}/10 (참여 ${(tmdb.voteCount ?? 0).toLocaleString()}명)`
              : `Netflix 한국 공식 주간 차트 진입작`,
          ],
          cons: [
            "Netflix Tudum 한국 공식 TOP 10 및 TMDB 메타데이터 기반 지표 (세부 관람평은 웹 리뷰 검색으로 확인 가능)",
          ],
          sampleReviews: [],
          groundingSources: [
            { title: `Netflix Tudum 한국 TOP 10`, uri: entry.sourceUrl },
            { title: `TMDB (${resolvedTitle})`, uri: tmdb.tmdbUrl },
          ],
          sourceSummary: `Netflix Tudum 공식 TOP 10 · ${entry.category} ${entry.rank}위`,
          verifiedAt: todayKst,
          tmdbMeta: {
            tmdbId: tmdb.tmdbId,
            mediaType: tmdb.mediaType,
            voteAverage: tmdb.voteAverage ?? 0,
            voteCount: tmdb.voteCount ?? 0,
            popularity: tmdb.popularity ?? 0,
            releaseDate: tmdb.releaseDate,
            tmdbUrl: tmdb.tmdbUrl,
          },
          netflixTop10Meta: nfMeta,
        };
      });

      const validTop10 = top10Items.filter((x): x is MediaItem => Boolean(x));
      if (validTop10.length > 0) {
        const activeTop10Ids = new Set(validTop10.map((w) => w.id));
        const staleTop10 = ragEngine
          .getAllWorks()
          .filter((w) => w.netflixTop10Meta && !activeTop10Ids.has(w.id))
          .map((w) => ({
            ...w,
            netflixTop10Meta: undefined,
            sourceSummary: w.tmdbMeta ? `TMDB 공식 · 평점 ★${w.tmdbMeta.voteAverage}` : w.sourceSummary,
          }));
        if (staleTop10.length > 0) {
          ragEngine.upsertManyWorks(staleTop10, getAiClientSafe());
        }
        ragEngine.upsertManyWorks(validTop10, getAiClientSafe());
      }
    }

    const snapshot = {
      fetchedAt: Date.now(),
      syncedAt: new Date().toISOString(),
      kstDate: todayKst,
      liveItemsCount: liveItems.length,
    };
    tmdbCatalogCache = snapshot;
    return snapshot;
  };

  tmdbCatalogInFlight = runSync().finally(() => {
    tmdbCatalogInFlight = null;
  });

  const result = await tmdbCatalogInFlight;
  return { ...result, cached: false };
}

export async function createApp(): Promise<express.Express> {
  ragEngine.ensureInitialized();
  loadNsmcDatasetAndValidate();
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Unified Live Factual Catalog endpoint (KOBIS + TMDB + Curated RAG Corpus)
  app.get("/api/catalog/live", async (req, res) => {
    const force = req.query.force === "1" || req.query.force === "true";
    try {
      await Promise.allSettled([
        syncKobisDaily(force),
        syncTmdbLiveCatalog(force),
      ]);
    } catch {
      // Non-fatal: still return whatever works are in ragEngine
    }
    const allWorks = ragEngine
      .getAllWorks()
      .sort((a, b) => {
        if (a.kobisMeta && b.kobisMeta) return a.kobisMeta.rank - b.kobisMeta.rank;
        if (a.kobisMeta) return -1;
        if (b.kobisMeta) return 1;
        return b.popularityIndex - a.popularityIndex;
      });
    const stats = ragEngine.getCorpusStats();
    const nsmc = getNsmcProgressSummary();
    const ragStatsPayload = {
      ...stats,
      tmdbConfigured: Boolean(getTmdbAuth()),
      kobisConfigured: Boolean(process.env.KOBIS_API_KEY?.trim()),
      nsmcTotal: nsmc.validation.totalCount,
      nsmcTagged: nsmc.taggedCount,
      nsmcWithAxes: nsmc.withAxesCount,
      nsmcAxisCounts: nsmc.axisCounts,
    };
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.json({
      items: allWorks,
      totalWorks: stats.totalWorks,
      coreWorks: stats.coreWorks,
      kmdbWorks: stats.kmdbWorks,
      tmdbConfigured: ragStatsPayload.tmdbConfigured,
      kobisConfigured: ragStatsPayload.kobisConfigured,
      kobisTargetDate: kobisCache?.targetDate ?? null,
      kobisSyncedAt: kobisCache?.syncedAt ?? null,
      syncedAt: tmdbCatalogCache?.syncedAt ?? kobisCache?.syncedAt ?? new Date().toISOString(),
      kstDate: getKstDateString(),
      cached: Boolean(!force && tmdbCatalogCache),
      ragStats: ragStatsPayload,
    });
  });

  app.get("/api/netflix/top10", async (req, res) => {
    const force = req.query.force === "1" || req.query.force === "true";
    try {
      await syncTmdbLiveCatalog(force);
    } catch {
      // Non-fatal
    }
    const items = ragEngine
      .getAllWorks()
      .filter((w) => Boolean(w.netflixTop10Meta))
      .sort((a, b) => (a.netflixTop10Meta?.rank ?? 99) - (b.netflixTop10Meta?.rank ?? 99));
    res.json({
      fetchedAt: getKstDateString(),
      movies: items.filter((i) => i.netflixTop10Meta?.category === "영화"),
      series: items.filter((i) => i.netflixTop10Meta?.category === "OTT 시리즈"),
    });
  });

  // Real daily snapshot time-series endpoint (zero synthetic curves)
  app.get("/api/charts/snapshots", async (req, res) => {
    if (ragEngine.getCorpusStats().totalSnapshots === 0) {
      try {
        await syncKobisDaily(false);
      } catch {
        // Non-fatal on cold start
      }
    }
    const rawTitles = typeof req.query.titles === "string" ? req.query.titles : "";
    const rawIds = typeof req.query.ids === "string" ? req.query.ids : "";
    const filterList = [...rawTitles.split(","), ...rawIds.split(",")]
      .map((s) => s.trim())
      .filter(Boolean);
    const snapshots = ragEngine.getSnapshots(filterList.length > 0 ? filterList : undefined);
    const stats = ragEngine.getCorpusStats();
    res.json({
      snapshots,
      snapshotDays: stats.snapshotDays,
      stats: { ...stats, tmdbConfigured: Boolean(getTmdbAuth()) },
    });
  });

  app.get("/api/rag/stats", async (_req, res) => {
    if (!kobisCache || !tmdbCatalogCache) {
      try {
        await Promise.allSettled([
          !kobisCache ? syncKobisDaily(false) : Promise.resolve(),
          !tmdbCatalogCache ? syncTmdbLiveCatalog(false) : Promise.resolve(),
        ]);
      } catch {
        // Non-fatal on cold start
      }
    }
    const nsmc = getNsmcProgressSummary();
    res.json({
      ...ragEngine.getCorpusStats(),
      tmdbConfigured: Boolean(getTmdbAuth()),
      kobisConfigured: Boolean(process.env.KOBIS_API_KEY?.trim()),
      nsmcTotal: nsmc.validation.totalCount,
      nsmcTagged: nsmc.taggedCount,
      nsmcWithAxes: nsmc.withAxesCount,
      nsmcAxisCounts: nsmc.axisCounts,
    });
  });

  // NSMC 4,000-review dataset validation & 6-axis Gemini tagging endpoints
  app.get("/api/nsmc/stats", (_req, res) => {
    res.json(getNsmcProgressSummary());
  });

  app.post("/api/nsmc/tag-batch", async (req, res) => {
    try {
      const rawBatchSize = Number(req.body?.batchSize ?? 25);
      const rawMaxBatches = Number(req.body?.maxBatches ?? 1);
      const batchSize = Number.isFinite(rawBatchSize)
        ? Math.min(30, Math.max(10, Math.round(rawBatchSize)))
        : 25;
      const maxBatches = Number.isFinite(rawMaxBatches)
        ? Math.min(10, Math.max(1, Math.round(rawMaxBatches)))
        : 1;

      const result = await tagNsmcBatches({ batchSize, maxBatches });
      res.json(result);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get("/api/nsmc/download", (_req, res) => {
    const records = getExportableNsmcTaggedRecords();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="nsmc_tagged_6axes.json"'
    );
    res.send(JSON.stringify(records, null, 2));
  });

  app.get("/api/tmdb/search", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) {
      res.status(400).json({ error: "검색할 작품 제목을 입력해 주세요." });
      return;
    }
    if (!getTmdbAuth()) {
      res.status(503).json({ error: "TMDB_API_KEY가 아직 설정되지 않았습니다." });
      return;
    }
    const tmdb = await lookupTmdbMetadata(q);
    res.json({
      configured: true,
      result: tmdb,
    });
  });

  app.get("/api/kmdb/search", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const rawLimit = Number(req.query.limit) || 12;
    const safeLimit = Math.min(40, Math.max(1, Math.round(rawLimit)));
    const matches = ragEngine.searchKmdbArchive(q, safeLimit);
    res.json({
      query: q,
      totalKmdbWorks: ragEngine.getCorpusStats().kmdbWorks,
      items: matches.map((m) => ragEngine.kmdbWorkToMediaItem(m.work)),
    });
  });

  const extractDriveBearerToken = (req: express.Request): string | null => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) return null;
    const token = header.slice("Bearer ".length).trim();
    if (!token || token.length > 4096 || /\s/.test(token)) return null;
    return token;
  };

  // List KMDb JSON files inside the user's Google Drive CineMetric / `CineMetric folder
  app.get("/api/drive/kmdb-files", async (req, res) => {
    const token = extractDriveBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google Drive 접근 권한 토큰이 필요합니다. 먼저 Google Drive를 연결해 주세요." });
      return;
    }

    try {
      const folderQuery = encodeURIComponent(
        "mimeType = 'application/vnd.google-apps.folder' and trashed = false and name contains 'CineMetric'"
      );
      const folderRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${folderQuery}&fields=files(id,name,modifiedTime)&pageSize=20`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (folderRes.status === 401 || folderRes.status === 403) {
        res.status(folderRes.status).json({
          error: "Google Drive 접근 권한이 만료되었거나 허용되지 않았습니다. Google Drive를 다시 연결해 주세요.",
        });
        return;
      }
      if (!folderRes.ok) {
        const errTxt = await folderRes.text();
        res.status(502).json({ error: `Google Drive 폴더 조회 실패 (${folderRes.status}): ${errTxt.slice(0, 140)}` });
        return;
      }

      const folderJson = (await folderRes.json()) as {
        files?: Array<{ id?: string; name?: string; modifiedTime?: string }>;
      };
      const folders = (folderJson.files ?? []).filter(
        (f): f is { id: string; name: string; modifiedTime?: string } =>
          typeof f.id === "string" && typeof f.name === "string"
      );

      // Prioritize exact `CineMetric` or `` `CineMetric `` folders
      folders.sort((a, b) => {
        const aExact = a.name === "CineMetric" || a.name === "`CineMetric" ? 0 : 1;
        const bExact = b.name === "CineMetric" || b.name === "`CineMetric" ? 0 : 1;
        return aExact - bExact;
      });

      const discoveredFiles: Array<{
        id: string;
        name: string;
        size: number;
        modifiedTime?: string;
        mimeType?: string;
        folderName: string;
      }> = [];
      const seenFileIds = new Set<string>();

      for (const folder of folders.slice(0, 5)) {
        if (!/^[a-zA-Z0-9_-]{8,128}$/.test(folder.id)) continue;
        const filesQuery = encodeURIComponent(
          `'${folder.id}' in parents and trashed = false`
        );
        const listRes = await fetch(
          `https://www.googleapis.com/drive/v3/files?q=${filesQuery}&fields=files(id,name,size,modifiedTime,mimeType)&pageSize=50&orderBy=modifiedTime desc`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (!listRes.ok) continue;
        const listJson = (await listRes.json()) as {
          files?: Array<{ id?: string; name?: string; size?: string; modifiedTime?: string; mimeType?: string }>;
        };
        for (const f of listJson.files ?? []) {
          if (!f.id || !f.name || seenFileIds.has(f.id)) continue;
          const isJson =
            f.name.toLowerCase().endsWith(".json") ||
            (f.mimeType ?? "").toLowerCase().includes("json");
          if (!isJson) continue;
          seenFileIds.add(f.id);
          discoveredFiles.push({
            id: f.id,
            name: f.name,
            size: Number(f.size) || 0,
            modifiedTime: f.modifiedTime,
            mimeType: f.mimeType,
            folderName: folder.name,
          });
        }
      }

      // Fallback: search KMDb JSON files across Drive if folder wasn't found directly
      if (discoveredFiles.length === 0) {
        const fallbackQuery = encodeURIComponent(
          "trashed = false and name contains 'kmdb' and name contains '.json'"
        );
        const fbRes = await fetch(
          `https://www.googleapis.com/drive/v3/files?q=${fallbackQuery}&fields=files(id,name,size,modifiedTime,mimeType)&pageSize=20`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (fbRes.ok) {
          const fbJson = (await fbRes.json()) as {
            files?: Array<{ id?: string; name?: string; size?: string; modifiedTime?: string; mimeType?: string }>;
          };
          for (const f of fbJson.files ?? []) {
            if (!f.id || !f.name || seenFileIds.has(f.id)) continue;
            seenFileIds.add(f.id);
            discoveredFiles.push({
              id: f.id,
              name: f.name,
              size: Number(f.size) || 0,
              modifiedTime: f.modifiedTime,
              mimeType: f.mimeType,
              folderName: "내 드라이브 검색",
            });
          }
        }
      }

      res.json({
        folders: folders.map((f) => ({ id: f.id, name: f.name })),
        files: discoveredFiles,
        ragStats: ragEngine.getCorpusStats(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: `Google Drive 파일 목록 조회 중 오류가 발생했습니다: ${msg}` });
    }
  });

  // Stream a KMDb JSON file directly from Google Drive API (alt=media) and index into RAG DB
  app.post("/api/drive/kmdb-sync", async (req, res) => {
    const token = extractDriveBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google Drive 접근 권한 토큰이 필요합니다. 먼저 Google Drive를 연결해 주세요." });
      return;
    }

    const fileId = typeof req.body?.fileId === "string" ? req.body.fileId.trim() : "";
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(fileId)) {
      res.status(400).json({ error: "유효한 Google Drive 파일 ID가 필요합니다." });
      return;
    }

    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,size,mimeType,trashed`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (metaRes.status === 401 || metaRes.status === 403) {
        res.status(metaRes.status).json({
          error: "Google Drive 인증이 만료되었거나 읽기 권한이 없습니다. 다시 연결해 주세요.",
        });
        return;
      }
      if (!metaRes.ok) {
        res.status(404).json({ error: `Google Drive 파일을 찾을 수 없습니다 (${metaRes.status}).` });
        return;
      }

      const meta = (await metaRes.json()) as {
        id?: string;
        name?: string;
        size?: string;
        mimeType?: string;
        trashed?: boolean;
      };
      if (meta.trashed) {
        res.status(400).json({ error: "휴지통에 있는 파일은 색인할 수 없습니다." });
        return;
      }

      const fileName = meta.name || `${fileId}.json`;
      const isJsonFile =
        fileName.toLowerCase().endsWith(".json") ||
        (meta.mimeType ?? "").toLowerCase().includes("json");
      if (!isJsonFile) {
        res.status(400).json({ error: "JSON 형식의 KMDb 데이터 파일만 스트리밍 색인할 수 있습니다." });
        return;
      }

      const fileSize = Number(meta.size) || 0;
      if (fileSize > 250 * 1024 * 1024) {
        res.status(413).json({ error: "파일 크기가 250MB를 초과하여 스트리밍 제한에 걸렸습니다." });
        return;
      }

      const mediaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!mediaRes.ok || !mediaRes.body) {
        res.status(502).json({ error: `Google Drive 파일 스트림 다운로드 실패 (${mediaRes.status}).` });
        return;
      }

      const nodeStream = Readable.fromWeb(mediaRes.body as unknown as NodeWebReadableStream<Uint8Array>);
      const parsed = await streamParseKmdbJson(nodeStream, {
        sourceFile: fileName,
      });

      const ingestStats = ragEngine.ingestKmdbWorks(parsed.works, {
        sourceFile: fileName,
        headerMap: parsed.stats.headerMap,
        totalRows: parsed.stats.totalRows,
      });

      res.json({
        ok: true,
        file: {
          id: fileId,
          name: fileName,
          size: fileSize,
        },
        parseStats: {
          totalRows: parsed.stats.totalRows,
          validRows: parsed.stats.validRows,
          skippedRows: parsed.stats.skippedRows,
          uniqueWorks: parsed.stats.uniqueWorks,
          headerMap: parsed.stats.headerMap,
          mappedColumns: parsed.stats.mappedColumns,
        },
        ingestStats,
        ragStats: ragEngine.getCorpusStats(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `KMDb JSON 스트리밍 색인 중 오류가 발생했습니다: ${msg}` });
    }
  });

  // Hero scenes ordered by live KOBIS daily box office rankings (with auto official YouTube trailers)
  app.get("/api/hero/scenes", async (_req, res) => {
    try {
      let state = getHeroScenesState();
      if (state.scenes.length === 0) {
        const synced = await syncKobisDaily(false);
        const built = buildHeroScenesFromKobis(synced.items as MediaItem[], synced.targetDate);
        if (built.length > 0) {
          const withTrailers = await enrichHeroScenesWithTrailers(
            built,
            synced.items as MediaItem[],
            getHeroTrailerDeps()
          );
          state = saveHeroScenes(withTrailers, synced.targetDate, synced.syncedAt, "kobis_live");
        }
      } else if (state.scenes.some((s) => !s.youtubeId)) {
        const sourceItems = (kobisCache?.items as MediaItem[]) ?? [];
        const withTrailers = await enrichHeroScenesWithTrailers(
          state.scenes,
          sourceItems,
          getHeroTrailerDeps()
        );
        const anyAdded = withTrailers.some((s, i) => s.youtubeId && !state.scenes[i]?.youtubeId);
        if (anyAdded && state.targetDate && state.syncedAt) {
          state = saveHeroScenes(withTrailers, state.targetDate, state.syncedAt, state.source === "kobis_cron" ? "kobis_cron" : "kobis_live");
        }
      }
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.json(state);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.status(503).json({
        scenes: [],
        targetDate: null,
        syncedAt: null,
        source: "empty",
        error: msg,
      });
    }
  });

  // Automated Cron Endpoint: sync KOBIS box office, reorder Hero TOP 5, and resolve official trailers
  const handleHeroCronSync = async (req: express.Request, res: express.Response) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = req.header("authorization");
    if (cronSecret) {
      if (!timingSafeBearerCheck(authHeader, cronSecret)) {
        res.status(401).json({ ok: false, error: "Unauthorized cron request" });
        return;
      }
    } else if (process.env.VERCEL) {
      const isVercelCron = req.header("x-vercel-cron") === "1";
      if (!isVercelCron) {
        res.status(401).json({
          ok: false,
          error: "CRON_SECRET is required for non-Vercel cron triggers in production",
        });
        return;
      }
    } else {
      const ip = req.ip || req.socket.remoteAddress || "";
      const isLoopback =
        ip === "127.0.0.1" ||
        ip === "::1" ||
        ip === "::ffff:127.0.0.1" ||
        ip.includes("127.0.0.1");
      if (!isLoopback) {
        res.status(401).json({
          ok: false,
          error: "Set CRON_SECRET to invoke /api/cron/hero-sync from non-loopback hosts",
        });
        return;
      }
    }

    try {
      const synced = await syncKobisDaily(true);
      const built = buildHeroScenesFromKobis(synced.items as MediaItem[], synced.targetDate);
      const withTrailers = await enrichHeroScenesWithTrailers(
        built,
        synced.items as MediaItem[],
        getHeroTrailerDeps()
      );
      const saved = saveHeroScenes(withTrailers, synced.targetDate, synced.syncedAt, "kobis_cron");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.json({
        ok: true,
        targetDate: saved.targetDate,
        syncedAt: saved.syncedAt,
        count: saved.scenes.length,
        trailersLinked: saved.scenes.filter((s) => Boolean(s.youtubeId)).length,
        topTitles: saved.scenes.map((s) => `${s.rank}위 ${s.workTitle}`),
        scenes: saved.scenes,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ ok: false, error: `히어로 박스오피스 동기화 실패: ${msg}` });
    }
  };
  app.get("/api/cron/hero-sync", handleHeroCronSync);
  app.post("/api/cron/hero-sync", handleHeroCronSync);

  // Live KOBIS Daily Box Office TOP 10 endpoint (auto-synced daily + supports ?force=1)
  app.get("/api/kobis/daily", async (req, res) => {
    try {
      const force = req.query.force === "1" || req.query.force === "true";
      const synced = await syncKobisDaily(force);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.json({
        targetDate: synced.targetDate,
        kstDate: synced.kstDate,
        syncedAt: synced.syncedAt,
        autoSync: "daily",
        items: synced.items,
        cached: synced.cached,
      });
    } catch (err) {
      if (kobisCache) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.json({
          targetDate: kobisCache.targetDate,
          kstDate: kobisCache.kstDate,
          syncedAt: kobisCache.syncedAt,
          autoSync: "daily",
          items: kobisCache.items,
          cached: true,
        });
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: `KOBIS 박스오피스 데이터를 불러오지 못했습니다: ${msg}` });
    }
  });

  // Licensed Poster Proxy (allowlisted hosts only, cached in memory, with optional allowlisted fallback)
  app.get("/api/poster-proxy", async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
    const fallbackRawUrl = typeof req.query.fallback === "string" ? req.query.fallback : "";
    if (!rawUrl) {
      res.status(400).send("Missing url");
      return;
    }

    const validateAllowedUrl = (candidate: string): URL | null => {
      try {
        const u = new URL(candidate);
        if (u.protocol === "https:" && ALLOWED_POSTER_HOSTS.has(u.hostname)) return u;
      } catch {
        return null;
      }
      return null;
    };

    const primaryParsed = validateAllowedUrl(rawUrl);
    if (!primaryParsed) {
      res.status(403).send("Disallowed poster host");
      return;
    }
    const fallbackParsed = fallbackRawUrl ? validateAllowedUrl(fallbackRawUrl) : null;
    const urlsToTry = fallbackParsed ? [primaryParsed.toString(), fallbackParsed.toString()] : [primaryParsed.toString()];

    for (const targetUrl of urlsToTry) {
      const cached = posterCache.get(targetUrl);
      if (cached) {
        res.setHeader("Content-Type", cached.contentType);
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.send(cached.buffer);
        return;
      }
    }

    for (const targetUrl of urlsToTry) {
      try {
        const upstream = await fetch(targetUrl, {
          headers: { "User-Agent": "CineMetricApp/1.0" },
        });
        if (!upstream.ok) continue;
        const contentType = upstream.headers.get("content-type") || "image/jpeg";
        if (!contentType.startsWith("image/")) continue;
        const arrayBuf = await upstream.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        if (posterCache.size < 120) {
          posterCache.set(targetUrl, { contentType, buffer });
        }
        res.setHeader("Content-Type", contentType);
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.send(buffer);
        return;
      } catch {
        // Try next candidate
      }
    }

    res.status(502).send("Poster fetch failed");
  });

  // Health endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // 1. AI Curator Recommendation Agent (Parallel Track A: Hybrid DB RAG + Track B: Live Google Search Cross-Verification)
  app.post("/api/agent/recommend", async (req, res) => {
    const {
      mood = "상관없음",
      genre = "전체",
      situation = "상관없음",
      platform = "전체",
      message = "",
      history = [],
      userProfile = null,
      alreadyRecommended = [],
    } = req.body ?? {};

    const excludedTitles = Array.isArray(alreadyRecommended)
      ? alreadyRecommended.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      : [];

    const todayKst = getKstDateString();

    let ai: GoogleGenAI;
    try {
      ai = getAiClient();
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    // Track A: Hybrid Vector + Korean Lexical/Structured RAG Search
    const trackAPromise = ragEngine.retrieveHybridContext({
      ai,
      query: message || `${mood} ${genre} ${situation} ${platform}`,
      mood,
      genre,
      situation,
      platform,
      excludedTitles,
      limit: 18,
    });

    // Track B: Parallel Live Google Search Grounding for latest OTT rankings, 2026 box office & web facts
    const webResearchPrompt = `당신은 국내 영화·OTT 실시간 팩트 체크 리서처입니다.
다음 조건과 요청에 부합하는 2006~2026년 한국 개봉 영화 및 국내 OTT(넷플릭스, 티빙, 쿠팡플레이, 웨이브, 디즈니+, 극장) 화제작과 최신 시청률/박스오피스 순위·시청 가능 플랫폼을 Google 검색으로 확인해 한국어 요약 메모(최대 12편)로 정리해 주세요.
- 사용자 요청: ${message || "기분·장르·상황 맞춤 추천"}
- 기분: ${mood}, 장르: ${genre}, 상황: ${situation}, 플랫폼: ${platform}
- 제외 작품: ${excludedTitles.slice(0, 12).join(", ") || "없음"}
각 작품마다 [작품명 | 연도 | 현재 시청 가능 플랫폼 | 실제 흥행/시청률 수치 | 실관람 평가 1줄] 형식으로 사실만 간결히 정리하세요.`;

    const trackBPromise = generateContentWithRetry(ai, {
      model: MODEL_NAME,
      contents: webResearchPrompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const [trackAResult, trackBResult] = await Promise.allSettled([trackAPromise, trackBPromise]);

    const ragCandidates: RagCandidateWork[] =
      trackAResult.status === "fulfilled" ? trackAResult.value : [];
    const groundingSources =
      trackBResult.status === "fulfilled" ? extractGroundingSources(trackBResult.value) : [];
    const webFindingsText =
      trackBResult.status === "fulfilled" ? (trackBResult.value.text ?? "").slice(0, 3200) : "";

    const historyText = Array.isArray(history)
      ? history
          .slice(-6)
          .map((h: { role?: string; text?: string }) => `${h.role === "user" ? "사용자" : "AI 큐레이터"}: ${h.text ?? ""}`)
          .join("\n")
      : "";

    const ragContextPayload = ragCandidates.map((c) => ({
      title: c.work.title,
      type: c.work.type,
      year: c.work.year,
      platforms: c.work.platforms,
      genre: c.work.genre,
      viewershipMetric: c.work.viewershipMetric,
      funScore: c.work.funScore,
      matchHintScore: Math.round(c.score * 100),
      sourceSummary: c.sourceSummary,
      factChunks: c.matchedChunks.map((ch) => `[${ch.sourceName} | ${ch.capturedAt}] ${ch.content}`),
    }));

    const synthesisPrompt = `당신은 최근 20년간(2006년~2026년)의 국내 영화 박스오피스(KOBIS) 아카이브와 최신 국내 OTT 시청률·화제성 데이터를 교차 검증하는 AI 큐레이터 세린입니다.
아래 [Track A: 내부 하이브리드 RAG 사실 DB 검색 결과]와 [Track B: 실시간 Google 웹 검색 교차검증 결과]를 함께 비교·검증하여, 사용자 요청에 가장 잘 어울리는 **서로 다른 TOP 10 (정확히 10편)**을 선정하세요.

[교차 검증 및 사실 기반 원칙]
1. 내부 DB의 수치(누적 관객수, KOBIS 순위, 평점 등)와 실시간 웹 검색의 최신 OTT 스트리밍 가능 플랫폼·신규 화제작 정보를 교차 검증하세요.
2. 반드시 **서로 다른 10편(recommendations 길이 10)**을 matchPercent 내림차순으로 반환하세요.
3. 사용자 자연어 요청의 핵심 의도(장르·소재·분위기·연도)를 최우선 반영하세요.
4. 제외 목록(${excludedTitles.join(", ") || "없음"})과 사용자 이미 본 작품은 중복 추천하지 마세요.
5. DB에 없는 최신 화제작이라도 Track B 웹 검색에서 실제 확인된 작품은 포함할 수 있습니다. 단, 존재하지 않는 작품을 지어내지 마세요.

[현재 선택 조건]
- 사용자 자연어 요청: ${message || "현재 선택한 기분·장르·상황에 딱 맞는 20년 영화 DB & OTT TOP 10 추천해줘"}
- 기분(Mood): ${mood} | 장르(Genre): ${genre} | 상황(Situation): ${situation} | 플랫폼(Platform): ${platform}

[사용자 시청 성향 요약]
${userProfile ? JSON.stringify(userProfile, null, 2) : "아직 시청 기록이 적음 (대중성과 재미 균형 위주로 추천)"}

[Track A: 내부 하이브리드 RAG 사실 DB (상위 ${ragContextPayload.length}편)]
${JSON.stringify(ragContextPayload, null, 2)}

[Track B: 실시간 Google 웹 검색 교차검증 요약]
${webFindingsText || "실시간 웹 검색 결과 없음 (Track A DB 사실 근거 우선 적용)"}

[최근 대화]
${historyText || "첫 대화"}`;

    try {
      const structured = await generateContentWithRetry(ai, {
        model: MODEL_NAME,
        contents: synthesisPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              curationStrategy: { type: Type.STRING },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    type: { type: Type.STRING },
                    platform: { type: Type.STRING },
                    genre: { type: Type.STRING },
                    year: { type: Type.INTEGER },
                    viewershipMetric: { type: Type.STRING },
                    funScore: { type: Type.NUMBER },
                    matchPercent: { type: Type.NUMBER },
                    matchReason: { type: Type.STRING },
                    highlightPoint: { type: Type.STRING },
                    moodTag: { type: Type.STRING },
                    situationTag: { type: Type.STRING },
                  },
                  required: [
                    "title",
                    "type",
                    "platform",
                    "genre",
                    "year",
                    "viewershipMetric",
                    "funScore",
                    "matchPercent",
                    "matchReason",
                    "highlightPoint",
                  ],
                },
              },
            },
            required: ["reply", "curationStrategy", "recommendations"],
          },
        },
      });

      const parsed = JSON.parse(extractJsonText(structured.text ?? "{}")) as {
        reply?: string;
        curationStrategy?: string;
        recommendations?: Array<Record<string, unknown>>;
      };

      const rawRecs = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
      const candidateByKey = new Map<string, RagCandidateWork>();
      for (const c of ragCandidates) {
        candidateByKey.set(normalizeWorkKey(c.work.title), c);
      }
      const allWorksByKey = new Map<string, MediaItem>();
      for (const w of ragEngine.getAllWorks()) {
        allWorksByKey.set(normalizeWorkKey(w.title), w);
      }

      const webRefs: RagEvidenceRef[] = groundingSources.slice(0, 3).map((src) => ({
        sourceName: src.title,
        sourceUrl: src.uri,
        chunkType: "web_grounding",
        snippet: `실시간 웹 검색 교차검증 출처 (${src.title})`,
        capturedAt: todayKst,
      }));

      let dbMatchedCount = 0;
      const topRecs = rawRecs.slice(0, 10);

      // Cross-verify up to 6 recommendations missing TMDB metadata/poster in parallel
      const tmdbCrossChecks = getTmdbAuth()
        ? await mapWithConcurrency(topRecs.slice(0, 6), 4, async (rec) => {
            const title = typeof rec.title === "string" ? rec.title : "";
            if (!title) return null;
            const key = normalizeWorkKey(title);
            const matchedWork = candidateByKey.get(key)?.work ?? allWorksByKey.get(key);
            if (matchedWork?.posterUrl && matchedWork?.tmdbMeta) return null;
            const typeHint = rec.type === "영화" ? "영화" : "OTT 시리즈";
            return lookupTmdbMetadata(title, undefined, typeHint);
          })
        : [];

      const enrichedRecs = topRecs.map((rec, idx) => {
        const title = typeof rec.title === "string" ? rec.title : "작품";
        const key = normalizeWorkKey(title);
        const matchedCandidate = candidateByKey.get(key);
        const matchedWork = matchedCandidate?.work ?? allWorksByKey.get(key);
        const tmdbExtra = idx < tmdbCrossChecks.length ? tmdbCrossChecks[idx] : null;

        if (matchedWork) dbMatchedCount += 1;

        const hasWeb = groundingSources.length > 0;
        const hasTmdb = Boolean(matchedWork?.tmdbMeta || tmdbExtra);
        const crossCheckStatus: "DB+웹 교차검증" | "DB 사실 기반" | "실시간 웹 검색" =
          (matchedWork || hasTmdb) && hasWeb
            ? "DB+웹 교차검증"
            : matchedWork || hasTmdb
            ? "DB 사실 기반"
            : "실시간 웹 검색";

        const dbRefs: RagEvidenceRef[] = matchedCandidate
          ? matchedCandidate.matchedChunks.slice(0, 3).map((c) => ({
              sourceName: c.sourceName,
              ...(c.sourceUrl ? { sourceUrl: c.sourceUrl } : {}),
              chunkType: c.chunkType,
              snippet: c.content.slice(0, 220),
              capturedAt: c.capturedAt,
            }))
          : matchedWork?.evidenceRefs?.slice(0, 3) ?? [];

        const tmdbRef: RagEvidenceRef[] = tmdbExtra
          ? [
              {
                sourceName: "TMDB (The Movie Database)",
                chunkType: "tmdb_meta",
                snippet: [
                  `${tmdbExtra.title}${tmdbExtra.year ? ` (${tmdbExtra.year})` : ""}`,
                  tmdbExtra.voteAverage ? `평점 ★${tmdbExtra.voteAverage}/10` : "",
                  tmdbExtra.krPlatforms.length > 0 ? `한국 OTT: ${tmdbExtra.krPlatforms.join(", ")}` : "",
                ]
                  .filter(Boolean)
                  .join(" · "),
                capturedAt: todayKst,
                sourceUrl: tmdbExtra.tmdbUrl,
              },
            ]
          : [];

        const combinedRefs = [...dbRefs, ...tmdbRef, ...webRefs].slice(0, 5);
        const sourceSummary = matchedWork
          ? hasWeb
            ? `${matchedWork.kobisMeta ? "KOBIS" : matchedWork.tmdbMeta ? "TMDB" : "사실 DB"} · 웹 검증 ${groundingSources.length}건`
            : matchedCandidate?.sourceSummary ?? matchedWork.sourceSummary ?? `사실 DB · ${matchedWork.year}`
          : tmdbExtra
          ? `TMDB ★${tmdbExtra.voteAverage ?? "-"}${hasWeb ? ` · 웹 검증 ${groundingSources.length}건` : ""}`
          : hasWeb
          ? `실시간 웹 검색 ${groundingSources.length}건 · ${todayKst}`
          : `웹 검색 기반 · ${todayKst}`;

        return {
          ...rec,
          posterUrl: matchedWork?.posterUrl || tmdbExtra?.posterUrl,
          posterLicenseNote: matchedWork?.posterLicenseNote || tmdbExtra?.posterLicenseNote,
          tmdbUrl: matchedWork?.tmdbMeta?.tmdbUrl || tmdbExtra?.tmdbUrl,
          platforms:
            matchedWork?.platforms ??
            (tmdbExtra?.krPlatforms && tmdbExtra.krPlatforms.length > 0 ? tmdbExtra.krPlatforms : undefined),
          crossCheckStatus,
          sourceSummary,
          evidenceRefs: combinedRefs,
          verifiedAt: todayKst,
        };
      });

      const stats = ragEngine.getCorpusStats();
      const crossCheckSummary = `DB 검색 ${dbMatchedCount}편 · 웹 검색 출처 ${groundingSources.length}건 교차검증 완료`;

      res.json({
        reply: parsed.reply ?? "조건과 DB·실시간 웹 검색을 교차 검증해 TOP 10을 골라봤어요!",
        curationStrategy: parsed.curationStrategy ?? "DB + 실시간 웹 검색 교차검증 큐레이션",
        recommendations: enrichedRecs,
        groundingSources,
        crossCheckSummary,
        ragStats: {
          dbMatchedCount,
          webSourceCount: groundingSources.length,
          corpusWorks: stats.totalWorks,
          snapshotDays: stats.snapshotDays,
        },
      });
    } catch (err) {
      // If synthesis failed due to transient overload/quota, still serve grounded Track A RAG matches rather than empty failure
      if (isTransientGeminiError(err) && ragCandidates.length > 0) {
        const stats = ragEngine.getCorpusStats();
        const fallbackRecs = ragCandidates.slice(0, 10).map((c, idx) => ({
          title: c.work.title,
          type: c.work.type,
          platform: c.work.platforms[0] ?? "극장",
          genre: c.work.genre,
          year: c.work.year,
          viewershipMetric: c.work.viewershipMetric,
          funScore: c.work.funScore,
          matchPercent: Math.max(78, Math.min(98, Math.round(97 - idx * 1.8))),
          matchReason: c.work.pros[0]?.slice(0, 28) || "사실 DB 매칭 추천작",
          highlightPoint: c.work.criticSummary.slice(0, 24),
          moodTag: c.work.moods[0] ?? "몰입",
          situationTag: c.work.situations[0] ?? "정주행",
          crossCheckStatus: "DB 사실 기반" as const,
          sourceSummary: c.sourceSummary,
          verifiedAt: todayKst,
          evidenceRefs: c.matchedChunks.slice(0, 4).map((ch) => ({
            sourceName: ch.sourceName,
            ...(ch.sourceUrl ? { sourceUrl: ch.sourceUrl } : {}),
            chunkType: ch.chunkType,
            snippet: ch.content.slice(0, 220),
            capturedAt: ch.capturedAt,
          })),
        }));

        res.json({
          reply: "실시간 모델 응답이 지연되어 내부 사실 DB(RAG) 매칭 TOP 10을 바로 띄워드릴게요!",
          curationStrategy: "하이브리드 벡터+키워드 DB 사실 기반 큐레이션",
          recommendations: fallbackRecs,
          groundingSources,
          crossCheckSummary: `DB 검색 ${fallbackRecs.length}편 매칭 (실시간 웹 지연으로 DB 사실 우선 반환)`,
          ragStats: {
            dbMatchedCount: fallbackRecs.length,
            webSourceCount: groundingSources.length,
            corpusWorks: stats.totalWorks,
            snapshotDays: stats.snapshotDays,
          },
        });
        return;
      }

      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Live Review Search & Cross-Verified Ingestion into RAG Corpus
  app.post("/api/reviews/search", async (req, res) => {
    try {
      const { query } = req.body ?? {};
      if (!query || typeof query !== "string" || !query.trim()) {
        res.status(400).json({ error: "검색할 영화 또는 OTT 콘텐츠 제목을 입력해 주세요." });
        return;
      }

      const trimmedQuery = query.trim();
      const todayKst = getKstDateString();
      const ai = getAiClient();

      // Track A: Look up any existing fact record in RAG DB (core corpus + KMDb archive)
      const normalizedQ = normalizeWorkKey(trimmedQuery);
      const existingWork =
        ragEngine
          .getAllWorks()
          .find((w) => normalizeWorkKey(w.title) === normalizedQ || normalizeWorkKey(w.originalTitle) === normalizedQ) ??
        (() => {
          const kmdbHit = ragEngine.searchKmdbArchive(trimmedQuery, 1)[0];
          if (kmdbHit && normalizeWorkKey(kmdbHit.work.title) === normalizedQ) {
            return ragEngine.kmdbWorkToMediaItem(kmdbHit.work);
          }
          return undefined;
        })();

      const dbHint = existingWork
        ? `\n[참고: 내부 DB 기존 사실 데이터]\n- 제목: ${existingWork.title} (${existingWork.year})\n- 플랫폼: ${existingWork.platforms.join(", ")}\n- 기존 성적: ${existingWork.viewershipMetric}\n- 요약: ${existingWork.criticSummary}`
        : "";

      const prompt = `당신은 국내 영화 및 OTT 콘텐츠 리뷰·평점·시청률 데이터 분석가입니다.
Google 검색을 사용해 "${trimmedQuery}" 작품의 실제 국내 시청률/박스오피스 성적, OTT 플랫폼 정보, 왓챠피디아·키노라이츠·네이버·커뮤니티 실관람 리뷰 반응과 호불호 포인트를 조사하세요.${dbHint}
그리고 재미 순위 비교 그래프에 바로 시각화할 수 있도록 0~100점 척도의 정량 지표와 리뷰 요약을 산출하세요.

반드시 아래 순수 JSON 형식으로만 응답하세요:
{
  "title": "정식 한글 제목",
  "originalTitle": "영문 또는 원제",
  "type": "영화" 또는 "OTT 시리즈",
  "year": 2024,
  "platforms": ["Netflix", "TVING" 등],
  "genre": "대표 장르",
  "viewershipMetric": "실제 시청률, 누적 관객수 또는 OTT 순위 성과 요약",
  "popularityIndex": 86,
  "ratingPercent": 15.4,
  "funScore": 89,
  "axes": {
    "immersion": 91,
    "tension": 84,
    "humor": 42,
    "emotion": 76,
    "rewatch": 82,
    "pacing": 88
  },
  "moods": ["몰입형 추리", "긴장감 넘치는"],
  "situations": ["주말 정주행", "혼자 야식 먹으며"],
  "criticSummary": "실제 관람평과 평점 지표를 종합한 2~3문장 핵심 요약",
  "pros": ["장점 포인트 1", "장점 포인트 2", "장점 포인트 3"],
  "cons": ["아쉬운 점 또는 호불호 포인트 1", "아쉬운 점 2"],
  "sampleReviews": [
    { "source": "실관람/커뮤니티 반응 요약", "sentiment": "호평" 또는 "아쉬움", "quote": "핵심 리뷰 한줄평" },
    { "source": "평론/OTT 리뷰 요약", "sentiment": "호평", "quote": "핵심 리뷰 한줄평" }
  ]
}`;

      const response = await generateContentWithRetry(ai, {
        model: MODEL_NAME,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const groundingSources = extractGroundingSources(response);
      const rawText = response.text ?? "";
      let parsed: Record<string, unknown> | null = null;

      try {
        parsed = JSON.parse(extractJsonText(rawText));
      } catch {
        const structured = await generateContentWithRetry(ai, {
          model: MODEL_NAME,
          contents: `다음 영화/OTT 리뷰 분석 데이터를 지정된 JSON 스키마로 변환하세요:\n\n${rawText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                originalTitle: { type: Type.STRING },
                type: { type: Type.STRING },
                year: { type: Type.INTEGER },
                platforms: { type: Type.ARRAY, items: { type: Type.STRING } },
                genre: { type: Type.STRING },
                viewershipMetric: { type: Type.STRING },
                popularityIndex: { type: Type.NUMBER },
                ratingPercent: { type: Type.NUMBER },
                funScore: { type: Type.NUMBER },
                axes: {
                  type: Type.OBJECT,
                  properties: {
                    immersion: { type: Type.NUMBER },
                    tension: { type: Type.NUMBER },
                    humor: { type: Type.NUMBER },
                    emotion: { type: Type.NUMBER },
                    rewatch: { type: Type.NUMBER },
                    pacing: { type: Type.NUMBER },
                  },
                  required: ["immersion", "tension", "humor", "emotion", "rewatch", "pacing"],
                },
                moods: { type: Type.ARRAY, items: { type: Type.STRING } },
                situations: { type: Type.ARRAY, items: { type: Type.STRING } },
                criticSummary: { type: Type.STRING },
                pros: { type: Type.ARRAY, items: { type: Type.STRING } },
                cons: { type: Type.ARRAY, items: { type: Type.STRING } },
                sampleReviews: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      source: { type: Type.STRING },
                      sentiment: { type: Type.STRING },
                      quote: { type: Type.STRING },
                    },
                  },
                },
              },
              required: [
                "title",
                "type",
                "platforms",
                "genre",
                "viewershipMetric",
                "popularityIndex",
                "funScore",
                "axes",
                "criticSummary",
                "pros",
                "cons",
              ],
            },
          },
        });
        parsed = JSON.parse(structured.text ?? "{}");
      }

      const resolvedTitle = typeof parsed?.title === "string" && parsed.title.trim() ? parsed.title.trim() : trimmedQuery;
      const resolvedOrigTitle = typeof parsed?.originalTitle === "string" ? parsed.originalTitle : undefined;
      const resolvedType: "영화" | "OTT 시리즈" = parsed?.type === "영화" ? "영화" : "OTT 시리즈";

      const tmdbInfo = await lookupTmdbMetadata(resolvedTitle, resolvedOrigTitle, resolvedType);
      const posterInfo = tmdbInfo?.posterUrl
        ? { posterUrl: tmdbInfo.posterUrl, posterLicenseNote: tmdbInfo.posterLicenseNote }
        : await resolveTvMazePoster(resolvedTitle, resolvedOrigTitle);

      const validPlatforms: PlatformName[] = ["Netflix", "TVING", "Coupang Play", "Wavve", "Disney+", "극장"];
      const parsedPlatforms = Array.isArray(parsed?.platforms)
        ? parsed.platforms.filter((p): p is PlatformName => typeof p === "string" && validPlatforms.includes(p as PlatformName))
        : [];
      const mergedTmdbPlatforms = tmdbInfo?.krPlatforms ?? [];
      const combinedPlatforms = Array.from(new Set<PlatformName>([...mergedTmdbPlatforms, ...parsedPlatforms]));
      const finalPlatforms: PlatformName[] =
        combinedPlatforms.length > 0 ? combinedPlatforms : existingWork?.platforms ?? ["Netflix"];

      const validGenres: Exclude<GenreOption, "전체">[] = [
        "스릴러·오컬트",
        "드라마·휴먼",
        "범죄·액션",
        "로맨스·코미디",
        "판타지·SF",
        "서바이벌·예능",
      ];
      const rawGenre = typeof parsed?.genre === "string" ? parsed.genre : "";
      const finalGenre: Exclude<GenreOption, "전체"> = validGenres.includes(rawGenre as Exclude<GenreOption, "전체">)
        ? (rawGenre as Exclude<GenreOption, "전체">)
        : mapKobisGenre(rawGenre);

      const finalGroundingSources = [
        ...groundingSources,
        ...(tmdbInfo
          ? [{ title: `TMDB (${tmdbInfo.title})`, uri: tmdbInfo.tmdbUrl }]
          : []),
      ].slice(0, 6);

      const cleanExistingSummary =
        existingWork?.sourceSummary && !existingWork.sourceSummary.includes("0건")
          ? existingWork.sourceSummary
          : undefined;
      const sourceSummary = tmdbInfo
        ? groundingSources.length > 0
          ? `TMDB + 웹 교차검증 ${groundingSources.length}건 · ${todayKst}`
          : `TMDB 공식 메타 · ${todayKst}`
        : existingWork
        ? groundingSources.length > 0
          ? `DB+웹 교차검증 ${groundingSources.length}건 · ${todayKst}`
          : cleanExistingSummary ?? `CineMetric 사실 DB · ${todayKst}`
        : groundingSources.length > 0
        ? `웹 검색 검증 ${groundingSources.length}건 · ${todayKst}`
        : `실시간 리뷰 분석 · ${todayKst}`;

      const itemToIngest: MediaItem = {
        id: existingWork?.id ?? `search-${normalizeWorkKey(resolvedTitle) || Date.now()}`,
        title: resolvedTitle,
        originalTitle:
          typeof parsed?.originalTitle === "string" && parsed.originalTitle
            ? parsed.originalTitle
            : tmdbInfo?.originalTitle ?? existingWork?.originalTitle ?? resolvedTitle,
        type: resolvedType,
        year: typeof parsed?.year === "number" ? parsed.year : tmdbInfo?.year ?? existingWork?.year ?? 2025,
        platforms: finalPlatforms,
        genre: finalGenre,
        runtimeLabel: existingWork?.runtimeLabel ?? (resolvedType === "영화" ? "극장·OTT" : "시리즈"),
        posterUrl: posterInfo.posterUrl ?? existingWork?.posterUrl,
        posterLicenseNote: posterInfo.posterLicenseNote ?? existingWork?.posterLicenseNote,
        viewershipMetric:
          typeof parsed?.viewershipMetric === "string" && parsed.viewershipMetric
            ? parsed.viewershipMetric
            : tmdbInfo?.voteAverage
            ? `TMDB ★${tmdbInfo.voteAverage}/10 (${(tmdbInfo.voteCount ?? 0).toLocaleString()}명)`
            : existingWork?.viewershipMetric ?? "웹 검색 실시간 집계",
        popularityIndex: Number(parsed?.popularityIndex) || existingWork?.popularityIndex || 85,
        ratingPercent: Number(parsed?.ratingPercent) || existingWork?.ratingPercent || 10,
        rankDelta: existingWork?.rankDelta ?? 0,
        funScore: Number(parsed?.funScore) || existingWork?.funScore || 86,
        axes: (parsed?.axes as MediaItem["axes"]) ?? existingWork?.axes ?? {
          immersion: 85,
          tension: 80,
          humor: 55,
          emotion: 78,
          rewatch: 80,
          pacing: 84,
        },
        moods: (Array.isArray(parsed?.moods) && parsed.moods.length > 0
          ? parsed.moods
          : existingWork?.moods ?? ["짜릿한 긴장감"]) as MediaItem["moods"],
        situations: (Array.isArray(parsed?.situations) && parsed.situations.length > 0
          ? parsed.situations
          : existingWork?.situations ?? ["주말 밤 정주행"]) as MediaItem["situations"],
        criticSummary:
          typeof parsed?.criticSummary === "string" && parsed.criticSummary
            ? parsed.criticSummary
            : tmdbInfo?.overview ?? existingWork?.criticSummary ?? "",
        pros: Array.isArray(parsed?.pros) ? (parsed.pros as string[]) : existingWork?.pros ?? [],
        cons: Array.isArray(parsed?.cons) ? (parsed.cons as string[]) : existingWork?.cons ?? [],
        sampleReviews: Array.isArray(parsed?.sampleReviews)
          ? (parsed.sampleReviews as MediaItem["sampleReviews"])
          : existingWork?.sampleReviews ?? [],
        kobisMeta: existingWork?.kobisMeta,
        tmdbMeta: tmdbInfo
          ? {
              tmdbId: tmdbInfo.tmdbId,
              mediaType: tmdbInfo.mediaType,
              voteAverage: tmdbInfo.voteAverage ?? 0,
              voteCount: tmdbInfo.voteCount ?? 0,
              popularity: tmdbInfo.popularity ?? 0,
              releaseDate: tmdbInfo.releaseDate,
              tmdbUrl: tmdbInfo.tmdbUrl,
            }
          : existingWork?.tmdbMeta,
        groundingSources: finalGroundingSources,
        isUserSearched: true,
        sourceSummary,
        verifiedAt: todayKst,
      };

      // Auto-ingest newly searched & verified work into persistent RAG corpus
      const ingested = ragEngine.upsertWork(itemToIngest, ai);
      const tmdbEvidence: RagEvidenceRef[] = tmdbInfo
        ? [
            {
              sourceName: "TMDB (The Movie Database)",
              chunkType: "tmdb_meta",
              snippet: [
                `${tmdbInfo.title}${tmdbInfo.year ? ` (${tmdbInfo.year})` : ""}`,
                tmdbInfo.voteAverage ? `평점 ${tmdbInfo.voteAverage}/10` : "",
                tmdbInfo.krPlatforms.length > 0
                  ? `한국 OTT: ${tmdbInfo.krPlatforms.join(", ")}`
                  : "한국 OTT 정보 확인",
              ]
                .filter(Boolean)
                .join(" · "),
              capturedAt: todayKst,
              sourceUrl: tmdbInfo.tmdbUrl,
            },
          ]
        : [];
      const finalEvidenceRefs = [...tmdbEvidence, ...(ingested.evidenceRefs ?? [])].slice(0, 6);

      res.json({
        ...parsed,
        ...posterInfo,
        id: ingested.id,
        title: ingested.title,
        originalTitle: ingested.originalTitle,
        platforms: ingested.platforms,
        genre: ingested.genre,
        tmdbMeta: ingested.tmdbMeta,
        groundingSources: finalGroundingSources,
        sourceSummary: ingested.sourceSummary,
        verifiedAt: ingested.verifiedAt,
        evidenceRefs: finalEvidenceRefs,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. AI Viewing Taste Persona & Graph Analysis Insight
  app.post("/api/analytics/persona", async (req, res) => {
    try {
      const { watchedSummary, axisAverages, topGenres, topPlatforms } = req.body ?? {};
      const ai = getAiClient();

      const response = await generateContentWithRetry(ai, {
        model: MODEL_NAME,
        contents: `사용자의 국내 영화 및 OTT 시청 기록과 6축 시청 성향 데이터를 분석하여, 구체적인 시청 페르소나 리포트를 한국어로 작성해 주세요.

[시청 작품 및 개인 평점]
${JSON.stringify(watchedSummary, null, 2)}

[6축 평균 성향 점수 (0~100)]
${JSON.stringify(axisAverages, null, 2)}

[선호 장르 비중]
${JSON.stringify(topGenres, null, 2)}

[주 이용 플랫폼]
${JSON.stringify(topPlatforms, null, 2)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              personaTitle: {
                type: Type.STRING,
                description: "사용자의 시청 성향을 요약하는 1줄 페르소나 명칭",
              },
              personaSummary: {
                type: Type.STRING,
                description: "시청 패턴, 선호 호흡, 대중성 대비 취향 특징을 짚어주는 3문장 분석",
              },
              keyPatterns: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "데이터에서 드러난 핵심 시청 습관 3가지",
              },
              blindSpotAdvice: {
                type: Type.STRING,
                description: "평소 잘 보지 않지만 현재 성향과 시너지가 날 새로운 장르/작품 방향 제안 2문장",
              },
            },
            required: ["personaTitle", "personaSummary", "keyPatterns", "blindSpotAdvice"],
          },
        },
      });

      const parsed = JSON.parse(extractJsonText(response.text ?? "{}"));
      res.json(parsed);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const ttsCache = new Map<string, string>();
  const ttsInFlight = new Map<string, Promise<string>>();

  // 4. Natural Korean Presenter Voice Synthesis (Gemini 3.8 Flash Lite TTS)
  app.post("/api/tts", async (req, res) => {
    try {
      const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      if (!rawText) {
        res.status(400).json({ error: "음성으로 변환할 안내 문구가 필요합니다." });
        return;
      }

      // Keep presenter utterance crisp and responsive
      const cleanText = rawText
        .replace(/[“”"']/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 260);

      const cachedAudio = ttsCache.get(cleanText);
      if (cachedAudio) {
        res.json({ audioBase64: cachedAudio, mimeType: "audio/wav", cached: true });
        return;
      }

      let pending = ttsInFlight.get(cleanText);
      if (!pending) {
        pending = (async () => {
          const ttsAi = getTtsClient();
          const attempts: Array<{ model: string; delayMs: number }> = [
            { model: TTS_MODEL_NAME, delayMs: 0 },
            { model: TTS_MODEL_NAME, delayMs: 650 },
            { model: "gemini-3.8-flash-tts", delayMs: 300 },
          ];
          let lastErr: unknown;
          for (let attempt = 0; attempt < attempts.length; attempt++) {
            const { model, delayMs } = attempts[attempt];
            if (delayMs > 0) {
              await new Promise((r) => setTimeout(r, delayMs));
            }
            try {
              const response = await ttsAi.models.generateContent({
                model,
                contents: [
                  {
                    role: "user",
                    parts: [
                      {
                        text: cleanText,
                        speechMetadata: {
                          style:
                            "Warm, friendly, natural 20s Korean female cinema presenter speaking smoothly and conversationally like a lifestyle YouTube host",
                        },
                      },
                    ],
                  },
                ],
                config: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: "Kore" },
                    },
                  },
                },
              });
              const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
              if (!audioData) {
                throw new Error("음성 데이터를 생성하지 못했습니다.");
              }
              return audioData;
            } catch (err) {
              lastErr = err;
              if (!isTransientGeminiError(err) || attempt === attempts.length - 1) {
                throw err;
              }
            }
          }
          throw lastErr;
        })().finally(() => {
          ttsInFlight.delete(cleanText);
        });
        ttsInFlight.set(cleanText, pending);
      }

      const base64Audio = await pending;

      if (ttsCache.size >= 120) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cleanText, base64Audio);

      res.json({ audioBase64: base64Audio, mimeType: "audio/wav", cached: false });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Ensure unmatched /api/* paths and JSON body/middleware errors never return HTML doctype
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "요청하신 API 경로를 찾을 수 없습니다." });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api/")) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }
      next(err);
    }
  );

  if (process.env.VERCEL) {
    return app;
  }

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build not found");
      }
    });
  }

  return app;
}

async function startServer() {
  const app = await createApp();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    // Immediate daily KOBIS box-office & TMDB live catalog sync on server startup
    void syncKobisDaily(true)
      .then((s) => {
        console.log(`[KOBIS Daily Auto-Sync] Loaded ${s.items.length} items (${s.targetDate})`);
      })
      .catch((err) => {
        console.warn("[KOBIS Daily Auto-Sync] Initial sync skipped:", err instanceof Error ? err.message : err);
      });

    void syncTmdbLiveCatalog(true)
      .then((s) => {
        console.log(`[TMDB Live Catalog Sync] Indexed ${s.liveItemsCount} works (${s.kstDate})`);
      })
      .catch((err) => {
        console.warn("[TMDB Live Catalog Sync] Initial sync skipped:", err instanceof Error ? err.message : err);
      });

    // Automatic daily background check every 30 minutes (refreshes on KST date rollover or TTL)
    setInterval(() => {
      const todayKst = getKstDateString();
      if (
        !kobisCache ||
        kobisCache.kstDate !== todayKst ||
        Date.now() - kobisCache.fetchedAt >= KOBIS_SYNC_TTL_MS
      ) {
        void syncKobisDaily(true)
          .then((s) => {
            console.log(`[KOBIS Daily Auto-Sync] Updated ${s.items.length} items (${s.targetDate})`);
          })
          .catch(() => {
            // Retain cached snapshot on transient upstream outage
          });
      }
      if (
        !tmdbCatalogCache ||
        tmdbCatalogCache.kstDate !== todayKst ||
        Date.now() - tmdbCatalogCache.fetchedAt >= KOBIS_SYNC_TTL_MS
      ) {
        void syncTmdbLiveCatalog(true)
          .then((s) => {
            console.log(`[TMDB Live Catalog Sync] Updated ${s.liveItemsCount} works (${s.kstDate})`);
          })
          .catch(() => {
            // Retain cached snapshot on transient upstream outage
          });
      }
    }, 30 * 60 * 1000);
  });
}

if (!process.env.VERCEL) {
  void startServer();
}
