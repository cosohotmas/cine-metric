import React, { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckSquare,
  Cloud,
  Film,
  GitBranch,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  DailySnapshotPoint,
  GenreOption,
  MediaItem,
  MoodOption,
  PersonaReport,
  PlatformName,
  SituationOption,
  TasteAxes,
  WatchedEntry,
} from "../types/media";
import {
  GENRE_OPTIONS,
  PLATFORM_OPTIONS,
  SITUATION_OPTIONS,
} from "../data/koreanCatalog";
import { PosterImage } from "./PosterImage";
import { AnimatedCuratorPortrait } from "./AnimatedCuratorPortrait";
import type { ChartSortBy, ChartSourceFilter } from "./FuturisticChartBoard";
import { MobileSpatialCarousel } from "./MobileSpatialCarousel";
import { MobileVrSpaceCanvas } from "./MobileVrSpaceCanvas";
import { FunRankingBars, FunVsPopularityScatter, TasteRadarChart } from "./Charts";
import type { QaTurn } from "./VirtualCuratorStage";
import { useSerinVoice } from "../hooks/useSerinVoice";
import { KmdbDriveSyncCard } from "./KmdbDriveSyncCard";
import {
  KnowledgeGraphRagMap,
  type RagStatsSummary,
} from "./KnowledgeGraphRagMap";
import { resolveRecommendationMedia } from "../utils/resolveRecommendationItem";
import curatorNaturalYouthfulSrc from "../assets/images/curator_natural_youthful_1796988913004.jpg";

export type MobileTab = "curator" | "charts" | "analytics" | "journal";

export interface HeroScene {
  rank?: number;
  src: string;
  youtubeId?: string;
  startSec?: number;
  channelLabel: string;
  title: string;
  tag: string;
  quote: string;
  workTitle: string;
  targetDate?: string;
  audiCnt?: number;
  rankDelta?: number;
}

interface MobileShellProps {
  authUser: { uid: string; displayName: string | null; photoURL: string | null } | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  cloudSyncing: boolean;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;

  kobisDate: string | null;
  kobisSyncedAt?: string | null;
  kobisLoading: boolean;
  onSyncKobis: () => void;

  heroScenes: HeroScene[];
  activeSceneIdx: number;
  onNextHeroScene: () => void;

  catalog: MediaItem[];
  ragStats?: RagStatsSummary | null;
  unwatchedCatalog: MediaItem[];
  filteredCatalog: MediaItem[];
  sourceFilter: ChartSourceFilter;
  onSourceFilterChange: (next: ChartSourceFilter) => void;
  gridPlatform: "전체" | PlatformName;
  onGridPlatformChange: (next: "전체" | PlatformName) => void;
  gridGenre: GenreOption;
  onGridGenreChange: (next: GenreOption) => void;
  sortBy: ChartSortBy;
  onSortByChange: (next: ChartSortBy) => void;
  gridSearch: string;
  onGridSearchChange: (next: string) => void;

  agentMode: "recommend" | "review";
  onModeChange: (mode: "recommend" | "review") => void;
  mood: MoodOption;
  onMoodChange: (mood: MoodOption) => void;
  genre: GenreOption;
  onGenreChange: (genre: GenreOption) => void;
  situation: SituationOption;
  onSituationChange: (situation: SituationOption) => void;
  platform: "전체" | PlatformName;
  onPlatformChange: (platform: "전체" | PlatformName) => void;
  promptInput: string;
  onPromptInputChange: (val: string) => void;
  agentLoading: boolean;
  agentError: string | null;
  qaTurns: QaTurn[];
  onAskRecommend: (customPrompt?: string, overrideMood?: MoodOption) => void;
  onAskReview: (title: string) => void;
  onResetQa: () => void;
  moodSwatches: Array<{
    mood: MoodOption;
    swatchClass: string;
    studioActiveClass: string;
  }>;

  comparedIds: string[];
  comparedItems: MediaItem[];
  compareMetric: "funScore" | "popularityIndex" | "immersion" | "rewatch";
  onCompareMetricChange: (m: "funScore" | "popularityIndex" | "immersion" | "rewatch") => void;
  onToggleCompare: (id: string) => void;
  dailySnapshots: DailySnapshotPoint[];
  snapshotDays: number;
  selectedItem: MediaItem | null;
  searchedReviewItem: MediaItem | null;
  onSelectItem: (item: MediaItem) => void;

  watchedMap: Map<string, WatchedEntry>;
  watchedDetails: Array<{ entry: WatchedEntry; item: MediaItem }>;
  genreStats: Array<{ genre: string; count: number; sharePct: number; avgRating: number }>;
  userAxes: TasteAxes;
  baselineAxes: TasteAxes;
  checklistItems: MediaItem[];
  checklistQuery: string;
  onChecklistQueryChange: (q: string) => void;
  checklistFilter: "all" | "movie" | "ott" | "checked";
  onChecklistFilterChange: (f: "all" | "movie" | "ott" | "checked") => void;
  onToggleWatchedChecklist: (item: MediaItem) => void;
  onSaveWatchRating: (itemId: string, rating: number, explicitItem?: MediaItem) => void;
  onRemoveWatchRating: (itemId: string) => void;
  onClearLocalWatchLog: () => void;
  onSearchAndAddWatch: (
    query: string,
    rating?: number
  ) => Promise<{ ok: boolean; addedTitle?: string; error?: string }>;

  persona: PersonaReport | null;
  personaLoading: boolean;
  personaError: string | null;
  onGeneratePersona: () => void;

  onSwitchToDesktop: (mode: "studio" | "scroll") => void;
}

const MOBILE_MOOD_QUESTIONS: Array<{
  mood: MoodOption;
  question: string;
}> = [
  { mood: "짜릿한 긴장감", question: "긴장감 넘치고 반전 있는 스릴러 추천해줘" },
  { mood: "가볍고 유쾌한", question: "퇴근 후 부담 없이 웃으며 볼 작품 찾아줘" },
  { mood: "깊은 여운·감동", question: "인생 여운이 오래 남는 명작 알려줘" },
  { mood: "통쾌한 카타르시스", question: "시원하게 몰입되는 액션·서바이벌 추천해줘" },
];

const QUICK_REVIEW_TITLES = ["폭싹 속았수다", "중증외상센터", "파묘", "오징어 게임 시즌 2"];

export const MobileShell: React.FC<MobileShellProps> = ({
  authUser,
  authReady,
  authLoading,
  authError,
  cloudSyncing,
  onGoogleSignIn,
  onGoogleSignOut,
  kobisDate,
  kobisSyncedAt,
  kobisLoading,
  onSyncKobis,
  heroScenes,
  activeSceneIdx,
  onNextHeroScene,
  catalog,
  ragStats,
  unwatchedCatalog,
  filteredCatalog,
  sourceFilter,
  onSourceFilterChange,
  gridPlatform,
  onGridPlatformChange,
  gridGenre,
  onGridGenreChange,
  sortBy,
  onSortByChange,
  gridSearch,
  onGridSearchChange,
  agentMode,
  onModeChange,
  mood,
  onMoodChange,
  genre,
  onGenreChange,
  situation,
  onSituationChange,
  platform,
  onPlatformChange,
  promptInput,
  onPromptInputChange,
  agentLoading,
  agentError,
  qaTurns,
  onAskRecommend,
  onAskReview,
  onResetQa,
  moodSwatches,
  comparedIds,
  comparedItems,
  compareMetric,
  onCompareMetricChange,
  onToggleCompare,
  dailySnapshots,
  snapshotDays,
  selectedItem,
  searchedReviewItem,
  onSelectItem,
  watchedMap,
  watchedDetails,
  genreStats,
  userAxes,
  baselineAxes,
  checklistItems,
  checklistQuery,
  onChecklistQueryChange,
  checklistFilter,
  onChecklistFilterChange,
  onToggleWatchedChecklist,
  onSaveWatchRating,
  onRemoveWatchRating,
  onClearLocalWatchLog,
  onSearchAndAddWatch,
  persona,
  personaLoading,
  personaError,
  onGeneratePersona,
  onSwitchToDesktop,
}) => {
  const [activeTab, setActiveTab] = useState<MobileTab>("curator");
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [analyticsSubTab, setAnalyticsSubTab] = useState<"bars" | "scatter" | "graph">("bars");
  const [journalSubTab, setJournalSubTab] = useState<"radar" | "checklist" | "log">("checklist");

  // Search-based watch adder state (no mock flat dropdown dump)
  const [watchSearchQuery, setWatchSearchQuery] = useState("");
  const [watchSearchRating, setWatchSearchRating] = useState(4.5);
  const [watchSearchBusy, setWatchSearchBusy] = useState(false);
  const [watchSearchStatus, setWatchSearchStatus] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [checklistSearchBusy, setChecklistSearchBusy] = useState(false);

  const feedBottomRef = useRef<HTMLDivElement>(null);
  const parallaxRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  React.useEffect(() => {
    if (agentLoading && activeTab !== "curator") {
      setActiveTab("curator");
    }
  }, [agentLoading]);

  const lastAssistantTurn = [...qaTurns].reverse().find((t) => t.role === "assistant");
  const speechTurnId =
    activeTab === "curator"
      ? lastAssistantTurn?.id ?? "mobile-welcome-greeting"
      : "mobile-paused";
  const speechText = useMemo(() => {
    if (activeTab !== "curator") return "";
    if (lastAssistantTurn) {
      return (
        lastAssistantTurn.message?.text ||
        lastAssistantTurn.reviewItem?.criticSummary ||
        lastAssistantTurn.text
      );
    }
    return "안녕하세요, 세린이에요. 지금 끌리는 분위기나 궁금한 작품을 아래에서 눌러보시면 바로 설명해 드릴게요.";
  }, [activeTab, lastAssistantTurn]);

  const { isVoiceSpeaking, isVoiceLoading, voiceError } = useSerinVoice({
    enabled: voiceEnabled && activeTab === "curator",
    turnId: speechTurnId,
    textToSpeak: speechText,
  });

  const avatarState: "thinking" | "speaking" | "idle" = agentLoading
    ? "thinking"
    : isVoiceSpeaking
    ? "speaking"
    : "idle";

  const presenterCaption = useMemo(() => {
    if (agentLoading) {
      return agentMode === "review"
        ? "관람객 리뷰와 핵심 포인트를 바로 정리하고 있어요!"
        : "지금 딱 맞는 작품을 고르고 있어요!";
    }
    if (lastAssistantTurn) {
      const raw =
        lastAssistantTurn.message?.text ||
        lastAssistantTurn.reviewItem?.criticSummary ||
        lastAssistantTurn.text;
      const firstSentence = raw.split(/(?<=[.!?])\s+/)[0] || raw;
      return firstSentence.length > 68 ? `${firstSentence.slice(0, 66)}…` : firstSentence;
    }
    return "안녕하세요, 세린이에요! 기분이나 작품명을 입력해 보세요.";
  }, [agentLoading, agentMode, lastAssistantTurn]);

  // Search matching unwatched items from 20-year catalog
  const watchSearchMatches = useMemo(() => {
    const q = watchSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const normalized = q.replace(/\s+/g, "");
    return unwatchedCatalog
      .filter((item) => {
        const hay = `${item.title} ${item.originalTitle} ${item.genre} ${item.platforms.join(" ")}`.toLowerCase();
        return hay.includes(q) || item.title.replace(/\s+/g, "").toLowerCase().includes(normalized);
      })
      .slice(0, 6);
  }, [watchSearchQuery, unwatchedCatalog]);

  const handleWebAddWatch = async (queryText: string, rating: number, fromChecklist = false) => {
    const clean = queryText.trim();
    if (!clean) return;
    if (fromChecklist) setChecklistSearchBusy(true);
    else setWatchSearchBusy(true);
    setWatchSearchStatus(null);
    const res = await onSearchAndAddWatch(clean, rating);
    if (fromChecklist) setChecklistSearchBusy(false);
    else setWatchSearchBusy(false);

    if (res.ok) {
      setWatchSearchStatus({
        type: "ok",
        text: `‘${res.addedTitle || clean}’ 시청 기록에 추가되었습니다.`,
      });
      if (!fromChecklist) setWatchSearchQuery("");
    } else {
      setWatchSearchStatus({
        type: "err",
        text: res.error || "작품을 찾지 못했습니다. 정확한 제목으로 다시 검색해보세요.",
      });
    }
  };

  // Scatter analytics calculations
  const scatterSummary = useMemo(() => {
    const n = catalog.length || 1;
    const meanX = catalog.reduce((s, d) => s + d.popularityIndex, 0) / n;
    const meanY = catalog.reduce((s, d) => s + d.funScore, 0) / n;
    let ssXX = 0;
    let ssXY = 0;
    for (const d of catalog) {
      ssXX += Math.pow(d.popularityIndex - meanX, 2);
      ssXY += (d.popularityIndex - meanX) * (d.funScore - meanY);
    }
    const slope = ssXX > 0 ? ssXY / ssXX : 0.45;
    const intercept = meanY - slope * meanX;
    const residualOf = (d: MediaItem) => d.funScore - (slope * d.popularityIndex + intercept);
    const overachievers = [...catalog]
      .filter((c) => residualOf(c) > 0 && c.funScore >= 86)
      .sort((a, b) => residualOf(b) - residualOf(a))
      .slice(0, 3)
      .map((item) => ({ item, delta: residualOf(item) }));
    const crowdFavorites = catalog
      .filter((c) => c.popularityIndex >= 92 && c.funScore >= 92)
      .sort((a, b) => b.funScore - a.funScore)
      .slice(0, 3);
    return { overachievers, crowdFavorites };
  }, [catalog]);

  const activeHeroScene = heroScenes[activeSceneIdx % heroScenes.length];
  const avgUserRating =
    watchedDetails.length > 0
      ? (
          watchedDetails.reduce((acc, w) => acc + w.entry.userRating, 0) / watchedDetails.length
        ).toFixed(2)
      : "0.0";
  const topGenre = genreStats[0];
  const watchedIds = useMemo(
    () => Array.from(new Set(watchedDetails.flatMap((d) => [d.item.id, d.entry.itemId]))),
    [watchedDetails]
  );

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#070912] text-[#FAF3EE] flex flex-col">
      {/* Live 3D WebGL Spatial Cinema Void */}
      <MobileVrSpaceCanvas
        parallaxRef={parallaxRef}
        activeAccent={activeTab === "charts" || activeTab === "analytics" ? "cyan" : "coral"}
      />

      {/* Compact Sticky Mobile Top Bar (Hologram HUD, zero backdrop-blur over WebGL) */}
      <header className="sticky top-0 z-40 border-b border-[#38BDF8]/25 bg-[#090D18]/94 shadow-[0_8px_24px_rgba(2,6,23,0.65)]">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab("curator")}
              className="font-display text-lg font-bold tracking-tight text-[#FAF3EE] shrink-0 whitespace-nowrap"
            >
              CineMetric
            </button>
            <div className="min-w-0 flex flex-col leading-tight">
              <span
                className="font-mono-tabular text-[10px] font-semibold text-[#7DD3FC] truncate"
                title={
                  kobisDate
                    ? `KOBIS 공식 전일 확정 집계 기준: ${kobisDate}`
                    : "KOBIS 박스오피스 동기화 대기"
                }
              >
                {kobisLoading
                  ? "KOBIS 동기화 중…"
                  : kobisDate
                    ? `KOBIS ${kobisDate}`
                    : "VR 모바일"}
              </span>
              {kobisSyncedAt && !kobisLoading && (
                <span className="font-mono-tabular text-[9px] text-[#34D399]/90 truncate">
                  최신 갱신{" "}
                  {new Date(kobisSyncedAt).toLocaleTimeString("ko-KR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                    timeZone: "Asia/Seoul",
                  })}{" "}
                  KST
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSyncKobis}
              disabled={kobisLoading}
              aria-label="KOBIS 박스오피스 최신 동기화"
              title="KOBIS 전일 확정 집계 및 TMDB 최신 카탈로그 즉시 재동기화"
              className="holo-chip flex h-9 w-9 items-center justify-center rounded-full text-[#DFD2CC] hover:text-white disabled:opacity-50 active:scale-95 transition-transform"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${kobisLoading ? "animate-spin text-[#7DD3FC]" : ""}`} />
            </button>

            {authUser ? (
              <button
                type="button"
                onClick={() => setActiveTab("journal")}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#88D49E]/45 bg-[#88D49E]/12 px-2.5 py-1 text-[11px] font-medium text-[#D8F5E0]"
              >
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || "프로필"}
                    referrerPolicy="no-referrer"
                    className="h-4 w-4 rounded-full object-cover"
                  />
                ) : (
                  <Cloud className="h-3 w-3" />
                )}
                <span className="font-mono-tabular">{watchedDetails.length}편</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!authReady || authLoading}
                onClick={onGoogleSignIn}
                className="holo-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#FAF3EE] disabled:opacity-60"
              >
                {authLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <LogIn className="h-3 w-3 text-[#7DD3FC]" />
                )}
                <span>로그인</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSwitchToDesktop("scroll")}
              title="PC 레이아웃으로 보기"
              className="holo-chip inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] text-[#BAE6FD] hover:text-white"
            >
              <Monitor className="h-3 w-3" />
              <span>PC</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Mobile Spatial Workspace Content */}
      <main className={`relative z-10 flex-1 px-3.5 pt-2.5 holo-stage ${activeTab === "curator" ? "pb-36" : "pb-24"}`}>
        {/* TAB 1: MOBILE AI CURATOR */}
        {activeTab === "curator" && (
          <div className="space-y-3">
            {/* Full-Model Open 3D VR Stage (No enclosing boxy container) */}
            <section className="relative holo-stage">
              {/* Top Floating HUD Badges */}
              <div className="relative z-20 flex items-center justify-between px-1 pb-1">
                <div className="holo-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#7DD3FC]">
                  <span>세린</span>
                  <span className="text-white/30">·</span>
                  <span className="text-[#FAF3EE]">
                    {avatarState === "thinking"
                      ? "RAG 추론 중"
                      : avatarState === "speaking"
                      ? "음성 안내 중"
                      : "지식 그래프 RAG 큐레이터"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  className={`holo-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                    voiceEnabled ? "border-[#38BDF8]/65 text-[#BAE6FD]" : "text-[#9AA6BD]"
                  }`}
                >
                  {isVoiceLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin text-[#7DD3FC]" />
                  ) : voiceEnabled ? (
                    <Volume2 className="h-3 w-3 text-[#7DD3FC]" />
                  ) : (
                    <VolumeX className="h-3 w-3" />
                  )}
                  <span>{voiceEnabled ? "음성 켜짐" : "음소거"}</span>
                </button>
              </div>

              {/* Open Full-Height Serin Hologram Model Standing in 3D VR Space */}
              <div
                className={`relative mx-auto flex items-end justify-center overflow-visible transition-all duration-300 ${
                  qaTurns.length === 0 ? "h-[285px]" : "h-[185px]"
                }`}
              >
                {/* Grounded Hologram Emitter Glow Pad at Feet/Base */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 bottom-1 h-14 w-64 -translate-x-1/2 rounded-full"
                  style={{
                    background:
                      "radial-gradient(ellipse at center, rgba(56,189,248,0.34) 0%, rgba(224,100,123,0.16) 52%, transparent 78%)",
                    transform: "translateX(-50%) rotateX(74deg)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-4 h-44 w-56 -translate-x-1/2 rounded-full opacity-55"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 45%, rgba(56,189,248,0.22), rgba(224,100,123,0.10) 50%, transparent 74%)",
                  }}
                />

                <div
                  className={`relative h-full transition-all duration-300 ${
                    qaTurns.length === 0 ? "w-[265px]" : "w-[175px]"
                  }`}
                >
                  <AnimatedCuratorPortrait
                    src={curatorNaturalYouthfulSrc}
                    alt="세린 AI 큐레이터"
                    avatarState={avatarState}
                    isVoiceSpeaking={isVoiceSpeaking}
                    syllablePulse={0}
                    mode="editorial"
                    framing="full"
                  />
                  {/* Smooth Stage Floor Blend */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#070912] via-[#070912]/55 to-transparent"
                  />
                </div>
              </div>

              {/* Projected 3D Hologram Dialogue & Control Console */}
              <div className="holo-panel relative z-20 -mt-3 rounded-2xl p-3 space-y-2.5">
                <span aria-hidden="true" className="holo-corner-tl" />
                <span aria-hidden="true" className="holo-corner-tr" />
                <span aria-hidden="true" className="holo-corner-bl" />
                <span aria-hidden="true" className="holo-corner-br" />

                <p className="font-display text-[13px] leading-snug text-[#F0F7FF] line-clamp-2">
                  “{presenterCaption}”
                </p>

                {voiceError && (
                  <p className="text-[10px] text-[#F5A88C]">{voiceError}</p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="inline-flex rounded-full border border-[#38BDF8]/30 bg-[#080E1B]/90 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onModeChange("recommend")}
                      className={`rounded-full px-3 py-1 transition-colors ${
                        agentMode === "recommend"
                          ? "bg-gradient-to-r from-[#38BDF8] to-[#818CF8] text-[#050811] font-bold"
                          : "text-[#B8CBE0]"
                      }`}
                    >
                      1:1 추천
                    </button>
                    <button
                      type="button"
                      onClick={() => onModeChange("review")}
                      className={`rounded-full px-3 py-1 transition-colors ${
                        agentMode === "review"
                          ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-bold"
                          : "text-[#B8CBE0]"
                      }`}
                    >
                      리뷰 검색
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("analytics");
                        setAnalyticsSubTab("graph");
                      }}
                      className="holo-chip inline-flex items-center gap-1 rounded-full border border-[#38BDF8]/40 px-2.5 py-1 text-[11px] text-[#7DD3FC]"
                    >
                      <GitBranch className="h-3 w-3 text-[#38BDF8]" />
                      <span>RAG 지도</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowFilters((v) => !v)}
                      className="holo-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-[#BAE6FD]"
                    >
                      <SlidersHorizontal className="h-3 w-3 text-[#38BDF8]" />
                      <span>조건</span>
                    </button>

                    {qaTurns.length > 0 && (
                      <button
                        type="button"
                        onClick={onResetQa}
                        className="holo-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-[#D2DFEE]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        초기화
                      </button>
                    )}
                  </div>
                </div>

                {showFilters && (
                  <div className="grid grid-cols-3 gap-1.5 border-t border-[#38BDF8]/20 pt-2 text-[11px]">
                    <select
                      value={genre}
                      onChange={(e) => onGenreChange(e.target.value as GenreOption)}
                      aria-label="장르 선택"
                      className="rounded-lg border border-[#38BDF8]/30 bg-[#091120] px-2 py-1.5 text-[#FAF3EE] focus:outline-none"
                    >
                      {GENRE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === "전체" ? "전체 장르" : opt}
                        </option>
                      ))}
                    </select>
                    <select
                      value={situation}
                      onChange={(e) => onSituationChange(e.target.value as SituationOption)}
                      aria-label="상황 선택"
                      className="rounded-lg border border-[#38BDF8]/30 bg-[#091120] px-2 py-1.5 text-[#FAF3EE] focus:outline-none"
                    >
                      {SITUATION_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === "전체" ? "전체 상황" : opt}
                        </option>
                      ))}
                    </select>
                    <select
                      value={platform}
                      onChange={(e) => onPlatformChange(e.target.value as "전체" | PlatformName)}
                      aria-label="플랫폼 선택"
                      className="rounded-lg border border-[#38BDF8]/30 bg-[#091120] px-2 py-1.5 text-[#FAF3EE] focus:outline-none"
                    >
                      {PLATFORM_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === "전체" ? "전체 플랫폼" : opt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </section>

            {/* Horizontal Swipeable 3D Hologram Mood & Quick Review Chips (Scrollbars Hidden) */}
            <div className="space-y-2 holo-stage">
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {MOBILE_MOOD_QUESTIONS.map((item) => {
                  const swatch = moodSwatches.find((m) => m.mood === item.mood);
                  const active = mood === item.mood;
                  return (
                    <button
                      key={item.mood}
                      type="button"
                      disabled={agentLoading}
                      onClick={() => {
                        onModeChange("recommend");
                        onMoodChange(item.mood);
                        onAskRecommend(item.question, item.mood);
                      }}
                      className={`holo-chip inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs whitespace-nowrap ${
                        active
                          ? "border-[#38BDF8] bg-[#38BDF8]/20 text-white font-semibold shadow-[0_0_16px_rgba(56,189,248,0.28)]"
                          : "text-[#E6F2FF]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-full ${swatch?.swatchClass ?? "bg-[#38BDF8]"}`}
                      />
                      <span>{item.mood}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] no-scrollbar">
                <span className="shrink-0 text-[#7DD3FC] font-medium">바로 리뷰:</span>
                {QUICK_REVIEW_TITLES.map((title) => (
                  <button
                    key={title}
                    type="button"
                    disabled={agentLoading}
                    onClick={() => onAskReview(title)}
                    className="holo-chip shrink-0 rounded-full px-3 py-1.5 text-[#E6F2FF] whitespace-nowrap hover:border-[#38BDF8]/70"
                  >
                    {title}
                  </button>
                ))}
              </div>
            </div>

            {/* 3D Hologram Q&A Conversation Panels */}
            <div className="space-y-3 holo-stage">
              {qaTurns.length === 0 && !agentLoading && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold text-[#7DD3FC]">
                      지금 끌리는 홀로그램 카드를 각각 탭해보세요
                    </span>
                    <span className="text-[10px] text-[#8CA2BD]">개별 선택</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {MOBILE_MOOD_QUESTIONS.map((item, idx) => {
                      const swatch = moodSwatches.find((m) => m.mood === item.mood);
                      return (
                        <button
                          key={item.mood}
                          type="button"
                          onClick={() => {
                            onModeChange("recommend");
                            onMoodChange(item.mood);
                            onAskRecommend(item.question, item.mood);
                          }}
                          className={`holo-panel relative flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left touch-manipulation cursor-pointer hover:border-[#38BDF8]/70 ${
                            idx % 2 === 0 ? "holo-panel-tilt-left" : "holo-panel-tilt-right"
                          }`}
                        >
                          <span aria-hidden="true" className="holo-corner-tl" />
                          <span aria-hidden="true" className="holo-corner-tr" />
                          <span aria-hidden="true" className="holo-corner-bl" />
                          <span aria-hidden="true" className="holo-corner-br" />
                          <div className="min-w-0">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7DD3FC]">
                              <span
                                aria-hidden="true"
                                className={`h-2 w-2 rounded-full ${swatch?.swatchClass ?? "bg-[#38BDF8]"}`}
                              />
                              <span>{item.mood}</span>
                            </div>
                            <div className="mt-1 text-xs font-medium text-[#FAF3EE]">
                              “{item.question}”
                            </div>
                          </div>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/12 text-[#7DD3FC]">
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {qaTurns.map((turn) =>
                turn.role === "user" ? (
                  <div key={turn.id} className="flex justify-end">
                    <div className="holo-panel-coral max-w-[85%] rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs font-medium text-[#FAF3EE]">
                      {turn.text}
                    </div>
                  </div>
                ) : (
                  <div key={turn.id} className="space-y-2.5">
                    {turn.message && (
                      <>
                        <div className="holo-panel rounded-2xl rounded-tl-sm px-3.5 py-2.5">
                          <span aria-hidden="true" className="holo-corner-tl" />
                          <span aria-hidden="true" className="holo-corner-tr" />
                          <span aria-hidden="true" className="holo-corner-bl" />
                          <span aria-hidden="true" className="holo-corner-br" />
                          <p className="font-display text-xs leading-relaxed text-[#F0F7FF]">
                            “{turn.message.text}”
                          </p>
                          {turn.message.crossCheckSummary && (
                            <p className="mt-1 text-[10px] font-mono-tabular text-[#7DD3FC] truncate">
                              {turn.message.crossCheckSummary}
                            </p>
                          )}
                        </div>

                        {turn.message.recommendations && turn.message.recommendations.length > 0 && (
                          <div className="space-y-2.5">
                            {turn.message.recommendations.slice(0, 10).map((rec, idx) => {
                              const { matched, resolved } = resolveRecommendationMedia(
                                rec,
                                catalog,
                                idx
                              );
                              const isCompared = matched ? comparedIds.includes(matched.id) : false;
                              return (
                                <article
                                  key={`${turn.id}-rec-${idx}`}
                                  className="holo-panel relative rounded-2xl p-3 transition-colors hover:border-[#38BDF8]/75"
                                >
                                  <span aria-hidden="true" className="holo-corner-tl" />
                                  <span aria-hidden="true" className="holo-corner-tr" />
                                  <span aria-hidden="true" className="holo-corner-bl" />
                                  <span aria-hidden="true" className="holo-corner-br" />

                                  <button
                                    type="button"
                                    onClick={() => onSelectItem(resolved)}
                                    className="flex w-full items-start gap-3 text-left touch-manipulation cursor-pointer group"
                                  >
                                    <div className="w-16 shrink-0">
                                      <PosterImage
                                        theme="studio"
                                        title={rec.title}
                                        type={rec.type === "영화" ? "영화" : "OTT 시리즈"}
                                        genre={rec.genre}
                                        year={rec.year ?? 2025}
                                        posterUrl={resolved.posterUrl}
                                        cleanOverlay
                                        size="sm"
                                      />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <span className="text-[#B8A59E] truncate">
                                          <strong className="font-mono-tabular text-[#F5A88C] mr-1">
                                            TOP {idx + 1}
                                          </strong>
                                          {rec.platform}
                                          {rec.year ? ` · ${rec.year}` : ""}
                                        </span>
                                        <span className="font-mono-tabular font-bold text-[#F5A88C] shrink-0">
                                          {rec.matchPercent}%
                                        </span>
                                      </div>
                                      <div className="mt-0.5 flex items-center justify-between gap-2">
                                        <h4 className="font-display text-sm font-bold text-[#FAF3EE] truncate group-hover:text-[#7DD3FC] transition-colors">
                                          {rec.title}
                                        </h4>
                                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#7DD3FC]/80 group-hover:translate-x-0.5 transition-transform" />
                                      </div>
                                      <p className="mt-1 text-[11px] leading-relaxed text-[#DFD2CC] line-clamp-2">
                                        {rec.highlightPoint || rec.matchReason}
                                      </p>
                                      {(rec.sourceSummary || rec.crossCheckStatus || resolved.sourceSummary) && (
                                        <p className="mt-1 text-[10px] font-mono-tabular text-[#7DD3FC] truncate">
                                          {rec.crossCheckStatus ? `${rec.crossCheckStatus} · ` : ""}
                                          {rec.sourceSummary || resolved.sourceSummary}
                                        </p>
                                      )}
                                    </div>
                                  </button>

                                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#38BDF8]/15 pt-2 text-[11px]">
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => onAskReview(rec.title)}
                                        className="min-h-[36px] inline-flex items-center rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 font-semibold text-[#93C5FD] touch-manipulation"
                                      >
                                        리뷰
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onSelectItem(resolved)}
                                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 font-medium text-[#FAF3EE] touch-manipulation"
                                      >
                                        <Radar className="h-3 w-3 text-[#7DD3FC]" />
                                        상세·레이더
                                      </button>
                                    </div>
                                    {matched && (
                                      <button
                                        type="button"
                                        onClick={() => onToggleCompare(matched.id)}
                                        className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg border px-2.5 font-medium touch-manipulation ${
                                          isCompared
                                            ? "border-[#F5A88C]/60 bg-[#F5A88C]/15 text-[#F5A88C]"
                                            : "border-white/15 bg-white/[0.05] text-[#F5A88C]"
                                        }`}
                                      >
                                        {isCompared ? (
                                          <Check className="h-3 w-3" />
                                        ) : (
                                          <Plus className="h-3 w-3" />
                                        )}
                                        {isCompared ? "비교중" : "비교"}
                                      </button>
                                    )}
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}

                    {turn.reviewItem && (
                      <article className="holo-panel relative rounded-2xl p-3.5 space-y-2.5">
                        <span aria-hidden="true" className="holo-corner-tl" />
                        <span aria-hidden="true" className="holo-corner-tr" />
                        <span aria-hidden="true" className="holo-corner-bl" />
                        <span aria-hidden="true" className="holo-corner-br" />
                        <button
                          type="button"
                          onClick={() => turn.reviewItem && onSelectItem(turn.reviewItem)}
                          className="flex w-full gap-3 text-left touch-manipulation cursor-pointer group"
                        >
                          <div className="w-16 shrink-0">
                            <PosterImage
                              theme="studio"
                              title={turn.reviewItem.title}
                              type={turn.reviewItem.type}
                              genre={turn.reviewItem.genre}
                              year={turn.reviewItem.year}
                              posterUrl={turn.reviewItem.posterUrl}
                              cleanOverlay
                              size="sm"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-display text-sm font-bold text-[#FAF3EE] truncate group-hover:text-[#7DD3FC] transition-colors">
                                {turn.reviewItem.title}
                              </h3>
                              <span className="font-mono-tabular text-xs font-bold text-[#F5A88C] shrink-0">
                                재미 {turn.reviewItem.funScore}점
                              </span>
                            </div>
                            <div className="text-[11px] font-mono-tabular text-[#B8A59E] truncate">
                              {turn.reviewItem.viewershipMetric}
                            </div>
                            <p className="mt-1 text-xs text-[#E2D6D0] line-clamp-3">
                              {turn.reviewItem.criticSummary}
                            </p>
                            {(turn.reviewItem.sourceSummary || turn.reviewItem.verifiedAt) && (
                              <p className="mt-1 text-[10px] font-mono-tabular text-[#7DD3FC] truncate">
                                출처: {turn.reviewItem.sourceSummary || "CineMetric 사실 DB"}
                                {turn.reviewItem.verifiedAt ? ` · ${turn.reviewItem.verifiedAt}` : ""}
                              </p>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              onAskRecommend(
                                `${turn.reviewItem?.title}처럼 몰입감 높고 비슷한 결의 작품 추천해줘`
                              )
                            }
                            className="min-h-[36px] font-medium text-[#F5A88C] touch-manipulation"
                          >
                            비슷한 작품 추천 →
                          </button>
                          <button
                            type="button"
                            onClick={() => turn.reviewItem && onSelectItem(turn.reviewItem)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-[#38BDF8]/45 bg-[#38BDF8]/12 px-3 py-1 font-semibold text-[#7DD3FC] touch-manipulation"
                          >
                            <Radar className="h-3 w-3" />
                            전체 리뷰·레이더
                          </button>
                        </div>
                      </article>
                    )}
                  </div>
                )
              )}

              {agentLoading && (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[#F09472]/45 bg-[#171116] px-3.5 py-2 text-xs text-[#FAF3EE]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F09472]" />
                  <span>세린이 작품 데이터를 분석하고 있습니다...</span>
                </div>
              )}

              {agentError && (
                <div className="rounded-xl border border-[#E0647B]/50 bg-[#2A121A] px-3.5 py-2 text-xs text-[#FCD8DF]">
                  {agentError}
                </div>
              )}

              <div ref={feedBottomRef} />
            </div>

            {/* Sticky Bottom Prompt Bar Above Tab Nav */}
            <div className="fixed inset-x-0 bottom-[56px] z-30 border-t border-[#38BDF8]/25 bg-[#090D18]/96 px-3.5 py-1.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (agentMode === "recommend") onAskRecommend();
                  else onAskReview(promptInput);
                }}
                className="holo-chip flex items-center gap-2 rounded-full px-3.5 py-1.5"
              >
                {agentMode === "review" ? (
                  <Search className="h-4 w-4 text-[#7DD3FC] shrink-0" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#38BDF8] shrink-0" />
                )}
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => onPromptInputChange(e.target.value)}
                  placeholder={
                    agentMode === "recommend"
                      ? "세린에게 추천 질문하기..."
                      : "리뷰를 찾을 작품명 입력..."
                  }
                  className="flex-1 min-w-0 bg-transparent py-1 text-xs text-[#FAF3EE] placeholder:text-[#8CA2BD] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={agentLoading}
                  className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#38BDF8] via-[#818CF8] to-[#E0647B] px-3 py-1.5 text-[11px] font-semibold text-white shrink-0 disabled:opacity-50"
                >
                  {agentLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Send className="h-3 w-3" />
                  )}
                  <span>{agentMode === "recommend" ? "질문" : "검색"}</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 2: MOBILE BOX OFFICE, OTT & 20-YEAR ARCHIVE CHARTS */}
        {activeTab === "charts" && (
          <div className="space-y-4">
            {/* Compact Hero Highlight Hologram Card */}
            {activeHeroScene && (
              <div className="holo-panel relative overflow-hidden rounded-2xl p-4">
                <span aria-hidden="true" className="holo-corner-tl" />
                <span aria-hidden="true" className="holo-corner-tr" />
                {activeHeroScene.src && (
                  <img
                    src={activeHeroScene.src}
                    alt={activeHeroScene.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover opacity-35"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(120deg, rgba(16,11,14,0.94) 10%, rgba(16,11,14,0.68) 100%)",
                  }}
                />
                <div className="relative z-10 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#F5A88C] truncate">
                      {activeHeroScene.rank
                        ? `박스오피스 ${activeHeroScene.rank}위 · ${activeHeroScene.workTitle}`
                        : `오늘의 명장면 · ${activeHeroScene.workTitle}`}
                    </span>
                    <button
                      type="button"
                      onClick={onNextHeroScene}
                      className="inline-flex shrink-0 items-center gap-1 text-[#C9B8B0] hover:text-white"
                    >
                      <RefreshCw className="h-3 w-3" />
                      다음
                    </button>
                  </div>
                  <p className="font-display text-sm leading-relaxed text-[#FAF3EE]">
                    “{activeHeroScene.quote}”
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const match = catalog.find((c) => c.title === activeHeroScene.workTitle);
                      if (match) onSelectItem(match);
                    }}
                    className="text-xs font-semibold text-[#F09472]"
                  >
                    {activeHeroScene.workTitle} 상세 · 레이더 열기 →
                  </button>
                </div>
              </div>
            )}

            <MobileSpatialCarousel
              items={filteredCatalog}
              sourceFilter={sourceFilter}
              onSourceFilterChange={onSourceFilterChange}
              gridPlatform={gridPlatform}
              onGridPlatformChange={onGridPlatformChange}
              gridGenre={gridGenre}
              onGridGenreChange={onGridGenreChange}
              sortBy={sortBy}
              onSortByChange={onSortByChange}
              gridSearch={gridSearch}
              onGridSearchChange={onGridSearchChange}
              watchedMap={watchedMap}
              comparedIds={comparedIds}
              onToggleCompare={onToggleCompare}
              onSelectItem={onSelectItem}
              parallaxRef={parallaxRef}
            />
          </div>
        )}

        {/* TAB 3: MOBILE FUN RANKING, SCATTER & KNOWLEDGE GRAPH RAG */}
        {activeTab === "analytics" && (
          <div className="space-y-4 holo-stage">
            <div className="holo-panel grid grid-cols-3 gap-1.5 rounded-2xl p-1 text-[11px]">
              <button
                type="button"
                onClick={() => setAnalyticsSubTab("bars")}
                className={`rounded-xl py-2 font-medium transition-colors ${
                  analyticsSubTab === "bars"
                    ? "bg-gradient-to-r from-[#38BDF8] to-[#818CF8] text-[#050811] font-bold"
                    : "text-[#B8CBE0]"
                }`}
              >
                재미 순위
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab("scatter")}
                className={`rounded-xl py-2 font-medium transition-colors ${
                  analyticsSubTab === "scatter"
                    ? "bg-gradient-to-r from-[#38BDF8] to-[#818CF8] text-[#050811] font-bold"
                    : "text-[#B8CBE0]"
                }`}
              >
                화제성 vs 재미
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab("graph")}
                className={`rounded-xl py-2 font-medium transition-colors ${
                  analyticsSubTab === "graph"
                    ? "bg-gradient-to-r from-[#38BDF8] to-[#818CF8] text-[#050811] font-bold"
                    : "text-[#B8CBE0]"
                }`}
              >
                지식 그래프 RAG
              </button>
            </div>

            {analyticsSubTab === "graph" ? (
              <KnowledgeGraphRagMap
                theme="studio"
                catalog={catalog}
                ragStats={ragStats}
                latestMessage={null}
                searchedReviewItem={searchedReviewItem}
                comparedIds={comparedIds}
                watchedCount={watchedDetails.length}
                watchedIds={watchedIds}
                onSelectItem={onSelectItem}
                onFilterByPlatform={(p) => {
                  onGridPlatformChange(p);
                  setActiveTab("charts");
                }}
                onNavigateCompare={() => setAnalyticsSubTab("bars")}
              />
            ) : analyticsSubTab === "bars" ? (
              <div className="holo-panel rounded-2xl p-3.5 space-y-3">
                <span aria-hidden="true" className="holo-corner-tl" />
                <span aria-hidden="true" className="holo-corner-tr" />
                <span aria-hidden="true" className="holo-corner-bl" />
                <span aria-hidden="true" className="holo-corner-br" />
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-display font-bold text-[#FAF3EE]">
                    {snapshotDays >= 2
                      ? `비교함 ${comparedItems.length}편 실측 스냅샷 (${snapshotDays}일)`
                      : `비교함 ${comparedItems.length}편 실시간 순위 비교`}
                  </div>
                  <div className="flex items-center gap-1 rounded-full border border-[#38BDF8]/25 bg-[#080E1B]/90 p-0.5 text-[10px]">
                    {[
                      { id: "funScore", label: "재미" },
                      { id: "popularityIndex", label: "화제" },
                      { id: "immersion", label: "몰입" },
                      { id: "rewatch", label: "재시청" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() =>
                          onCompareMetricChange(
                            tab.id as "funScore" | "popularityIndex" | "immersion" | "rewatch"
                          )
                        }
                        className={`rounded-full px-2 py-0.5 ${
                          compareMetric === tab.id
                            ? "bg-[#38BDF8] text-[#050811] font-bold"
                            : "text-[#B8CBE0]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <FunRankingBars
                  theme="studio"
                  items={comparedItems}
                  metric={compareMetric}
                  referenceDate={kobisDate}
                  snapshots={dailySnapshots}
                  onSelect={onSelectItem}
                />

                <div className="border-t border-[#38BDF8]/20 pt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                  {comparedItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleCompare(item.id)}
                      className="holo-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[#DFD2CC]"
                    >
                      <span>{item.title}</span>
                      <X className="h-3 w-3 text-[#7DD3FC]" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="holo-panel rounded-2xl p-3.5">
                  <span aria-hidden="true" className="holo-corner-tl" />
                  <span aria-hidden="true" className="holo-corner-tr" />
                  <span aria-hidden="true" className="holo-corner-bl" />
                  <span aria-hidden="true" className="holo-corner-br" />
                  <FunVsPopularityScatter
                    theme="studio"
                    items={catalog}
                    selectedId={selectedItem?.id ?? searchedReviewItem?.id}
                    onSelect={onSelectItem}
                  />
                </div>

                <div className="holo-panel rounded-2xl border-[#88D49E]/35 p-3.5 space-y-2 text-xs">
                  <div className="font-semibold text-[#88D49E]">기대 대비 초과 만족 (+Δ)</div>
                  {scatterSummary.overachievers.map(({ item, delta }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectItem(item)}
                      className="w-full flex items-center justify-between py-1 text-left"
                    >
                      <span className="font-medium text-[#FAF3EE] truncate">{item.title}</span>
                      <span className="font-mono-tabular text-[#88D49E] shrink-0">
                        +{delta.toFixed(1)}Δ
                      </span>
                    </button>
                  ))}
                </div>

                <div className="holo-panel-coral rounded-2xl p-3.5 space-y-2 text-xs">
                  <div className="font-semibold text-[#F5A88C]">고화제 · 고만족 흥행 명작</div>
                  {scatterSummary.crowdFavorites.map((fav) => (
                    <button
                      key={fav.id}
                      type="button"
                      onClick={() => onSelectItem(fav)}
                      className="w-full flex items-center justify-between py-1 text-left"
                    >
                      <span className="font-medium text-[#FAF3EE] truncate">{fav.title}</span>
                      <span className="font-mono-tabular text-[#F5A88C] shrink-0">
                        재미 {fav.funScore}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: MOBILE WATCH JOURNAL (SEARCH-FIRST ADDER + CHECKLIST + RADAR) */}
        {activeTab === "journal" && (
          <div className="space-y-3.5 holo-stage">
            {/* Google Account & Cloud Sync Banner */}
            <div className="holo-panel rounded-2xl p-3.5 flex items-center justify-between gap-2.5">
              {authUser ? (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    {authUser.photoURL ? (
                      <img
                        src={authUser.photoURL}
                        alt={authUser.displayName || "프로필"}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 rounded-full border border-[#F09472]/50 object-cover shrink-0"
                      />
                    ) : (
                      <div className="h-8 w-8 rounded-full bg-gradient-to-br from-[#E0647B] to-[#F09472] flex items-center justify-center text-xs font-bold text-white shrink-0">
                        {(authUser.displayName || "나")[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FAF3EE] truncate">
                        <span className="truncate">{authUser.displayName || "Google 회원"}</span>
                        <span className="text-[10px] text-[#88D49E] shrink-0">
                          {cloudSyncing ? "동기화 중" : "클라우드 저장"}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#B8A59E] truncate">
                        실제 시청 {watchedDetails.length}편이 계정에 저장됩니다.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-[#DFD2CC] shrink-0"
                  >
                    <LogOut className="h-3 w-3" />
                    로그아웃
                  </button>
                </>
              ) : (
                <>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#FAF3EE]">
                      Google 로그인으로 실제 시청 기록 연결
                    </div>
                    <p className="text-[11px] text-[#B8A59E] truncate">
                      기록된 시청 작품 {watchedDetails.length}편 · 로그인 시 계정에 영구 저장
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!authReady || authLoading}
                    onClick={onGoogleSignIn}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#1D1419] px-3 py-1.5 text-xs font-bold shrink-0 disabled:opacity-60"
                  >
                    {authLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LogIn className="h-3.5 w-3.5 text-[#E0647B]" />
                    )}
                    로그인
                  </button>
                </>
              )}
            </div>

            {authError && (
              <div className="rounded-xl border border-[#E0647B]/40 bg-[#E0647B]/15 px-3 py-2 text-[11px] text-[#FCD8DF]">
                {authError}
              </div>
            )}

            <KmdbDriveSyncCard theme="mobile" onSelectItem={onSelectItem} />

            {/* Search-First Watch Record Adder (20Y DB + Live Web Search) */}
            <div className="holo-panel rounded-2xl p-3.5 space-y-2.5">
              <span aria-hidden="true" className="holo-corner-tl" />
              <span aria-hidden="true" className="holo-corner-tr" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-display font-bold text-[#FAF3EE]">
                  시청 작품 검색 추가
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setWatchSearchRating(s)}
                      aria-label={`기본 별점 ${s}점`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          watchSearchRating >= s
                            ? "fill-[#F5C068] text-[#F5C068]"
                            : "text-white/20"
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-1 font-mono-tabular text-[11px] font-semibold text-[#F5C068]">
                    {watchSearchRating.toFixed(1)}
                  </span>
                </div>
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#9A8880] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={watchSearchQuery}
                  onChange={(e) => {
                    setWatchSearchQuery(e.target.value);
                    if (watchSearchStatus) setWatchSearchStatus(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && watchSearchQuery.trim()) {
                      e.preventDefault();
                      if (watchSearchMatches[0]) {
                        const chosen = watchSearchMatches[0];
                        onSaveWatchRating(chosen.id, watchSearchRating, chosen);
                        setWatchSearchStatus({
                          type: "ok",
                          text: `‘${chosen.title}’ 시청 기록에 추가되었습니다.`,
                        });
                        setWatchSearchQuery("");
                      } else {
                        void handleWebAddWatch(watchSearchQuery, watchSearchRating);
                      }
                    }
                  }}
                  placeholder="본 영화·OTT 제목 검색 (예: 기생충, 올드보이, 폭싹 속았수다)"
                  className="w-full rounded-full border border-white/15 bg-white/[0.05] pl-8 pr-8 py-2 text-xs text-[#FAF3EE] placeholder:text-[#9A8880] focus:border-[#F09472]/65 focus:outline-none"
                />
                {watchSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setWatchSearchQuery("")}
                    aria-label="검색어 지우기"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A8880]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {watchSearchQuery.trim().length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {watchSearchMatches.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSaveWatchRating(item.id, watchSearchRating, item);
                        setWatchSearchStatus({
                          type: "ok",
                          text: `‘${item.title}’ 시청 기록에 추가되었습니다.`,
                        });
                        setWatchSearchQuery("");
                      }}
                      className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left text-xs hover:border-[#F09472]/50"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#FAF3EE] truncate">{item.title}</div>
                        <div className="text-[10px] text-[#B8A59E]">
                          {item.year} · {item.genre} · {item.platforms[0]}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E0647B]/20 px-2 py-0.5 text-[10px] font-semibold text-[#F5A88C] shrink-0">
                        <Plus className="h-3 w-3" />
                        추가
                      </span>
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={watchSearchBusy}
                    onClick={() => void handleWebAddWatch(watchSearchQuery, watchSearchRating)}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-3 py-2 text-xs font-semibold text-[#7DD3FC] disabled:opacity-50"
                  >
                    {watchSearchBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    <span>
                      ‘{watchSearchQuery.trim()}’ 실시간 웹 검색 후 기록 추가
                    </span>
                  </button>
                </div>
              )}

              {watchSearchStatus && (
                <div
                  className={`rounded-xl px-3 py-1.5 text-[11px] ${
                    watchSearchStatus.type === "ok"
                      ? "bg-[#88D49E]/15 text-[#88D49E]"
                      : "bg-[#E0647B]/15 text-[#FCD8DF]"
                  }`}
                >
                  {watchSearchStatus.text}
                </div>
              )}
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-3 gap-2">
              <div className="holo-panel rounded-xl px-3 py-2">
                <div className="text-[10px] text-[#8CA2BD]">시청 기록</div>
                <div className="font-mono-tabular text-base font-bold text-[#FAF3EE]">
                  {watchedDetails.length}편
                </div>
              </div>
              <div className="holo-panel rounded-xl px-3 py-2">
                <div className="text-[10px] text-[#8CA2BD]">평균 별점</div>
                <div className="font-mono-tabular text-base font-bold text-[#F5C068]">
                  ★ {avgUserRating}
                </div>
              </div>
              <div className="holo-panel rounded-xl px-3 py-2">
                <div className="text-[10px] text-[#8CA2BD]">최애 장르</div>
                <div className="font-display text-xs font-bold text-[#7DD3FC] truncate mt-0.5">
                  {topGenre ? `${topGenre.genre}` : "-"}
                </div>
              </div>
            </div>

            {/* Journal Sub-Navigation */}
            <div className="holo-panel grid grid-cols-3 gap-1 rounded-2xl p-1 text-[11px]">
              {[
                { id: "checklist", label: `작품 체크 (${watchedDetails.length})` },
                { id: "log", label: "기록 · 장르" },
                { id: "radar", label: "성향 레이더" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setJournalSubTab(t.id as "checklist" | "log" | "radar")}
                  className={`rounded-xl py-1.5 font-medium transition-colors ${
                    journalSubTab === t.id
                      ? "bg-gradient-to-r from-[#38BDF8] to-[#818CF8] text-[#050811] font-bold"
                      : "text-[#B8CBE0]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {journalSubTab === "checklist" && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#9A8880] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={checklistQuery}
                    onChange={(e) => onChecklistQueryChange(e.target.value)}
                    placeholder="내가 본 영화·OTT 제목 필터링..."
                    className="w-full rounded-full border border-white/12 bg-white/[0.05] pl-8 pr-3 py-1.5 text-xs text-[#FAF3EE] placeholder:text-[#9A8880] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-[11px]">
                  {[
                    { id: "all", label: "전체" },
                    { id: "movie", label: "영화" },
                    { id: "ott", label: "OTT" },
                    { id: "checked", label: "체크됨" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        onChecklistFilterChange(f.id as "all" | "movie" | "ott" | "checked")
                      }
                      className={`rounded-full px-3 py-1 border ${
                        checklistFilter === f.id
                          ? "border-[#F09472]/60 bg-[#F09472]/15 text-[#F5A88C] font-semibold"
                          : "border-white/10 text-[#B8A59E]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {checklistItems.map((item) => {
                    const entry = watchedMap.get(item.id);
                    const isChecked = Boolean(entry);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center gap-2.5 rounded-xl p-2.5 ${
                          isChecked ? "holo-panel-coral" : "holo-panel"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleWatchedChecklist(item)}
                          aria-label={`${item.title} 시청 체크`}
                          className="shrink-0 p-0.5 text-[#F09472]"
                        >
                          {isChecked ? (
                            <CheckSquare className="h-5 w-5 text-[#F09472]" />
                          ) : (
                            <Square className="h-5 w-5 text-white/30" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectItem(item)}
                          className="w-10 shrink-0"
                        >
                          <PosterImage
                            theme="studio"
                            title={item.title}
                            type={item.type}
                            genre={item.genre}
                            year={item.year}
                            posterUrl={item.posterUrl}
                            cleanOverlay
                            size="sm"
                          />
                        </button>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => onToggleWatchedChecklist(item)}
                            className="font-display text-xs font-bold text-[#FAF3EE] truncate block text-left w-full"
                          >
                            {item.title}
                          </button>
                          <div className="text-[10px] text-[#B8A59E] truncate">
                            {item.year} · {item.platforms[0]} · {item.genre}
                          </div>
                          {isChecked && entry && (
                            <div className="flex items-center gap-0.5 pt-1">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => onSaveWatchRating(item.id, s, item)}
                                  aria-label={`${s}점`}
                                >
                                  <Star
                                    className={`h-3 w-3 ${
                                      entry.userRating >= s
                                        ? "fill-[#F5C068] text-[#F5C068]"
                                        : "text-white/20"
                                    }`}
                                  />
                                </button>
                              ))}
                              <span className="ml-1 font-mono-tabular text-[10px] text-[#F5C068]">
                                {entry.userRating.toFixed(1)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {checklistQuery.trim().length > 0 && (
                    <button
                      type="button"
                      disabled={checklistSearchBusy}
                      onClick={() => void handleWebAddWatch(checklistQuery, 4.5, true)}
                      className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-3 py-2.5 text-xs font-semibold text-[#7DD3FC] disabled:opacity-50"
                    >
                      {checklistSearchBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5" />
                      )}
                      <span>‘{checklistQuery.trim()}’ 실시간 웹 검색해서 체크 추가</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {journalSubTab === "log" && (
              <div className="space-y-3">
                {watchedDetails.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-5 text-center space-y-2.5">
                    <p className="font-display text-sm font-bold text-[#FAF3EE]">
                      아직 등록된 시청 기록이 없습니다
                    </p>
                    <p className="text-xs text-[#B8A59E]">
                      위 검색창에서 본 작품을 검색해 추가하거나 ‘작품 체크’에서 체크해주세요.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="holo-panel space-y-2 rounded-2xl p-3.5">
                      {genreStats.map((g) => (
                        <div key={g.genre}>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-semibold text-[#FAF3EE]">{g.genre}</span>
                            <span className="font-mono-tabular text-[#C9B8B0]">
                              {g.count}편 ({g.sharePct}%) · ★ {g.avgRating.toFixed(1)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#E0647B]"
                              style={{ width: `${g.sharePct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {watchedDetails.map(({ entry, item }) => (
                        <div
                          key={item.id}
                          className="holo-panel flex items-center gap-3 rounded-xl p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectItem(item)}
                            className="w-11 shrink-0"
                          >
                            <PosterImage
                              theme="studio"
                              title={item.title}
                              type={item.type}
                              genre={item.genre}
                              year={item.year}
                              posterUrl={item.posterUrl}
                              cleanOverlay
                              size="sm"
                            />
                          </button>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectItem(item)}
                                className="font-display text-xs font-bold text-[#FAF3EE] truncate text-left"
                              >
                                {item.title}
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveWatchRating(item.id)}
                                aria-label={`${item.title} 삭제`}
                                className="text-[#9A8880] hover:text-[#F5A88C]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="text-[10px] text-[#B8A59E] truncate">{item.genre}</div>
                            <div className="mt-1 flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => onSaveWatchRating(item.id, s, item)}
                                  aria-label={`${s}점`}
                                >
                                  <Star
                                    className={`h-3 w-3 ${
                                      entry.userRating >= s
                                        ? "fill-[#F5C068] text-[#F5C068]"
                                        : "text-white/20"
                                    }`}
                                  />
                                </button>
                              ))}
                              <span className="ml-1 font-mono-tabular text-[11px] text-[#F5C068]">
                                {entry.userRating.toFixed(1)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {!authUser && (
                      <button
                        type="button"
                        onClick={onClearLocalWatchLog}
                        className="w-full rounded-full border border-white/15 bg-white/[0.04] py-2 text-xs text-[#DFD2CC]"
                      >
                        로컬 기록 전체 비우기
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {journalSubTab === "radar" && (
              <div className="holo-panel rounded-2xl p-4 space-y-3">
                <span aria-hidden="true" className="holo-corner-tl" />
                <span aria-hidden="true" className="holo-corner-tr" />
                <span aria-hidden="true" className="holo-corner-bl" />
                <span aria-hidden="true" className="holo-corner-br" />
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display text-sm font-bold text-[#FAF3EE]">
                    {authUser ? `${authUser.displayName || "내"} 시청 성향 레이더` : "내 시청 성향 레이더"}
                  </div>
                  <button
                    type="button"
                    disabled={watchedDetails.length === 0 || personaLoading}
                    onClick={onGeneratePersona}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E0647B]/45 bg-[#E0647B]/15 px-3 py-1 text-[11px] font-semibold text-[#FCD8DF] disabled:opacity-45"
                  >
                    {personaLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3 text-[#F09472]" />
                    )}
                    AI 진단
                  </button>
                </div>

                <TasteRadarChart
                  theme="studio"
                  userAxes={userAxes}
                  baselineAxes={baselineAxes}
                />

                {personaError && (
                  <div className="text-xs text-[#F5A88C]">{personaError}</div>
                )}

                {persona ? (
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 space-y-1 text-xs">
                    <div className="font-display font-bold text-[#F5A88C]">
                      {persona.personaTitle}
                    </div>
                    <p className="text-[#DFD2CC] leading-relaxed">{persona.personaSummary}</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-[11px] text-[#C9B8B0]">
                    {watchedDetails.length === 0
                      ? "1편 이상 시청 기록을 검색·체크하면 레이더와 AI 진단을 확인할 수 있습니다."
                      : `현재 몰입도 ${userAxes.immersion} · 긴장감 ${userAxes.tension} 취향입니다. ‘AI 진단’을 눌러 상세 페르소나를 확인하세요.`}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Mobile Hologram Tab Navigation (Zero backdrop-blur over WebGL) */}
      <nav
        aria-label="모바일 메뉴"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-[#38BDF8]/30 bg-[#080C17]/96 shadow-[0_-8px_24px_rgba(2,6,23,0.7)]"
      >
        <div className="grid grid-cols-4 px-1 py-1.5">
          {[
            { id: "curator", label: "AI 큐레이터", icon: Sparkles },
            { id: "charts", label: "차트·DB", icon: Film },
            { id: "analytics", label: "순위·분포", icon: TrendingUp },
            { id: "journal", label: "시청 기록장", icon: BookOpen },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as MobileTab)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
                  active ? "text-[#7DD3FC] font-semibold" : "text-[#8CA2BD]"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-[#38BDF8]" : "text-[#8CA2BD]"}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
