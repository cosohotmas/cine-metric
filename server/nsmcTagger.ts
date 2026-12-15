import fs from "node:fs";
import path from "node:path";
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from "@google/genai";

export const NSMC_AXES = ["몰입도", "연출", "연기", "스토리", "영상미", "사운드"] as const;
export type NsmcAxis = (typeof NSMC_AXES)[number];
export type NsmcPolarity = "positive" | "negative";

export interface NsmcRawRecord {
  document: string;
  label: 0 | 1;
}

export interface NsmcTaggedRecord {
  document: string;
  label: 0 | 1;
  axes: Partial<Record<NsmcAxis, NsmcPolarity>>;
}

export interface NsmcValidationReport {
  filePath: string;
  fileExists: boolean;
  fileSizeBytes: number;
  totalCount: number;
  positiveCount: number;
  negativeCount: number;
  positiveRatio: number;
  uniqueDocumentCount: number;
  noDuplicates: boolean;
  utf8Readable: boolean;
  hasEscapedUnicode: boolean;
  sampleFirst: NsmcRawRecord | null;
}

export interface NsmcAxisCount {
  axis: NsmcAxis;
  positive: number;
  negative: number;
  total: number;
}

export interface NsmcProgressSummary {
  validation: NsmcValidationReport;
  taggedCount: number;
  remainingCount: number;
  progressPercent: number;
  withAxesCount: number;
  emptyAxesCount: number;
  axisCounts: NsmcAxisCount[];
  modelUsed: string | null;
  lastUpdatedAt: string | null;
  isRunning: boolean;
  lastError: string | null;
  samples: Array<NsmcTaggedRecord & { index: number }>;
}

interface PersistedNsmcStore {
  version: number;
  model: string;
  updatedAt: string;
  recordsByIndex: Record<string, NsmcTaggedRecord>;
}

const MODEL_NAME = "gemini-4-hydrogen";
const FALLBACK_MODEL_NAME = "gemini-3.5-flash-lite";

const INPUT_FILE = path.resolve(
  process.cwd(),
  "public/assets/aistudio/nsmc_sample_f9296793.json"
);

const CACHE_DIR = process.env.VERCEL
  ? "/tmp/.rag-cache"
  : path.resolve(process.cwd(), ".rag-cache");
const OUTPUT_FILE = path.join(CACHE_DIR, "nsmc_tagged_6axes.json");

const AXIS_SET = new Set<string>(NSMC_AXES);

let cachedRawDataset: NsmcRawRecord[] | null = null;
let cachedValidation: NsmcValidationReport | null = null;
let cachedStore: PersistedNsmcStore | null = null;
let activeJobPromise: Promise<NsmcTagBatchResult> | null = null;
let lastJobError: string | null = null;

export interface NsmcTagBatchResult {
  batchesExecuted: number;
  newlyTaggedCount: number;
  totalTaggedCount: number;
  remainingCount: number;
  modelUsed: string;
  batchSamples: Array<NsmcTaggedRecord & { index: number }>;
  progress: NsmcProgressSummary;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets에서 API 키를 확인해 주세요."
    );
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

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("high demand") ||
    raw.includes("500") ||
    raw.includes("INTERNAL") ||
    raw.includes("429") ||
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.includes("ECONNRESET") ||
    raw.includes("fetch failed")
  );
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED");
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: GenerateContentParameters
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const delays = [900, 2200];
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const response = await ai.models.generateContent(params);
      return { response, modelUsed: String(params.model) };
    } catch (err) {
      lastError = err;
      if (!isTransientGeminiError(err) || attempt === delays.length) {
        break;
      }
      const waitMs = isRateLimitError(err) ? delays[attempt] * 2 : delays[attempt];
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  if (isTransientGeminiError(lastError) && params.model !== FALLBACK_MODEL_NAME) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const fallbackConfig = params.config ? { ...params.config } : undefined;
    if (fallbackConfig && "thinkingConfig" in fallbackConfig) {
      delete fallbackConfig.thinkingConfig;
    }
    const response = await ai.models.generateContent({
      ...params,
      model: FALLBACK_MODEL_NAME,
      config: fallbackConfig,
    });
    return { response, modelUsed: FALLBACK_MODEL_NAME };
  }

  throw lastError;
}

export function loadNsmcDatasetAndValidate(forceReload = false): {
  records: NsmcRawRecord[];
  validation: NsmcValidationReport;
} {
  if (!forceReload && cachedRawDataset && cachedValidation) {
    return { records: cachedRawDataset, validation: cachedValidation };
  }

  if (!fs.existsSync(INPUT_FILE)) {
    const emptyValidation: NsmcValidationReport = {
      filePath: "public/assets/aistudio/nsmc_sample_f9296793.json",
      fileExists: false,
      fileSizeBytes: 0,
      totalCount: 0,
      positiveCount: 0,
      negativeCount: 0,
      positiveRatio: 0,
      uniqueDocumentCount: 0,
      noDuplicates: true,
      utf8Readable: false,
      hasEscapedUnicode: false,
      sampleFirst: null,
    };
    cachedRawDataset = [];
    cachedValidation = emptyValidation;
    return { records: [], validation: emptyValidation };
  }

  const stat = fs.statSync(INPUT_FILE);
  const rawText = fs.readFileSync(INPUT_FILE, "utf8");
  const hasEscapedUnicode = /\\u[0-9a-fA-F]{4}/.test(rawText.slice(0, 8000));
  const parsed = JSON.parse(rawText) as unknown;
  const rows = Array.isArray(parsed) ? parsed : [];

  const records: NsmcRawRecord[] = [];
  let positiveCount = 0;
  let negativeCount = 0;
  const uniqueDocs = new Set<string>();

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as { document?: unknown; label?: unknown };
    if (typeof r.document !== "string") continue;
    const label: 0 | 1 = Number(r.label) === 1 ? 1 : 0;
    records.push({ document: r.document, label });
    if (label === 1) positiveCount += 1;
    else negativeCount += 1;
    uniqueDocs.add(r.document);
  }

  const totalCount = records.length;
  const positiveRatio = totalCount > 0 ? Math.round((positiveCount / totalCount) * 10000) / 10000 : 0;
  const utf8Readable =
    !hasEscapedUnicode &&
    records.slice(0, 10).some((r) => /[가-힣]/.test(r.document));

  const validation: NsmcValidationReport = {
    filePath: "public/assets/aistudio/nsmc_sample_f9296793.json",
    fileExists: true,
    fileSizeBytes: stat.size,
    totalCount,
    positiveCount,
    negativeCount,
    positiveRatio,
    uniqueDocumentCount: uniqueDocs.size,
    noDuplicates: uniqueDocs.size === totalCount,
    utf8Readable,
    hasEscapedUnicode,
    sampleFirst: records[0] ?? null,
  };

  cachedRawDataset = records;
  cachedValidation = validation;
  return { records, validation };
}

function loadStore(): PersistedNsmcStore {
  if (cachedStore) return cachedStore;

  const base: PersistedNsmcStore = {
    version: 1,
    model: MODEL_NAME,
    updatedAt: "",
    recordsByIndex: {},
  };

  try {
    if (fs.existsSync(OUTPUT_FILE)) {
      const raw = fs.readFileSync(OUTPUT_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedNsmcStore>;
      if (parsed && parsed.recordsByIndex && typeof parsed.recordsByIndex === "object") {
        base.model = typeof parsed.model === "string" ? parsed.model : MODEL_NAME;
        base.updatedAt = typeof parsed.updatedAt === "string" ? parsed.updatedAt : "";
        for (const [idxKey, rec] of Object.entries(parsed.recordsByIndex)) {
          if (!rec || typeof rec.document !== "string") continue;
          base.recordsByIndex[idxKey] = {
            document: rec.document,
            label: Number(rec.label) === 1 ? 1 : 0,
            axes: sanitizeAxes(rec.axes),
          };
        }
      }
    }
  } catch {
    // Start fresh if store file is malformed
  }

  cachedStore = base;
  return base;
}

function persistStore(store: PersistedNsmcStore): void {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
  // Node JSON.stringify writes unescaped UTF-8 Korean characters directly (equivalent to Python ensure_ascii=False)
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(store, null, 2), "utf8");
}

function sanitizeAxes(rawAxes: unknown): Partial<Record<NsmcAxis, NsmcPolarity>> {
  const clean: Partial<Record<NsmcAxis, NsmcPolarity>> = {};
  if (!rawAxes || typeof rawAxes !== "object") return clean;

  for (const [k, v] of Object.entries(rawAxes as Record<string, unknown>)) {
    if (!AXIS_SET.has(k)) continue;
    if (v === "positive" || v === "negative") {
      clean[k as NsmcAxis] = v;
    }
  }
  return clean;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function getNsmcProgressSummary(): NsmcProgressSummary {
  const { records, validation } = loadNsmcDatasetAndValidate();
  const store = loadStore();

  const axisTracker: Record<NsmcAxis, { positive: number; negative: number }> = {
    몰입도: { positive: 0, negative: 0 },
    연출: { positive: 0, negative: 0 },
    연기: { positive: 0, negative: 0 },
    스토리: { positive: 0, negative: 0 },
    영상미: { positive: 0, negative: 0 },
    사운드: { positive: 0, negative: 0 },
  };

  let withAxesCount = 0;
  let emptyAxesCount = 0;
  const taggedEntries: Array<{ index: number; record: NsmcTaggedRecord }> = [];

  for (const [idxStr, rec] of Object.entries(store.recordsByIndex)) {
    const idxNum = Number(idxStr);
    if (!Number.isInteger(idxNum) || idxNum < 0 || idxNum >= records.length) continue;
    taggedEntries.push({ index: idxNum, record: rec });
    const axisKeys = Object.keys(rec.axes) as NsmcAxis[];
    if (axisKeys.length > 0) {
      withAxesCount += 1;
      for (const ax of axisKeys) {
        const pol = rec.axes[ax];
        if (pol === "positive") axisTracker[ax].positive += 1;
        else if (pol === "negative") axisTracker[ax].negative += 1;
      }
    } else {
      emptyAxesCount += 1;
    }
  }

  taggedEntries.sort((a, b) => a.index - b.index);
  const taggedCount = taggedEntries.length;
  const remainingCount = Math.max(0, records.length - taggedCount);
  const progressPercent =
    records.length > 0 ? Math.round((taggedCount / records.length) * 1000) / 10 : 0;

  // Prefer informative samples balanced across positive and negative labels + 1 empty-axis example
  const richPos = taggedEntries.filter(
    (e) => e.record.label === 1 && Object.keys(e.record.axes).length > 0
  );
  const richNeg = taggedEntries.filter(
    (e) => e.record.label === 0 && Object.keys(e.record.axes).length > 0
  );
  const emptySample = taggedEntries.find((e) => Object.keys(e.record.axes).length === 0);
  const chosenSamples = [
    ...richPos.slice(-4),
    ...richNeg.slice(-3),
    ...(emptySample ? [emptySample] : []),
  ]
    .slice(0, 8)
    .map((e) => ({ ...e.record, index: e.index }));

  return {
    validation,
    taggedCount,
    remainingCount,
    progressPercent,
    withAxesCount,
    emptyAxesCount,
    axisCounts: NSMC_AXES.map((axis) => ({
      axis,
      positive: axisTracker[axis].positive,
      negative: axisTracker[axis].negative,
      total: axisTracker[axis].positive + axisTracker[axis].negative,
    })),
    modelUsed: taggedCount > 0 ? store.model : null,
    lastUpdatedAt: store.updatedAt || null,
    isRunning: Boolean(activeJobPromise),
    lastError: lastJobError,
    samples: chosenSamples,
  };
}

export function getExportableNsmcTaggedRecords(): NsmcTaggedRecord[] {
  const { records } = loadNsmcDatasetAndValidate();
  const store = loadStore();
  const out: NsmcTaggedRecord[] = [];
  for (let i = 0; i < records.length; i++) {
    const rec = store.recordsByIndex[String(i)];
    if (rec) {
      out.push({
        document: rec.document,
        label: rec.label,
        axes: rec.axes,
      });
    }
  }
  return out;
}

export async function tagNsmcBatches(options?: {
  batchSize?: number;
  maxBatches?: number;
}): Promise<NsmcTagBatchResult> {
  if (activeJobPromise) {
    return activeJobPromise;
  }

  const batchSize = Math.min(30, Math.max(10, Math.round(options?.batchSize ?? 25)));
  const maxBatches = Math.min(20, Math.max(1, Math.round(options?.maxBatches ?? 1)));

  const runner = (async (): Promise<NsmcTagBatchResult> => {
    lastJobError = null;
    const ai = getAiClient();
    const { records } = loadNsmcDatasetAndValidate();
    const store = loadStore();

    if (records.length === 0) {
      throw new Error("NSMC 샘플 파일(nsmc_sample_f9296793.json)을 찾을 수 없습니다.");
    }

    let batchesExecuted = 0;
    let newlyTaggedCount = 0;
    let lastModelUsed = store.model || MODEL_NAME;
    const batchSamples: Array<NsmcTaggedRecord & { index: number }> = [];

    for (let b = 0; b < maxBatches; b++) {
      // Collect balanced untagged items from negative (label=0) and positive (label=1) partitions
      const negUntagged: Array<{ idx: number; item: NsmcRawRecord }> = [];
      const posUntagged: Array<{ idx: number; item: NsmcRawRecord }> = [];
      const targetNeg = Math.ceil(batchSize / 2);
      const targetPos = batchSize - targetNeg;

      for (let i = 0; i < records.length; i++) {
        if (store.recordsByIndex[String(i)]) continue;
        const item = records[i];
        if (item.label === 0 && negUntagged.length < batchSize) {
          negUntagged.push({ idx: i, item });
        } else if (item.label === 1 && posUntagged.length < batchSize) {
          posUntagged.push({ idx: i, item });
        }
        if (negUntagged.length >= targetNeg && posUntagged.length >= targetPos) {
          break;
        }
      }

      const nextItems: Array<{ idx: number; item: NsmcRawRecord }> = [];
      for (let k = 0; k < Math.max(negUntagged.length, posUntagged.length); k++) {
        if (k < posUntagged.length && nextItems.length < batchSize) {
          nextItems.push(posUntagged[k]);
        }
        if (k < negUntagged.length && nextItems.length < batchSize) {
          nextItems.push(negUntagged[k]);
        }
        if (nextItems.length >= batchSize) break;
      }

      if (nextItems.length === 0) {
        break;
      }

      const payload = nextItems.map((entry, localPos) => ({
        i: localPos,
        label: entry.item.label,
        document: entry.item.document,
      }));

      const prompt = `당신은 한국어 영화 리뷰(NSMC) 6축 감성 태깅 전문가입니다.
아래 ${payload.length}건의 리뷰를 읽고, 각 리뷰가 **직접적으로 언급하거나 명확히 평가하는** 6개 영화 감상 축("몰입도", "연출", "연기", "스토리", "영상미", "사운드")의 긍·부정("positive" | "negative")만 태깅하세요.

[절대 원칙 — 근거 있는 축은 빠짐없이, 근거 없는 축은 절대 생략]
1. **리뷰 텍스트에 명시적 근거나 관련 표현이 없는 축은 반드시 생략하세요.** (axes 객체를 빈 객체 {}로 두는 것이 매우 정상입니다.)
2. 반대로 리뷰 안에 직접 언급된 축(예: "스토리도 감흥없음", "배우 연기 최고", "OST가 미쳤다", "연출이 아쉽다")은 빠뜨리지 말고 모두 포함하세요.
3. 단순히 "재밌어요", "최고", "별로", "시간 아깝다", "평점 알바"처럼 어느 축을 평가하는지 불분명한 단평에는 억지로 "스토리"나 "몰입도"를 채우지 말고 axes를 {}로 반환하세요.
4. 축별 판단 기준:
   - 몰입도: 집중, 빨려듦, 지루함, 루즈함, 시간 순삭, 잠이 옴 등 몰입·집중 경험에 대한 직접 평가
   - 연출: 감독, 연출력, 편집, 전개 호흡, 구성, 연출 의도, 분위기 조율
   - 연기: 배우 이름, 주연/조연 연기력, 발성, 감정선 소화, 캐스팅 연기력
   - 스토리: 줄거리, 각본, 대본, 내용, 개연성, 결말, 반전, 설정, 클리셰, 서사
   - 영상미: 화면, 색감, 미장센, 촬영, 구도, CG, 스케일, 시각적 아름다움
   - 사운드: OST, 음악, 노래, 배경음, 사운드트랙, 음향 효과
5. 예시:
   - "배우 연기는 좋은데 스토리가 너무 뻔함" -> {"연기": "positive", "스토리": "negative"}
   - "딱 이 평점이 적당하다. 만든 감독이나 감동받은 관람객이나" -> {"연출": "negative"}
   - "완전 명작이에요 꼭 보세요" -> {}

[입력 리뷰 목록]
${JSON.stringify(payload)}`;

      const { response, modelUsed } = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    i: {
                      type: Type.INTEGER,
                      description: "입력 목록의 인덱스 i",
                    },
                    axes: {
                      type: Type.OBJECT,
                      description:
                        "리뷰에서 직접 언급된 축만 포함. 근거 없는 축은 반드시 생략.",
                      properties: {
                        몰입도: { type: Type.STRING, enum: ["positive", "negative"] },
                        연출: { type: Type.STRING, enum: ["positive", "negative"] },
                        연기: { type: Type.STRING, enum: ["positive", "negative"] },
                        스토리: { type: Type.STRING, enum: ["positive", "negative"] },
                        영상미: { type: Type.STRING, enum: ["positive", "negative"] },
                        사운드: { type: Type.STRING, enum: ["positive", "negative"] },
                      },
                    },
                  },
                  required: ["i", "axes"],
                },
              },
            },
            required: ["items"],
          },
        },
      });

      const parsed = JSON.parse(extractJsonText(response.text ?? "{}")) as {
        items?: Array<{ i?: unknown; axes?: unknown }>;
      };

      const resultByLocalPos = new Map<number, Partial<Record<NsmcAxis, NsmcPolarity>>>();
      for (const item of parsed.items ?? []) {
        const localPos = Number(item.i);
        if (!Number.isInteger(localPos) || localPos < 0 || localPos >= nextItems.length) {
          continue;
        }
        resultByLocalPos.set(localPos, sanitizeAxes(item.axes));
      }

      for (let localPos = 0; localPos < nextItems.length; localPos++) {
        if (!resultByLocalPos.has(localPos)) continue;
        const { idx, item } = nextItems[localPos];
        const tagged: NsmcTaggedRecord = {
          document: item.document,
          label: item.label,
          axes: resultByLocalPos.get(localPos) ?? {},
        };
        store.recordsByIndex[String(idx)] = tagged;
        newlyTaggedCount += 1;
        if (batchSamples.length < 12) {
          batchSamples.push({ ...tagged, index: idx });
        }
      }

      lastModelUsed = modelUsed;
      store.model = modelUsed;
      store.updatedAt = new Date().toISOString();
      persistStore(store);
      batchesExecuted += 1;

      if (b < maxBatches - 1) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }

    const progress = getNsmcProgressSummary();
    return {
      batchesExecuted,
      newlyTaggedCount,
      totalTaggedCount: progress.taggedCount,
      remainingCount: progress.remainingCount,
      modelUsed: lastModelUsed,
      batchSamples,
      progress,
    };
  })().catch((err) => {
    lastJobError = err instanceof Error ? err.message : String(err);
    throw err;
  }).finally(() => {
    activeJobPromise = null;
  });

  activeJobPromise = runner;
  return runner;
}
