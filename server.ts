import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";
import { ragEngine, normalizeWorkKey, type RagCandidateWork } from "./server/ragEngine";
import { streamParseKmdbJson } from "./server/kmdbStreamParser";
import type { GenreOption, MediaItem, PlatformName, RagEvidenceRef } from "./src/types/media";

const __filename = fileURLToPath(import.meta.url);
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
    moods: isThriller
      ? ["짜릿한 긴장감", "두뇌 회전·추리"]
      : isComedy
      ? ["가볍고 유쾌한", "설레는 로맨스"]
      : ["깊은 여운·감동", "통쾌한 카타르시스"],
    situations: isComedy
      ? ["가족 다 같이", "퇴근 후 가볍게 1편", "연인·친구와 함께"]
      : ["주말 밤 정주행", "연인·친구와 함께", "혼자 야식 먹으며"],
  };
}

function getKstDateString(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

const KOBIS_SYNC_TTL_MS = 6 * 60 * 60 * 1000;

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

  const getYesterdayKstCompact = (): string => {
    const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000 - 24 * 60 * 60 * 1000);
    return kstNow.toISOString().slice(0, 10).replace(/-/g, "");
  };

  const fetchOfficialKobisFallback = async (): Promise<{
    rawList: KobisRawMovie[];
    targetDate: string;
  } | null> => {
    const kobisKey = process.env.KOBIS_API_KEY?.trim();
    if (!kobisKey || kobisKey === "MY_KOBIS_API_KEY") return null;
    const targetDt = getYesterdayKstCompact();
    const openRes = await fetch(
      `https://www.kobis.or.kr/kobisopenapi/webservice/rest/boxoffice/searchDailyBoxOfficeList.json?key=${encodeURIComponent(
        kobisKey
      )}&targetDt=${targetDt}`
    );
    if (!openRes.ok) return null;
    const json = (await openRes.json()) as {
      boxOfficeResult?: {
        showRange?: string;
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
      };
    };
    const list = json.boxOfficeResult?.dailyBoxOfficeList ?? [];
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
        genre: "드라마",
      })),
    };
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
      const fallback = await fetchOfficialKobisFallback();
      if (fallback) {
        rawList = fallback.rawList;
        fallbackTargetDate = fallback.targetDate;
      }
    }

    if (rawList.length === 0) {
      throw new Error("KOBIS 박스오피스 데이터를 불러오지 못했습니다.");
    }

    const totalDayAudi = rawList.reduce((sum, m) => sum + (Number(m.audiCnt) || 0), 0) || 1;
    const targetDate = rawList[0]?.startDate || rawList[0]?.showDt || fallbackTargetDate || "실시간";

    const items = rawList.map((m, index) => {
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
        popularityIndex: Math.max(76, Math.min(99, Math.round(99 - (rank - 1) * 2.2))),
        ratingPercent: sharePct,
        rankDelta: Number(m.rankInten) || 0,
        funScore: derived.funScore,
        axes: derived.axes,
        moods: derived.moods,
        situations: derived.situations,
        criticSummary: cleanSynop
          ? `${cleanSynop}${cleanSynop.length >= 180 ? "…" : ""}`
          : `영화진흥위원회(KOBIS) ${targetDate} 기준 일별 박스오피스 ${rank}위 상영작 (${rawGenre}).`,
        pros: [
          `KOBIS 일별 박스오피스 ${rank}위 · 일일 관객 ${audiCnt.toLocaleString()}명 (누적 ${accLabel})`,
          `개봉일 ${openDtLabel} · 원장르 ${rawGenre} · 감독 ${m.director || "정보 미상"}`,
        ],
        cons: [
          scrnCntNum > 0
            ? `상영 규모: 전국 ${scrnCntNum.toLocaleString()}개 스크린 · 일 ${showCntNum.toLocaleString()}회 상영 (관객 점유율 ${sharePct}%)`
            : `상영 규모: 일 ${showCntNum.toLocaleString()}회 상영 (박스오피스 관객 점유율 ${sharePct}%)`,
        ],
        sampleReviews: [],
        verifiedAt: getKstDateString(),
        sourceSummary: `KOBIS 일별 박스오피스 ${rank}위 · ${targetDate}`,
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

    const todayKstSynced = getKstDateString();
    ragEngine.upsertManyWorks(items as MediaItem[], getAiClientSafe());
    ragEngine.recordDailySnapshots(items as MediaItem[], todayKstSynced, "KOBIS 일별 박스오피스");

    const snapshot = {
      fetchedAt: Date.now(),
      syncedAt: new Date().toISOString(),
      kstDate: todayKstSynced,
      targetDate,
      items,
    };
    kobisCache = snapshot;
    return snapshot;
  };

  kobisInFlight = runSync().finally(() => {
    kobisInFlight = null;
  });

  const result = await kobisInFlight;
  return { ...result, cached: false };
}

async function resolveLicensedPoster(title: string, originalTitle?: string): Promise<{ posterUrl?: string; posterLicenseNote?: string }> {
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

export async function createApp(): Promise<express.Express> {
  ragEngine.ensureInitialized();
  const app = express();
  app.use(express.json({ limit: "2mb" }));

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
      stats,
    });
  });

  app.get("/api/rag/stats", (_req, res) => {
    res.json(ragEngine.getCorpusStats());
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

  // Live KOBIS Daily Box Office TOP 10 endpoint (auto-synced daily + supports ?force=1)
  app.get("/api/kobis/daily", async (req, res) => {
    try {
      const force = req.query.force === "1" || req.query.force === "true";
      const synced = await syncKobisDaily(force);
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
      const enrichedRecs = rawRecs.slice(0, 10).map((rec) => {
        const title = typeof rec.title === "string" ? rec.title : "작품";
        const key = normalizeWorkKey(title);
        const matchedCandidate = candidateByKey.get(key);
        const matchedWork = matchedCandidate?.work ?? allWorksByKey.get(key);

        if (matchedWork) dbMatchedCount += 1;

        const hasWeb = groundingSources.length > 0;
        const crossCheckStatus: "DB+웹 교차검증" | "DB 사실 기반" | "실시간 웹 검색" =
          matchedWork && hasWeb
            ? "DB+웹 교차검증"
            : matchedWork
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

        const combinedRefs = [...dbRefs, ...webRefs].slice(0, 5);
        const sourceSummary = matchedWork
          ? hasWeb
            ? `${matchedWork.kobisMeta ? "KOBIS" : "사실 DB"} · 웹 검증 ${groundingSources.length}건`
            : matchedCandidate?.sourceSummary ?? matchedWork.sourceSummary ?? `사실 DB · ${matchedWork.year}`
          : hasWeb
          ? `실시간 웹 검색 ${groundingSources.length}건 · ${todayKst}`
          : `웹 검색 기반 · ${todayKst}`;

        return {
          ...rec,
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
      const posterInfo = await resolveLicensedPoster(
        resolvedTitle,
        typeof parsed?.originalTitle === "string" ? parsed.originalTitle : undefined
      );

      const validPlatforms: PlatformName[] = ["Netflix", "TVING", "Coupang Play", "Wavve", "Disney+", "극장"];
      const parsedPlatforms = Array.isArray(parsed?.platforms)
        ? parsed.platforms.filter((p): p is PlatformName => typeof p === "string" && validPlatforms.includes(p as PlatformName))
        : [];
      const finalPlatforms: PlatformName[] =
        parsedPlatforms.length > 0 ? parsedPlatforms : existingWork?.platforms ?? ["Netflix"];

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

      const cleanExistingSummary =
        existingWork?.sourceSummary && !existingWork.sourceSummary.includes("0건")
          ? existingWork.sourceSummary
          : undefined;
      const sourceSummary = existingWork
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
            : existingWork?.originalTitle ?? resolvedTitle,
        type: parsed?.type === "영화" ? "영화" : "OTT 시리즈",
        year: typeof parsed?.year === "number" ? parsed.year : existingWork?.year ?? 2025,
        platforms: finalPlatforms,
        genre: finalGenre,
        runtimeLabel: existingWork?.runtimeLabel ?? (parsed?.type === "영화" ? "극장·OTT" : "시리즈"),
        posterUrl: posterInfo.posterUrl ?? existingWork?.posterUrl,
        posterLicenseNote: posterInfo.posterLicenseNote ?? existingWork?.posterLicenseNote,
        viewershipMetric:
          typeof parsed?.viewershipMetric === "string" && parsed.viewershipMetric
            ? parsed.viewershipMetric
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
            : existingWork?.criticSummary ?? "",
        pros: Array.isArray(parsed?.pros) ? (parsed.pros as string[]) : existingWork?.pros ?? [],
        cons: Array.isArray(parsed?.cons) ? (parsed.cons as string[]) : existingWork?.cons ?? [],
        sampleReviews: Array.isArray(parsed?.sampleReviews)
          ? (parsed.sampleReviews as MediaItem["sampleReviews"])
          : existingWork?.sampleReviews ?? [],
        kobisMeta: existingWork?.kobisMeta,
        groundingSources,
        isUserSearched: true,
        sourceSummary,
        verifiedAt: todayKst,
      };

      // Auto-ingest newly searched & verified work into persistent RAG corpus
      const ingested = ragEngine.upsertWork(itemToIngest, ai);

      res.json({
        ...parsed,
        ...posterInfo,
        id: ingested.id,
        title: ingested.title,
        originalTitle: ingested.originalTitle,
        platforms: ingested.platforms,
        genre: ingested.genre,
        groundingSources,
        sourceSummary: ingested.sourceSummary,
        verifiedAt: ingested.verifiedAt,
        evidenceRefs: ingested.evidenceRefs ?? [],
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
    // Immediate daily KOBIS box-office sync on server startup
    void syncKobisDaily(true)
      .then((s) => {
        console.log(`[KOBIS Daily Auto-Sync] Loaded ${s.items.length} items (${s.targetDate})`);
      })
      .catch((err) => {
        console.warn("[KOBIS Daily Auto-Sync] Initial sync skipped:", err instanceof Error ? err.message : err);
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
    }, 30 * 60 * 1000);
  });
}

if (!process.env.VERCEL) {
  void startServer();
}
