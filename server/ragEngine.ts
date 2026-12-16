import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { GoogleGenAI } from "@google/genai";
import { KOREAN_CATALOG } from "../src/data/koreanCatalog";
import { KOREAN_ARCHIVE_20Y } from "../src/data/koreanArchive20Y";
import type {
  DailySnapshotPoint,
  GenreOption,
  MediaItem,
  PlatformName,
  RagEvidenceRef,
} from "../src/types/media";

import type { KmdbIndexedWork } from "./kmdbStreamParser";

const EMBEDDING_MODEL = "gemini-embedding-2";
const CACHE_DIR = process.env.VERCEL
  ? "/tmp/.rag-cache"
  : path.resolve(process.cwd(), ".rag-cache");
const CACHE_FILE = path.join(CACHE_DIR, "rag_store.json");
const KMDB_CACHE_FILE = path.join(CACHE_DIR, "kmdb_index.json");

export interface FactChunk {
  chunkId: string;
  workId: string;
  workTitle: string;
  chunkType: RagEvidenceRef["chunkType"];
  content: string;
  sourceName: string;
  sourceUrl?: string;
  capturedAt: string;
  contentHash: string;
}

export interface RagCandidateWork {
  work: MediaItem;
  score: number;
  vectorScore: number;
  lexicalScore: number;
  matchedChunks: FactChunk[];
  sourceSummary: string;
}

interface PersistedRagStore {
  version: number;
  works: Record<string, MediaItem>;
  snapshots: Record<string, DailySnapshotPoint>; // key: `${normalizedWorkKey}__${snapshotDate}`
  embeddings: Record<string, { hash: string; vector: number[] }>;
}

interface PersistedKmdbIndex {
  version: number;
  lastSyncedAt: string | null;
  sourceFiles: string[];
  lastHeaderMap: Record<string, string>;
  works: KmdbIndexedWork[];
}

function getKstDateString(date = new Date()): string {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

export function normalizeWorkKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\s·:\-!?,.()[\]'"‘’“”]/g, "");
}

function hashText(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 16);
}

function tokenizeKorean(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();
  if (!cleaned) return [];
  const words = cleaned.split(/\s+/).filter((w) => w.length >= 2);
  const tokens = new Set<string>(words);
  for (const word of words) {
    if (word.length >= 3) {
      for (let i = 0; i <= word.length - 2; i++) {
        tokens.add(word.slice(i, i + 2));
      }
    }
  }
  return Array.from(tokens);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function deriveSourceSummary(work: MediaItem): string {
  if (work.sourceSummary && work.sourceSummary.trim()) return work.sourceSummary.trim();
  if (work.netflixTop10Meta && work.tmdbMeta) {
    return `Netflix 한국 TOP 10 (${work.netflixTop10Meta.category} ${work.netflixTop10Meta.rank}위) · TMDB ★${work.tmdbMeta.voteAverage}`;
  }
  if (work.netflixTop10Meta) {
    return `Netflix 한국 공식 TOP 10 · ${work.netflixTop10Meta.category} ${work.netflixTop10Meta.rank}위`;
  }
  if (work.kobisMeta && work.tmdbMeta) {
    return `KOBIS ${work.kobisMeta.rank}위 · TMDB ★${work.tmdbMeta.voteAverage}`;
  }
  if (work.kobisMeta) {
    return `KOBIS 일별 박스오피스 ${work.kobisMeta.rank}위 · ${work.kobisMeta.targetDate}`;
  }
  if (work.tmdbMeta) {
    return `TMDB ★${work.tmdbMeta.voteAverage}/10 · 평가 ${work.tmdbMeta.voteCount.toLocaleString()}명`;
  }
  if (work.groundingSources && work.groundingSources.length > 0) {
    return `웹 검색 검증 ${work.groundingSources.length}건 · ${work.verifiedAt ?? getKstDateString()}`;
  }
  if (work.sampleReviews.length > 0) {
    return `${work.sampleReviews[0].source} · 큐레이션 DB`;
  }
  return `CineMetric 20년 작품 DB · ${work.year}`;
}

function buildWorkChunks(work: MediaItem): FactChunk[] {
  const workKey = normalizeWorkKey(work.title) || work.id;
  const isStaticCurated =
    !work.isUserSearched &&
    !work.kobisMeta &&
    !work.id.startsWith("tmdb-") &&
    !work.netflixTop10Meta;
  const liveCapturedAt = work.verifiedAt ?? work.kobisMeta?.targetDate ?? getKstDateString();
  const curatedCapturedAt = `${work.year} 큐레이션 DB`;
  const overviewCapturedAt = isStaticCurated ? curatedCapturedAt : liveCapturedAt;
  const chunks: FactChunk[] = [];

  const overviewText = [
    `${work.title} (${work.originalTitle}, ${work.year})`,
    `유형: ${work.type}, 장르: ${work.genre}, 플랫폼: ${work.platforms.join(", ")}`,
    `분위기: ${work.moods.join(", ")}, 추천 상황: ${work.situations.join(", ")}`,
    `흥행·시청률: ${work.viewershipMetric}`,
    `요약: ${work.criticSummary}`,
  ].join(" | ");

  chunks.push({
    chunkId: `${workKey}__overview`,
    workId: work.id,
    workTitle: work.title,
    chunkType: "overview",
    content: overviewText,
    sourceName: work.kobisMeta
      ? "KOBIS 영화 메타"
      : work.netflixTop10Meta
      ? "Netflix Tudum 공식 TOP 10"
      : "CineMetric 작품 DB",
    capturedAt: overviewCapturedAt,
    contentHash: hashText(overviewText),
  });

  if (work.netflixTop10Meta) {
    const nf = work.netflixTop10Meta;
    const nfText = `Netflix 한국 공식 TOP 10 (${nf.fetchedAt}) · ${nf.category} ${nf.rank}위 · ${nf.weeksInTop10}주 연속 TOP 10 진입`;
    chunks.push({
      chunkId: `${workKey}__netflix_top10`,
      workId: work.id,
      workTitle: work.title,
      chunkType: "netflix_top10",
      content: nfText,
      sourceName: "Netflix Tudum 한국 공식 TOP 10",
      sourceUrl: nf.sourceUrl,
      capturedAt: nf.fetchedAt,
      contentHash: hashText(nfText),
    });
  }

  if (work.kobisMeta) {
    const kobisText = `KOBIS 박스오피스(${work.kobisMeta.targetDate}) ${work.kobisMeta.rank}위 · 일일 관객 ${work.kobisMeta.audiCnt.toLocaleString()}명 · 누적 관객 ${work.kobisMeta.totalAudiCnt.toLocaleString()}명 · 감독 ${work.kobisMeta.director || "미상"} · 개봉 ${work.kobisMeta.openDt}`;
    chunks.push({
      chunkId: `${workKey}__kobis`,
      workId: work.id,
      workTitle: work.title,
      chunkType: "kobis_stat",
      content: kobisText,
      sourceName: "영화진흥위원회 KOBIS",
      sourceUrl: "https://www.kobis.or.kr/kobis/business/stat/boxs/findDailyBoxOfficeList.do",
      capturedAt: work.kobisMeta.targetDate || liveCapturedAt,
      contentHash: hashText(kobisText),
    });
  }

  if (work.tmdbMeta) {
    const tmdbText = `TMDB 공식 데이터: ${work.title} (${work.year}) · 평점 ★${work.tmdbMeta.voteAverage}/10 (${work.tmdbMeta.voteCount.toLocaleString()}명 참여) · 인기도 ${Math.round(work.tmdbMeta.popularity)} · 한국 시청 플랫폼: ${work.platforms.join(", ")}${work.tmdbMeta.releaseDate ? ` · 공개일 ${work.tmdbMeta.releaseDate}` : ""}`;
    chunks.push({
      chunkId: `${workKey}__tmdb`,
      workId: work.id,
      workTitle: work.title,
      chunkType: "tmdb_meta",
      content: tmdbText,
      sourceName: "TMDB (The Movie Database)",
      sourceUrl: work.tmdbMeta.tmdbUrl,
      capturedAt: liveCapturedAt,
      contentHash: hashText(tmdbText),
    });
  }

  if (work.pros.length > 0 || work.cons.length > 0) {
    const pcText = `호평 포인트: ${work.pros.join("; ") || "없음"} / 호불호·참고: ${work.cons.join("; ") || "없음"}`;
    chunks.push({
      chunkId: `${workKey}__proscons`,
      workId: work.id,
      workTitle: work.title,
      chunkType: "pros_cons",
      content: pcText,
      sourceName: work.isUserSearched ? "웹 리뷰 종합" : "큐레이션 리뷰 분석",
      capturedAt: overviewCapturedAt,
      contentHash: hashText(pcText),
    });
  }

  work.sampleReviews.slice(0, 3).forEach((rev, idx) => {
    const revText = `[${rev.sentiment}] (${rev.source}) ${rev.quote}`;
    chunks.push({
      chunkId: `${workKey}__rev_${idx}`,
      workId: work.id,
      workTitle: work.title,
      chunkType: "review_quote",
      content: revText,
      sourceName: rev.source,
      sourceUrl: work.groundingSources?.[idx]?.uri,
      capturedAt: work.isUserSearched ? liveCapturedAt : curatedCapturedAt,
      contentHash: hashText(revText),
    });
  });

  (work.groundingSources ?? []).slice(0, 4).forEach((src, idx) => {
    const srcText = `실시간 웹 검색 검증 출처: ${src.title} (${work.title} ${work.viewershipMetric})`;
    chunks.push({
      chunkId: `${workKey}__web_${idx}`,
      workId: work.id,
      workTitle: work.title,
      chunkType: "web_grounding",
      content: srcText,
      sourceName: src.title,
      sourceUrl: src.uri,
      capturedAt: liveCapturedAt,
      contentHash: hashText(srcText),
    });
  });

  return chunks;
}

class RagFactEngine {
  private store: PersistedRagStore = {
    version: 1,
    works: {},
    snapshots: {},
    embeddings: {},
  };
  private chunksByWorkKey = new Map<string, FactChunk[]>();
  private kmdbStore: PersistedKmdbIndex = {
    version: 1,
    lastSyncedAt: null,
    sourceFiles: [],
    lastHeaderMap: {},
    works: [],
  };
  private kmdbById = new Map<string, number>();
  private kmdbTokenIndex = new Map<string, number[]>();
  private initialized = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private kmdbSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private embeddingDisabledUntil = 0;

  ensureInitialized() {
    if (this.initialized) return;
    this.initialized = true;

    try {
      if (fs.existsSync(CACHE_FILE)) {
        const raw = fs.readFileSync(CACHE_FILE, "utf8");
        const parsed = JSON.parse(raw) as Partial<PersistedRagStore>;
        if (parsed && typeof parsed === "object") {
          this.store.works = parsed.works ?? {};
          this.store.snapshots = parsed.snapshots ?? {};
          this.store.embeddings = parsed.embeddings ?? {};
        }
      }
    } catch {
      // Ignore corrupt cache and rebuild from seed corpus
    }

    try {
      if (fs.existsSync(KMDB_CACHE_FILE)) {
        const raw = fs.readFileSync(KMDB_CACHE_FILE, "utf8");
        const parsed = JSON.parse(raw) as Partial<PersistedKmdbIndex>;
        if (parsed && Array.isArray(parsed.works)) {
          this.kmdbStore = {
            version: 1,
            lastSyncedAt: typeof parsed.lastSyncedAt === "string" ? parsed.lastSyncedAt : null,
            sourceFiles: Array.isArray(parsed.sourceFiles) ? parsed.sourceFiles : [],
            lastHeaderMap:
              parsed.lastHeaderMap && typeof parsed.lastHeaderMap === "object"
                ? parsed.lastHeaderMap
                : {},
            works: parsed.works,
          };
          this.rebuildKmdbTokenIndex();
        }
      }
    } catch {
      // Ignore corrupt KMDb index cache
    }

    // Idempotently seed 54 curated works (18 recent + 36 20-year archive)
    for (const item of [...KOREAN_CATALOG, ...KOREAN_ARCHIVE_20Y]) {
      const key = normalizeWorkKey(item.title);
      if (!key) continue;
      const existing = this.store.works[key];
      const hasLiveRank = Boolean(existing?.kobisMeta || existing?.netflixTop10Meta || existing?.isUserSearched);
      const merged: MediaItem = existing
        ? {
            ...item,
            ...existing,
            viewershipMetric: hasLiveRank ? existing.viewershipMetric : item.viewershipMetric,
            popularityIndex: hasLiveRank ? existing.popularityIndex : item.popularityIndex,
            verifiedAt: hasLiveRank ? existing.verifiedAt : undefined,
            posterUrl: existing.posterUrl || item.posterUrl,
            kobisMeta: existing.kobisMeta || item.kobisMeta,
            netflixTop10Meta: existing.netflixTop10Meta,
            sourceSummary: deriveSourceSummary({
              ...item,
              ...existing,
              sourceSummary: hasLiveRank ? existing.sourceSummary : undefined,
            }),
          }
        : {
            ...item,
            sourceSummary: deriveSourceSummary(item),
          };
      const chunks = buildWorkChunks(merged);
      merged.evidenceRefs = chunks.slice(0, 6).map((c) => ({
        sourceName: c.sourceName,
        chunkType: c.chunkType,
        snippet: c.content.slice(0, 240),
        capturedAt: c.capturedAt,
        ...(c.sourceUrl ? { sourceUrl: c.sourceUrl } : {}),
      }));
      this.store.works[key] = merged;
    }

    this.rebuildChunkIndex();
    this.schedulePersist();
  }

  private rebuildChunkIndex() {
    this.chunksByWorkKey.clear();
    for (const [key, work] of Object.entries(this.store.works)) {
      this.chunksByWorkKey.set(key, buildWorkChunks(work));
    }
  }

  private rebuildKmdbTokenIndex() {
    this.kmdbById.clear();
    this.kmdbTokenIndex.clear();
    for (let idx = 0; idx < this.kmdbStore.works.length; idx++) {
      const w = this.kmdbStore.works[idx];
      this.kmdbById.set(w.kmdbId, idx);
      const tokenText = [w.title, w.originalTitle, w.director, w.company, w.country, w.year ? String(w.year) : "", w.genreRaw]
        .filter(Boolean)
        .join(" ");
      const tokens = tokenizeKorean(tokenText);
      for (const tok of tokens) {
        let arr = this.kmdbTokenIndex.get(tok);
        if (!arr) {
          arr = [idx];
          this.kmdbTokenIndex.set(tok, arr);
        } else if (arr.length < 4000 && arr[arr.length - 1] !== idx) {
          arr.push(idx);
        }
      }
    }
  }

  private schedulePersist() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        if (!fs.existsSync(CACHE_DIR)) {
          fs.mkdirSync(CACHE_DIR, { recursive: true });
        }
        fs.writeFileSync(CACHE_FILE, JSON.stringify(this.store), "utf8");
      } catch {
        // Non-fatal in read-only or ephemeral filesystem
      }
    }, 350);
  }

  private schedulePersistKmdb() {
    if (this.kmdbSaveTimer) return;
    this.kmdbSaveTimer = setTimeout(() => {
      this.kmdbSaveTimer = null;
      try {
        if (!fs.existsSync(CACHE_DIR)) {
          fs.mkdirSync(CACHE_DIR, { recursive: true });
        }
        fs.writeFileSync(KMDB_CACHE_FILE, JSON.stringify(this.kmdbStore), "utf8");
      } catch {
        // Non-fatal in read-only or ephemeral filesystem
      }
    }, 250);
  }

  upsertWork(item: MediaItem, ai?: GoogleGenAI): MediaItem {
    this.ensureInitialized();
    const key = normalizeWorkKey(item.title);
    if (!key) return item;

    const prev = this.store.works[key];
    const today = getKstDateString();
    const mergedPlatforms =
      prev?.platforms || item.platforms
        ? Array.from(new Set<PlatformName>([...(item.platforms ?? []), ...(prev?.platforms ?? [])]))
        : [];
    const merged: MediaItem = {
      ...(prev ?? {}),
      ...item,
      platforms: mergedPlatforms.length > 0 ? mergedPlatforms : item.platforms,
      posterUrl: item.posterUrl || prev?.posterUrl,
      posterLicenseNote: item.posterLicenseNote || prev?.posterLicenseNote,
      kobisMeta: item.kobisMeta ?? prev?.kobisMeta,
      tmdbMeta: item.tmdbMeta ?? prev?.tmdbMeta,
      netflixTop10Meta:
        "netflixTop10Meta" in item ? item.netflixTop10Meta : prev?.netflixTop10Meta,
      groundingSources:
        item.groundingSources && item.groundingSources.length > 0
          ? item.groundingSources
          : prev?.groundingSources,
      verifiedAt:
        item.verifiedAt ??
        (item.kobisMeta || item.netflixTop10Meta || item.isUserSearched || item.id.startsWith("tmdb-")
          ? today
          : prev?.verifiedAt),
      sourceSummary:
        item.sourceSummary ??
        deriveSourceSummary({
          ...item,
          kobisMeta: item.kobisMeta ?? prev?.kobisMeta,
          tmdbMeta: item.tmdbMeta ?? prev?.tmdbMeta,
          netflixTop10Meta:
            "netflixTop10Meta" in item ? item.netflixTop10Meta : prev?.netflixTop10Meta,
        }),
    };

    const chunks = buildWorkChunks(merged);
    merged.evidenceRefs = chunks.slice(0, 6).map((c) => ({
      sourceName: c.sourceName,
      chunkType: c.chunkType,
      snippet: c.content.slice(0, 240),
      capturedAt: c.capturedAt,
      ...(c.sourceUrl ? { sourceUrl: c.sourceUrl } : {}),
    }));

    this.store.works[key] = merged;
    this.chunksByWorkKey.set(key, chunks);
    this.schedulePersist();

    if (ai) {
      void this.warmChunkEmbeddings(ai, chunks).catch(() => {});
    }
    return merged;
  }

  upsertManyWorks(items: MediaItem[], ai?: GoogleGenAI) {
    this.ensureInitialized();
    const newChunks: FactChunk[] = [];
    for (const item of items) {
      const key = normalizeWorkKey(item.title);
      if (!key) continue;
      const saved = this.upsertWork(item);
      const chunks = this.chunksByWorkKey.get(key) ?? [];
      if (chunks[0]) newChunks.push(chunks[0]);
      void saved;
    }
    if (ai && newChunks.length > 0) {
      void this.warmChunkEmbeddings(ai, newChunks.slice(0, 20)).catch(() => {});
    }
  }

  recordDailySnapshots(items: MediaItem[], snapshotDate: string, sourceLabel: string): DailySnapshotPoint[] {
    this.ensureInitialized();
    const recorded: DailySnapshotPoint[] = [];
    for (const item of items) {
      const workKey = normalizeWorkKey(item.title) || item.id;
      const snapKey = `${workKey}__${snapshotDate}`;
      const point: DailySnapshotPoint = {
        workId: item.id,
        title: item.title,
        snapshotDate,
        rank: Math.round(item.kobisMeta?.rank ?? 0),
        audiCnt: Math.round(item.kobisMeta?.audiCnt ?? 0),
        totalAudiCnt: Math.round(item.kobisMeta?.totalAudiCnt ?? 0),
        popularityIndex: Math.round(item.popularityIndex * 10) / 10,
        funScore: Math.round(item.funScore * 10) / 10,
        rankDelta: Math.round(item.rankDelta ?? 0),
        sourceLabel,
      };
      this.store.snapshots[snapKey] = point;
      recorded.push(point);
    }
    this.schedulePersist();
    return recorded;
  }

  getSnapshots(titlesOrIds?: string[]): DailySnapshotPoint[] {
    this.ensureInitialized();
    const all = Object.values(this.store.snapshots);
    if (!titlesOrIds || titlesOrIds.length === 0) {
      return all.sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
    }
    const keys = new Set(titlesOrIds.map((t) => normalizeWorkKey(t)));
    const ids = new Set(titlesOrIds);
    return all
      .filter((s) => ids.has(s.workId) || keys.has(normalizeWorkKey(s.title)))
      .sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  }

  ingestKmdbWorks(
    works: KmdbIndexedWork[],
    meta: { sourceFile: string; headerMap: Record<string, string>; totalRows: number }
  ) {
    this.ensureInitialized();
    let newlyAdded = 0;
    let mergedExisting = 0;

    for (const incoming of works) {
      const existingIdx = this.kmdbById.get(incoming.kmdbId);
      if (existingIdx === undefined) {
        this.kmdbById.set(incoming.kmdbId, this.kmdbStore.works.length);
        this.kmdbStore.works.push(incoming);
        newlyAdded += 1;
      } else {
        const cur = this.kmdbStore.works[existingIdx];
        this.kmdbStore.works[existingIdx] = {
          ...cur,
          title: cur.title || incoming.title,
          originalTitle: cur.originalTitle || incoming.originalTitle,
          director: cur.director || incoming.director,
          actors: cur.actors || incoming.actors,
          country: cur.country || incoming.country,
          year: cur.year || incoming.year,
          company: cur.company || incoming.company,
          genreRaw: cur.genreRaw || incoming.genreRaw,
          runtime: cur.runtime || incoming.runtime,
          plot: incoming.plot || cur.plot,
          keywords: incoming.keywords || cur.keywords,
          posterUrl: incoming.posterUrl || cur.posterUrl,
          kmdbUrl: cur.kmdbUrl || incoming.kmdbUrl,
          categories: Array.from(new Set([...cur.categories, ...incoming.categories])).slice(0, 6),
          subCategories: Array.from(new Set([...cur.subCategories, ...incoming.subCategories])).slice(0, 8),
          formats: Array.from(new Set([...cur.formats, ...incoming.formats])).slice(0, 8),
          languages: Array.from(new Set([...cur.languages, ...incoming.languages])).slice(0, 6),
          archiveCodes: Array.from(new Set([...cur.archiveCodes, ...incoming.archiveCodes])).slice(0, 4),
          holdingCount: Math.max(cur.holdingCount, incoming.holdingCount),
          sourceFile: incoming.sourceFile,
          indexedAt: incoming.indexedAt,
        };
        mergedExisting += 1;
      }
    }

    const nowIso = new Date().toISOString();
    this.kmdbStore.lastSyncedAt = nowIso;
    if (!this.kmdbStore.sourceFiles.includes(meta.sourceFile)) {
      this.kmdbStore.sourceFiles.push(meta.sourceFile);
    }
    if (Object.keys(meta.headerMap).length > 0) {
      this.kmdbStore.lastHeaderMap = meta.headerMap;
    }

    this.rebuildKmdbTokenIndex();
    this.schedulePersistKmdb();

    return {
      totalKmdbWorks: this.kmdbStore.works.length,
      newlyAdded,
      mergedExisting,
      totalRowsProcessed: meta.totalRows,
      syncedAt: nowIso,
    };
  }

  searchKmdbArchive(query: string, limit = 16): Array<{ work: KmdbIndexedWork; score: number }> {
    this.ensureInitialized();
    if (this.kmdbStore.works.length === 0) return [];
    const trimmed = query.trim();
    if (!trimmed) {
      return this.kmdbStore.works.slice(0, limit).map((work) => ({ work, score: 0.5 }));
    }

    const tokens = tokenizeKorean(trimmed);
    const normQuery = normalizeWorkKey(trimmed);
    const scores = new Map<number, number>();

    for (const tok of tokens) {
      const postings = this.kmdbTokenIndex.get(tok);
      if (!postings) continue;
      for (const idx of postings) {
        scores.set(idx, (scores.get(idx) ?? 0) + 1);
      }
    }

    // Sort candidate indices by token overlap first, then refine top 80
    const candidateEntries = Array.from(scores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 80);

    const ranked = candidateEntries.map(([idx, hitCount]) => {
      const w = this.kmdbStore.works[idx];
      const normTitle = normalizeWorkKey(w.title);
      let s = tokens.length > 0 ? hitCount / Math.max(2, tokens.length) : 0.3;
      if (normQuery && normTitle === normQuery) s += 1.5;
      else if (normQuery && normTitle.includes(normQuery)) s += 0.7;
      if (w.director && trimmed.includes(w.director)) s += 0.6;
      if (w.subCategories.includes("본편")) s += 0.15;
      if (w.holdingCount > 1) s += Math.min(0.15, w.holdingCount * 0.02);
      return { work: w, score: Math.min(2.5, s) };
    });

    ranked.sort((a, b) => b.score - a.score);
    return ranked.slice(0, limit);
  }

  kmdbWorkToMediaItem(k: KmdbIndexedWork): MediaItem {
    const rawGenre = k.genreRaw ?? "";
    const genre: Exclude<GenreOption, "전체"> = /액션|범죄|전쟁/.test(rawGenre)
      ? "범죄·액션"
      : /스릴러|미스터리|공포/.test(rawGenre)
      ? "스릴러·오컬트"
      : /SF|판타지|애니메이션/.test(rawGenre)
      ? "판타지·SF"
      : /로맨스|멜로|코미디/.test(rawGenre)
      ? "로맨스·코미디"
      : "드라마·휴먼";

    const yearVal = k.year || 2000;
    const directorStr = k.director ? `감독 ${k.director}` : "감독 정보 없음";
    const companyStr = k.company ? `제작 ${k.company}` : "";
    const formatsStr = k.formats.length > 0 ? k.formats.join(", ") : k.categories.join(", ");
    const metricParts = [
      `KMDb 소장 ${k.holdingCount}건`,
      formatsStr ? `매체 ${formatsStr}` : "",
      k.country || "",
    ].filter(Boolean);

    const summary =
      k.plot ||
      `한국영상자료원(KMDb) ${yearVal > 0 ? `${yearVal}년 ` : ""}등재 작품 (${directorStr}${
        companyStr ? ` · ${companyStr}` : ""
      }).`;

    const evidenceSnippet = [
      `${k.title}${yearVal ? ` (${yearVal})` : ""}`,
      directorStr,
      k.country ? `제작국가 ${k.country}` : "",
      companyStr,
      formatsStr ? `소장매체 ${formatsStr}` : "",
      k.archiveCodes.length > 0 ? `관리번호 ${k.archiveCodes.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    return {
      id: k.kmdbId,
      title: k.title,
      originalTitle: k.originalTitle || k.title,
      type: "영화",
      year: yearVal,
      platforms: ["극장"],
      genre,
      runtimeLabel: k.runtime ? `${k.runtime}` : "아카이브 소장",
      posterUrl: k.posterUrl,
      posterLicenseNote: "한국영상자료원(KMDb) 공공누리 1유형",
      viewershipMetric: metricParts.join(" · "),
      popularityIndex: Math.min(92, 70 + Math.min(20, k.holdingCount * 2)),
      ratingPercent: 0,
      rankDelta: 0,
      funScore: 80,
      axes: {
        immersion: 82,
        tension: 70,
        humor: 52,
        emotion: 80,
        rewatch: 78,
        pacing: 74,
      },
      moods: ["깊은 여운·감동"],
      situations: ["혼자 야식 먹으며"],
      criticSummary: summary,
      pros: [
        `한국영상자료원(KMDb) 공식 소장 아카이브 등재 (${k.holdingCount}건)`,
        `${directorStr}${k.country ? ` · ${k.country}` : ""}${companyStr ? ` · ${companyStr}` : ""}`,
      ],
      cons: formatsStr ? [`소장 매체: ${formatsStr}`] : [],
      sampleReviews: [],
      groundingSources: k.kmdbUrl
        ? [{ title: `KMDb 상세정보 (${k.title})`, uri: k.kmdbUrl }]
        : [],
      sourceSummary: `한국영상자료원(KMDb) 소장DB · ${yearVal || "연도미상"}`,
      verifiedAt: k.indexedAt.slice(0, 10),
      evidenceRefs: [
        {
          sourceName: "한국영상자료원(KMDb)",
          chunkType: "kmdb_archive",
          snippet: evidenceSnippet.slice(0, 240),
          capturedAt: k.indexedAt.slice(0, 10),
          ...(k.kmdbUrl ? { sourceUrl: k.kmdbUrl } : {}),
        },
      ],
    };
  }

  getCorpusStats() {
    this.ensureInitialized();
    const distinctDates = new Set(
      Object.values(this.store.snapshots).map((s) => s.snapshotDate)
    );
    return {
      totalWorks: Object.keys(this.store.works).length + this.kmdbStore.works.length,
      coreWorks: Object.keys(this.store.works).length,
      kmdbWorks: this.kmdbStore.works.length,
      kmdbLastSyncedAt: this.kmdbStore.lastSyncedAt,
      kmdbSourceFiles: this.kmdbStore.sourceFiles,
      kmdbHeaderMap: this.kmdbStore.lastHeaderMap,
      totalChunks:
        Array.from(this.chunksByWorkKey.values()).reduce((sum, arr) => sum + arr.length, 0) +
        this.kmdbStore.works.length,
      embeddedChunks: Object.keys(this.store.embeddings).length,
      snapshotDays: distinctDates.size,
      totalSnapshots: Object.keys(this.store.snapshots).length,
    };
  }

  getAllWorks(): MediaItem[] {
    this.ensureInitialized();
    return Object.values(this.store.works);
  }

  private async embedTexts(ai: GoogleGenAI, texts: string[]): Promise<number[][]> {
    if (texts.length === 0 || Date.now() < this.embeddingDisabledUntil) {
      return [];
    }
    try {
      const result = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: texts,
      });
      const embeddings = (result as { embeddings?: Array<{ values?: number[] }> }).embeddings ?? [];
      return embeddings.map((e) => e.values ?? []);
    } catch {
      // Back off for 90s on quota or transient embedding outage while lexical hybrid keeps running
      this.embeddingDisabledUntil = Date.now() + 90_000;
      return [];
    }
  }

  private async warmChunkEmbeddings(ai: GoogleGenAI, chunks: FactChunk[]) {
    const missing = chunks.filter((c) => {
      const cached = this.store.embeddings[c.chunkId];
      return !cached || cached.hash !== c.contentHash || cached.vector.length === 0;
    });
    if (missing.length === 0) return;

    const batch = missing.slice(0, 16);
    const vectors = await this.embedTexts(
      ai,
      batch.map((c) => c.content)
    );
    if (vectors.length !== batch.length) return;

    for (let i = 0; i < batch.length; i++) {
      if (vectors[i] && vectors[i].length > 0) {
        this.store.embeddings[batch[i].chunkId] = {
          hash: batch[i].contentHash,
          vector: vectors[i],
        };
      }
    }
    this.schedulePersist();
  }

  async retrieveHybridContext(params: {
    ai: GoogleGenAI;
    query: string;
    mood?: string;
    genre?: string;
    situation?: string;
    platform?: string;
    excludedTitles?: string[];
    limit?: number;
  }): Promise<RagCandidateWork[]> {
    this.ensureInitialized();
    const {
      ai,
      query,
      mood = "전체",
      genre = "전체",
      situation = "전체",
      platform = "전체",
      excludedTitles = [],
      limit = 18,
    } = params;

    const excludedSet = new Set(excludedTitles.map((t) => normalizeWorkKey(t)));
    const allWorks = Object.values(this.store.works);

    // Structured SQL-like filtering before vector ranking
    let candidates = allWorks.filter((w) => {
      const key = normalizeWorkKey(w.title);
      if (excludedSet.has(key)) return false;
      if (genre && genre !== "전체" && genre !== "상관없음" && w.genre !== genre) {
        return false;
      }
      if (
        platform &&
        platform !== "전체" &&
        platform !== "상관없음" &&
        !w.platforms.includes(platform as PlatformName)
      ) {
        return false;
      }
      return true;
    });

    // Relax strict filter if too narrow
    if (candidates.length < 10) {
      candidates = allWorks.filter((w) => !excludedSet.has(normalizeWorkKey(w.title)));
    }

    const combinedQuery = [query, mood !== "상관없음" ? mood : "", genre !== "전체" ? genre : "", situation !== "상관없음" ? situation : ""]
      .filter(Boolean)
      .join(" ");

    const queryTokens = tokenizeKorean(combinedQuery);
    const overviewChunks = candidates
      .map((w) => {
        const key = normalizeWorkKey(w.title);
        return (this.chunksByWorkKey.get(key) ?? [])[0];
      })
      .filter((c): c is FactChunk => Boolean(c));

    // Warm missing overview embeddings lazily (bounded to 16 per turn)
    await this.warmChunkEmbeddings(ai, overviewChunks);
    const [queryVector] = await this.embedTexts(ai, [combinedQuery || "추천 영화 시리즈"]);

    const scored: RagCandidateWork[] = candidates.map((work) => {
      const key = normalizeWorkKey(work.title);
      const chunks = this.chunksByWorkKey.get(key) ?? [];

      // Lexical & structured preference score
      const haystack = `${work.title} ${work.originalTitle} ${work.genre} ${work.moods.join(" ")} ${work.situations.join(" ")} ${work.criticSummary} ${work.pros.join(" ")}`.toLowerCase();
      let tokenHits = 0;
      for (const tok of queryTokens) {
        if (haystack.includes(tok)) tokenHits += 1;
      }
      let lexicalScore = queryTokens.length > 0 ? Math.min(1, tokenHits / Math.max(4, queryTokens.length * 0.45)) : 0.4;
      if (mood && mood !== "전체" && mood !== "상관없음" && work.moods.includes(mood as MediaItem["moods"][number])) {
        lexicalScore = Math.min(1, lexicalScore + 0.25);
      }
      if (situation && situation !== "전체" && situation !== "상관없음" && work.situations.includes(situation as MediaItem["situations"][number])) {
        lexicalScore = Math.min(1, lexicalScore + 0.18);
      }
      if (genre && genre !== "전체" && work.genre === (genre as Exclude<GenreOption, "전체">)) {
        lexicalScore = Math.min(1, lexicalScore + 0.16);
      }

      // Vector cosine similarity score
      let bestVec = 0;
      if (queryVector && queryVector.length > 0) {
        for (const chunk of chunks) {
          const cached = this.store.embeddings[chunk.chunkId];
          if (cached && cached.vector.length === queryVector.length) {
            const sim = cosineSimilarity(queryVector, cached.vector);
            if (sim > bestVec) bestVec = sim;
          }
        }
      }

      const qualityBoost = (work.funScore * 0.6 + work.popularityIndex * 0.4) / 100;
      const finalScore =
        bestVec > 0
          ? bestVec * 0.56 + lexicalScore * 0.30 + qualityBoost * 0.14
          : lexicalScore * 0.72 + qualityBoost * 0.28;

      return {
        work,
        score: Math.round(finalScore * 1000) / 1000,
        vectorScore: Math.round(bestVec * 1000) / 1000,
        lexicalScore: Math.round(lexicalScore * 1000) / 1000,
        matchedChunks: chunks.slice(0, 4),
        sourceSummary: deriveSourceSummary(work),
      };
    });

    // Also include top KMDb archive matches when KMDb Drive index is populated
    if (this.kmdbStore.works.length > 0 && query.trim()) {
      const existingKeys = new Set(candidates.map((c) => normalizeWorkKey(c.title)));
      const kmdbMatches = this.searchKmdbArchive(combinedQuery, 8);
      for (const match of kmdbMatches) {
        const key = normalizeWorkKey(match.work.title);
        if (!key || excludedSet.has(key) || existingKeys.has(key)) continue;
        existingKeys.add(key);
        const mediaItem = this.kmdbWorkToMediaItem(match.work);
        const kmdbChunk: FactChunk = {
          chunkId: `${match.work.kmdbId}__kmdb`,
          workId: mediaItem.id,
          workTitle: mediaItem.title,
          chunkType: "kmdb_archive",
          content: mediaItem.evidenceRefs?.[0]?.snippet ?? mediaItem.criticSummary,
          sourceName: "한국영상자료원(KMDb)",
          sourceUrl: match.work.kmdbUrl,
          capturedAt: match.work.indexedAt.slice(0, 10),
          contentHash: hashText(mediaItem.criticSummary),
        };
        scored.push({
          work: mediaItem,
          score: Math.round(Math.min(0.95, 0.45 + match.score * 0.25) * 1000) / 1000,
          vectorScore: 0,
          lexicalScore: Math.round(Math.min(1, match.score / 2) * 1000) / 1000,
          matchedChunks: [kmdbChunk],
          sourceSummary: mediaItem.sourceSummary ?? "한국영상자료원(KMDb)",
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }
}

export const ragEngine = new RagFactEngine();
