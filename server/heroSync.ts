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

// ---------------------------------------------------------------------------
// Automatic Official YouTube Trailer Resolver (TMDB + Gemini Search + oEmbed)
// ---------------------------------------------------------------------------
interface CachedTrailerEntry {
  youtubeId: string | null;
  channelLabel?: string;
  startSec?: number;
  title?: string;
  checkedAt: number;
}

const TRAILER_CACHE_FILE = path.join(CACHE_DIR, "hero_trailers_cache.json");
const POSITIVE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const NEGATIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let trailerCacheMem: Record<string, CachedTrailerEntry> | null = null;

function loadTrailerCache(): Record<string, CachedTrailerEntry> {
  if (trailerCacheMem) return trailerCacheMem;
  try {
    if (fs.existsSync(TRAILER_CACHE_FILE)) {
      const raw = fs.readFileSync(TRAILER_CACHE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Record<string, CachedTrailerEntry>;
      if (parsed && typeof parsed === "object") {
        trailerCacheMem = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore malformed cache
  }
  trailerCacheMem = {};
  return trailerCacheMem;
}

function saveTrailerCache(cache: Record<string, CachedTrailerEntry>): void {
  trailerCacheMem = cache;
  try {
    ensureCacheDir();
    fs.writeFileSync(TRAILER_CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
  } catch {
    // Non-fatal on read-only environments
  }
}

export function extractYouTubeVideoIds(text: string): string[] {
  const ids = new Set<string>();
  const patterns = [
    /(?:youtube\.com\/watch\?[^"'\s]*?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/gi,
  ];
  for (const regex of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (m[1]) ids.add(m[1]);
    }
  }
  return Array.from(ids);
}

async function verifyYouTubeEmbeddable(
  videoId: string
): Promise<{ ok: boolean; title?: string; authorName?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      ok: true,
      title: data.title,
      authorName: data.author_name,
    };
  } catch {
    clearTimeout(timer);
    return { ok: false };
  }
}

// Fast public YouTube search fallback parsing official watch IDs when API search returns none
async function searchYouTubeHtmlForTrailer(
  query: string
): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.7",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const html = await res.text();
    const ids: string[] = [];
    const seen = new Set<string>();
    const regex = /"videoId":"([A-Za-z0-9_-]{11})"/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null && ids.length < 8) {
      const id = m[1];
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

function buildTitleTokens(movieTitle: string): string[] {
  const cleaned = movieTitle
    .replace(/극장판/g, " ")
    .replace(/[()[\]:!?·.,'""“”]/g, " ")
    .trim();
  const rawTokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  if (rawTokens.length > 0) return rawTokens.slice(0, 3);
  return cleaned ? [cleaned] : [];
}

function scoreTrailerCandidate(
  movieTitle: string,
  videoTitle: string,
  authorName: string
): number {
  const vLower = videoTitle.toLowerCase();
  const aLower = authorName.toLowerCase();
  let score = 0;

  // Reject clear non-trailers (reviews, reactions, full movie spoilers, shorts edits)
  if (/리뷰|해석|결말|요약|반응|reaction|review|ending explained|ost\s*가사|비하인드/i.test(vLower)) {
    score -= 25;
  }

  const tokens = buildTitleTokens(movieTitle);
  let matched = 0;
  for (const tk of tokens) {
    if (vLower.includes(tk.toLowerCase())) {
      score += 12;
      matched += 1;
    }
  }
  if (tokens.length > 0 && matched === 0) {
    score -= 20;
  }

  if (/공식|official|trailer|예고편|티저|teaser/i.test(vLower)) score += 10;
  if (/메인\s*예고편|official\s*trailer|1차\s*예고편|런칭\s*예고편/i.test(vLower)) score += 6;
  if (
    /공식|official|korea|cj\s*enm|warner|marvel|disney|sony|universal|netflix|plusm|롯데|쇼박스|넥스트|뉴|megabox|cgv/i.test(
      aLower
    )
  ) {
    score += 8;
  }
  return score;
}

export interface TrailerResolverDeps {
  getAiClient?: () => {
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
  } | undefined;
  resolveTmdbTrailer?: (item: MediaItem) => Promise<{ youtubeId: string; channelLabel: string } | null>;
}

async function resolveTrailerForMovie(
  item: MediaItem,
  deps: TrailerResolverDeps
): Promise<CachedTrailerEntry> {
  const title = item.title.trim();
  const known = KNOWN_TRAILERS[title];
  if (known) {
    return {
      youtubeId: known.youtubeId,
      channelLabel: known.channelLabel,
      startSec: known.startSec,
      checkedAt: Date.now(),
    };
  }

  // 1) TMDB official /videos endpoint (when TMDB_API_KEY & tmdbId exist)
  if (deps.resolveTmdbTrailer) {
    try {
      const tmdbHit = await deps.resolveTmdbTrailer(item);
      if (tmdbHit?.youtubeId) {
        const verified = await verifyYouTubeEmbeddable(tmdbHit.youtubeId);
        if (verified.ok) {
          return {
            youtubeId: tmdbHit.youtubeId,
            channelLabel: verified.authorName || tmdbHit.channelLabel || "공식 예고편",
            startSec: 8,
            title: verified.title,
            checkedAt: Date.now(),
          };
        }
      }
    } catch {
      // Fall through to Gemini Search Grounding
    }
  }

  const candidateIds = new Set<string>();

  // 2) Gemini Interactions API + Google Search Grounding (gemini-helium)
  const ai = deps.getAiClient?.();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: `영화 "${title}" (${item.year || ""})의 공식 메인 예고편 또는 공식 티저 YouTube URL 2~3개만 찾아줘. 반드시 youtube.com/watch?v= 또는 youtu.be/ 형식의 공식 배급사·제작사 영상 URL만 포함해.`,
        tools: [{ type: "google_search" }],
        store: false,
      });

      for (const id of extractYouTubeVideoIds(interaction.output_text || "")) {
        candidateIds.add(id);
      }
      for (const step of interaction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url) {
                for (const id of extractYouTubeVideoIds(ann.url)) {
                  candidateIds.add(id);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn(
        `[HeroSync] Gemini trailer search failed for "${title}":`,
        err instanceof Error ? err.message : err
      );
    }
  }

  // 3) Public YouTube search fallback if Gemini found fewer than 2 candidates
  if (candidateIds.size < 2) {
    const htmlIds = await searchYouTubeHtmlForTrailer(`${title} 공식 예고편`);
    for (const id of htmlIds) {
      candidateIds.add(id);
    }
  }

  // Verify candidates via YouTube oEmbed and pick highest official match
  const listToVerify = Array.from(candidateIds).slice(0, 8);
  let best: {
    youtubeId: string;
    score: number;
    authorName: string;
    title: string;
  } | null = null;

  for (const vid of listToVerify) {
    const info = await verifyYouTubeEmbeddable(vid);
    if (!info.ok || !info.title) continue;
    const score = scoreTrailerCandidate(title, info.title, info.authorName || "");
    if (!best || score > best.score) {
      best = {
        youtubeId: vid,
        score,
        authorName: info.authorName || "YouTube 공식",
        title: info.title,
      };
    }
  }

  if (best && best.score >= 8) {
    return {
      youtubeId: best.youtubeId,
      channelLabel: `${best.authorName}`,
      startSec: 8,
      title: best.title,
      checkedAt: Date.now(),
    };
  }

  return {
    youtubeId: null,
    checkedAt: Date.now(),
  };
}

let trailerEnrichInFlight: Promise<HeroSceneItem[]> | null = null;

export async function enrichHeroScenesWithTrailers(
  scenes: HeroSceneItem[],
  sourceItems: MediaItem[],
  deps: TrailerResolverDeps
): Promise<HeroSceneItem[]> {
  if (scenes.length === 0) return scenes;
  if (trailerEnrichInFlight) return trailerEnrichInFlight;

  const run = async (): Promise<HeroSceneItem[]> => {
    const cache = loadTrailerCache();
    let cacheDirty = false;
    const now = Date.now();
    const itemByTitle = new Map(sourceItems.map((it) => [it.title.trim(), it]));

    const enriched = await Promise.all(
      scenes.map(async (scene) => {
        if (scene.youtubeId) return scene;
        const key = scene.workTitle.trim();
        const cached = cache[key];
        const isFresh =
          cached &&
          now - cached.checkedAt <
            (cached.youtubeId ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS);

        let entry: CachedTrailerEntry;
        if (isFresh) {
          entry = cached;
        } else {
          const matchedItem = itemByTitle.get(key) ?? ({
            id: key,
            title: key,
            originalTitle: key,
            type: "영화",
            year: new Date().getFullYear(),
            platforms: ["극장"],
            genre: "드라마·휴먼",
            runtimeLabel: "",
            viewershipMetric: scene.tag,
            popularityIndex: 90,
            ratingPercent: 0,
            rankDelta: scene.rankDelta ?? 0,
            funScore: 80,
            axes: { immersion: 80, tension: 80, humor: 60, emotion: 70, rewatch: 70, pacing: 80 },
            moods: ["짜릿한 긴장감"],
            situations: ["연인·친구와 함께"],
            criticSummary: scene.quote,
            pros: [],
            cons: [],
            sampleReviews: [],
          } as MediaItem);
          entry = await resolveTrailerForMovie(matchedItem, deps);
          cache[key] = entry;
          cacheDirty = true;
        }

        if (entry.youtubeId) {
          return {
            ...scene,
            youtubeId: entry.youtubeId,
            startSec: entry.startSec ?? 8,
            channelLabel: entry.channelLabel || scene.channelLabel,
          };
        }
        return scene;
      })
    );

    if (cacheDirty) {
      saveTrailerCache(cache);
    }
    return enriched;
  };

  trailerEnrichInFlight = run().finally(() => {
    trailerEnrichInFlight = null;
  });
  return trailerEnrichInFlight;
}
