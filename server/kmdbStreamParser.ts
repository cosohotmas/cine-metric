import { StringDecoder } from "node:string_decoder";

export type KmdbHeaderMap = Record<string, string>;

export interface KmdbCanonicalRow {
  category?: string;
  subCategory?: string;
  archiveCode?: string;
  title: string;
  originalTitle?: string;
  director?: string;
  actors?: string;
  country?: string;
  year?: number;
  releaseDate?: string;
  company?: string;
  genreRaw?: string;
  mediaFormat?: string;
  language?: string;
  runtime?: string;
  location?: string;
  plot?: string;
  keywords?: string;
  posterUrl?: string;
  kmdbUrl?: string;
}

export interface KmdbIndexedWork {
  kmdbId: string;
  title: string;
  originalTitle?: string;
  director?: string;
  actors?: string;
  country?: string;
  year: number;
  company?: string;
  genreRaw?: string;
  runtime?: string;
  plot?: string;
  keywords?: string;
  posterUrl?: string;
  kmdbUrl?: string;
  categories: string[];
  subCategories: string[];
  formats: string[];
  languages: string[];
  archiveCodes: string[];
  holdingCount: number;
  sourceFile: string;
  indexedAt: string;
}

export interface KmdbStreamParseStats {
  headerMap: KmdbHeaderMap;
  mappedColumns: Array<{ column: string; label: string; canonicalField: string }>;
  totalRows: number;
  validRows: number;
  skippedRows: number;
  uniqueWorks: number;
}

const HEADER_LABEL_TO_FIELD: Array<{
  patterns: RegExp[];
  field: keyof KmdbCanonicalRow;
}> = [
  { patterns: [/^자료구분$/, /^구분$/], field: "category" },
  { patterns: [/^세부구분$/], field: "subCategory" },
  { patterns: [/^자료관리번호$/, /^관리번호$/, /^DOCID$/i], field: "archiveCode" },
  { patterns: [/^제목$/, /^영화명$/, /^작품명$/, /^국문제목$/, /^title$/i, /^movieNm$/i], field: "title" },
  { patterns: [/^원제$/, /^영문제목$/, /^영화명\(영문\)$/, /^titleEng$/i, /^titleOrg$/i, /^movieNmEn$/i], field: "originalTitle" },
  { patterns: [/^감독저자$/, /^감독$/, /^감독명$/, /^director/i], field: "director" },
  { patterns: [/^배우$/, /^출연/, /^actor/i], field: "actors" },
  { patterns: [/^제작국가발행국가$/, /^제작국가$/, /^국가$/, /^nation$/i], field: "country" },
  { patterns: [/^제작년도발행년도$/, /^제작년도$/, /^제작연도$/, /^개봉연도$/, /^prodYear$/i, /^year$/i], field: "year" },
  { patterns: [/^개봉일$/, /^repRlsDate$/i, /^openDt$/i], field: "releaseDate" },
  { patterns: [/^제작사출판사$/, /^제작사$/, /^배급사$/, /^company$/i], field: "company" },
  { patterns: [/^장르$/, /^genre$/i], field: "genreRaw" },
  { patterns: [/^매체$/, /^포맷$/, /^format$/i], field: "mediaFormat" },
  { patterns: [/^언어$/, /^language$/i], field: "language" },
  { patterns: [/^상영시간$/, /^러닝타임$/, /^runtime$/i], field: "runtime" },
  { patterns: [/^소장위치$/, /^위치$/], field: "location" },
  { patterns: [/^줄거리$/, /^내용$/, /^시놉시스$/, /^plot/i], field: "plot" },
  { patterns: [/^키워드$/, /^주제어$/, /^keywords?$/i], field: "keywords" },
  { patterns: [/^포스터/, /^poster/i], field: "posterUrl" },
  { patterns: [/^KMDBURL$/i, /^상세URL$/i, /^URL$/i, /^kmdbUrl$/i], field: "kmdbUrl" },
];

export function resolveCanonicalFieldName(labelOrKey: string): keyof KmdbCanonicalRow | null {
  const normalized = labelOrKey.replace(/\s+/g, "").trim();
  if (!normalized) return null;
  for (const rule of HEADER_LABEL_TO_FIELD) {
    if (rule.patterns.some((p) => p.test(normalized))) {
      return rule.field;
    }
  }
  return null;
}

function cleanString(val: unknown, maxLen = 400): string | undefined {
  if (val === null || val === undefined) return undefined;
  const s = String(val).replace(/\s+/g, " ").trim();
  if (!s || s === "null" || s === "NULL") return undefined;
  return s.slice(0, maxLen);
}

function parseYearValue(raw?: string): number | undefined {
  if (!raw) return undefined;
  const match = raw.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return undefined;
  const yr = Number(match[1]);
  return yr >= 1900 && yr <= 2100 ? yr : undefined;
}

function sanitizeHttpUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.toString().slice(0, 400);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function mapRawKmdbRow(
  rawObj: Record<string, unknown>,
  headerMap: KmdbHeaderMap
): KmdbCanonicalRow | null {
  const mapped: Partial<KmdbCanonicalRow> = {};

  for (const [key, rawVal] of Object.entries(rawObj)) {
    const label = headerMap[key] ?? key;
    const targetField = resolveCanonicalFieldName(label) ?? resolveCanonicalFieldName(key);
    if (!targetField) continue;

    if (targetField === "year") {
      const yr = parseYearValue(cleanString(rawVal, 32));
      if (yr) mapped.year = yr;
    } else if (targetField === "kmdbUrl" || targetField === "posterUrl") {
      const safe = sanitizeHttpUrl(cleanString(rawVal, 400));
      if (safe) mapped[targetField] = safe;
    } else {
      const maxLen = targetField === "plot" ? 900 : 240;
      const str = cleanString(rawVal, maxLen);
      if (str && !mapped[targetField]) {
        mapped[targetField] = str;
      }
    }
  }

  if (!mapped.year && mapped.releaseDate) {
    mapped.year = parseYearValue(mapped.releaseDate);
  }

  const title = mapped.title?.trim();
  if (!title) return null;

  return {
    ...mapped,
    title,
  };
}

/**
 * Normalizes a KMDb detail URL like:
 *   http://kmdb.or.kr/db/kor/detail/movie/K/05507/own/videoData?...
 * into a canonical movie ID like `kmdb-K-05507` so multiple holdings
 * (D시네마, 동영상 GV, 예고편, DCP, SOUND) merge into one canonical work.
 */
function extractCanonicalWorkId(row: KmdbCanonicalRow): string {
  if (row.kmdbUrl) {
    const match = row.kmdbUrl.match(/\/detail\/(?:movie|vd|etc)\/([A-Za-z]+)\/([0-9]+)/i);
    if (match) {
      return `kmdb-${match[1].toUpperCase()}-${match[2]}`;
    }
  }
  const titleKey = row.title
    .toLowerCase()
    .replace(/[\s·:\-!?,.()[\]'"‘’“”]/g, "")
    .slice(0, 60);
  const dirKey = (row.director ?? "")
    .toLowerCase()
    .replace(/[\s,·]/g, "")
    .slice(0, 30);
  return `kmdb-row-${titleKey}-${dirKey || "na"}-${row.year ?? 0}`;
}

function addUniqueCapped(list: string[], value: string | undefined, cap: number) {
  if (!value) return;
  const trimmed = value.trim();
  if (!trimmed || list.includes(trimmed)) return;
  if (list.length < cap) list.push(trimmed);
}

/**
 * True streaming JSON parser for KMDb public JSON dumps:
 *   { "header": { "COLUMN1": "...", ... }, "data": [ {...}, {...}, ... ] }
 * Also supports top-level arrays `[ {...}, ... ]` or nested `data` / `Data` / `result` arrays.
 * Uses constant parser memory regardless of file size (37MB+ / 100,000+ rows).
 */
export async function streamParseKmdbJson(
  stream: AsyncIterable<Buffer | string | Uint8Array>,
  options: {
    sourceFile: string;
    maxWorks?: number;
    onProgress?: (stats: { rowsParsed: number; uniqueWorks: number }) => void;
  }
): Promise<{
  works: KmdbIndexedWork[];
  stats: KmdbStreamParseStats;
}> {
  const { sourceFile, maxWorks = 80_000, onProgress } = options;
  const decoder = new StringDecoder("utf8");
  const nowIso = new Date().toISOString();

  let headerMap: KmdbHeaderMap = {};
  const worksMap = new Map<string, KmdbIndexedWork>();
  let totalRows = 0;
  let validRows = 0;
  let skippedRows = 0;

  // Incremental JSON state machine
  let inString = false;
  let escapeNext = false;
  let depth = 0; // overall {} depth
  let arrayDepth = 0; // overall [] depth
  let pendingKey = "";
  let readingString = false;
  let stringBuf = "";
  let lastFinishedString = "";
  let expectingColonForKey = false;
  let currentKeyForNextValue = "";

  // Capturing `"header": { ... }`
  let capturingHeader = false;
  let headerDepth = 0;
  let headerBuf = "";

  // Capturing objects inside `"data": [ { ... }, ... ]` (or root `[ { ... }, ... ]`)
  let insideDataArray = false;
  let dataArrayDepth = 0;
  let capturingRow = false;
  let rowDepth = 0;
  let rowBuf = "";

  const processCompletedRow = (rawJson: string) => {
    totalRows += 1;
    let parsedObj: Record<string, unknown>;
    try {
      parsedObj = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      skippedRows += 1;
      return;
    }
    if (!parsedObj || typeof parsedObj !== "object" || Array.isArray(parsedObj)) {
      skippedRows += 1;
      return;
    }

    const row = mapRawKmdbRow(parsedObj, headerMap);
    if (!row) {
      skippedRows += 1;
      return;
    }

    validRows += 1;
    const workId = extractCanonicalWorkId(row);
    const existing = worksMap.get(workId);
    const isMainFeature = !row.subCategory || row.subCategory === "본편";

    if (!existing) {
      if (worksMap.size >= maxWorks) {
        return;
      }
      worksMap.set(workId, {
        kmdbId: workId,
        title: row.title,
        originalTitle: row.originalTitle,
        director: row.director,
        actors: row.actors,
        country: row.country,
        year: row.year ?? 0,
        company: row.company,
        genreRaw: row.genreRaw,
        runtime: row.runtime,
        plot: row.plot,
        keywords: row.keywords,
        posterUrl: row.posterUrl,
        kmdbUrl: row.kmdbUrl,
        categories: row.category ? [row.category] : [],
        subCategories: row.subCategory ? [row.subCategory] : [],
        formats: row.mediaFormat ? [row.mediaFormat] : [],
        languages: row.language ? [row.language] : [],
        archiveCodes: row.archiveCode ? [row.archiveCode] : [],
        holdingCount: 1,
        sourceFile,
        indexedAt: nowIso,
      });
    } else {
      existing.holdingCount += 1;
      // Prefer canonical "본편" metadata over GV/예고편/메이킹 rows
      if (isMainFeature && existing.subCategories.length > 0 && !existing.subCategories.includes("본편")) {
        existing.title = row.title;
        if (row.director) existing.director = row.director;
        if (row.year) existing.year = row.year;
        if (row.company) existing.company = row.company;
      }
      if (!existing.originalTitle && row.originalTitle) existing.originalTitle = row.originalTitle;
      if (!existing.director && row.director) existing.director = row.director;
      if (!existing.actors && row.actors) existing.actors = row.actors;
      if (!existing.country && row.country) existing.country = row.country;
      if (!existing.year && row.year) existing.year = row.year;
      if (!existing.company && row.company) existing.company = row.company;
      if (!existing.genreRaw && row.genreRaw) existing.genreRaw = row.genreRaw;
      if (!existing.runtime && row.runtime && isMainFeature) existing.runtime = row.runtime;
      if (!existing.plot && row.plot) existing.plot = row.plot;
      if (!existing.keywords && row.keywords) existing.keywords = row.keywords;
      if (!existing.posterUrl && row.posterUrl) existing.posterUrl = row.posterUrl;
      if (!existing.kmdbUrl && row.kmdbUrl) existing.kmdbUrl = row.kmdbUrl;

      addUniqueCapped(existing.categories, row.category, 6);
      addUniqueCapped(existing.subCategories, row.subCategory, 8);
      addUniqueCapped(existing.formats, row.mediaFormat, 8);
      addUniqueCapped(existing.languages, row.language, 6);
      addUniqueCapped(existing.archiveCodes, row.archiveCode, 4);
    }

    if (onProgress && totalRows % 5000 === 0) {
      onProgress({ rowsParsed: totalRows, uniqueWorks: worksMap.size });
    }
  };

  const feedText = (text: string) => {
    let headerStart = capturingHeader ? 0 : -1;
    let rowStart = capturingRow ? 0 : -1;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];

      if (inString) {
        if (escapeNext) {
          escapeNext = false;
          if (readingString) stringBuf += ch;
          continue;
        }
        if (ch === "\\") {
          escapeNext = true;
          if (readingString) stringBuf += ch;
          continue;
        }
        if (ch === '"') {
          inString = false;
          if (readingString) {
            readingString = false;
            lastFinishedString = stringBuf;
            stringBuf = "";
            expectingColonForKey = true;
          }
          continue;
        }
        if (readingString) {
          stringBuf += ch;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        if (!capturingRow && !capturingHeader) {
          readingString = true;
          stringBuf = "";
          expectingColonForKey = false;
        }
        continue;
      }

      if (ch === ":" && expectingColonForKey) {
        pendingKey = lastFinishedString;
        currentKeyForNextValue = pendingKey;
        expectingColonForKey = false;
        continue;
      }

      if (ch === "{") {
        depth += 1;
        if (
          !capturingHeader &&
          !capturingRow &&
          !insideDataArray &&
          depth === 2 &&
          currentKeyForNextValue.toLowerCase() === "header"
        ) {
          capturingHeader = true;
          headerDepth = depth;
          headerStart = i;
          headerBuf = "";
          currentKeyForNextValue = "";
        } else if (insideDataArray && !capturingRow && arrayDepth === dataArrayDepth) {
          capturingRow = true;
          rowDepth = depth;
          rowStart = i;
          rowBuf = "";
        }
        continue;
      }

      if (ch === "}") {
        if (capturingHeader && depth === headerDepth) {
          headerBuf += text.slice(headerStart, i + 1);
          headerStart = -1;
          try {
            const parsedHeader = JSON.parse(headerBuf) as Record<string, unknown>;
            const nextMap: KmdbHeaderMap = {};
            for (const [k, v] of Object.entries(parsedHeader)) {
              if (typeof v === "string" && v.trim()) {
                nextMap[k] = v.trim();
              }
            }
            headerMap = nextMap;
          } catch {
            // Keep default heuristic mapping if header block is malformed
          }
          capturingHeader = false;
          headerBuf = "";
        } else if (capturingRow && depth === rowDepth) {
          const completed = rowBuf + text.slice(rowStart, i + 1);
          rowStart = -1;
          capturingRow = false;
          rowBuf = "";
          processCompletedRow(completed);
        }
        depth = Math.max(0, depth - 1);
        continue;
      }

      if (ch === "[") {
        arrayDepth += 1;
        const lowerKey = currentKeyForNextValue.toLowerCase();
        if (
          !insideDataArray &&
          ((depth === 0 && arrayDepth === 1) ||
            (depth === 1 && (lowerKey === "data" || lowerKey === "result" || lowerKey === "items")))
        ) {
          insideDataArray = true;
          dataArrayDepth = arrayDepth;
          currentKeyForNextValue = "";
        }
        continue;
      }

      if (ch === "]") {
        if (insideDataArray && arrayDepth === dataArrayDepth) {
          insideDataArray = false;
        }
        arrayDepth = Math.max(0, arrayDepth - 1);
        continue;
      }

      if (!/\s/.test(ch)) {
        expectingColonForKey = false;
      }
    }

    if (capturingHeader && headerStart !== -1) {
      headerBuf += text.slice(headerStart);
    }
    if (capturingRow && rowStart !== -1) {
      rowBuf += text.slice(rowStart);
    }
  };

  for await (const chunk of stream) {
    const str = typeof chunk === "string" ? chunk : decoder.write(Buffer.from(chunk));
    if (str) feedText(str);
  }
  const tail = decoder.end();
  if (tail) feedText(tail);

  const mappedColumns = Object.entries(headerMap).map(([column, label]) => ({
    column,
    label,
    canonicalField: resolveCanonicalFieldName(label) ?? "unmapped",
  }));

  return {
    works: Array.from(worksMap.values()),
    stats: {
      headerMap,
      mappedColumns,
      totalRows,
      validRows,
      skippedRows,
      uniqueWorks: worksMap.size,
    },
  };
}
