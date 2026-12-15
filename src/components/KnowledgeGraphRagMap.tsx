import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  ExternalLink,
  Eye,
  GitBranch,
  Layers,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import type { AiAgentMessage, MediaItem, PlatformName } from "../types/media";
import { ErrorBoundary } from "./ErrorBoundary";

export interface NsmcAxisCountItem {
  axis: "몰입도" | "연출" | "연기" | "스토리" | "영상미" | "사운드";
  positive: number;
  negative: number;
  total: number;
}

export interface NsmcProgressClientSummary {
  validation: {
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
    sampleFirst: { document: string; label: 0 | 1 } | null;
  };
  taggedCount: number;
  remainingCount: number;
  progressPercent: number;
  withAxesCount: number;
  emptyAxesCount: number;
  axisCounts: NsmcAxisCountItem[];
  modelUsed: string | null;
  lastUpdatedAt: string | null;
  isRunning: boolean;
  lastError: string | null;
  samples: Array<{
    index: number;
    document: string;
    label: 0 | 1;
    axes: Partial<Record<NsmcAxisCountItem["axis"], "positive" | "negative">>;
  }>;
}

export interface RagStatsSummary {
  totalWorks: number;
  coreWorks: number;
  kmdbWorks: number;
  totalChunks: number;
  embeddedChunks: number;
  snapshotDays: number;
  tmdbConfigured?: boolean;
  kobisConfigured?: boolean;
  nsmcTotal?: number;
  nsmcTagged?: number;
  nsmcWithAxes?: number;
  nsmcAxisCounts?: NsmcAxisCountItem[];
}

interface KnowledgeGraphRagMapProps {
  theme?: "studio" | "paper";
  catalog: MediaItem[];
  ragStats?: RagStatsSummary | null;
  latestMessage?: AiAgentMessage | null;
  searchedReviewItem?: MediaItem | null;
  comparedIds: string[];
  watchedCount: number;
  watchedIds?: string[];
  onSelectItem: (item: MediaItem) => void;
  onFilterByPlatform?: (platform: PlatformName) => void;
  onNavigateCompare?: () => void;
}

interface IntentNode {
  id: string;
  label: string;
  metric: string;
  desc: string;
  match: (item: MediaItem) => boolean;
}

interface SourceNode {
  id: string;
  label: string;
  metric: string;
  desc: string;
  match: (item: MediaItem) => boolean;
}

interface ActionNode {
  id: string;
  label: string;
  metric: string;
  desc: string;
  match: (item: MediaItem) => boolean;
  platformTarget?: PlatformName;
  isCompare?: boolean;
}

interface EdgePath {
  id: string;
  d: string;
  stage: "1-2" | "2-3" | "3-4";
  active: boolean;
}

function normalizeKey(v: string): string {
  return String(v ?? "")
    .toLowerCase()
    .replace(/[\s·:\-!?,.()[\]'"‘’“”]/g, "");
}

const KnowledgeGraphRagMapInner: React.FC<KnowledgeGraphRagMapProps> = ({
  theme = "paper",
  catalog: rawCatalog,
  ragStats,
  latestMessage,
  searchedReviewItem,
  comparedIds,
  watchedCount,
  watchedIds,
  onSelectItem,
  onFilterByPlatform,
  onNavigateCompare,
}) => {
  const catalog = Array.isArray(rawCatalog) ? rawCatalog : [];
  const watchedIdSet = useMemo(() => new Set(watchedIds ?? []), [watchedIds]);
  const isStudio = theme === "studio";
  const [onlyActiveEdges, setOnlyActiveEdges] = useState(false);
  const [expandedWorks, setExpandedWorks] = useState(false);
  const [selectedNode, setSelectedNode] = useState<{ col: 1 | 2 | 3 | 4; id: string } | null>(
    null
  );
  const [hoveredNode, setHoveredNode] = useState<{ col: 1 | 2 | 3 | 4; id: string } | null>(
    null
  );

  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [svgSize, setSvgSize] = useState({ width: 1000, height: 560 });
  const [edgePaths, setEdgePaths] = useState<EdgePath[]>([]);
  const edgeSigRef = useRef<string>("");
  const [nsmcProgress, setNsmcProgress] = useState<NsmcProgressClientSummary | null>(null);
  const [nsmcExpanded, setNsmcExpanded] = useState(false);
  const [nsmcTagging, setNsmcTagging] = useState(false);
  const [nsmcError, setNsmcError] = useState<string | null>(null);

  const loadNsmcStats = useCallback(async () => {
    try {
      const res = await fetch("/api/nsmc/stats");
      if (!res.ok) return;
      const data = (await res.json()) as NsmcProgressClientSummary;
      if (data && data.validation && Array.isArray(data.axisCounts)) {
        setNsmcProgress(data);
      }
    } catch {
      // Non-fatal stats poll
    }
  }, []);

  useEffect(() => {
    void loadNsmcStats();
  }, [loadNsmcStats]);

  const handleRunNsmcBatch = async () => {
    if (nsmcTagging) return;
    setNsmcTagging(true);
    setNsmcError(null);
    try {
      const res = await fetch("/api/nsmc/tag-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchSize: 25, maxBatches: 2 }),
      });
      const data = (await res.json()) as {
        progress?: NsmcProgressClientSummary;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "NSMC 6축 태깅 호출에 실패했습니다.");
      }
      if (data.progress) {
        setNsmcProgress(data.progress);
      } else {
        await loadNsmcStats();
      }
      setNsmcExpanded(true);
    } catch (err) {
      setNsmcError(err instanceof Error ? err.message : "6축 태깅 실행 실패");
    } finally {
      setNsmcTagging(false);
    }
  };

  const setNodeRef = useCallback((key: string) => {
    return (el: HTMLButtonElement | null) => {
      if (el) {
        nodeRefs.current.set(key, el);
      } else {
        nodeRefs.current.delete(key);
      }
    };
  }, []);

  const kobisCount = useMemo(
    () => catalog.filter((c) => Boolean(c.kobisMeta)).length,
    [catalog]
  );
  const tmdbCount = useMemo(
    () => catalog.filter((c) => Boolean(c.tmdbMeta)).length,
    [catalog]
  );
  const webVerifiedCount = useMemo(
    () =>
      catalog.filter(
        (c) =>
          Boolean(c.isUserSearched) ||
          (c.groundingSources ?? []).some((s) => !s.uri.includes("themoviedb.org"))
      ).length,
    [catalog]
  );

  const latestRecKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const rec of latestMessage?.recommendations ?? []) {
      keys.add(normalizeKey(rec.title));
    }
    if (searchedReviewItem) {
      keys.add(normalizeKey(searchedReviewItem.title));
    }
    return keys;
  }, [latestMessage, searchedReviewItem]);

  // Column 1: Exploration / Taste Intent Nodes
  const intentNodes = useMemo<IntentNode[]>(() => {
    const nodes: IntentNode[] = [];

    if (latestRecKeys.size > 0) {
      nodes.push({
        id: "intent-live-ai",
        label: "실시간 AI 질의",
        metric: `매칭 ${latestRecKeys.size}편`,
        desc: latestMessage?.curationStrategy?.slice(0, 32) || "방금 실행한 RAG 교차검증 질의",
        match: (item) => latestRecKeys.has(normalizeKey(item.title)),
      });
    }

    nodes.push(
      {
        id: "intent-kobis",
        label: "극장 박스오피스",
        metric: `상영 ${kobisCount}편`,
        desc: "KOBIS 일별·주간 공식 관객수 순위",
        match: (item) =>
          Boolean(item.kobisMeta) || (item.platforms ?? []).includes("극장"),
      },
      {
        id: "intent-thriller",
        label: "긴장감 · 추리",
        metric: `연결 ${
          catalog.filter(
            (c) =>
              c.genre === "스릴러·오컬트" ||
              (c.moods ?? []).includes("짜릿한 긴장감")
          ).length
        }편`,
        desc: "스릴러·오컬트·두뇌 회전 몰입작",
        match: (item) =>
          item.genre === "스릴러·오컬트" ||
          (item.moods ?? []).includes("짜릿한 긴장감") ||
          (item.moods ?? []).includes("두뇌 회전·추리"),
      },
      {
        id: "intent-action",
        label: "범죄 · 카타르시스",
        metric: `연결 ${
          catalog.filter(
            (c) =>
              c.genre === "범죄·액션" ||
              (c.moods ?? []).includes("통쾌한 카타르시스")
          ).length
        }편`,
        desc: "범죄·액션·시원한 전개 속도 중심",
        match: (item) =>
          item.genre === "범죄·액션" ||
          (item.moods ?? []).includes("통쾌한 카타르시스"),
      },
      {
        id: "intent-drama",
        label: "깊은 여운 · 감동",
        metric: `연결 ${
          catalog.filter(
            (c) =>
              c.genre === "드라마·휴먼" ||
              (c.moods ?? []).includes("깊은 여운·감동")
          ).length
        }편`,
        desc: "휴먼 서사·인생 명작 아카이브",
        match: (item) =>
          item.genre === "드라마·휴먼" ||
          (item.moods ?? []).includes("깊은 여운·감동"),
      },
      {
        id: "intent-comedy",
        label: "유쾌 · 로맨스",
        metric: `연결 ${
          catalog.filter(
            (c) =>
              c.genre === "로맨스·코미디" ||
              (c.moods ?? []).includes("가볍고 유쾌한") ||
              (c.moods ?? []).includes("설레는 로맨스")
          ).length
        }편`,
        desc: "퇴근 후 가볍게·설레는 로코",
        match: (item) =>
          item.genre === "로맨스·코미디" ||
          (item.moods ?? []).includes("가볍고 유쾌한") ||
          (item.moods ?? []).includes("설레는 로맨스"),
      },
      {
        id: "intent-ott-binge",
        label: "주말 OTT 정주행",
        metric: `시리즈 ${catalog.filter((c) => c.type === "OTT 시리즈").length}편`,
        desc: "Netflix·TVING·Disney+·Wavve 시리즈",
        match: (item) => item.type === "OTT 시리즈",
      }
    );

    return nodes;
  }, [catalog, kobisCount, latestMessage, latestRecKeys]);

  // Column 2: Official API & RAG Corpus Source Nodes
  const sourceNodes = useMemo<SourceNode[]>(() => {
    const kmdbTotal = ragStats?.kmdbWorks ?? 0;
    const archive20YCount = catalog.filter((c) => c.year <= 2022).length;
    const totalChunks = ragStats?.totalChunks ?? catalog.length * 3;
    const embeddedChunks = ragStats?.embeddedChunks ?? 0;
    const nsmcTotal = nsmcProgress?.validation?.totalCount ?? ragStats?.nsmcTotal ?? 0;
    const nsmcTagged = nsmcProgress?.taggedCount ?? ragStats?.nsmcTagged ?? 0;
    const hasNsmcMatch = (item: MediaItem) =>
      (item.sampleReviews ?? []).some((r) => /nsmc/i.test(r.source ?? "")) ||
      Boolean(item.evidenceRefs?.some((e) => /nsmc/i.test(e.sourceName ?? "")));
    const nsmcLinkedCount = catalog.filter(hasNsmcMatch).length;
    return [
      {
        id: "src-kobis",
        label: "KOBIS 박스오피스 API",
        metric: `검증 ${kobisCount}건`,
        desc: "영화진흥위원회 일일·주간 관객수·스크린",
        match: (item) => Boolean(item.kobisMeta),
      },
      {
        id: "src-tmdb",
        label: "TMDB 공식 메타 · OTT",
        metric: `검증 ${tmdbCount}건`,
        desc: "글로벌 평점·참여수·한국 OTT 제공처",
        match: (item) => Boolean(item.tmdbMeta),
      },
      {
        id: "src-kmdb",
        label: "한국영상자료원 KMDb · 20Y",
        metric: kmdbTotal > 0 ? `소장 ${kmdbTotal.toLocaleString()}편` : `명작 ${archive20YCount}편`,
        desc: "2006~2022 아카이브 + Drive 스트리밍 색인",
        match: (item) =>
          item.year <= 2022 ||
          Boolean(item.evidenceRefs?.some((e) => e.chunkType === "kmdb_archive")),
      },
      ...(nsmcTotal > 0
        ? [
            {
              id: "src-nsmc",
              label: "NSMC 6축 리뷰 코퍼스",
              metric: `${nsmcTagged.toLocaleString()}/${nsmcTotal.toLocaleString()}건`,
              desc:
                nsmcLinkedCount > 0
                  ? `긍·부정 균형 실관람평 6축 근거 태깅 (작품 연결 ${nsmcLinkedCount}편)`
                  : "작품별 연결 불가(코퍼스 전체 6축 기준 데이터)",
              match: hasNsmcMatch,
            },
          ]
        : []),
      {
        id: "src-web",
        label: "Google Search 웹 검증",
        metric: `실시간 ${Math.max(webVerifiedCount, latestMessage?.groundingSources?.length ?? 0)}건`,
        desc: "최신 실관람 반응·커뮤니티 출처 그라운딩",
        match: (item) =>
          Boolean(item.isUserSearched) ||
          (item.groundingSources ?? []).some(
            (s) => typeof s?.uri === "string" && !s.uri.includes("themoviedb.org")
          ) ||
          latestRecKeys.has(normalizeKey(item.title)),
      },
      {
        id: "src-rag",
        label: "Gemini 하이브리드 RAG",
        metric: `청크 ${totalChunks.toLocaleString()}개`,
        desc:
          embeddedChunks > 0
            ? `시맨틱 벡터(${embeddedChunks.toLocaleString()}개) + 한국어 바이그램 역색인`
            : "한국어 바이그램 역색인 · 벡터 임베딩 0건",
        match: (item) => (item.evidenceRefs?.length ?? 0) > 0,
      },
    ];
  }, [
    catalog,
    kobisCount,
    latestMessage,
    latestRecKeys,
    nsmcProgress,
    ragStats,
    tmdbCount,
    webVerifiedCount,
  ]);

  // Column 3: Verified Work Nodes (sampled cleanly from live catalog, expandable)
  const workNodes = useMemo<MediaItem[]>(() => {
    const picked = new Map<string, MediaItem>();

    // 1) Prioritize live AI recommendations or searched work
    if (searchedReviewItem) {
      picked.set(searchedReviewItem.id, searchedReviewItem);
    }
    for (const item of catalog) {
      if (latestRecKeys.has(normalizeKey(item.title))) {
        picked.set(item.id, item);
      }
    }
    // 2) Top KOBIS box-office items
    for (const item of catalog) {
      if (item.kobisMeta && picked.size < 10) {
        picked.set(item.id, item);
      }
    }
    // 3) Diverse high-signal TMDB OTT series & 20-year classics
    const sorted = [...catalog].sort((a, b) => {
      const scoreA = (a.tmdbMeta ? 8 : 0) + (a.kobisMeta ? 10 : 0) + a.funScore * 0.5 + a.popularityIndex * 0.5;
      const scoreB = (b.tmdbMeta ? 8 : 0) + (b.kobisMeta ? 10 : 0) + b.funScore * 0.5 + b.popularityIndex * 0.5;
      return scoreB - scoreA;
    });

    const genreQuota = new Map<string, number>();
    for (const item of sorted) {
      if (picked.has(item.id)) continue;
      const cnt = genreQuota.get(item.genre) ?? 0;
      if (cnt < 3 || expandedWorks) {
        picked.set(item.id, item);
        genreQuota.set(item.genre, cnt + 1);
      }
      if (picked.size >= (expandedWorks ? 18 : 8)) break;
    }

    return Array.from(picked.values()).slice(0, expandedWorks ? 18 : 8);
  }, [catalog, expandedWorks, latestRecKeys, searchedReviewItem]);

  // Column 4: Conversion / Platform / Analytics Target Nodes
  const actionNodes = useMemo<ActionNode[]>(() => {
    const countPlat = (p: PlatformName) =>
      catalog.filter((c) => (c.platforms ?? []).includes(p)).length;
    return [
      {
        id: "act-netflix",
        label: "Netflix 바로보기",
        metric: `${countPlat("Netflix")}편`,
        desc: "넷플릭스 한국 스트리밍 연결",
        match: (item) => (item.platforms ?? []).includes("Netflix"),
        platformTarget: "Netflix",
      },
      {
        id: "act-tving-wavve",
        label: "TVING · Wavve 정주행",
        metric: `${
          catalog.filter(
            (c) =>
              (c.platforms ?? []).includes("TVING") ||
              (c.platforms ?? []).includes("Wavve")
          ).length
        }편`,
        desc: "티빙·웨이브 국내 OTT 연결",
        match: (item) =>
          (item.platforms ?? []).includes("TVING") ||
          (item.platforms ?? []).includes("Wavve"),
        platformTarget: "TVING",
      },
      {
        id: "act-disney-coupang",
        label: "Disney+ · 쿠팡플레이",
        metric: `${
          catalog.filter(
            (c) =>
              (c.platforms ?? []).includes("Disney+") ||
              (c.platforms ?? []).includes("Coupang Play")
          ).length
        }편`,
        desc: "디즈니+·쿠팡플레이 제공작",
        match: (item) =>
          (item.platforms ?? []).includes("Disney+") ||
          (item.platforms ?? []).includes("Coupang Play"),
        platformTarget: "Disney+",
      },
      {
        id: "act-theater",
        label: "전국 극장 상영 · 예매",
        metric: `${countPlat("극장")}편`,
        desc: "KOBIS 박스오피스 상영관 연결",
        match: (item) => (item.platforms ?? []).includes("극장"),
        platformTarget: "극장",
      },
      {
        id: "act-compare",
        label: "재미 순위 비교 그래프",
        metric: `비교 ${comparedIds.length}편`,
        desc: "스냅샷 추이·산점도 분석 연동",
        match: (item) => comparedIds.includes(item.id),
        isCompare: true,
      },
      {
        id: "act-radar",
        label: "6축 성향 · AI 페르소나",
        metric: `기록 ${watchedCount}편`,
        desc:
          watchedCount > 0
            ? "시청 기록장 기반 취향 벡터 갱신"
            : "시청 기록이 있는 작품에만 연결됨",
        match: (item) => watchedIdSet.has(item.id),
      },
    ];
  }, [catalog, comparedIds, watchedCount, watchedIdSet]);

  const effectiveAnchor = hoveredNode ?? selectedNode ?? {
    col: 1 as const,
    id: intentNodes[0]?.id ?? "intent-kobis",
  };

  // Compute adjacency between columns for the displayed nodes
  const graphAdjacency = useMemo(() => {
    const edges12 = new Map<string, Set<string>>();
    const edges23 = new Map<string, Set<string>>();
    const edges34 = new Map<string, Set<string>>();
    const ungroundedWorkIds = new Set<string>();

    for (const iNode of intentNodes) {
      edges12.set(iNode.id, new Set<string>());
    }
    for (const sNode of sourceNodes) {
      edges23.set(sNode.id, new Set<string>());
    }
    for (const wNode of workNodes) {
      edges34.set(wNode.id, new Set<string>());
    }

    for (const wNode of workNodes) {
      const matchingIntents = intentNodes.filter((i) => i.match(wNode));
      const matchingSources = sourceNodes.filter((s) => s.match(wNode));
      const matchingActions = actionNodes.filter((a) => a.match(wNode));

      const fallbackIntent = intentNodes[intentNodes.length - 1];
      const finalIntents =
        matchingIntents.length > 0
          ? matchingIntents
          : fallbackIntent
          ? [fallbackIntent]
          : [];
      const finalSources = matchingSources;

      if (finalSources.length === 0) {
        ungroundedWorkIds.add(wNode.id);
      }

      for (const iNode of finalIntents) {
        for (const sNode of finalSources) {
          edges12.get(iNode.id)?.add(sNode.id);
        }
      }
      for (const sNode of finalSources) {
        edges23.get(sNode.id)?.add(wNode.id);
      }
      for (const aNode of matchingActions) {
        edges34.get(wNode.id)?.add(aNode.id);
      }
    }

    return { edges12, edges23, edges34, ungroundedWorkIds };
  }, [actionNodes, intentNodes, sourceNodes, workNodes]);

  // Compute highlighted nodes & edges from effectiveAnchor
  const highlighted = useMemo(() => {
    const activeNodes = new Set<string>();
    const activeEdges = new Set<string>();
    const { edges12, edges23, edges34 } = graphAdjacency;

    const { col, id } = effectiveAnchor;
    activeNodes.add(`${col}:${id}`);

    if (col === 1) {
      const iObj = intentNodes.find((n) => n.id === id);
      const matchedWorks = iObj ? workNodes.filter((w) => iObj.match(w)) : [];
      const targetWorkSet = new Set(
        (matchedWorks.length > 0 ? matchedWorks : workNodes.slice(0, 3)).map((w) => w.id)
      );

      for (const sId of edges12.get(id) ?? []) {
        const worksFromS = Array.from(edges23.get(sId) ?? []).filter((wid) =>
          targetWorkSet.has(wid)
        );
        if (worksFromS.length === 0) continue;
        activeNodes.add(`2:${sId}`);
        activeEdges.add(`1:${id}->2:${sId}`);
        for (const wId of worksFromS) {
          activeNodes.add(`3:${wId}`);
          activeEdges.add(`2:${sId}->3:${wId}`);
          for (const aId of edges34.get(wId) ?? []) {
            activeNodes.add(`4:${aId}`);
            activeEdges.add(`3:${wId}->4:${aId}`);
          }
        }
      }
    } else if (col === 2) {
      for (const [iId, sSet] of edges12.entries()) {
        if (sSet.has(id)) {
          activeNodes.add(`1:${iId}`);
          activeEdges.add(`1:${iId}->2:${id}`);
        }
      }
      for (const wId of edges23.get(id) ?? []) {
        activeNodes.add(`3:${wId}`);
        activeEdges.add(`2:${id}->3:${wId}`);
        for (const aId of edges34.get(wId) ?? []) {
          activeNodes.add(`4:${aId}`);
          activeEdges.add(`3:${wId}->4:${aId}`);
        }
      }
    } else if (col === 3) {
      const workObj = workNodes.find((w) => w.id === id);
      const matchingSources = new Set<string>();
      for (const [sId, wSet] of edges23.entries()) {
        if (wSet.has(id)) {
          matchingSources.add(sId);
          activeNodes.add(`2:${sId}`);
          activeEdges.add(`2:${sId}->3:${id}`);
        }
      }
      for (const iNode of intentNodes) {
        if (workObj && iNode.match(workObj)) {
          for (const sId of matchingSources) {
            if (edges12.get(iNode.id)?.has(sId)) {
              activeNodes.add(`1:${iNode.id}`);
              activeEdges.add(`1:${iNode.id}->2:${sId}`);
            }
          }
        }
      }
      for (const aId of edges34.get(id) ?? []) {
        activeNodes.add(`4:${aId}`);
        activeEdges.add(`3:${id}->4:${aId}`);
      }
    } else if (col === 4) {
      const matchingWorks = new Set<string>();
      for (const [wId, aSet] of edges34.entries()) {
        if (aSet.has(id)) {
          matchingWorks.add(wId);
          activeNodes.add(`3:${wId}`);
          activeEdges.add(`3:${wId}->4:${id}`);
        }
      }
      const matchingSources = new Set<string>();
      for (const [sId, wSet] of edges23.entries()) {
        for (const wId of matchingWorks) {
          if (wSet.has(wId)) {
            matchingSources.add(sId);
            activeNodes.add(`2:${sId}`);
            activeEdges.add(`2:${sId}->3:${wId}`);
          }
        }
      }
      for (const [iId, sSet] of edges12.entries()) {
        for (const sId of matchingSources) {
          if (sSet.has(sId)) {
            activeNodes.add(`1:${iId}`);
            activeEdges.add(`1:${iId}->2:${sId}`);
          }
        }
      }
    }

    return { activeNodes, activeEdges };
  }, [effectiveAnchor, graphAdjacency, intentNodes, workNodes]);

  // Measure DOM rects and compute smooth cubic Bezier curves across the 4 columns
  const recomputeEdges = useCallback(() => {
    try {
      const container = canvasRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const width = Math.max(1, container.scrollWidth);
      const height = Math.max(1, container.scrollHeight);
      setSvgSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );

      const getAnchor = (key: string, side: "left" | "right") => {
        const el = nodeRefs.current.get(key);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x:
            side === "right"
              ? r.right - containerRect.left + container.scrollLeft
              : r.left - containerRect.left + container.scrollLeft,
          y: r.top - containerRect.top + container.scrollTop + r.height / 2,
        };
      };

      const nextPaths: EdgePath[] = [];
      const pushCurve = (
        fromKey: string,
        toKey: string,
        stage: EdgePath["stage"]
      ) => {
        const a = getAnchor(fromKey, "right");
        const b = getAnchor(toKey, "left");
        if (!a || !b) return;
        const dx = Math.max(24, (b.x - a.x) * 0.52);
        const d = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${(a.x + dx).toFixed(
          1
        )} ${a.y.toFixed(1)}, ${(b.x - dx).toFixed(1)} ${b.y.toFixed(1)}, ${b.x.toFixed(
          1
        )} ${b.y.toFixed(1)}`;
        const edgeId = `${fromKey}->${toKey}`;
        const active = highlighted.activeEdges.has(edgeId);
        if (onlyActiveEdges && !active) return;
        nextPaths.push({ id: edgeId, d, stage, active });
      };

      for (const [iId, sSet] of graphAdjacency.edges12.entries()) {
        for (const sId of sSet) {
          pushCurve(`1:${iId}`, `2:${sId}`, "1-2");
        }
      }
      for (const [sId, wSet] of graphAdjacency.edges23.entries()) {
        for (const wId of wSet) {
          pushCurve(`2:${sId}`, `3:${wId}`, "2-3");
        }
      }
      for (const [wId, aSet] of graphAdjacency.edges34.entries()) {
        for (const aId of aSet) {
          pushCurve(`3:${wId}`, `4:${aId}`, "3-4");
        }
      }

      // Draw inactive paths first so active paths always render cleanly on top
      nextPaths.sort((a, b) => Number(a.active) - Number(b.active));
      const sig = `${width}x${height}:${nextPaths
        .map((p) => `${p.id}|${p.active ? 1 : 0}|${p.d}`)
        .join(";")}`;
      if (sig !== edgeSigRef.current) {
        edgeSigRef.current = sig;
        setEdgePaths(nextPaths);
      }
    } catch {
      // Non-fatal geometry measurement skip
    }
  }, [graphAdjacency, highlighted.activeEdges, onlyActiveEdges]);

  useLayoutEffect(() => {
    recomputeEdges();
  }, [recomputeEdges, expandedWorks, onlyActiveEdges, workNodes.length]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let rafId: number | null = null;
    const scheduleRecompute = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        recomputeEdges();
      });
    };
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(scheduleRecompute)
        : null;
    ro?.observe(el);
    window.addEventListener("resize", scheduleRecompute);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener("resize", scheduleRecompute);
    };
  }, [recomputeEdges]);

  const focusedWork = useMemo(() => {
    if (effectiveAnchor.col === 3) {
      return workNodes.find((w) => w.id === effectiveAnchor.id) ?? workNodes[0];
    }
    for (const w of workNodes) {
      if (highlighted.activeNodes.has(`3:${w.id}`)) return w;
    }
    return workNodes[0];
  }, [effectiveAnchor, highlighted.activeNodes, workNodes]);

  const activeSourceLabels = useMemo(
    () =>
      sourceNodes
        .filter((s) => highlighted.activeNodes.has(`2:${s.id}`))
        .map((s) => s.label),
    [highlighted.activeNodes, sourceNodes]
  );

  const activeActionLabels = useMemo(
    () =>
      actionNodes
        .filter((a) => highlighted.activeNodes.has(`4:${a.id}`))
        .map((a) => a.label),
    [actionNodes, highlighted.activeNodes]
  );

  const cardShellClass = isStudio
    ? "rounded-2xl border border-white/[0.14] bg-[#130D14]/94 text-[#FAF3EE] p-4 sm:p-5 space-y-3.5"
    : "rounded-3xl border border-[#DFD2C8] bg-[#FFFDF9] text-[#2E2320] p-5 sm:p-7 space-y-4 shadow-sm";

  const boardClass = isStudio
    ? "relative overflow-x-auto rounded-2xl border border-[#38BDF8]/25 bg-gradient-to-br from-[#0E1320] via-[#13111E] to-[#0E1822] p-4"
    : "relative overflow-x-auto rounded-2xl border border-[#C7E0F4] bg-gradient-to-br from-[#F4F9FD] via-[#FFFFFF] to-[#F2FBF7] p-4 sm:p-5";

  const getNodeClasses = (col: 1 | 2 | 3 | 4, id: string, isPrimaryAnchor: boolean) => {
    const key = `${col}:${id}`;
    const isActive = highlighted.activeNodes.has(key);
    const isEmeraldStage = col === 4;

    if (isStudio) {
      if (isPrimaryAnchor) {
        return isEmeraldStage
          ? "border-[#34D399] bg-[#064E3B]/80 text-white shadow-[0_0_18px_rgba(52,211,153,0.3)]"
          : "border-[#38BDF8] bg-[#0C4A6E]/80 text-white shadow-[0_0_18px_rgba(56,189,248,0.3)]";
      }
      if (isActive) {
        return isEmeraldStage
          ? "border-[#34D399]/75 bg-[#10B981]/15 text-[#ECFDF5]"
          : "border-[#38BDF8]/75 bg-[#38BDF8]/12 text-[#F0F9FF]";
      }
      return "border-white/10 bg-white/[0.03] text-[#9A8B84] opacity-60 hover:opacity-95";
    }

    if (isPrimaryAnchor) {
      return isEmeraldStage
        ? "border-[#059669] bg-[#059669] text-white shadow-md"
        : "border-[#0284C7] bg-[#0284C7] text-white shadow-md";
    }
    if (isActive) {
      return isEmeraldStage
        ? "border-[#10B981] bg-white text-[#064E3B] shadow-2xs"
        : "border-[#0284C7] bg-white text-[#0F172A] shadow-2xs";
    }
    return "border-[#E5E7EB] bg-white/75 text-[#64748B] opacity-65 hover:opacity-100";
  };

  return (
    <div className={cardShellClass}>
      {/* Top Header & Graph Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isStudio
                  ? "border border-[#38BDF8]/40 bg-[#38BDF8]/12 text-[#7DD3FC]"
                  : "border border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1]"
              }`}
            >
              <GitBranch className="h-3 w-3" />
              지식 그래프 RAG (Knowledge Graph RAG)
            </span>
            <span
              className={`font-mono-tabular text-[11px] ${
                isStudio ? "text-[#A8968E]" : "text-[#64748B]"
              }`}
            >
              코퍼스 {catalog.length}편 · 근거 청크 {(ragStats?.totalChunks ?? catalog.length * 3).toLocaleString()}개
            </span>
          </div>
          <h3 className="mt-1.5 font-display text-lg sm:text-xl font-bold">
            지식 그래프 실시간 연결 지도 (노드를 클릭하거나 올리면 연결 경로가 강조됩니다)
          </h3>
          <p className={`text-xs mt-0.5 ${isStudio ? "text-[#B8A59E]" : "text-[#64748B]"}`}>
            1. 취향·탐색 의도 → 2. 공식 API·RAG 출처 원문 → 3. 검증 작품·근거 노드 → 4. OTT·극장·성향 전환
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyActiveEdges((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isStudio
                ? onlyActiveEdges
                  ? "border-[#38BDF8] bg-[#38BDF8]/18 text-[#7DD3FC]"
                  : "border-white/15 bg-white/[0.05] text-[#DFD2CC] hover:border-[#38BDF8]/50"
                : onlyActiveEdges
                ? "border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]"
                : "border-[#DDD0C8] bg-[#FFFDF9] text-[#475569] hover:border-[#0284C7]/60"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {onlyActiveEdges ? "전체 관계망 보기" : "선택 연결선만 보기"}
          </button>

          <button
            type="button"
            onClick={() => setExpandedWorks((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isStudio
                ? "border-white/15 bg-white/[0.05] text-[#FAF3EE] hover:border-[#F09472]/50"
                : "border-[#DDD0C8] bg-[#FFFDF9] text-[#334155] hover:border-[#0284C7]/60"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {expandedWorks
              ? "핵심 작품 노드만 접기"
              : `전체 연결 작품 펼치기 (${catalog.length}편)`}
            {expandedWorks ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-0.5 w-4 rounded-full ${
                isStudio ? "bg-[#38BDF8]" : "bg-[#0284C7]"
              }`}
            />
            <span className={isStudio ? "text-[#DFD2CC]" : "text-[#334155]"}>
              활성 연결 경로 (API·RAG 근거)
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-0.5 w-4 rounded-full ${
                isStudio ? "bg-[#34D399]" : "bg-[#059669]"
              }`}
            />
            <span className={isStudio ? "text-[#DFD2CC]" : "text-[#334155]"}>
              시청·비교 전환 경로
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-0.5 w-4 rounded-full ${
                isStudio ? "bg-white/20" : "bg-[#CBD5E1]"
              }`}
            />
            <span className={isStudio ? "text-[#9A8B84]" : "text-[#64748B]"}>
              전체 관계망
            </span>
          </span>
        </div>

        {selectedNode && (
          <button
            type="button"
            onClick={() => setSelectedNode(null)}
            className={`text-[11px] font-medium underline ${
              isStudio ? "text-[#7DD3FC]" : "text-[#0284C7]"
            }`}
          >
            노드 선택 고정 해제
          </button>
        )}
      </div>

      {/* 4-Column Interactive Directed Knowledge Graph Canvas */}
      <div ref={canvasRef} className={boardClass}>
        {/* SVG Edge Layer */}
        <svg
          width={svgSize.width}
          height={svgSize.height}
          className="pointer-events-none absolute inset-0 z-0"
          aria-hidden="true"
        >
          {edgePaths.map((edge) => {
            const isStage4 = edge.stage === "3-4";
            const stroke = edge.active
              ? isStage4
                ? isStudio
                  ? "#34D399"
                  : "#059669"
                : isStudio
                ? "#38BDF8"
                : "#0284C7"
              : isStudio
              ? "rgba(255,255,255,0.09)"
              : "rgba(148,163,184,0.28)";

            return (
              <path
                key={edge.id}
                d={edge.d}
                fill="none"
                stroke={stroke}
                strokeWidth={edge.active ? 2.2 : 1.1}
                strokeLinecap="round"
                opacity={edge.active ? 0.95 : 0.75}
              />
            );
          })}
        </svg>

        {/* 4 Aligned Columns */}
        <div className="relative z-10 grid grid-cols-4 gap-6 sm:gap-8 min-w-[880px]">
          {/* COLUMN 1: Taste & Search Intent */}
          <div className="space-y-2.5">
            <div className="px-1 pb-1">
              <div className="text-xs font-bold">1. 취향 · 탐색 의도</div>
              <div className={`text-[11px] ${isStudio ? "text-[#9A8B84]" : "text-[#64748B]"}`}>
                기분·장르·질의 기준
              </div>
            </div>
            <div className="space-y-2">
              {intentNodes.map((node) => {
                const isPrimary =
                  effectiveAnchor.col === 1 && effectiveAnchor.id === node.id;
                return (
                  <button
                    key={node.id}
                    ref={setNodeRef(`1:${node.id}`)}
                    type="button"
                    onMouseEnter={() => setHoveredNode({ col: 1, id: node.id })}
                    onMouseLeave={() => setHoveredNode(null)}
                    onClick={() =>
                      setSelectedNode((prev) =>
                        prev?.col === 1 && prev.id === node.id ? null : { col: 1, id: node.id }
                      )
                    }
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-all ${getNodeClasses(
                      1,
                      node.id,
                      isPrimary
                    )}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{node.label}</span>
                      <span
                        className={`font-mono-tabular text-[10px] shrink-0 ${
                          isPrimary ? "opacity-95" : "opacity-75"
                        }`}
                      >
                        {node.metric}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[10.5px] line-clamp-1 ${
                        isPrimary ? "opacity-95" : "opacity-75"
                      }`}
                    >
                      {node.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* COLUMN 2: Official API & RAG Corpus Sources */}
          <div className="space-y-2.5">
            <div className="px-1 pb-1">
              <div className="text-xs font-bold">2. API 출처 · 사실 원문</div>
              <div className={`text-[11px] ${isStudio ? "text-[#9A8B84]" : "text-[#64748B]"}`}>
                실시간 API·RAG 코퍼스
              </div>
            </div>
            <div className="space-y-2">
              {sourceNodes.map((node) => {
                const isPrimary =
                  effectiveAnchor.col === 2 && effectiveAnchor.id === node.id;
                return (
                  <button
                    key={node.id}
                    ref={setNodeRef(`2:${node.id}`)}
                    type="button"
                    onMouseEnter={() => setHoveredNode({ col: 2, id: node.id })}
                    onMouseLeave={() => setHoveredNode(null)}
                    onClick={() =>
                      setSelectedNode((prev) =>
                        prev?.col === 2 && prev.id === node.id ? null : { col: 2, id: node.id }
                      )
                    }
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-all ${getNodeClasses(
                      2,
                      node.id,
                      isPrimary
                    )}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{node.label}</span>
                      <span className="font-mono-tabular text-[10px] shrink-0 opacity-85">
                        {node.metric}
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] line-clamp-1 opacity-80">
                      {node.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* COLUMN 3: Verified Media Work Nodes */}
          <div className="space-y-2.5">
            <div className="px-1 pb-1">
              <div className="text-xs font-bold">3. 검증 작품 · 근거 노드</div>
              <div className={`text-[11px] ${isStudio ? "text-[#9A8B84]" : "text-[#64748B]"}`}>
                클릭 시 경로 고정 · 상세 레이더
              </div>
            </div>
            <div className="space-y-2">
              {workNodes.map((work) => {
                const isPrimary =
                  effectiveAnchor.col === 3 && effectiveAnchor.id === work.id;
                const isUngrounded = graphAdjacency.ungroundedWorkIds.has(work.id);
                const isRankEstimated = Boolean(work.kobisMeta) && !work.isUserSearched;
                const badgeMetric = isUngrounded
                  ? "근거 없음"
                  : work.kobisMeta
                  ? `KOBIS ${work.kobisMeta.rank}위`
                  : work.tmdbMeta && work.tmdbMeta.voteAverage > 0
                  ? `★${work.tmdbMeta.voteAverage}`
                  : `재미 ${work.funScore}`;
                return (
                  <button
                    key={work.id}
                    ref={setNodeRef(`3:${work.id}`)}
                    type="button"
                    onMouseEnter={() => setHoveredNode({ col: 3, id: work.id })}
                    onMouseLeave={() => setHoveredNode(null)}
                    onClick={() => {
                      if (selectedNode?.col === 3 && selectedNode.id === work.id) {
                        onSelectItem(work);
                      } else {
                        setSelectedNode({ col: 3, id: work.id });
                      }
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-left transition-all ${
                      isUngrounded
                        ? isStudio
                          ? "border-dashed border-white/10 bg-white/[0.02] text-[#7D6E68] opacity-40 hover:opacity-65"
                          : "border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-[#94A3B8] opacity-45 hover:opacity-75"
                        : getNodeClasses(3, work.id, isPrimary)
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{work.title}</span>
                      <span className="font-mono-tabular text-[10px] shrink-0 opacity-85">
                        {badgeMetric}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] truncate opacity-80">
                      {isUngrounded
                        ? `${work.year} · 연결된 근거 출처 없음`
                        : isRankEstimated
                        ? `${work.year} · 재미 ${work.funScore} 추정(순위 기반) · ${(work.platforms ?? [])
                            .slice(0, 2)
                            .join("/")}`
                        : `${work.year} · ${work.genre} · ${(work.platforms ?? [])
                            .slice(0, 2)
                            .join("/")}`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* COLUMN 4: OTT / Theater / Taste Graph Conversions */}
          <div className="space-y-2.5">
            <div className="px-1 pb-1">
              <div className="text-xs font-bold">4. 시청 · 비교 전환</div>
              <div className={`text-[11px] ${isStudio ? "text-[#9A8B84]" : "text-[#64748B]"}`}>
                OTT · 극장 · 성향 레이더
              </div>
            </div>
            <div className="space-y-2">
              {actionNodes.map((node) => {
                const isPrimary =
                  effectiveAnchor.col === 4 && effectiveAnchor.id === node.id;
                return (
                  <button
                    key={node.id}
                    ref={setNodeRef(`4:${node.id}`)}
                    type="button"
                    onMouseEnter={() => setHoveredNode({ col: 4, id: node.id })}
                    onMouseLeave={() => setHoveredNode(null)}
                    onClick={() => {
                      setSelectedNode((prev) =>
                        prev?.col === 4 && prev.id === node.id ? null : { col: 4, id: node.id }
                      );
                      if (node.platformTarget && onFilterByPlatform) {
                        onFilterByPlatform(node.platformTarget);
                      } else if (node.isCompare && onNavigateCompare) {
                        onNavigateCompare();
                      }
                    }}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-all ${getNodeClasses(
                      4,
                      node.id,
                      isPrimary
                    )}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{node.label}</span>
                      <span className="font-mono-tabular text-[10px] shrink-0 opacity-90">
                        {node.metric}
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] line-clamp-1 opacity-80">
                      {node.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Active Path Readout Footer */}
      {focusedWork && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            isStudio
              ? "border-[#38BDF8]/25 bg-white/[0.04] text-[#DFD2CC]"
              : "border-[#BAE6FD] bg-[#F0F9FF] text-[#0F172A]"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <Database
              className={`h-3.5 w-3.5 shrink-0 ${
                isStudio ? "text-[#38BDF8]" : "text-[#0284C7]"
              }`}
            />
            <span className="font-semibold">추론 경로:</span>
            <span className="truncate">
              {activeSourceLabels.slice(0, 3).join(" · ") || "근거 없음"}
            </span>
            <ArrowRight className="h-3 w-3 shrink-0 opacity-60" />
            <span className="font-bold">「{focusedWork.title}」</span>
            {focusedWork.kobisMeta && !focusedWork.isUserSearched && (
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] ${
                  isStudio
                    ? "bg-white/[0.08] text-[#DFD2CC]"
                    : "bg-[#E2E8F0] text-[#334155]"
                }`}
              >
                재미 {focusedWork.funScore} 추정(순위 기반)
              </span>
            )}
            <ArrowRight className="h-3 w-3 shrink-0 opacity-60" />
            <span className={isStudio ? "text-[#34D399]" : "text-[#059669]"}>
              {activeActionLabels.slice(0, 2).join(" · ") ||
                (focusedWork.platforms ?? []).join(", ")}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {focusedWork.tmdbMeta?.tmdbUrl && (
              <a
                href={focusedWork.tmdbMeta.tmdbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1 text-[11px] font-medium hover:underline ${
                  isStudio ? "text-[#7DD3FC]" : "text-[#0284C7]"
                }`}
              >
                TMDB 원문
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onSelectItem(focusedWork)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                isStudio
                  ? "bg-[#38BDF8] text-[#06121E] hover:brightness-110"
                  : "bg-[#0284C7] text-white hover:bg-[#0369A1]"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {focusedWork.title} 6축 레이더 보기
            </button>
          </div>
        </div>
      )}

      {/* NSMC 4,000-Review Validation & Gemini 6-Axis Tagging Pipeline */}
      {nsmcProgress && nsmcProgress.validation.fileExists && (
        <div
          className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 ${
            isStudio
              ? "border-white/12 bg-white/[0.03] text-[#FAF3EE]"
              : "border-[#E6D9D0] bg-[#FAF4EE] text-[#2E2320]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${
                      isStudio ? "text-[#34D399]" : "text-[#059669]"
                    }`}
                  />
                  NSMC {nsmcProgress.validation.totalCount.toLocaleString()}건 무결성 검증 & 6축 태깅
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                    isStudio
                      ? "bg-[#38BDF8]/15 text-[#7DD3FC] border border-[#38BDF8]/30"
                      : "bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD]"
                  }`}
                >
                  태깅 {nsmcProgress.taggedCount.toLocaleString()} /{" "}
                  {nsmcProgress.validation.totalCount.toLocaleString()}건 ({nsmcProgress.progressPercent}%)
                </span>
              </div>
              <div
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular ${
                  isStudio ? "text-[#B8A59E]" : "text-[#64534D]"
                }`}
              >
                <span>
                  긍·부정 비율 {Number(nsmcProgress.validation.positiveRatio ?? 0).toFixed(2)} (긍정{" "}
                  {(nsmcProgress.validation.positiveCount ?? 0).toLocaleString()} · 부정{" "}
                  {(nsmcProgress.validation.negativeCount ?? 0).toLocaleString()})
                </span>
                <span>
                  중복 {nsmcProgress.validation.noDuplicates ? "없음" : "발견"} ·{" "}
                  {nsmcProgress.validation.utf8Readable ? "UTF-8 한글 정상" : "인코딩 확인 필요"} ·{" "}
                  {Math.round((nsmcProgress.validation.fileSizeBytes ?? 0) / 1024)} KB
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {nsmcProgress.remainingCount > 0 && (
                <button
                  type="button"
                  disabled={nsmcTagging}
                  onClick={() => void handleRunNsmcBatch()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[38px] text-xs font-semibold transition-colors disabled:opacity-55 ${
                    isStudio
                      ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white hover:brightness-110"
                      : "bg-[#A13D54] text-white hover:bg-[#8E3247]"
                  }`}
                >
                  {nsmcTagging ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{nsmcTagging ? "25건 배치 태깅 중..." : "25건씩 6축 태깅 (+50건)"}</span>
                </button>
              )}

              {nsmcProgress.taggedCount > 0 && (
                <a
                  href="/api/nsmc/download"
                  download="nsmc_tagged_6axes.json"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 min-h-[38px] text-xs font-medium transition-colors ${
                    isStudio
                      ? "border-white/15 bg-white/[0.05] text-[#FAF3EE] hover:border-[#38BDF8]/50"
                      : "border-[#D7C4BA] bg-white text-[#2E2320] hover:bg-[#F5ECE6]"
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>UTF-8 JSON</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => setNsmcExpanded((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 min-h-[38px] text-xs font-medium transition-colors ${
                  isStudio
                    ? "border-white/15 bg-white/[0.04] text-[#DFD2CC]"
                    : "border-[#DDD0C8] bg-white text-[#475569]"
                }`}
              >
                <span>{nsmcExpanded ? "샘플 접기" : "6축 분포·샘플 보기"}</span>
                {nsmcExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {nsmcError && (
            <div
              className={`rounded-xl px-3 py-2 text-[11px] ${
                isStudio
                  ? "border border-[#E0647B]/40 bg-[#E0647B]/15 text-[#FCD8DF]"
                  : "border border-[#E5B8C2] bg-[#FDECEF] text-[#8F2F45]"
              }`}
            >
              {nsmcError}
            </div>
          )}

          {nsmcExpanded && (
            <div className="space-y-3 pt-1">
              {/* 6-Axis Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {(nsmcProgress.axisCounts ?? []).map((item) => (
                  <div
                    key={item.axis}
                    className={`rounded-xl border px-3 py-2 ${
                      isStudio
                        ? "border-white/10 bg-black/25"
                        : "border-[#E8DCD4] bg-white"
                    }`}
                  >
                    <div className="text-[11px] font-bold">{item.axis}</div>
                    <div className="mt-1 flex items-center justify-between font-mono-tabular text-[10.5px]">
                      <span className={isStudio ? "text-[#34D399]" : "text-[#059669]"}>
                        +{item.positive}
                      </span>
                      <span className={isStudio ? "text-[#F09472]" : "text-[#BE123C]"}>
                        -{item.negative}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div
                className={`text-[11px] ${
                  isStudio ? "text-[#A8968E]" : "text-[#64534D]"
                }`}
              >
                근거 축 태깅 {(nsmcProgress.withAxesCount ?? 0).toLocaleString()}건 · 일반 감상평(억지 태깅 생략){" "}
                {(nsmcProgress.emptyAxesCount ?? 0).toLocaleString()}건
                {nsmcProgress.modelUsed ? ` · 모델 ${nsmcProgress.modelUsed}` : ""}
              </div>

              {/* Sample Tagged Records */}
              {Array.isArray(nsmcProgress.samples) && nsmcProgress.samples.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {nsmcProgress.samples.slice(0, 6).map((sample) => {
                    const safeAxes = sample.axes && typeof sample.axes === "object" ? sample.axes : {};
                    return (
                      <div
                        key={sample.index}
                        className={`rounded-xl border p-2.5 text-[11px] space-y-1.5 ${
                          isStudio
                            ? "border-white/10 bg-black/30"
                            : "border-[#E8DCD4] bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="line-clamp-2 leading-relaxed">
                            “{sample.document}”
                          </p>
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                              sample.label === 1
                                ? isStudio
                                  ? "bg-[#34D399]/15 text-[#34D399]"
                                  : "bg-[#ECFDF5] text-[#059669]"
                                : isStudio
                                ? "bg-[#E0647B]/15 text-[#F59EA9]"
                                : "bg-[#FFF1F2] text-[#BE123C]"
                            }`}
                          >
                            label {sample.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {Object.keys(safeAxes).length === 0 ? (
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] ${
                                isStudio
                                  ? "bg-white/[0.06] text-[#9A8B84]"
                                  : "bg-[#F1F5F9] text-[#64748B]"
                              }`}
                            >
                              axes: {"{}"} (미언급 축 생략)
                            </span>
                          ) : (
                            Object.entries(safeAxes).map(([ax, pol]) => (
                              <span
                                key={ax}
                                className={`rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                                  pol === "positive"
                                    ? isStudio
                                      ? "bg-[#34D399]/15 text-[#34D399]"
                                      : "bg-[#ECFDF5] text-[#059669]"
                                    : isStudio
                                    ? "bg-[#E0647B]/18 text-[#F8A4B0]"
                                    : "bg-[#FFF1F2] text-[#BE123C]"
                                }`}
                              >
                                {ax}: {pol}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const KnowledgeGraphRagMap: React.FC<KnowledgeGraphRagMapProps> = (props) => (
  <ErrorBoundary
    theme={props.theme ?? "paper"}
    fallbackTitle="지식 그래프 RAG 지도를 불러오는 중 문제가 발생했습니다."
  >
    <KnowledgeGraphRagMapInner {...props} />
  </ErrorBoundary>
);
