import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { MediaItem } from "../src/types/media";

export interface HeroSceneItem {
  rank: number;
  src: string;
  youtubeId?: string;
  startSec?: number;
  channelLabel: string;
  title: string;
  tag: string;
  quote: string;
  workTitle: string;
  targetDate: string;
  audiCnt?: number;
  rankDelta?: number;
}

export interface HeroScenesState {
  scenes: HeroSceneItem[];
  targetDate: string | null;
  syncedAt: string | null;
  source: "kobis_cron" | "kobis_live" | "empty";
}

const CACHE_DIR = process.env.VERCEL
  ? "/tmp/.rag-cache"
  : path.resolve(process.cwd(), ".rag-cache");
const HERO_CACHE_FILE = path.join(CACHE_DIR, "hero_scenes.json");

// Optional trailer mapping only for verified distributor YouTube IDs already curated in app
const KNOWN_TRAILERS: Record<
  string,
  { youtubeId: string; startSec: number; channelLabel: string }
> = {
  중증외상센터: {
    youtubeId: "GsHTag-UMvY",
    startSec: 16,
    channelLabel: "Netflix Korea 공식",
  },
  파묘: {
    youtubeId: "PnLp7HaN1ao",
    startSec: 6,
    channelLabel: "4DX KOREA 공식",
  },
  하얼빈: {
    youtubeId: "Zc3W3xNHXbw",
    startSec: 15,
    channelLabel: "CJ ENM Movie 공식",
  },
  "서울의 봄": {
    youtubeId: "YZTpiZS91BM",
    startSec: 12,
    channelLabel: "플러스엠 공식",
  },
  "대도시의 사랑법": {
    youtubeId: "pFsIUVhahr8",
    startSec: 14,
    channelLabel: "플러스엠 공식",
  },
};

let memoryState: HeroScenesState | null = null;

function ensureCacheDir(): void {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

export function loadPersistedHeroScenes(): HeroScenesState {
  if (memoryState && memoryState.scenes.length > 0) {
    return memoryState;
  }
  try {
    if (fs.existsSync(HERO_CACHE_FILE)) {
      const raw = fs.readFileSync(HERO_CACHE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<HeroScenesState>;
      if (Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        memoryState = {
          scenes: parsed.scenes,
          targetDate: typeof parsed.targetDate === "string" ? parsed.targetDate : null,
          syncedAt: typeof parsed.syncedAt === "string" ? parsed.syncedAt : null,
          source: parsed.source === "kobis_cron" ? "kobis_cron" : "kobis_live",
        };
        return memoryState;
      }
    }
  } catch {
    // Ignore unreadable cache file and fall through to empty state
  }
  return {
    scenes: [],
    targetDate: null,
    syncedAt: null,
    source: "empty",
  };
}

export function saveHeroScenes(
  scenes: HeroSceneItem[],
  targetDate: string,
  syncedAt: string,
  source: "kobis_cron" | "kobis_live" = "kobis_live"
): HeroScenesState {
  const nextState: HeroScenesState = {
    scenes,
    targetDate,
    syncedAt,
    source,
  };
  memoryState = nextState;
  try {
    ensureCacheDir();
    fs.writeFileSync(HERO_CACHE_FILE, JSON.stringify(nextState, null, 2), "utf8");
  } catch (err) {
    console.warn(
      "[HeroSync] Could not persist hero_scenes.json:",
      err instanceof Error ? err.message : err
    );
  }
  return nextState;
}

export function getHeroScenesState(): HeroScenesState {
  return loadPersistedHeroScenes();
}

export function getHeroCacheFilePath(): string {
  return HERO_CACHE_FILE;
}

function summarizeQuote(item: MediaItem, rank: number): string {
  const raw = (item.criticSummary || "").replace(/\s+/g, " ").trim();
  if (raw && !raw.startsWith("영화진흥위원회(KOBIS)")) {
    return raw.length > 96 ? `${raw.slice(0, 95)}…` : raw;
  }
  const metric = item.viewershipMetric || `박스오피스 ${rank}위`;
  return `현재 극장가 ${rank}위 흥행작. ${metric}.`;
}

function formatAudienceTag(item: MediaItem, rank: number): string {
  const audi = item.kobisMeta?.audiCnt;
  const total = item.kobisMeta?.totalAudiCnt;
  if (typeof audi === "number" && audi > 0) {
    const accLabel =
      typeof total === "number" && total >= 10000
        ? `누적 ${(total / 10000).toFixed(1)}만`
        : typeof total === "number" && total > 0
          ? `누적 ${total.toLocaleString()}명`
          : "";
    return `박스오피스 ${rank}위 · 일 ${audi.toLocaleString()}명${accLabel ? ` · ${accLabel}` : ""}`;
  }
  return `극장 · ${item.genre} · 박스오피스 ${rank}위`;
}

export function buildHeroScenesFromKobis(
  items: MediaItem[],
  targetDate: string
): HeroSceneItem[] {
  const sorted = [...items]
    .filter((item) => item && typeof item.title === "string" && item.title.trim().length > 0)
    .sort((a, b) => {
      const rankA = a.kobisMeta?.rank && a.kobisMeta.rank > 0 ? a.kobisMeta.rank : 999;
      const rankB = b.kobisMeta?.rank && b.kobisMeta.rank > 0 ? b.kobisMeta.rank : 999;
      return rankA - rankB;
    })
    .slice(0, 5);

  return sorted.map((item, idx) => {
    const rank = item.kobisMeta?.rank && item.kobisMeta.rank > 0 ? item.kobisMeta.rank : idx + 1;
    const titleKey = item.title.trim();
    const trailer = KNOWN_TRAILERS[titleKey];
    const delta = item.rankDelta;
    const deltaLabel =
      typeof delta === "number" && delta > 0
        ? ` ▲${delta}`
        : typeof delta === "number" && delta < 0
          ? ` ▼${Math.abs(delta)}`
          : "";

    return {
      rank,
      src: item.posterUrl || "",
      ...(trailer
        ? {
            youtubeId: trailer.youtubeId,
            startSec: trailer.startSec,
          }
        : {}),
      channelLabel: trailer?.channelLabel || `KOBIS 공식 집계 (${targetDate})${deltaLabel}`,
      title: `박스오피스 ${rank}위 · ${item.genre}`,
      tag: formatAudienceTag(item, rank),
      quote: summarizeQuote(item, rank),
      workTitle: titleKey,
      targetDate,
      audiCnt: item.kobisMeta?.audiCnt,
      rankDelta: typeof delta === "number" ? delta : 0,
    };
  });
}

export function timingSafeBearerCheck(
  authHeader: string | undefined,
  secret: string
): boolean {
  if (!authHeader || !secret) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
