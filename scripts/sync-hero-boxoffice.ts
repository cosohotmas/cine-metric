import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import {
  buildHeroScenesFromKobis,
  enrichHeroScenesWithTrailers,
  getHeroCacheFilePath,
  saveHeroScenes,
} from "../server/heroSync";
import type { GenreOption, MediaItem } from "../src/types/media";

interface KobisRawRow {
  movieCd?: string;
  movieNm?: string;
  movieNmEn?: string;
  openDt?: string;
  rank?: number | string;
  rankInten?: number | string;
  audiCnt?: number | string;
  totalAudiCnt?: number | string;
  genre?: string;
  synop?: string;
  thumbUrl?: string;
  startDate?: string;
  showDt?: string;
}

function mapGenre(raw = "드라마"): Exclude<GenreOption, "전체"> {
  if (/스릴러|미스터리|공포|호러/.test(raw)) return "스릴러·오컬트";
  if (/범죄|액션/.test(raw)) return "범죄·액션";
  if (/코미디|멜로|로맨스/.test(raw)) return "로맨스·코미디";
  if (/판타지|SF/.test(raw)) return "판타지·SF";
  return "드라마·휴먼";
}

function getKstYesterdayCompact(): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000 - 24 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10).replace(/-/g, "");
}

async function tryTriggerServerCron(targetUrl: string): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim();
  const headers: Record<string, string> = {};
  if (secret) {
    headers.Authorization = `Bearer ${secret}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as {
      ok?: boolean;
      targetDate?: string;
      count?: number;
      topTitles?: string[];
    };
    if (!data?.ok) return false;
    console.log(
      `[cron:hero] Synced via ${targetUrl} | date=${data.targetDate} | top${data.count}=${(data.topTitles || []).join(", ")}`
    );
    return true;
  } catch {
    clearTimeout(timer);
    return false;
  }
}

async function fetchDirectFromKobis(): Promise<{
  rows: KobisRawRow[];
  targetDate: string;
}> {
  const res = await fetch(
    "https://www.kobis.or.kr/kobis/business/main/searchMainDailyBoxOffice.do",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": "CineMetric-HeroCron/1.0",
      },
      body: "sSearchFrom=&sSearchTo=",
    }
  );
  if (res.ok) {
    const data = (await res.json()) as KobisRawRow[] | { list?: KobisRawRow[] };
    const rows = Array.isArray(data) ? data : Array.isArray(data.list) ? data.list : [];
    if (rows.length > 0) {
      const targetDate = rows[0].startDate || rows[0].showDt || getKstYesterdayCompact();
      return { rows, targetDate };
    }
  }

  const apiKey = process.env.KOBIS_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_KOBIS_API_KEY") {
    throw new Error("KOBIS daily box office returned empty data and no KOBIS_API_KEY is configured.");
  }
  const targetDt = getKstYesterdayCompact();
  const openRes = await fetch(
    `https://www.kobis.or.kr/kobisopenapi/webservice/rest/boxoffice/searchDailyBoxOfficeList.json?key=${encodeURIComponent(apiKey)}&targetDt=${targetDt}`
  );
  if (!openRes.ok) {
    throw new Error(`KOBIS Open API HTTP ${openRes.status}`);
  }
  const json = (await openRes.json()) as {
    boxOfficeResult?: {
      dailyBoxOfficeList?: Array<{
        movieCd?: string;
        movieNm?: string;
        openDt?: string;
        rank?: string;
        rankInten?: string;
        audiCnt?: string;
        audiAcc?: string;
      }>;
    };
  };
  const list = json.boxOfficeResult?.dailyBoxOfficeList ?? [];
  if (list.length === 0) {
    throw new Error("KOBIS Open API returned no daily box office items.");
  }
  return {
    targetDate: `${targetDt.slice(0, 4)}-${targetDt.slice(4, 6)}-${targetDt.slice(6, 8)}`,
    rows: list.map((m) => ({
      movieCd: m.movieCd,
      movieNm: m.movieNm,
      openDt: m.openDt,
      rank: Number(m.rank) || 0,
      rankInten: Number(m.rankInten) || 0,
      audiCnt: Number(m.audiCnt) || 0,
      totalAudiCnt: Number(m.audiAcc) || 0,
    })),
  };
}

async function main() {
  const customUrl = process.env.HERO_SYNC_URL?.trim();
  const candidates = customUrl
    ? [customUrl]
    : ["http://127.0.0.1:3000/api/cron/hero-sync"];

  for (const url of candidates) {
    const ok = await tryTriggerServerCron(url);
    if (ok) return;
  }

  // Fallback: update local cache directly if server is not running
  const { rows, targetDate } = await fetchDirectFromKobis();
  const items: MediaItem[] = rows.slice(0, 10).map((m, idx) => {
    const rank = Number(m.rank) || idx + 1;
    const audiCnt = Number(m.audiCnt) || 0;
    const totalAudiCnt = Number(m.totalAudiCnt) || 0;
    const thumbPoster = m.thumbUrl
      ? `https://www.kobis.or.kr${m.thumbUrl.startsWith("/") ? "" : "/"}${m.thumbUrl}`
      : undefined;
    const fullPoster = thumbPoster ? thumbPoster.replace(/\/thumb\/thn_/i, "/") : undefined;
    const accLabel =
      totalAudiCnt >= 10000
        ? `${(totalAudiCnt / 10000).toFixed(1)}만명`
        : `${totalAudiCnt.toLocaleString()}명`;

    return {
      id: `kobis-${m.movieCd || idx}`,
      title: m.movieNm || "제목 미상",
      originalTitle: m.movieNmEn || m.movieNm || "",
      type: "영화",
      year: m.openDt && m.openDt.length >= 4 ? Number(m.openDt.slice(0, 4)) : new Date().getFullYear(),
      platforms: ["극장"],
      genre: mapGenre(m.genre),
      runtimeLabel: "극장 상영",
      posterUrl: fullPoster
        ? `/api/poster-proxy?url=${encodeURIComponent(fullPoster)}${
            thumbPoster && thumbPoster !== fullPoster
              ? `&fallback=${encodeURIComponent(thumbPoster)}`
              : ""
          }`
        : undefined,
      viewershipMetric: `KOBIS ${rank}위 · 일 ${audiCnt.toLocaleString()}명 · 누적 ${accLabel}`,
      popularityIndex: Math.max(76, Math.min(99, Math.round(99 - (rank - 1) * 1.8))),
      ratingPercent: 0,
      rankDelta: Number(m.rankInten) || 0,
      funScore: Math.max(70, 92 - rank * 2),
      axes: { immersion: 82, tension: 76, pacing: 78, humor: 62, emotion: 72, rewatch: 74 },
      moods: ["짜릿한 긴장감"],
      situations: ["연인·친구와 함께"],
      criticSummary: (m.synop || "").replace(/\s+/g, " ").trim().slice(0, 180),
      pros: [],
      cons: [],
      sampleReviews: [],
      kobisMeta: {
        movieCd: m.movieCd || String(idx),
        rank,
        audiCnt,
        totalAudiCnt,
        openDt: m.openDt || "",
        director: "",
        targetDate,
        scrnCnt: 0,
        showCnt: 0,
        rawGenre: m.genre || "드라마",
      },
    };
  });

  const rawScenes = buildHeroScenesFromKobis(items, targetDate);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const scenes = await enrichHeroScenesWithTrailers(rawScenes, items, {
    getAiClient: () => {
      if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return undefined;
      return new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      }) as unknown as {
        interactions: {
          create: (params: Record<string, unknown>) => Promise<{
            output_text?: string;
            steps?: Array<{
              type?: string;
              content?: Array<{
                type?: string;
                annotations?: Array<{ type?: string; url?: string; title?: string }>;
              }>;
            }>;
          }>;
        };
      };
    },
  });
  const syncedAt = new Date().toISOString();
  saveHeroScenes(scenes, targetDate, syncedAt, "kobis_cron");

  const output = {
    ok: true,
    mode: "direct_kobis",
    targetDate,
    syncedAt,
    trailersLinked: scenes.filter((s) => Boolean(s.youtubeId)).length,
    cacheFile: getHeroCacheFilePath(),
    topTitles: scenes.map((s) => `${s.rank}위 ${s.workTitle}${s.youtubeId ? ` (${s.youtubeId})` : ""}`),
  };

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(
      `[cron:hero] Saved ${scenes.length} hero scenes -> ${output.cacheFile} | date=${targetDate} | ${output.topTitles.join(", ")}`
    );
  }
}

main().catch((err) => {
  console.error("[cron:hero] Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
