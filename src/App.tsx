import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Send,
  RefreshCw,
  Star,
  Plus,
  Check,
  Loader2,
  ExternalLink,
  Sparkles,
  Trash2,
  RotateCcw,
  X,
  ChevronDown,
  ArrowRight,
  BookOpen,
  Compass,
  LayoutList,
  Film,
  Image as ImageIcon,
  LogIn,
  LogOut,
  CheckSquare,
  Square,
  Cloud,
  Smartphone,
} from "lucide-react";
import {
  KOREAN_CATALOG,
  NATIONAL_AVG_AXES,
  MOOD_OPTIONS,
  GENRE_OPTIONS,
  SITUATION_OPTIONS,
  PLATFORM_OPTIONS,
} from "./data/koreanCatalog";
import { KOREAN_ARCHIVE_20Y } from "./data/koreanArchive20Y";
import type {
  AiAgentMessage,
  DailySnapshotPoint,
  GenreOption,
  MediaItem,
  MoodOption,
  PersonaReport,
  PlatformName,
  SituationOption,
  TasteAxes,
  WatchedEntry,
} from "./types/media";
import {
  subscribeAuthState,
  signInWithGoogle,
  signOutUser,
  ensureUserProfile,
  loadWatchedEntries,
  upsertWatchedEntry,
  deleteWatchedEntry,
  saveUserPersona,
  loadUserRagWorks,
  upsertUserRagWork,
  loadUserDailySnapshots,
  upsertUserDailySnapshots,
  type User,
} from "./firebase";
import { PosterImage } from "./components/PosterImage";
import { FunRankingBars, FunVsPopularityScatter, TasteRadarChart } from "./components/Charts";
import { DetailModal } from "./components/DetailModal";
import { MobileHologramZoomModal } from "./components/MobileHologramZoomModal";
import { PanoramaStudio3D, type StudioWallDef } from "./components/PanoramaStudio3D";
import { VirtualCuratorStage, type QaTurn } from "./components/VirtualCuratorStage";
import { FuturisticChartBoard } from "./components/FuturisticChartBoard";
import { MobileShell } from "./components/MobileShell";
import { KmdbDriveSyncCard } from "./components/KmdbDriveSyncCard";
import {
  KnowledgeGraphRagMap,
  type RagStatsSummary,
} from "./components/KnowledgeGraphRagMap";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { resolveRecommendationMedia } from "./utils/resolveRecommendationItem";
import heroTraumaImg from "./assets/images/mood_high_stakes_drama_1796883706512.jpg";
import heroExhumaImg from "./assets/images/korean_cinema_screening_hero_1796883707024.jpg";
import heroHarbinImg from "./assets/images/mood_thriller_rainy_seoul_1796883706027.jpg";
import heroSeoulSpringImg from "./assets/images/poster_seoul_spring_1979_1796883847724.jpg";
import heroBigCityImg from "./assets/images/poster_big_city_love_1796883850508.jpg";

const STORAGE_KEYS = {
  watchLog: "cinemetric_watch_log_v2",
  comparedIds: "cinemetric_compared_ids_v1",
  searchedItems: "cinemetric_searched_items_v1",
  snapshots: "cinemetric_daily_snapshots_v1",
};

const DEFAULT_COMPARE_IDS = [
  "culinary-class-wars",
  "exhuma",
  "trauma-code",
  "lovely-runner",
  "when-life-gives-tangerines",
  "squid-game-2",
];

const MOOD_SWATCHES: Array<{
  mood: MoodOption;
  swatchClass: string;
  activeClass: string;
  studioActiveClass: string;
}> = [
  {
    mood: "짜릿한 긴장감",
    swatchClass: "bg-[#8BA9D4]",
    activeClass: "border-[#546B8C] bg-[#F2F5FA] text-[#334866]",
    studioActiveClass: "border-[#8BA9D4]/60 bg-[#8BA9D4]/15 text-[#DDE9FA]",
  },
  {
    mood: "가볍고 유쾌한",
    swatchClass: "bg-[#F0BE6E]",
    activeClass: "border-[#B87D24] bg-[#FEF9EE] text-[#7D5110]",
    studioActiveClass: "border-[#F0BE6E]/60 bg-[#F0BE6E]/15 text-[#FCE8C2]",
  },
  {
    mood: "깊은 여운·감동",
    swatchClass: "bg-[#E0647B]",
    activeClass: "border-[#B84C63] bg-[#FDF3F5] text-[#8F2F45]",
    studioActiveClass: "border-[#E0647B]/65 bg-[#E0647B]/18 text-[#FCD8DF]",
  },
  {
    mood: "통쾌한 카타르시스",
    swatchClass: "bg-[#F09472]",
    activeClass: "border-[#C2623A] bg-[#FEF4EF] text-[#8C3E1E]",
    studioActiveClass: "border-[#F09472]/65 bg-[#F09472]/18 text-[#FDE0D4]",
  },
  {
    mood: "설레는 로맨스",
    swatchClass: "bg-[#E687A0]",
    activeClass: "border-[#B84C63] bg-[#FDF3F5] text-[#A13D54]",
    studioActiveClass: "border-[#E687A0]/65 bg-[#E687A0]/18 text-[#FCE0E8]",
  },
  {
    mood: "두뇌 회전·추리",
    swatchClass: "bg-[#7EC492]",
    activeClass: "border-[#4D7A55] bg-[#F2F8F3] text-[#2F5736]",
    studioActiveClass: "border-[#7EC492]/60 bg-[#7EC492]/15 text-[#D8F5E0]",
  },
];

interface HeroSceneDef {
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

const HERO_SCENES: HeroSceneDef[] = [
  {
    src: heroTraumaImg,
    youtubeId: "GsHTag-UMvY",
    startSec: 16,
    channelLabel: "Netflix Korea 공식",
    title: "골든아워의 카타르시스",
    tag: "Netflix · 의학 액션 드라마",
    quote: "전장의 한복판에서 단 1초도 망설이지 않는 압도적인 몰입감, 오늘 밤 정주행 1순위.",
    workTitle: "중증외상센터",
  },
  {
    src: heroExhumaImg,
    youtubeId: "PnLp7HaN1ao",
    startSec: 6,
    channelLabel: "4DX KOREA 공식",
    title: "심야 상영관의 여운",
    tag: "극장 · 오컬트 미스터리",
    quote: "불이 꺼지고 스크린이 켜지는 순간, 서늘한 긴장과 묵직한 미스터리가 시작됩니다.",
    workTitle: "파묘",
  },
  {
    src: heroHarbinImg,
    youtubeId: "Zc3W3xNHXbw",
    startSec: 15,
    channelLabel: "CJ ENM Movie 공식",
    title: "차가운 밤의 신념",
    tag: "극장 · 시대극 대작",
    quote: "거대한 시대의 소용돌이 속에서도 끝내 꺾이지 않던 뜨거운 신념의 기록.",
    workTitle: "하얼빈",
  },
  {
    src: heroSeoulSpringImg,
    youtubeId: "YZTpiZS91BM",
    startSec: 12,
    channelLabel: "플러스엠 공식",
    title: "시대를 관통하는 서사",
    tag: "극장 · 휴먼 대작",
    quote: "스크린을 압도하는 역사의 무게와 일촉즉발의 긴장이 긴 여운으로 남습니다.",
    workTitle: "서울의 봄",
  },
  {
    src: heroBigCityImg,
    youtubeId: "pFsIUVhahr8",
    startSec: 14,
    channelLabel: "플러스엠 공식",
    title: "대도시의 밤과 설렘",
    tag: "로맨스 · 감성 청춘",
    quote: "어설프고 서툴렀지만 그래서 더 찬란했던 밤, 우리의 청춘을 닮은 영화.",
    workTitle: "대도시의 사랑법",
  },
];

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

async function safeParseJsonResponse<T = Record<string, unknown>>(
  res: Response
): Promise<{ data: T | null; isHtmlOrInvalid: boolean }> {
  const raw = await res.text();
  const trimmed = raw.trim();
  if (!trimmed || /^<!doctype\b|^<html\b|^</i.test(trimmed)) {
    return { data: null, isHtmlOrInvalid: true };
  }
  try {
    const parsed = JSON.parse(trimmed) as T;
    return { data: parsed, isHtmlOrInvalid: false };
  } catch {
    return { data: null, isHtmlOrInvalid: true };
  }
}

function FilterPopover<T extends string>({
  label,
  value,
  options,
  onChange,
  theme = "paper",
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (val: T) => void;
  theme?: "paper" | "studio";
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isStudio = theme === "studio";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const isFiltered = value !== "전체";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors whitespace-nowrap shrink-0 ${
          isStudio
            ? isFiltered
              ? "bg-[#E0647B]/20 text-[#F5A88C] border border-[#E0647B]/50 font-semibold"
              : "text-[#DFD2CC] hover:bg-white/[0.08] hover:text-[#FAF3EE] border border-transparent"
            : isFiltered
            ? "bg-[#FDF3F5] text-[#8F2F45] border border-[#E5B8C2] font-semibold"
            : "text-[#5C4C47] hover:bg-[#F5ECE6] hover:text-[#2E2320] border border-transparent"
        }`}
      >
        <span className={isStudio ? "text-[#9A8880]" : "text-[#9C8B85]"}>{label}</span>
        <span>{value}</span>
        <ChevronDown
          className={`h-3 w-3 transition-transform ${
            isStudio ? "text-[#9A8880]" : "text-[#9C8B85]"
          } ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          className={`absolute left-0 top-full mt-1.5 z-50 min-w-[172px] rounded-2xl border p-1.5 shadow-2xl ${
            isStudio
              ? "border-white/15 bg-[#1D1419]"
              : "border-[#E8DCD4] bg-[#FFFDF9]"
          }`}
        >
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => {
                onChange(opt);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs transition-colors ${
                isStudio
                  ? opt === value
                    ? "bg-[#E0647B]/20 text-[#F5A88C] font-semibold"
                    : "text-[#DFD2CC] hover:bg-white/[0.07] hover:text-[#FAF3EE]"
                  : opt === value
                  ? "bg-[#FDF3F5] text-[#8F2F45] font-semibold"
                  : "text-[#5C4C47] hover:bg-[#FBF6F0] hover:text-[#2E2320]"
              }`}
            >
              <span>{opt}</span>
              {opt === value && (
                <Check className={`h-3 w-3 ${isStudio ? "text-[#F09472]" : "text-[#B84C63]"}`} />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AddWatchPopover({
  items,
  onSelectItem,
  onWebSearchAdd,
  theme = "paper",
}: {
  items: MediaItem[];
  onSelectItem: (item: MediaItem, rating: number) => void;
  onWebSearchAdd: (
    query: string,
    rating: number
  ) => Promise<{ ok: boolean; addedTitle?: string; error?: string }>;
  theme?: "paper" | "studio";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rating, setRating] = useState(4.5);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isStudio = theme === "studio";

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => inputRef.current?.focus(), 40);
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const norm = q.replace(/\s+/g, "");
    return items
      .filter((c) => {
        const hay = `${c.title} ${c.originalTitle} ${c.genre} ${c.platforms.join(" ")}`.toLowerCase();
        return hay.includes(q) || c.title.replace(/\s+/g, "").toLowerCase().includes(norm);
      })
      .slice(0, 7);
  }, [items, query]);

  const handleWebAdd = async () => {
    const clean = query.trim();
    if (!clean || busy) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await onWebSearchAdd(clean, rating);
    setBusy(false);
    if (res.ok) {
      setQuery("");
      setOpen(false);
    } else {
      setErrorMsg(res.error || "작품을 찾지 못했습니다.");
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          isStudio
            ? "border-white/15 bg-white/[0.06] text-[#FAF3EE] hover:border-[#F09472]/50 hover:bg-white/[0.1]"
            : "border-[#DDD0C8] bg-[#FFFDF9] text-[#5C4C47] hover:border-[#CFB8AF] hover:text-[#2E2320]"
        }`}
      >
        <Search className={`h-3.5 w-3.5 ${isStudio ? "text-[#F09472]" : "text-[#B84C63]"}`} />
        시청 작품 검색 추가
        <ChevronDown
          className={`h-3 w-3 transition-transform ${
            isStudio ? "text-[#A8968E]" : "text-[#9C8B85]"
          } ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          className={`absolute right-0 top-full mt-1.5 z-50 w-80 rounded-2xl border p-3 shadow-2xl space-y-2.5 ${
            isStudio
              ? "border-white/15 bg-[#1D1419] text-[#FAF3EE]"
              : "border-[#E8DCD4] bg-[#FFFDF9] text-[#2E2320]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">본 작품 검색해서 추가</span>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRating(s)}
                  aria-label={`별점 ${s}점`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      rating >= s
                        ? isStudio
                          ? "fill-[#F5C068] text-[#F5C068]"
                          : "fill-[#B87D24] text-[#B87D24]"
                        : isStudio
                        ? "text-white/20"
                        : "text-[#DDD0C8]"
                    }`}
                  />
                </button>
              ))}
              <span className="ml-1 font-mono-tabular text-[11px] font-semibold">
                {rating.toFixed(1)}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="닫기"
                className="ml-1.5 p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search
              className={`h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                isStudio ? "text-[#9A8880]" : "text-[#9C8B85]"
              }`}
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  e.preventDefault();
                  if (matches[0]) {
                    onSelectItem(matches[0], rating);
                    setQuery("");
                    setOpen(false);
                  } else {
                    void handleWebAdd();
                  }
                }
              }}
              placeholder="예: 기생충, 올드보이, 폭싹 속았수다..."
              className={`w-full rounded-full border pl-8 pr-7 py-1.5 text-xs focus:outline-none ${
                isStudio
                  ? "border-white/15 bg-white/[0.06] text-[#FAF3EE] placeholder:text-[#9A8880] focus:border-[#F09472]/60"
                  : "border-[#DDD0C8] bg-[#FBF6F0] text-[#2E2320] placeholder:text-[#9C8B85] focus:border-[#B84C63]"
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="검색어 지우기"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {query.trim().length === 0 ? (
            <p className={`text-[11px] leading-relaxed ${isStudio ? "text-[#B8A59E]" : "text-[#73625C]"}`}>
              작품명을 입력하면 20년 영화·OTT 아카이브에서 바로 찾거나, 없는 작품은 실시간 웹 검색으로 사실 데이터를 불러와 기록합니다.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
              {matches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectItem(c, rating);
                    setQuery("");
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                    isStudio
                      ? "bg-white/[0.04] text-[#DFD2CC] hover:bg-white/[0.09] hover:text-[#FAF3EE]"
                      : "bg-[#FBF6F0] text-[#5C4C47] hover:bg-[#F5ECE6] hover:text-[#2E2320]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`truncate font-semibold ${isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}`}>
                      {c.title}
                    </div>
                    <div className={`text-[10px] ${isStudio ? "text-[#A8968E]" : "text-[#9C8B85]"}`}>
                      {c.year} · {c.genre} · {c.platforms[0]}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isStudio ? "bg-[#E0647B]/20 text-[#F5A88C]" : "bg-[#FDF3F5] text-[#8F2F45]"
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    추가
                  </span>
                </button>
              ))}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleWebAdd()}
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  isStudio
                    ? "border-[#38BDF8]/40 bg-[#38BDF8]/12 text-[#7DD3FC] hover:bg-[#38BDF8]/20"
                    : "border-[#334866]/35 bg-[#F2F5FA] text-[#334866] hover:bg-[#E7EEF7]"
                }`}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                <span>‘{query.trim()}’ 실시간 웹 검색 후 기록 추가</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-[#E0647B]/15 px-2.5 py-1.5 text-[11px] text-[#E0647B]">
              {errorMsg}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type SourceFilter = "all" | "kobis" | "ott" | "movie" | "archive20y";
type SortBy = "popularity" | "fun" | "immersion";

function getClientKstDate(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function App() {
  // Live KOBIS & TMDB state (automatically synced daily)
  const [kobisItems, setKobisItems] = useState<MediaItem[]>([]);
  const [liveCatalogItems, setLiveCatalogItems] = useState<MediaItem[]>([]);
  const [ragStats, setRagStats] = useState<RagStatsSummary | null>(null);
  const [kobisDate, setKobisDate] = useState<string | null>(null);
  const [kobisKstDate, setKobisKstDate] = useState<string | null>(null);
  const [kobisSyncedAt, setKobisSyncedAt] = useState<string | null>(null);
  const [kobisLastFetchedAt, setKobisLastFetchedAt] = useState<number>(0);
  const [kobisLoading, setKobisLoading] = useState(false);

  // User persisted state
  const [searchedItems, setSearchedItems] = useState<MediaItem[]>(() =>
    loadFromStorage<MediaItem[]>(STORAGE_KEYS.searchedItems, [])
  );
  const [dailySnapshots, setDailySnapshots] = useState<DailySnapshotPoint[]>(() =>
    loadFromStorage<DailySnapshotPoint[]>(STORAGE_KEYS.snapshots, [])
  );
  const [watchedLog, setWatchedLog] = useState<WatchedEntry[]>(() =>
    loadFromStorage<WatchedEntry[]>(STORAGE_KEYS.watchLog, [])
  );
  const [comparedIds, setComparedIds] = useState<string[]>(() =>
    loadFromStorage<string[]>(STORAGE_KEYS.comparedIds, DEFAULT_COMPARE_IDS)
  );
  const syncedSnapshotKeysRef = useRef<Set<string>>(new Set());

  const snapshotDays = useMemo(
    () => new Set(dailySnapshots.map((s) => s.snapshotDate)).size,
    [dailySnapshots]
  );

  const mergeSnapshots = useCallback(
    (prev: DailySnapshotPoint[], incoming: DailySnapshotPoint[]): DailySnapshotPoint[] => {
      if (!incoming.length) return prev;
      const map = new Map<string, DailySnapshotPoint>();
      for (const s of prev) {
        map.set(`${s.workId}__${s.snapshotDate}`, s);
      }
      for (const s of incoming) {
        map.set(`${s.workId}__${s.snapshotDate}`, s);
      }
      return Array.from(map.values()).sort((a, b) =>
        a.snapshotDate.localeCompare(b.snapshotDate)
      );
    },
    []
  );

  // Modal state
  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);

  // AI Agent & Review Search state
  const [agentMode, setAgentMode] = useState<"recommend" | "review">("recommend");
  const [mood, setMood] = useState<MoodOption>("전체");
  const [genre, setGenre] = useState<GenreOption>("전체");
  const [situation, setSituation] = useState<SituationOption>("전체");
  const [platform, setPlatform] = useState<"전체" | PlatformName>("전체");
  const [promptInput, setPromptInput] = useState("");
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [latestMessage, setLatestMessage] = useState<AiAgentMessage | null>(null);
  const [searchedReviewItem, setSearchedReviewItem] = useState<MediaItem | null>(null);
  const [qaTurns, setQaTurns] = useState<QaTurn[]>([]);

  // Taste Persona AI state
  const [persona, setPersona] = useState<PersonaReport | null>(null);
  const [personaLoading, setPersonaLoading] = useState(false);
  const [personaError, setPersonaError] = useState<string | null>(null);

  // Catalog filter state
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [gridPlatform, setGridPlatform] = useState<"전체" | PlatformName>("전체");
  const [gridGenre, setGridGenre] = useState<GenreOption>("전체");
  const [sortBy, setSortBy] = useState<SortBy>("popularity");
  const [gridSearch, setGridSearch] = useState("");

  // Comparison bar metric state
  const [compareMetric, setCompareMetric] = useState<
    "funScore" | "popularityIndex" | "immersion" | "rewatch"
  >("funScore");

  // Dynamic Hero Movie Scenes & Official YouTube Trailer Background state
  const [heroScenes, setHeroScenes] = useState<HeroSceneDef[]>(HERO_SCENES);
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [videoBgEnabled, setVideoBgEnabled] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return true;
  });
  const [videoLoadedId, setVideoLoadedId] = useState<string | null>(null);

  // Dedicated Mobile View (< 768px auto) vs 360° VR Panorama Studio vs Classic Scroll view
  const [viewMode, setViewMode] = useState<"mobile" | "studio" | "scroll">(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      return "mobile";
    }
    return "studio";
  });
  const manualViewOverrideRef = useRef(false);
  const [activeWallIdx, setActiveWallIdx] = useState(0);

  // Firebase Auth & Firestore Watch Journal state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudWatchedLog, setCloudWatchedLog] = useState<WatchedEntry[] | null>(null);

  // Interactive Watch Journal Checklist controls
  const [journalTab, setJournalTab] = useState<"checklist" | "summary">("checklist");
  const [checklistQuery, setChecklistQuery] = useState("");
  const [checklistFilter, setChecklistFilter] = useState<"all" | "movie" | "ott" | "checked">("all");
  const [checklistWebSearchBusy, setChecklistWebSearchBusy] = useState(false);

  const promptRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onResize = () => {
      if (manualViewOverrideRef.current) return;
      if (window.innerWidth < 768) {
        setViewMode("mobile");
      } else if (window.innerWidth >= 1024) {
        setViewMode((prev) => (prev === "mobile" ? "studio" : prev));
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeAuthState(async (user) => {
      setAuthUser(user);
      setAuthError(null);
      if (!user) {
        setCloudWatchedLog(null);
        syncedSnapshotKeysRef.current.clear();
        setAuthReady(true);
        return;
      }

      setCloudSyncing(true);
      try {
        const [profile, entries, cloudRagWorks, cloudSnapshots] = await Promise.all([
          ensureUserProfile(user),
          loadWatchedEntries(user.uid),
          loadUserRagWorks(user.uid).catch(() => [] as MediaItem[]),
          loadUserDailySnapshots(user.uid).catch(() => [] as DailySnapshotPoint[]),
        ]);
        setCloudWatchedLog(entries);
        setJournalTab(entries.length === 0 ? "checklist" : "summary");
        if (cloudRagWorks.length > 0) {
          setSearchedItems((prev) => {
            const map = new Map<string, MediaItem>();
            for (const item of cloudRagWorks) {
              map.set(item.title.replace(/\s+/g, ""), item);
            }
            for (const item of prev) {
              const key = item.title.replace(/\s+/g, "");
              if (!map.has(key)) map.set(key, item);
            }
            return Array.from(map.values());
          });
        }
        if (cloudSnapshots.length > 0) {
          for (const s of cloudSnapshots) {
            syncedSnapshotKeysRef.current.add(`${s.workId}__${s.snapshotDate}`);
          }
          setDailySnapshots((prev) => mergeSnapshots(prev, cloudSnapshots));
        }
        if (profile.personaTitle && profile.personaSummary && entries.length > 0) {
          setPersona({
            personaTitle: profile.personaTitle,
            personaSummary: profile.personaSummary,
            keyPatterns: [],
            blindSpotAdvice: "",
          });
        } else {
          setPersona(null);
        }
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? "시청 기록 클라우드 동기화 중 권한 또는 네트워크 오류가 발생했습니다."
            : "동기화 중 오류가 발생했습니다."
        );
        setCloudWatchedLog([]);
      } finally {
        setCloudSyncing(false);
        setAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, [mergeSnapshots]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const intervalMs = videoBgEnabled ? 14000 : 5000;
    const timer = window.setInterval(() => {
      setActiveSceneIdx((prev) => (prev + 1) % Math.max(1, heroScenes.length));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [videoBgEnabled, heroScenes.length]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.watchLog, JSON.stringify(watchedLog));
  }, [watchedLog]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.comparedIds, JSON.stringify(comparedIds));
  }, [comparedIds]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.searchedItems, JSON.stringify(searchedItems));
  }, [searchedItems]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.snapshots, JSON.stringify(dailySnapshots));
  }, [dailySnapshots]);

  const fetchDailySnapshots = useCallback(async () => {
    try {
      const res = await fetch("/api/charts/snapshots");
      const { data } = await safeParseJsonResponse<{
        snapshots?: DailySnapshotPoint[];
      }>(res);
      if (res.ok && data && Array.isArray(data.snapshots)) {
        setDailySnapshots((prev) => mergeSnapshots(prev, data.snapshots ?? []));
      }
    } catch {
      // Keep cached snapshots when offline
    }
  }, [mergeSnapshots]);

  useEffect(() => {
    if (!authUser || !authReady || cloudSyncing || dailySnapshots.length === 0) return;
    const latestSnaps = dailySnapshots.slice(-12);
    upsertUserDailySnapshots(authUser.uid, latestSnaps, syncedSnapshotKeysRef.current).catch(
      () => {
        // Non-fatal background sync
      }
    );
  }, [authUser, authReady, cloudSyncing, dailySnapshots]);

  const fetchRagStats = useCallback(async () => {
    try {
      const res = await fetch("/api/rag/stats");
      const { data } = await safeParseJsonResponse<RagStatsSummary>(res);
      if (res.ok && data && typeof data.totalWorks === "number") {
        setRagStats(data);
      }
    } catch {
      // Non-fatal if stats endpoint is temporarily offline
    }
  }, []);

  const fetchLiveCatalog = useCallback(
    async (force = false) => {
      try {
        const qs = force ? `?force=1&_t=${Date.now()}` : `?_t=${Date.now()}`;
        const res = await fetch(`/api/catalog/live${qs}`, { cache: "no-store" });
        const { data } = await safeParseJsonResponse<{
          items?: MediaItem[];
          kobisTargetDate?: string | null;
          kobisSyncedAt?: string | null;
          kstDate?: string | null;
          ragStats?: RagStatsSummary;
        }>(res);
        if (res.ok && data && Array.isArray(data.items) && data.items.length > 0) {
          setLiveCatalogItems(data.items);
          if (typeof data.kobisTargetDate === "string" && data.kobisTargetDate) {
            setKobisDate((prev) =>
              force || !prev ? (data.kobisTargetDate ?? prev) : data.kobisTargetDate ?? prev
            );
          }
          if (typeof data.kobisSyncedAt === "string" && data.kobisSyncedAt) {
            setKobisSyncedAt(data.kobisSyncedAt);
          }
          if (typeof data.kstDate === "string" && data.kstDate) {
            setKobisKstDate(data.kstDate);
          }
        }
        if (res.ok && data?.ragStats && typeof data.ragStats.totalWorks === "number") {
          setRagStats(data.ragStats);
        } else {
          void fetchRagStats();
        }
      } catch {
        // Keep local/KOBIS catalog available if network is offline
      }
    },
    [fetchRagStats]
  );

  const fetchHeroScenes = useCallback(async () => {
    try {
      const res = await fetch(`/api/hero/scenes?_t=${Date.now()}`, { cache: "no-store" });
      const { data } = await safeParseJsonResponse<{ scenes?: HeroSceneDef[] }>(res);
      if (res.ok && data && Array.isArray(data.scenes) && data.scenes.length > 0) {
        const merged = data.scenes.map((scene, idx) => ({
          ...scene,
          src:
            scene.src && scene.src.trim().length > 0
              ? scene.src
              : HERO_SCENES[idx % HERO_SCENES.length].src,
        }));
        setHeroScenes(merged);
        setActiveSceneIdx((prev) => prev % merged.length);
      }
    } catch {
      // Keep default curated HERO_SCENES when endpoint is unreachable
    }
  }, []);

  const fetchKobisDaily = useCallback(
    async (force = false) => {
      setKobisLoading(true);
      try {
        const qs = force ? `?force=1&_t=${Date.now()}` : `?_t=${Date.now()}`;
        const res = await fetch(`/api/kobis/daily${qs}`, { cache: "no-store" });
        const { data } = await safeParseJsonResponse<{
          items?: MediaItem[];
          targetDate?: string;
          kstDate?: string;
          syncedAt?: string;
        }>(res);
        if (res.ok && data && Array.isArray(data.items)) {
          setKobisItems(data.items);
          setKobisDate(typeof data.targetDate === "string" ? data.targetDate : null);
          setKobisKstDate(typeof data.kstDate === "string" ? data.kstDate : getClientKstDate());
          setKobisSyncedAt(typeof data.syncedAt === "string" ? data.syncedAt : new Date().toISOString());
          setKobisLastFetchedAt(Date.now());
          void fetchDailySnapshots();
          void fetchHeroScenes();
        }
        if (force) {
          await fetchLiveCatalog(true);
        }
      } catch {
        // Keep curated catalog available if KOBIS is temporarily unreachable
      } finally {
        setKobisLoading(false);
      }
    },
    [fetchDailySnapshots, fetchHeroScenes, fetchLiveCatalog]
  );

  useEffect(() => {
    void fetchKobisDaily(false);
    void fetchLiveCatalog(false);
    void fetchHeroScenes();
    void fetchDailySnapshots();
  }, [fetchKobisDaily, fetchLiveCatalog, fetchHeroScenes, fetchDailySnapshots]);

  // Automatic daily client sync: refresh on KST calendar rollover, 6-hour interval, or tab focus after a new day
  useEffect(() => {
    const checkAndSync = () => {
      const todayKst = getClientKstDate();
      const stale = Date.now() - kobisLastFetchedAt >= 6 * 60 * 60 * 1000;
      if (!kobisKstDate || kobisKstDate !== todayKst || stale) {
        void fetchKobisDaily(false);
        void fetchLiveCatalog(false);
      }
    };
    const timer = window.setInterval(checkAndSync, 30 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") checkAndSync();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchKobisDaily, fetchLiveCatalog, kobisKstDate, kobisLastFetchedAt]);

  // Merged 20-year + live factual catalog (Live KOBIS + Live TMDB KR/OTT + Curated 20Y + Searched)
  const catalog = useMemo(() => {
    const map = new Map<string, MediaItem>();
    const liveByKey = new Map<string, MediaItem>();
    for (const item of liveCatalogItems) {
      liveByKey.set(item.title.replace(/\s+/g, ""), item);
    }

    for (const item of kobisItems) {
      const key = item.title.replace(/\s+/g, "");
      const liveEnriched = liveByKey.get(key);
      map.set(
        key,
        liveEnriched
          ? {
              ...item,
              tmdbMeta: item.tmdbMeta ?? liveEnriched.tmdbMeta,
              netflixTop10Meta: item.netflixTop10Meta ?? liveEnriched.netflixTop10Meta,
              sourceSummary: item.sourceSummary ?? liveEnriched.sourceSummary,
              evidenceRefs: item.evidenceRefs ?? liveEnriched.evidenceRefs,
              groundingSources:
                item.groundingSources && item.groundingSources.length > 0
                  ? item.groundingSources
                  : liveEnriched.groundingSources,
            }
          : item
      );
    }
    for (const item of [...KOREAN_CATALOG, ...KOREAN_ARCHIVE_20Y]) {
      const key = item.title.replace(/\s+/g, "");
      if (map.has(key)) continue;
      const liveEnriched = liveByKey.get(key);
      if (liveEnriched) {
        map.set(key, {
          ...item,
          posterUrl: item.posterUrl || liveEnriched.posterUrl,
          posterLicenseNote: item.posterLicenseNote || liveEnriched.posterLicenseNote,
          platforms: Array.from(new Set<PlatformName>([...item.platforms, ...liveEnriched.platforms])),
          tmdbMeta: liveEnriched.tmdbMeta ?? item.tmdbMeta,
          netflixTop10Meta: liveEnriched.netflixTop10Meta ?? item.netflixTop10Meta,
          viewershipMetric: liveEnriched.netflixTop10Meta
            ? liveEnriched.viewershipMetric
            : item.viewershipMetric,
          popularityIndex: liveEnriched.netflixTop10Meta
            ? Math.max(item.popularityIndex, liveEnriched.popularityIndex)
            : item.popularityIndex,
          verifiedAt: liveEnriched.netflixTop10Meta
            ? liveEnriched.verifiedAt
            : item.verifiedAt,
          sourceSummary: liveEnriched.netflixTop10Meta
            ? liveEnriched.sourceSummary
            : item.sourceSummary,
          groundingSources:
            liveEnriched.groundingSources && liveEnriched.groundingSources.length > 0
              ? liveEnriched.groundingSources
              : item.groundingSources,
          evidenceRefs: liveEnriched.evidenceRefs ?? item.evidenceRefs,
        });
      } else {
        map.set(key, item);
      }
    }
    for (const item of liveCatalogItems) {
      const key = item.title.replace(/\s+/g, "");
      if (!map.has(key)) {
        map.set(key, item);
      }
    }
    for (const rawItem of searchedItems) {
      if (!rawItem || typeof rawItem.title !== "string" || !rawItem.title.trim()) continue;
      const item: MediaItem = {
        ...rawItem,
        platforms:
          Array.isArray(rawItem.platforms) && rawItem.platforms.length > 0
            ? rawItem.platforms
            : ["Netflix"],
        moods: Array.isArray(rawItem.moods) ? rawItem.moods : ["짜릿한 긴장감"],
        situations: Array.isArray(rawItem.situations)
          ? rawItem.situations
          : ["주말 밤 정주행"],
        pros: Array.isArray(rawItem.pros) ? rawItem.pros : [],
        cons: Array.isArray(rawItem.cons) ? rawItem.cons : [],
        sampleReviews: Array.isArray(rawItem.sampleReviews) ? rawItem.sampleReviews : [],
        axes: rawItem.axes ?? {
          immersion: 82,
          tension: 76,
          humor: 60,
          emotion: 75,
          rewatch: 78,
          pacing: 80,
        },
      };
      const key = item.title.replace(/\s+/g, "");
      const existing = map.get(key);
      map.set(
        key,
        existing
          ? {
              ...existing,
              ...item,
              platforms:
                item.platforms.length > 0 ? item.platforms : existing.platforms,
              sampleReviews:
                item.sampleReviews.length > 0
                  ? item.sampleReviews
                  : existing.sampleReviews,
              kobisMeta: existing.kobisMeta,
              tmdbMeta: item.tmdbMeta ?? existing.tmdbMeta,
            }
          : item
      );
    }
    return Array.from(map.values());
  }, [kobisItems, liveCatalogItems, searchedItems]);

  // Active watch log switches seamlessly between personal Firestore log (signed in) and local storage (guest)
  const activeWatchedLog = useMemo(
    () => (authUser ? cloudWatchedLog ?? [] : watchedLog),
    [authUser, cloudWatchedLog, watchedLog]
  );

  // User weighted 6-axis taste profile
  const userAxes = useMemo<TasteAxes>(() => {
    const entries = activeWatchedLog
      .map((w) => {
        const item = catalog.find((c) => c.id === w.itemId);
        return item ? { rating: w.userRating, axes: item.axes } : null;
      })
      .filter((v): v is { rating: number; axes: TasteAxes } => Boolean(v));

    if (entries.length === 0) {
      return {
        immersion: 0,
        tension: 0,
        humor: 0,
        emotion: 0,
        rewatch: 0,
        pacing: 0,
      };
    }
    const totalWeight = entries.reduce((sum, e) => sum + e.rating, 0) || 1;
    const calc = (key: keyof TasteAxes) =>
      Math.round(entries.reduce((sum, e) => sum + e.axes[key] * e.rating, 0) / totalWeight);

    return {
      immersion: calc("immersion"),
      tension: calc("tension"),
      humor: calc("humor"),
      emotion: calc("emotion"),
      rewatch: calc("rewatch"),
      pacing: calc("pacing"),
    };
  }, [catalog, activeWatchedLog]);

  const watchedMap = useMemo(() => {
    const map = new Map<string, WatchedEntry>();
    for (const w of activeWatchedLog) map.set(w.itemId, w);
    return map;
  }, [activeWatchedLog]);

  const watchedDetails = useMemo(
    () =>
      activeWatchedLog
        .map((entry) => {
          const item = catalog.find((c) => c.id === entry.itemId);
          return item ? { entry, item } : null;
        })
        .filter((v): v is { entry: WatchedEntry; item: MediaItem } => Boolean(v)),
    [catalog, activeWatchedLog]
  );

  const genreStats = useMemo(() => {
    const map = new Map<string, { count: number; totalRating: number }>();
    for (const { entry, item } of watchedDetails) {
      const prev = map.get(item.genre) ?? { count: 0, totalRating: 0 };
      map.set(item.genre, { count: prev.count + 1, totalRating: prev.totalRating + entry.userRating });
    }
    const total = watchedDetails.length || 1;
    return Array.from(map.entries())
      .map(([g, st]) => ({
        genre: g,
        count: st.count,
        sharePct: Math.round((st.count / total) * 100),
        avgRating: Number((st.totalRating / st.count).toFixed(1)),
      }))
      .sort((a, b) => b.count - a.count);
  }, [watchedDetails]);

  const watchedIds = useMemo(
    () => Array.from(new Set(watchedDetails.flatMap((d) => [d.item.id, d.entry.itemId]))),
    [watchedDetails]
  );

  const filteredCatalog = useMemo(() => {
    const q = gridSearch.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (sourceFilter === "kobis" && !item.kobisMeta) return false;
        if (sourceFilter === "ott" && item.type !== "OTT 시리즈") return false;
        if (sourceFilter === "movie" && item.type !== "영화") return false;
        if (sourceFilter === "archive20y" && item.year > 2022) return false;
        if (gridPlatform !== "전체" && !item.platforms.includes(gridPlatform)) return false;
        if (gridGenre !== "전체" && item.genre !== gridGenre) return false;
        if (q) {
          const hay = `${item.title} ${item.originalTitle} ${item.genre} ${item.platforms.join(" ")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sourceFilter === "kobis") {
          return (a.kobisMeta?.rank ?? 99) - (b.kobisMeta?.rank ?? 99);
        }
        if (sortBy === "fun") return b.funScore - a.funScore;
        if (sortBy === "immersion") return b.axes.immersion - a.axes.immersion;
        return b.popularityIndex - a.popularityIndex;
      });
  }, [catalog, sourceFilter, gridPlatform, gridGenre, sortBy, gridSearch]);

  const comparedItems = useMemo(() => {
    const list = catalog.filter((c) => comparedIds.includes(c.id));
    return list.length > 0 ? list : catalog.slice(0, 6);
  }, [catalog, comparedIds]);

  const unwatchedCatalog = useMemo(
    () => catalog.filter((c) => !activeWatchedLog.some((w) => w.itemId === c.id)),
    [catalog, activeWatchedLog]
  );

  const checklistItems = useMemo(() => {
    const q = checklistQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (checklistFilter === "movie" && item.type !== "영화") return false;
      if (checklistFilter === "ott" && item.type !== "OTT 시리즈") return false;
      if (checklistFilter === "checked" && !watchedMap.has(item.id)) return false;
      if (q) {
        const hay = `${item.title} ${item.genre} ${item.platforms.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, checklistFilter, checklistQuery, watchedMap]);

  const handleToggleCompare = (itemId: string) => {
    setComparedIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const handleGoogleSignIn = async () => {
    if (authLoading) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("popup-closed-by-user")) {
        setAuthError("Google 로그인에 실패했습니다. 팝업 차단을 해제한 뒤 다시 시도해주세요.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
      setPersona(null);
    } catch {
      setAuthError("로그아웃 중 오류가 발생했습니다.");
    }
  };

  const handleSaveWatchRating = async (itemId: string, rating: number, explicitItem?: MediaItem) => {
    const today = new Date().toISOString().slice(0, 10);
    const resolvedItem = explicitItem ?? catalog.find((c) => c.id === itemId);
    setPersona(null);

    if (authUser) {
      const prevList = cloudWatchedLog ?? [];
      setCloudWatchedLog((prev) => {
        const list = prev ?? [];
        const exists = list.some((w) => w.itemId === itemId);
        if (exists) {
          return list.map((w) => (w.itemId === itemId ? { ...w, userRating: rating } : w));
        }
        return [
          {
            itemId,
            userRating: rating,
            watchedAt: today,
            title: resolvedItem?.title,
            genre: resolvedItem?.genre,
          },
          ...list,
        ];
      });
      try {
        await upsertWatchedEntry(
          authUser.uid,
          resolvedItem ?? { id: itemId, title: itemId, genre: "드라마·휴먼" },
          rating,
          today
        );
      } catch {
        setCloudWatchedLog(prevList);
        setAuthError("시청 기록 저장 중 오류가 발생했습니다. 다시 시도해주세요.");
      }
      return;
    }

    setWatchedLog((prev) => {
      const exists = prev.some((w) => w.itemId === itemId);
      if (exists) {
        return prev.map((w) => (w.itemId === itemId ? { ...w, userRating: rating } : w));
      }
      return [{ itemId, userRating: rating, watchedAt: today }, ...prev];
    });
  };

  const handleRemoveWatchRating = async (itemId: string) => {
    setPersona(null);

    if (authUser) {
      const prevList = cloudWatchedLog ?? [];
      setCloudWatchedLog((prev) => (prev ?? []).filter((w) => w.itemId !== itemId));
      try {
        await deleteWatchedEntry(authUser.uid, itemId);
      } catch {
        setCloudWatchedLog(prevList);
        setAuthError("시청 기록 삭제 중 오류가 발생했습니다.");
      }
      return;
    }

    setWatchedLog((prev) => prev.filter((w) => w.itemId !== itemId));
  };

  const handleToggleWatchedChecklist = (item: MediaItem) => {
    if (watchedMap.has(item.id)) {
      void handleRemoveWatchRating(item.id);
    } else {
      void handleSaveWatchRating(item.id, 4.5, item);
    }
  };

  const searchAndAddWatchItem = async (
    query: string,
    rating = 4.5
  ): Promise<{ ok: boolean; addedTitle?: string; error?: string }> => {
    const trimmed = query.trim();
    if (!trimmed) return { ok: false, error: "검색어를 입력해주세요." };

    const normQuery = trimmed.replace(/\s+/g, "").toLowerCase();
    const matchedCatalog = catalog.find((c) => {
      const normTitle = c.title.replace(/\s+/g, "").toLowerCase();
      return normTitle === normQuery || normTitle.includes(normQuery);
    });

    if (matchedCatalog) {
      await handleSaveWatchRating(matchedCatalog.id, rating, matchedCatalog);
      return { ok: true, addedTitle: matchedCatalog.title };
    }

    try {
      const res = await fetch("/api/reviews/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });
      const { data, isHtmlOrInvalid } = await safeParseJsonResponse<
        Partial<MediaItem> & { error?: string }
      >(res);
      if (!res.ok || isHtmlOrInvalid || !data) {
        return {
          ok: false,
          error:
            (typeof data?.error === "string" && data.error) ||
            "실시간 검색 서버 응답이 지연되고 있습니다. 잠시 후 다시 검색해 주세요.",
        };
      }

      const existing = catalog.find(
        (c) => c.title.replace(/\s+/g, "") === String(data.title || "").replace(/\s+/g, "")
      );

      const newItem: MediaItem = {
        id: existing?.id ?? `search-${Date.now()}`,
        title: data.title || trimmed,
        originalTitle: data.originalTitle || trimmed,
        type: data.type === "영화" ? "영화" : "OTT 시리즈",
        year: Number(data.year) || 2025,
        platforms: Array.isArray(data.platforms) && data.platforms.length > 0 ? data.platforms : ["Netflix"],
        genre: data.genre || "드라마·휴먼",
        runtimeLabel: data.type === "영화" ? "영화" : "시리즈",
        posterUrl: data.posterUrl || existing?.posterUrl,
        posterLicenseNote: data.posterLicenseNote || existing?.posterLicenseNote || "웹 검색 사실 데이터",
        viewershipMetric: data.viewershipMetric || "실시간 웹 리뷰 집계",
        popularityIndex: Number(data.popularityIndex) || 85,
        ratingPercent: Number(data.ratingPercent) || 15.0,
        rankDelta: 0,
        funScore: Number(data.funScore) || 85,
        axes: {
          immersion: Number(data.axes?.immersion) || 85,
          tension: Number(data.axes?.tension) || 75,
          humor: Number(data.axes?.humor) || 60,
          emotion: Number(data.axes?.emotion) || 75,
          rewatch: Number(data.axes?.rewatch) || 80,
          pacing: Number(data.axes?.pacing) || 82,
        },
        moods: Array.isArray(data.moods) ? data.moods : ["짜릿한 긴장감"],
        situations: Array.isArray(data.situations) ? data.situations : ["주말 밤 정주행"],
        criticSummary: data.criticSummary || "",
        pros: Array.isArray(data.pros) ? data.pros : [],
        cons: Array.isArray(data.cons) ? data.cons : [],
        sampleReviews: Array.isArray(data.sampleReviews) ? data.sampleReviews : [],
        groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : [],
        sourceSummary:
          typeof data.sourceSummary === "string" ? data.sourceSummary : "실시간 웹 검색 RAG 누적",
        evidenceRefs: Array.isArray(data.evidenceRefs) ? data.evidenceRefs : [],
        verifiedAt:
          typeof data.verifiedAt === "string" ? data.verifiedAt : getClientKstDate(),
        isUserSearched: true,
        kobisMeta: existing?.kobisMeta,
        tmdbMeta: data.tmdbMeta ?? existing?.tmdbMeta,
      };

      setSearchedItems((prev) => {
        const filtered = prev.filter(
          (p) => p.title.replace(/\s+/g, "") !== newItem.title.replace(/\s+/g, "")
        );
        return [newItem, ...filtered];
      });
      setComparedIds((prev) => (prev.includes(newItem.id) ? prev : [newItem.id, ...prev]));
      if (authUser) {
        upsertUserRagWork(authUser.uid, newItem).catch(() => {
          // Non-fatal background sync
        });
      }
      await handleSaveWatchRating(newItem.id, rating, newItem);
      return { ok: true, addedTitle: newItem.title };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "실시간 검색 중 오류가 발생했습니다.",
      };
    }
  };

  const buildCatalogFallbackRecommend = (
    activeMood: MoodOption,
    reasonLabel: string,
    userText: string,
    recentTitles: Set<string>,
    lastTurnTitles: Set<string>
  ): AiAgentMessage => {
    const q = userText.trim();
    const wantsThriller = /스릴러|반전|추리|미스터리|서스펜스|오컬트|공포|범인|긴장|호러|형사|심리/i.test(q);
    const wantsAction = /액션|범죄|느와르|타격|격투|서바이벌|대결|사이다|응징|히어로|시원/i.test(q);
    const wantsComedy = /코미디|유쾌|웃|가볍|힐링|퇴근|로코|부담\s*없이|유머/i.test(q);
    const wantsRomance = /로맨스|로코|연애|설레|사랑|커플|순애|달달/i.test(q);
    const wantsDrama = /여운|감동|인생|눈물|울|명작|휴먼|가족|성장|먹먹/i.test(q);
    const wantsVariety = /예능|요리|서바이벌|셰프|경쟁/i.test(q);
    const wantsMovie = /영화|극장|상영작|박스오피스/i.test(q);
    const wantsSeries = /시리즈|드라마|정주행|OTT|부작|시즌/i.test(q);
    const wantsClassic20Y = /20년|예전|명작|구작|클래식|2000년대|2010년대|추억|레전드|천만|고전|역대/i.test(q);
    const watchedTitleSet = new Set(
      watchedDetails.map((d) => d.item.title.replace(/\s+/g, "").toLowerCase())
    );
    const hasExplicitIntent =
      wantsThriller || wantsAction || wantsComedy || wantsRomance || wantsDrama || wantsVariety || wantsClassic20Y;

    const queryTokens = Array.from(
      new Set(
        q
          .replace(/[^\p{L}\p{N}\s]/gu, " ")
          .split(/\s+/)
          .map((t) => t.trim().toLowerCase())
          .filter(
            (t) =>
              t.length >= 2 &&
              !["추천", "해줘", "알려줘", "찾아줘", "작품", "보고", "싶어", "뭐가", "좋아", "있는", "없는", "어때"].includes(t)
          )
      )
    );

    const scored = [...catalog]
      .map((item) => {
        const hay = `${item.title} ${item.year} ${item.genre} ${item.moods.join(" ")} ${item.situations.join(" ")} ${item.criticSummary} ${item.pros.join(" ")}`.toLowerCase();
        // Keep base popularity gentle so intent, genre, and mood drive the ranking across the 20-year DB
        let score = item.funScore * 0.18 + item.popularityIndex * 0.1;

        if (activeMood !== "전체" && item.moods.includes(activeMood)) {
          const isPrimaryMood = item.moods[0] === activeMood;
          score += hasExplicitIntent ? (isPrimaryMood ? 26 : 12) : isPrimaryMood ? 44 : 24;
        }

        if (wantsClassic20Y) {
          if (item.year <= 2022) score += 36;
          if (/천만|아카데미|칸/.test(item.viewershipMetric)) score += 14;
        }

        if (wantsThriller) {
          if (/스릴러|오컬트|범죄/.test(item.genre)) score += 52;
          if (item.axes.tension >= 88) score += 28;
          if (item.moods.includes("두뇌 회전·추리") || /반전|추리|복선|미스터리|서스펜스|오컬트|형사|스릴러/.test(hay)) {
            score += 24;
          }
          if (/예능|로맨스/.test(item.genre) || item.axes.tension < 68) score -= 58;
        }

        if (wantsAction) {
          if (/범죄·액션|판타지·SF|서바이벌·예능/.test(item.genre)) score += 48;
          if (item.axes.pacing >= 88) score += 22;
          if (/액션|응징|사이다|서바이벌|대결|격투|타격|전투/.test(hay)) score += 24;
          if (/로맨스/.test(item.genre) && item.axes.tension < 70) score -= 45;
        }

        if (wantsComedy) {
          if (/코미디/.test(item.genre)) score += 48;
          if (item.axes.humor >= 78) score += 32;
          if (item.moods[0] === "가볍고 유쾌한" || /유쾌|코미디|웃|애드리브|티키타카|힐링/.test(hay)) score += 22;
          if (item.axes.humor < 50) score -= 45;
        }

        if (wantsRomance) {
          if (/로맨스/.test(item.genre)) score += 55;
          if (item.moods.includes("설레는 로맨스")) score += 32;
          if (/연애|설렘|순애|청춘|부부|케미/.test(hay)) score += 20;
          if (/범죄·액션|스릴러/.test(item.genre)) score -= 50;
        }

        if (wantsDrama) {
          if (/드라마·휴먼/.test(item.genre)) score += 50;
          if (item.axes.emotion >= 86) score += 30;
          if (item.moods[0] === "깊은 여운·감동" || /감동|여운|인생|성장|가족|눈물|서사|명작/.test(hay)) score += 24;
          if (item.axes.emotion < 65) score -= 42;
        }

        if (wantsVariety) {
          if (/예능/.test(item.genre)) score += 55;
          if (/요리|서바이벌|셰프|미션/.test(hay)) score += 25;
        }

        if (wantsMovie && !wantsSeries) {
          score += item.type === "영화" ? 30 : -16;
        } else if (wantsSeries && !wantsMovie) {
          score += item.type === "OTT 시리즈" ? 30 : -16;
        }

        for (const token of queryTokens) {
          if (hay.includes(token)) score += 18;
        }

        if (genre !== "전체" && item.genre.includes(genre.split("·")[0])) score += 28;
        if (situation !== "전체" && item.situations.includes(situation)) score += 20;
        if (platform !== "전체" && item.platforms.includes(platform)) score += 25;

        // Slightly down-rank already-watched titles so user discovers unseen gems across the 20-year catalog
        const normTitle = item.title.replace(/\s+/g, "").toLowerCase();
        const explicitlyNamed = q.replace(/\s+/g, "").toLowerCase().includes(normTitle);
        if (!explicitlyNamed && watchedTitleSet.has(normTitle)) {
          score -= 28;
        }

        // Penalize works already shown in recent Q&A turns unless explicitly named in the prompt
        if (!explicitlyNamed) {
          if (lastTurnTitles.has(normTitle)) score -= 95;
          else if (recentTitles.has(normTitle)) score -= 55;
        }

        return { item, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    const focusLabel = hasExplicitIntent
      ? `“${q.slice(0, 22)}${q.length > 22 ? "…" : ""}”`
      : `${activeMood}`;

    return {
      id: `cat-${Date.now()}`,
      role: "assistant",
      curationStrategy: `${focusLabel} TOP ${scored.length} 선별`,
      crossCheckSummary: `CineMetric 사실 DB ${catalog.length}편 기반 즉시 선별`,
      ragStats: { dbMatchedCount: scored.length, webSourceCount: 0 },
      text: `${focusLabel} 분위기에 딱 맞는 추천 TOP ${scored.length}을 골라봤어요!`,
      recommendations: scored.map(({ item, score }, idx) => ({
        title: item.title,
        type: item.type,
        platform: item.platforms[0] || "Netflix",
        genre: item.genre,
        year: item.year,
        viewershipMetric: item.viewershipMetric,
        funScore: item.funScore,
        matchPercent: Math.min(98, Math.max(76, Math.round(96 - idx * 1.8 + (score > 90 ? 2 : 0)))),
        matchReason: item.pros[0] || item.criticSummary,
        highlightPoint: item.pros[0] || item.criticSummary,
        moodTag: item.moods[0] || activeMood,
        situationTag: item.situations[0] || situation,
        sourceSummary:
          item.sourceSummary ||
          (item.kobisMeta
            ? `KOBIS 박스오피스 ${item.kobisMeta.rank}위`
            : `CineMetric 사실 DB (${item.year})`),
        crossCheckStatus: "DB 사실 기반",
        evidenceRefs: item.evidenceRefs ?? [],
      })),
      groundingSources: [],
      timestamp: new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
    };
  };

  const runAiRecommend = async (customPrompt?: string, overrideMood?: MoodOption) => {
    if (agentLoading) return;
    setAgentLoading(true);
    setAgentError(null);
    setSearchedReviewItem(null);

    const activeMood = overrideMood ?? mood;
    const userText =
      customPrompt?.trim() ||
      promptInput.trim() ||
      `기분(${activeMood}), 장르(${genre}), 상황(${situation}), 플랫폼(${platform})에 딱 맞는 국내 영화 또는 OTT 작품 추천해줘.`;

    const recentRecList: string[] = [];
    const recentTitlesSet = new Set<string>();
    const lastTurnTitlesSet = new Set<string>();
    const recTurns = qaTurns.filter((t) => t.role === "assistant" && t.message?.recommendations?.length);
    const lastRecTurn = recTurns[recTurns.length - 1];
    if (lastRecTurn?.message?.recommendations) {
      for (const r of lastRecTurn.message.recommendations) {
        lastTurnTitlesSet.add(r.title.replace(/\s+/g, "").toLowerCase());
      }
    }
    for (const t of recTurns.slice(-4)) {
      for (const r of t.message?.recommendations ?? []) {
        recentRecList.push(r.title);
        recentTitlesSet.add(r.title.replace(/\s+/g, "").toLowerCase());
      }
    }

    const nowLabel = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
    const userTurn: QaTurn = {
      id: `user-${Date.now()}`,
      role: "user",
      mode: "recommend",
      text: userText,
      timestamp: nowLabel,
    };
    setQaTurns((prev) => [...prev, userTurn]);
    if (!customPrompt) setPromptInput("");

    try {
      const res = await fetch("/api/agent/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mood: activeMood,
          genre,
          situation,
          platform,
          message: userText,
          alreadyRecommended: Array.from(new Set(recentRecList)),
          history: qaTurns.slice(-6).map((t) => ({ role: t.role, text: t.text })),
          userProfile: {
            axes: userAxes,
            alreadyWatched: watchedDetails.map((d) => d.item.title),
          },
          catalogSummary: catalog.slice(0, 80).map((c) => ({
            title: c.title,
            year: c.year,
            type: c.type,
            platforms: c.platforms,
            genre: c.genre,
            moods: c.moods,
            viewershipMetric: c.viewershipMetric,
            funScore: c.funScore,
            summary: c.criticSummary.slice(0, 52),
          })),
        }),
      });
      const { data, isHtmlOrInvalid } = await safeParseJsonResponse<{
        reply?: string;
        curationStrategy?: string;
        crossCheckSummary?: string;
        ragStats?: AiAgentMessage["ragStats"];
        recommendations?: AiAgentMessage["recommendations"];
        groundingSources?: AiAgentMessage["groundingSources"];
        error?: string;
      }>(res);
      if (!res.ok || isHtmlOrInvalid || !data) {
        const shouldFallbackToCatalog =
          isHtmlOrInvalid ||
          !data ||
          res.status === 429 ||
          res.status === 500 ||
          res.status === 502 ||
          res.status === 503 ||
          res.status === 504;
        if (shouldFallbackToCatalog) {
          const fallbackMsg = buildCatalogFallbackRecommend(
            activeMood,
            res.status === 429
              ? "실시간 AI 요청 한도 도달 안내"
              : "실시간 응답 지연 · 20년 DB 맞춤 추천 안내",
            userText,
            recentTitlesSet,
            lastTurnTitlesSet
          );
          setLatestMessage(fallbackMsg);
          setQaTurns((prev) => [
            ...prev,
            {
              id: fallbackMsg.id,
              role: "assistant",
              mode: "recommend",
              text: fallbackMsg.text,
              message: fallbackMsg,
              timestamp: fallbackMsg.timestamp,
            },
          ]);
          return;
        }
        throw new Error(data.error || "추천 생성에 실패했습니다.");
      }

      const assistantMsg: AiAgentMessage = {
        id: `ai-${Date.now()}`,
        role: "assistant",
        text: data.reply || "",
        curationStrategy: data.curationStrategy,
        crossCheckSummary: data.crossCheckSummary,
        ragStats: data.ragStats,
        recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
        groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : [],
        timestamp: new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
      };

      setLatestMessage(assistantMsg);
      setQaTurns((prev) => [
        ...prev,
        {
          id: assistantMsg.id,
          role: "assistant",
          mode: "recommend",
          text: assistantMsg.text,
          message: assistantMsg,
          timestamp: assistantMsg.timestamp,
        },
      ]);
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : "AI 추천 호출에 실패했습니다.");
    } finally {
      setAgentLoading(false);
    }
  };

  const runReviewSearch = async (targetTitle: string) => {
    const trimmed = targetTitle.trim();
    if (!trimmed || agentLoading) return;
    setAgentMode("review");
    setPromptInput("");
    setAgentError(null);
    setLatestMessage(null);

    const nowLabel = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
    setQaTurns((prev) => [
      ...prev,
      {
        id: `user-rev-${Date.now()}`,
        role: "user",
        mode: "review",
        text: `‘${trimmed}’ 실제 재미 지수랑 호불호 리뷰 어때?`,
        timestamp: nowLabel,
      },
    ]);

    // Check curated CineMetric catalog first so known works answer immediately without hitting Gemini rate limits
    const normalizedQuery = trimmed.replace(/\s+/g, "").toLowerCase();
    const matchedCatalogItem = catalog.find((c) => {
      const normTitle = c.title.replace(/\s+/g, "").toLowerCase();
      return normTitle === normalizedQuery || normTitle.includes(normalizedQuery);
    });

    if (matchedCatalogItem) {
      setSearchedReviewItem(matchedCatalogItem);
      setQaTurns((prev) => [
        ...prev,
        {
          id: `cat-rev-${Date.now()}`,
          role: "assistant",
          mode: "review",
          text: `${matchedCatalogItem.title}의 재미 지수는 ${matchedCatalogItem.funScore}점입니다. ${matchedCatalogItem.criticSummary}`,
          reviewItem: matchedCatalogItem,
          timestamp: new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
      setComparedIds((prev) =>
        prev.includes(matchedCatalogItem.id) ? prev : [matchedCatalogItem.id, ...prev]
      );
      return;
    }

    setAgentLoading(true);
    try {
      const res = await fetch("/api/reviews/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });
      const { data, isHtmlOrInvalid } = await safeParseJsonResponse<
        Partial<MediaItem> & { error?: string }
      >(res);
      if (!res.ok || isHtmlOrInvalid || !data) {
        throw new Error(
          (typeof data?.error === "string" && data.error) ||
            "실시간 리뷰 서버 응답이 지연되고 있습니다. 잠시 후 다시 검색해 주세요."
        );
      }

      const existing = catalog.find(
        (c) => c.title.replace(/\s+/g, "") === String(data.title || "").replace(/\s+/g, "")
      );

      const newItem: MediaItem = {
        id: existing?.id ?? `search-${Date.now()}`,
        title: data.title || trimmed,
        originalTitle: data.originalTitle || trimmed,
        type: data.type === "영화" ? "영화" : "OTT 시리즈",
        year: Number(data.year) || 2025,
        platforms: Array.isArray(data.platforms) && data.platforms.length > 0 ? data.platforms : ["Netflix"],
        genre: data.genre || "드라마·휴먼",
        runtimeLabel: data.type === "영화" ? "영화" : "시리즈",
        posterUrl: data.posterUrl || existing?.posterUrl,
        posterLicenseNote: data.posterLicenseNote || existing?.posterLicenseNote || "에디토리얼 포스터",
        viewershipMetric: data.viewershipMetric || "실시간 웹 리뷰 집계",
        popularityIndex: Number(data.popularityIndex) || 85,
        ratingPercent: Number(data.ratingPercent) || 15.0,
        rankDelta: 0,
        funScore: Number(data.funScore) || 85,
        axes: {
          immersion: Number(data.axes?.immersion) || 85,
          tension: Number(data.axes?.tension) || 75,
          humor: Number(data.axes?.humor) || 60,
          emotion: Number(data.axes?.emotion) || 75,
          rewatch: Number(data.axes?.rewatch) || 80,
          pacing: Number(data.axes?.pacing) || 82,
        },
        moods: Array.isArray(data.moods) ? data.moods : ["짜릿한 긴장감"],
        situations: Array.isArray(data.situations) ? data.situations : ["주말 밤 정주행"],
        criticSummary: data.criticSummary || "",
        pros: Array.isArray(data.pros) ? data.pros : [],
        cons: Array.isArray(data.cons) ? data.cons : [],
        sampleReviews: Array.isArray(data.sampleReviews) ? data.sampleReviews : [],
        groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : [],
        sourceSummary:
          typeof data.sourceSummary === "string" ? data.sourceSummary : "실시간 웹 검색 RAG 누적",
        evidenceRefs: Array.isArray(data.evidenceRefs) ? data.evidenceRefs : [],
        verifiedAt:
          typeof data.verifiedAt === "string" ? data.verifiedAt : getClientKstDate(),
        isUserSearched: true,
        kobisMeta: existing?.kobisMeta,
        tmdbMeta: data.tmdbMeta ?? existing?.tmdbMeta,
      };

      setSearchedReviewItem(newItem);
      setQaTurns((prev) => [
        ...prev,
        {
          id: `ai-rev-${Date.now()}`,
          role: "assistant",
          mode: "review",
          text: newItem.criticSummary,
          reviewItem: newItem,
          timestamp: new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
      setSearchedItems((prev) => {
        const filtered = prev.filter(
          (p) => p.title.replace(/\s+/g, "") !== newItem.title.replace(/\s+/g, "")
        );
        return [newItem, ...filtered];
      });
      setComparedIds((prev) => (prev.includes(newItem.id) ? prev : [newItem.id, ...prev]));
      if (authUser) {
        upsertUserRagWork(authUser.uid, newItem).catch(() => {
          // Non-fatal background sync
        });
      }
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : "리뷰 검색 중 오류가 발생했습니다.");
    } finally {
      setAgentLoading(false);
    }
  };

  const generatePersona = async () => {
    if (watchedDetails.length === 0 || personaLoading) return;
    setPersonaLoading(true);
    setPersonaError(null);
    try {
      const res = await fetch("/api/analytics/persona", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchedSummary: watchedDetails.map(({ entry, item }) => ({
            title: item.title,
            genre: item.genre,
            userRating: entry.userRating,
            funScore: item.funScore,
          })),
          axisAverages: userAxes,
          topGenres: genreStats,
          topPlatforms: [],
        }),
      });
      const { data, isHtmlOrInvalid } = await safeParseJsonResponse<Record<string, unknown>>(res);
      if (!res.ok || isHtmlOrInvalid || !data) {
        throw new Error(
          (typeof data?.error === "string" && data.error) ||
            "성향 분석 서버 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요."
        );
      }
      const report = data as unknown as PersonaReport;
      setPersona(report);
      if (authUser && report.personaTitle && report.personaSummary) {
        saveUserPersona(authUser.uid, report.personaTitle, report.personaSummary).catch(() => {
          // Non-fatal if background persona save hits transient error
        });
      }
    } catch (err) {
      setPersonaError(err instanceof Error ? err.message : "성향 분석 실패");
    } finally {
      setPersonaLoading(false);
    }
  };

  const navigateToSection = (wallIdx: number, scrollId: string) => {
    if (viewMode === "studio") {
      setActiveWallIdx(wallIdx);
    } else {
      document.getElementById(scrollId)?.scrollIntoView({ behavior: "smooth" });
    }
  };

  const safeSceneIdx = activeSceneIdx % Math.max(1, heroScenes.length);
  const activeHeroScene = heroScenes[safeSceneIdx] ?? HERO_SCENES[0];
  const activeYoutubeId = activeHeroScene.youtubeId ?? null;
  const heroEmbedSrc = activeYoutubeId
    ? `https://www.youtube-nocookie.com/embed/${activeYoutubeId}?autoplay=1&mute=1&controls=0&loop=1&playlist=${activeYoutubeId}&start=${activeHeroScene.startSec ?? 0}&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1`
    : "";

  // All 7 Interactive Sections mounted on the Seamless 360° Virtual LED Volume Studio
  const studioWalls: StudioWallDef[] = [
    {
      id: "hero",
      shortLabel: "히어로",
      title: "오늘의 기분과 여운으로 만나는 인생작",
      subtitle: "국내 영화 · OTT 지식 그래프 RAG 큐레이션",
      fullBleed: true,
      render: () => (
        <div className="relative h-full w-full overflow-hidden flex items-center bg-[#120D11]">
          {/* Base Crossfading Scene Artwork (Instant visible frame while trailer buffers) */}
          <div className="absolute inset-0">
            {heroScenes.map((scene, idx) => {
              const isActive = idx === safeSceneIdx;
              return (
                <img
                  key={`${scene.workTitle}-${idx}`}
                  src={scene.src}
                  alt={scene.title}
                  referrerPolicy="no-referrer"
                  aria-hidden={!isActive}
                  onError={(e) => {
                    const fallback = HERO_SCENES[idx % HERO_SCENES.length].src;
                    if (e.currentTarget.src !== fallback) {
                      e.currentTarget.src = fallback;
                    }
                  }}
                  className={`absolute inset-0 h-full w-full object-cover object-center transition-[opacity,transform] duration-[1600ms] ease-in-out ${
                    isActive ? "opacity-100 scale-105" : "opacity-0 scale-100"
                  }`}
                />
              );
            })}

            {/* Official Licensed Distributor YouTube Trailer Background Layer */}
            {videoBgEnabled && activeYoutubeId && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <iframe
                  key={activeYoutubeId}
                  src={heroEmbedSrc}
                  title={`${activeHeroScene.workTitle} 공식 예고편 명장면`}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => setVideoLoadedId(activeYoutubeId)}
                  className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[132%] h-[132%] border-0 transition-opacity duration-1000 ${
                    videoLoadedId === activeYoutubeId ? "opacity-100" : "opacity-0"
                  }`}
                />
              </div>
            )}

            {/* Cinematic Virtual Stage Scrim keeping Trailer Highlights Glowing */}
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(95deg, rgba(16,11,14,0.92) 0%, rgba(16,11,14,0.70) 38%, rgba(16,11,14,0.22) 68%, rgba(16,11,14,0.06) 100%)",
              }}
            />
          </div>

          {/* Edge-to-Edge Digital Screen HUD Top Strip */}
          <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-16 pt-6 text-xs">
            <div className="inline-flex items-center gap-2.5 rounded-full bg-[#1C1419]/85 border border-white/15 px-3.5 py-1.5 text-[#DFD2CC]">
              {activeHeroScene.rank && (
                <>
                  <span className="font-mono-tabular font-bold text-[#7DD3FC]">
                    TOP {activeHeroScene.rank}
                  </span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                </>
              )}
              <span className="font-mono-tabular font-bold text-[#F09472]">
                {activeHeroScene.workTitle}
              </span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span>{activeHeroScene.channelLabel}</span>
            </div>

            {activeYoutubeId && (
              <button
                type="button"
                onClick={() => setVideoBgEnabled((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1419]/85 border border-white/15 px-3.5 py-1.5 text-[11px] font-medium text-[#FAF3EE] hover:border-[#F09472]/60 hover:text-white transition-all"
              >
                {videoBgEnabled ? (
                  <>
                    <ImageIcon className="h-3.5 w-3.5 text-[#F09472]" />
                    <span>스틸컷 배경 전환</span>
                  </>
                ) : (
                  <>
                    <Film className="h-3.5 w-3.5 text-[#F09472]" />
                    <span>유튜브 명장면 재생</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Main Foreground Typography & Kinetic Floating Quote Note */}
          <div className="relative z-10 w-full px-16 py-10 grid grid-cols-12 gap-8 items-center">
            <div className="col-span-7">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#F5A88C]">
                <span>국내 영화 · OTT 지식 그래프 RAG 큐레이션</span>
                {kobisDate && (
                  <>
                    <span aria-hidden="true" className="text-white/30">·</span>
                    <span className="font-mono-tabular text-[#DFD2CC]">KOBIS {kobisDate}</span>
                  </>
                )}
              </div>

              <h3 className="mt-3 font-display text-5xl font-bold tracking-tight text-[#FAF3EE] leading-[1.18] drop-shadow-[0_6px_28px_rgba(0,0,0,0.45)]">
                오늘의 기분과 여운으로
                <br />
                만나는 나의 인생작.
              </h3>

              <p className="mt-4 max-w-md text-sm sm:text-base text-[#DFD2CC] leading-relaxed">
                KOBIS·TMDB·KMDb 지식 그래프 RAG와 실시간 박스오피스·OTT 데이터를 360° 버추얼 LED 스튜디오에서 넘기며 검증된 작품을 찾아보세요.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveWallIdx(1)}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] hover:brightness-110 px-6 py-3 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(224,100,123,0.35)] hover:-translate-y-0.5 transition-all"
                >
                  <span>AI 맞춤 추천 스크린 보기</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWallIdx(2)}
                  className="rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-5 py-2.5 text-sm font-medium text-[#BAE6FD] hover:border-[#38BDF8]/75 hover:bg-[#38BDF8]/20 hover:-translate-y-0.5 transition-all"
                >
                  지식 그래프 RAG 연결 지도
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWallIdx(3)}
                  className="rounded-full border border-white/20 bg-white/[0.08] px-5 py-2.5 text-sm font-medium text-[#FAF3EE] hover:border-[#F09472]/60 hover:bg-white/[0.14] hover:-translate-y-0.5 transition-all"
                >
                  박스오피스 · OTT 차트
                </button>
              </div>

              {/* Dynamic Scene / Trailer Switcher */}
              <div className="mt-9 flex items-center gap-3.5 text-xs text-[#C9B8B0]">
                <span className="font-mono-tabular font-bold text-[#F09472]">
                  {String(safeSceneIdx + 1).padStart(2, "0")}/{String(heroScenes.length).padStart(2, "0")}
                </span>
                <span className="font-display font-bold text-[#FAF3EE]">
                  {activeHeroScene.title}
                </span>
                <div className="flex items-center gap-1.5 ml-1">
                  {heroScenes.map((scene, idx) => (
                    <button
                      key={`${scene.workTitle}-${idx}`}
                      type="button"
                      onClick={() => setActiveSceneIdx(idx)}
                      aria-label={`${scene.workTitle} 보기`}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        idx === safeSceneIdx
                          ? "w-7 bg-[#F09472]"
                          : "w-2 bg-white/30 hover:bg-[#F09472]/70"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="col-span-5 flex justify-end">
              <div className="quote-float-wrap animate-kinetic-float w-full max-w-[310px]">
                <aside className="quote-slate-card group w-full rounded-2xl border border-white/15 bg-[#1D1519]/92 p-6 shadow-2xl hover:border-[#F09472]/65 hover:bg-[#23191F]/96 hover:shadow-[0_20px_48px_rgba(224,100,123,0.28),0_0_0_1px_rgba(240,148,114,0.35)]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
                  >
                    <div className="quote-slate-sheen" />
                  </div>
                  <div
                    aria-hidden="true"
                    className="quote-slate-clip relative z-10 mx-auto -mt-9 mb-4 h-3.5 w-14 rounded-full border border-[#F09472]/50 bg-gradient-to-r from-[#E0647B]/85 to-[#F09472]/85 shadow-[0_4px_12px_rgba(224,100,123,0.38)]"
                  />
                  <p className="relative z-10 text-xs font-semibold text-[#F5A88C]">오늘의 명장면 한마디</p>
                  <blockquote className="relative z-10 font-display mt-2.5 text-[17px] leading-relaxed text-[#FAF3EE]">
                    “{activeHeroScene.quote}”
                  </blockquote>
                <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-[#C9B8B0]">
                  <button
                    type="button"
                    onClick={() => {
                      const match = catalog.find(
                        (c) => c.title === activeHeroScene.workTitle
                      );
                      if (match) setSelectedItem(match);
                    }}
                    className="font-semibold text-[#F5A88C] hover:text-white truncate"
                  >
                    {activeHeroScene.workTitle} 상세 보기 →
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSceneIdx((prev) => (prev + 1) % Math.max(1, heroScenes.length))}
                    className="inline-flex items-center gap-1 text-[#C9B8B0] hover:text-[#FAF3EE] shrink-0"
                  >
                    <RefreshCw className="h-3 w-3 transition-transform duration-300 group-hover:rotate-45" />
                    <span>다음 작품</span>
                  </button>
                </div>
              </aside>
              </div>
            </div>
          </div>

          {/* Animated Scene Timeline Sweep Bar across Digital Screen Bottom */}
          <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-white/10">
            <div
              key={`${activeSceneIdx}-${videoBgEnabled}`}
              className="animate-progress-sweep h-full w-full bg-gradient-to-r from-[#E0647B] via-[#F09472] to-[#F5C08C]"
            />
          </div>
        </div>
      ),
    },
    {
      id: "curator",
      shortLabel: "AI 큐레이터 Q&A",
      title: "버추얼 AI 큐레이터 · 1:1 질문·답변",
      subtitle: "아바타의 동적 안내와 질문·답변으로 만나는 맞춤 추천 & 리뷰",
      fullBleed: true,
      render: () => (
        <VirtualCuratorStage
          agentMode={agentMode}
          onModeChange={setAgentMode}
          mood={mood}
          onMoodChange={setMood}
          genre={genre}
          onGenreChange={setGenre}
          situation={situation}
          onSituationChange={setSituation}
          platform={platform}
          onPlatformChange={setPlatform}
          promptInput={promptInput}
          onPromptInputChange={setPromptInput}
          loading={agentLoading}
          error={agentError}
          qaTurns={qaTurns}
          onAskRecommend={runAiRecommend}
          onAskReview={runReviewSearch}
          onResetQa={() => {
            setQaTurns([]);
            setLatestMessage(null);
            setSearchedReviewItem(null);
            setAgentError(null);
          }}
          catalog={catalog}
          comparedIds={comparedIds}
          onToggleCompare={handleToggleCompare}
          onSelectItem={setSelectedItem}
          moodSwatches={MOOD_SWATCHES}
        />
      ),
    },
    {
      id: "knowledge-graph",
      shortLabel: "지식 그래프 RAG",
      title: "지식 그래프 RAG 실시간 연결 지도",
      subtitle: "취향 의도 → KOBIS·TMDB·KMDb API 출처 원문 → 검증 작품 → OTT·성향 비교 전환",
      render: () => (
        <div className="h-full overflow-y-auto pr-1">
          <KnowledgeGraphRagMap
            theme="studio"
            catalog={catalog}
            ragStats={ragStats}
            latestMessage={latestMessage}
            searchedReviewItem={searchedReviewItem}
            comparedIds={comparedIds}
            watchedCount={watchedDetails.length}
            watchedIds={watchedIds}
            onSelectItem={setSelectedItem}
            onFilterByPlatform={(p) => {
              setGridPlatform(p);
              setActiveWallIdx(3);
            }}
            onNavigateCompare={() => setActiveWallIdx(4)}
          />
        </div>
      ),
    },
    {
      id: "ranking",
      shortLabel: "박스오피스·OTT",
      title: `국내 박스오피스 · TMDB OTT · 20년 명작 DB (${catalog.length}편)`,
      subtitle: kobisDate
        ? `KOBIS (${kobisDate}) · TMDB 한국 OTT 실시간 동기화 · 총 ${catalog.length}편`
        : `스포트라이트 레일 · 3D 커버플로우 HUD · 실시간 ${catalog.length}편`,
      render: () => (
        <FuturisticChartBoard
          theme="studio"
          items={filteredCatalog}
          sourceFilter={sourceFilter}
          onSourceFilterChange={setSourceFilter}
          gridPlatform={gridPlatform}
          onGridPlatformChange={setGridPlatform}
          gridGenre={gridGenre}
          onGridGenreChange={setGridGenre}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          gridSearch={gridSearch}
          onGridSearchChange={setGridSearch}
          watchedMap={watchedMap}
          comparedIds={comparedIds}
          onToggleCompare={handleToggleCompare}
          onSelectItem={setSelectedItem}
        />
      ),
    },
    {
      id: "fun-ranking",
      shortLabel: "재미 순위 그래프",
      title: "재미 순위 실측 스냅샷 그래프",
      subtitle:
        snapshotDays >= 2
          ? `비교함 ${comparedItems.length}편 기준 · 실측 스냅샷 ${snapshotDays}일 궤적 (클릭 시 상세 리뷰)`
          : `비교함 ${comparedItems.length}편 기준 · 실시간 실측 비교 (매일 1회 스냅샷 자동 누적)`,
      render: () => (
        <div className="h-full flex flex-col justify-between gap-4">
          <div className="flex-1 min-h-0 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
              <p className="text-xs text-[#C9B8B0]">
                {snapshotDays >= 2
                  ? "‘실측 추이 재생’을 누르거나 누적된 날짜를 탐색해 작품별 재미·화제성 변화를 확인하세요."
                  : "DB에 누적된 일별 스냅샷만 표시합니다. 날짜가 2일 이상 쌓이면 실측 추이 곡선으로 자동 전환됩니다."}
              </p>
              <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-1 border border-white/[0.1] text-xs">
                {[
                  { id: "funScore", label: "재미" },
                  { id: "popularityIndex", label: "화제성" },
                  { id: "immersion", label: "몰입도" },
                  { id: "rewatch", label: "재시청" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCompareMetric(tab.id as typeof compareMetric)}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      compareMetric === tab.id
                        ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                        : "text-[#C9B8B0] hover:text-[#FAF3EE]"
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
              onSelect={setSelectedItem}
            />
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2 text-xs shrink-0">
            <span className="text-[#A8968E]">비교 항목:</span>
            {comparedItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleToggleCompare(item.id)}
                className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] border border-white/[0.12] px-3 py-1 text-[#DFD2CC] hover:border-[#F09472]/55 hover:text-[#FAF3EE]"
              >
                <span>{item.title}</span>
                <X className="h-3 w-3 text-[#A8968E]" />
              </button>
            ))}
          </div>
        </div>
      ),
    },
    {
      id: "scatter",
      shortLabel: "화제성 vs 재미",
      title: "시청률·화제성 vs 실관람 재미 분포",
      subtitle: "대중적 화제성 대비 관람 만족도가 높은 숨은 명작 분포도",
      render: () => {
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
          .slice(0, 3);
        const crowdFavorites = catalog
          .filter((c) => c.popularityIndex >= 92 && c.funScore >= 92)
          .sort((a, b) => b.funScore - a.funScore)
          .slice(0, 3);
        return (
          <div className="h-full grid grid-cols-12 gap-5 items-stretch">
            <div className="col-span-9 rounded-2xl border border-white/[0.1] bg-white/[0.03] p-5 flex flex-col justify-between">
              <FunVsPopularityScatter
                theme="studio"
                items={catalog}
                selectedId={selectedItem?.id ?? searchedReviewItem?.id}
                onSelect={setSelectedItem}
              />
            </div>
            <div className="col-span-3 flex flex-col justify-between gap-3 border-l border-white/10 pl-5 text-xs">
              <div className="space-y-3">
                <div className="font-display text-sm font-bold text-[#FAF3EE]">
                  회귀 잔차 기반 큐레이션
                </div>
                <div className="rounded-xl bg-[#88D49E]/[0.08] border border-[#88D49E]/25 p-3 space-y-2">
                  <div>
                    <div className="font-semibold text-[#88D49E]">기대 대비 초과 만족 (+Δ)</div>
                    <p className="mt-0.5 text-[11px] text-[#DFD2CC] leading-relaxed">
                      화제성 기대 추세선(ŷ)보다 실관람 재미가 월등히 높은 알짜 수작입니다.
                    </p>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-[#88D49E]/15">
                    {overachievers.map((gem) => {
                      const delta = residualOf(gem);
                      return (
                        <button
                          key={gem.id}
                          type="button"
                          onClick={() => setSelectedItem(gem)}
                          className="w-full flex items-center justify-between text-left py-1 px-1.5 rounded-lg hover:bg-white/[0.07] transition-colors"
                        >
                          <span className="font-medium text-[#FAF3EE] truncate">{gem.title}</span>
                          <span className="font-mono-tabular text-[11px] text-[#88D49E] shrink-0">
                            +{delta.toFixed(1)}Δ
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl bg-[#E0647B]/[0.1] border border-[#E0647B]/30 p-3 space-y-2">
                  <div>
                    <div className="font-semibold text-[#F5A88C]">고화제 · 고만족 흥행 명작</div>
                    <p className="mt-0.5 text-[11px] text-[#DFD2CC] leading-relaxed">
                      대중 화제성과 실관람 재미가 종합 95점 등고선에 안착한 작품입니다.
                    </p>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-[#E0647B]/20">
                    {crowdFavorites.map((fav) => (
                      <button
                        key={fav.id}
                        type="button"
                        onClick={() => setSelectedItem(fav)}
                        className="w-full flex items-center justify-between text-left py-1 px-1.5 rounded-lg hover:bg-white/[0.07] transition-colors"
                      >
                        <span className="font-medium text-[#FAF3EE] truncate">{fav.title}</span>
                        <span className="font-mono-tabular text-[11px] text-[#F5A88C] shrink-0">
                          재미 {fav.funScore}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveWallIdx(3)}
                className="w-full rounded-full border border-white/15 bg-white/[0.06] py-2.5 text-center font-medium text-[#DFD2CC] hover:border-[#F09472]/50 hover:text-[#FAF3EE] transition-colors"
              >
                전체 차트에서 작품 찾기 →
              </button>
            </div>
          </div>
        );
      },
    },
    {
      id: "taste-journal",
      shortLabel: "시청 기록장·성향",
      title: "나의 시청 기록장 · 장르 분포 & 성향 레이더",
      subtitle: authUser
        ? `${authUser.displayName || "내"} 계정 동기화 · 실제 시청 ${watchedDetails.length}편 기반 AI 진단`
        : `기록된 시청 작품 ${watchedDetails.length}편 · Google 로그인 시 내 계정에 저장`,
      render: () => {
        const avgUserRating =
          watchedDetails.length > 0
            ? (
                watchedDetails.reduce((acc, w) => acc + w.entry.userRating, 0) /
                watchedDetails.length
              ).toFixed(2)
            : "0.0";
        const topGenre = genreStats[0];
        return (
          <div className="h-full grid grid-cols-12 gap-6 items-stretch">
            {/* Left 7: Google Auth + Interactive Checklist + Watch Journal */}
            <div className="col-span-7 flex flex-col justify-between gap-3.5 border-r border-white/10 pr-6 min-h-0">
              <div className="flex flex-col gap-3 min-h-0 flex-1">
                {/* Google Login & Cloud Sync Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 shrink-0">
                  {authUser ? (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        {authUser.photoURL ? (
                          <img
                            src={authUser.photoURL}
                            alt={authUser.displayName || "프로필"}
                            referrerPolicy="no-referrer"
                            className="h-7 w-7 rounded-full border border-[#F09472]/50 object-cover shrink-0"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-gradient-to-br from-[#E0647B] to-[#F09472] flex items-center justify-center text-xs font-bold text-white shrink-0">
                            {(authUser.displayName || "나")[0]}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FAF3EE] truncate">
                            <span>{authUser.displayName || "Google 회원"}</span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#88D49E]/15 border border-[#88D49E]/35 px-2 py-0.5 text-[10px] font-medium text-[#88D49E]">
                              <Cloud className="h-2.5 w-2.5" />
                              {cloudSyncing ? "동기화 중" : "클라우드 연결됨"}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#B8A59E] truncate">
                            내가 실제로 본 작품을 체크하면 실시간 저장 후 AI가 성향을 진단합니다
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleGoogleSignOut}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] text-[#DFD2CC] hover:text-white shrink-0"
                      >
                        <LogOut className="h-3 w-3" />
                        로그아웃
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-7 w-7 rounded-full bg-white/[0.08] border border-white/15 flex items-center justify-center text-[#F09472] shrink-0">
                          <Cloud className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#FAF3EE]">
                            Google 로그인으로 내 실제 시청 내역 연결
                          </div>
                          <div className="text-[11px] text-[#B8A59E] truncate">
                            Google 로그인 시 내가 본 영화·OTT 체크리스트와 별점이 계정에 저장됩니다.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!authReady || authLoading}
                        onClick={handleGoogleSignIn}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#1D1419] hover:bg-[#FAF3EE] px-3.5 py-1.5 text-xs font-bold shadow-sm transition-colors disabled:opacity-60 shrink-0"
                      >
                        {authLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <LogIn className="h-3.5 w-3.5 text-[#E0647B]" />
                        )}
                        Google로 로그인
                      </button>
                    </>
                  )}
                </div>

                {authError && (
                  <div className="rounded-xl border border-[#E0647B]/40 bg-[#E0647B]/15 px-3 py-2 text-[11px] text-[#FCD8DF] shrink-0">
                    {authError}
                  </div>
                )}

                {/* Journal Sub-navigation: Interactive Checklist vs Summary Cards */}
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1 rounded-full bg-white/[0.06] border border-white/10 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setJournalTab("checklist")}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                        journalTab === "checklist"
                          ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                          : "text-[#C9B8B0] hover:text-[#FAF3EE]"
                      }`}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      내가 본 작품 체크 ({watchedDetails.length}/{catalog.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setJournalTab("summary")}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                        journalTab === "summary"
                          ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                          : "text-[#C9B8B0] hover:text-[#FAF3EE]"
                      }`}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      기록 & 장르 분포 ({watchedDetails.length})
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <AddWatchPopover
                      theme="studio"
                      items={unwatchedCatalog}
                      onSelectItem={(item, r) => handleSaveWatchRating(item.id, r, item)}
                      onWebSearchAdd={searchAndAddWatchItem}
                    />
                    {!authUser && watchedDetails.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setWatchedLog([])}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-[#DFD2CC] hover:text-[#FAF3EE]"
                      >
                        <Trash2 className="h-3 w-3" />
                        전체 비우기
                      </button>
                    )}
                  </div>
                </div>

                {journalTab === "checklist" ? (
                  <div className="flex flex-col gap-2.5 flex-1 min-h-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="h-3.5 w-3.5 text-[#9A8880] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={checklistQuery}
                          onChange={(e) => setChecklistQuery(e.target.value)}
                          placeholder="본 작품 제목·장르 검색해서 체크하기..."
                          className="w-full rounded-full border border-white/12 bg-white/[0.05] pl-8 pr-3 py-1.5 text-xs text-[#FAF3EE] placeholder:text-[#9A8880] focus:outline-none focus:border-[#F09472]/55"
                        />
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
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
                              setChecklistFilter(f.id as "all" | "movie" | "ott" | "checked")
                            }
                            className={`rounded-full px-2.5 py-1 border transition-colors ${
                              checklistFilter === f.id
                                ? "border-[#F09472]/60 bg-[#F09472]/15 text-[#F5A88C] font-semibold"
                                : "border-white/10 text-[#B8A59E] hover:text-white"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 overflow-y-auto pr-1 max-h-[340px]">
                      {checklistItems.map((item) => {
                        const entry = watchedMap.get(item.id);
                        const isChecked = Boolean(entry);
                        return (
                          <div
                            key={item.id}
                            className={`flex items-center gap-2.5 rounded-xl border p-2.5 transition-all ${
                              isChecked
                                ? "border-[#F09472]/55 bg-[#E0647B]/[0.1]"
                                : "border-white/[0.08] bg-white/[0.03] hover:border-white/20"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleWatchedChecklist(item)}
                              aria-label={`${item.title} 시청 체크`}
                              className="shrink-0 p-0.5 text-[#F09472] hover:scale-110 transition-transform"
                            >
                              {isChecked ? (
                                <CheckSquare className="h-5 w-5 text-[#F09472]" />
                              ) : (
                                <Square className="h-5 w-5 text-white/30 hover:text-white/60" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setSelectedItem(item)}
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
                                onClick={() => handleToggleWatchedChecklist(item)}
                                className="font-display text-xs font-bold text-[#FAF3EE] hover:text-[#F5A88C] truncate block text-left w-full"
                              >
                                {item.title}
                              </button>
                              <div className="text-[10px] text-[#B8A59E] truncate">
                                {item.platforms[0]} · {item.genre}
                              </div>
                              {isChecked && entry ? (
                                <div className="flex items-center gap-0.5 pt-1">
                                  {[1, 2, 3, 4, 5].map((s) => (
                                    <button
                                      key={s}
                                      type="button"
                                      onClick={() => handleSaveWatchRating(item.id, s, item)}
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
                                  <span className="ml-1 font-mono-tabular text-[10px] font-semibold text-[#F5C068]">
                                    {entry.userRating.toFixed(1)}
                                  </span>
                                </div>
                              ) : (
                                <div className="text-[10px] text-[#8E7D76] pt-1">
                                  체크해서 내 별점 기록
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {checklistQuery.trim().length > 0 && (
                        <button
                          type="button"
                          disabled={checklistWebSearchBusy}
                          onClick={async () => {
                            setChecklistWebSearchBusy(true);
                            await searchAndAddWatchItem(checklistQuery, 4.5);
                            setChecklistWebSearchBusy(false);
                          }}
                          className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-3 py-2.5 text-xs font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/20 disabled:opacity-50"
                        >
                          {checklistWebSearchBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Search className="h-3.5 w-3.5" />
                          )}
                          <span>‘{checklistQuery.trim()}’ 실시간 웹 검색해서 체크 추가</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto pr-1 max-h-[390px]">
                    {watchedDetails.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.03] p-6 text-center space-y-3">
                        <p className="text-sm font-display font-bold text-[#FAF3EE]">
                          아직 체크한 시청 기록이 없습니다
                        </p>
                        <p className="text-xs text-[#B8A59E]">
                          ‘내가 본 작품 체크’ 탭 또는 상단 ‘시청 작품 검색 추가’에서 실제로 감상한 작품을 추가하면 나만의 레이더와 AI 진단이 완성됩니다.
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setJournalTab("checklist")}
                            className="rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] px-4 py-1.5 text-xs font-semibold text-white"
                          >
                            내가 본 작품 체크하러 가기
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          {genreStats.map((g) => (
                            <div
                              key={g.genre}
                              className="rounded-xl bg-white/[0.05] border border-white/[0.1] p-3"
                            >
                              <div className="flex items-center justify-between text-xs mb-1.5">
                                <span className="font-semibold text-[#FAF3EE]">{g.genre}</span>
                                <span className="font-mono-tabular text-[#C9B8B0]">
                                  {g.sharePct}% · ★ {g.avgRating.toFixed(1)}
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-white/[0.1] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472]"
                                  style={{ width: `${g.sharePct}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          {watchedDetails.map(({ entry, item }) => (
                            <div
                              key={item.id}
                              className="flex items-center gap-3 rounded-xl border border-white/[0.1] bg-white/[0.05] p-3 hover:border-[#F09472]/50 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedItem(item)}
                                className="w-12 shrink-0"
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
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedItem(item)}
                                    className="font-display text-sm font-bold text-[#FAF3EE] hover:text-[#F5A88C] truncate text-left"
                                  >
                                    {item.title}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveWatchRating(item.id)}
                                    aria-label={`${item.title} 삭제`}
                                    className="text-[#8E7D76] hover:text-[#F5A88C]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                <div className="text-[11px] text-[#B8A59E] truncate">
                                  {item.platforms[0]} · {item.genre}
                                </div>
                                <div className="flex items-center gap-0.5 pt-0.5">
                                  {[1, 2, 3, 4, 5].map((s) => (
                                    <button
                                      key={s}
                                      type="button"
                                      onClick={() => handleSaveWatchRating(item.id, s, item)}
                                      aria-label={`${s}점`}
                                    >
                                      <Star
                                        className={`h-3.5 w-3.5 ${
                                          entry.userRating >= s
                                            ? "fill-[#F5C068] text-[#F5C068]"
                                            : "text-white/20"
                                        }`}
                                      />
                                    </button>
                                  ))}
                                  <span className="ml-1.5 font-mono-tabular text-xs font-semibold text-[#F5C068]">
                                    {entry.userRating.toFixed(1)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Journal Summary KPI Strip */}
              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/10 shrink-0">
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2">
                  <div className="text-[11px] text-[#B8A59E]">시청 기록 작품</div>
                  <div className="mt-0.5 font-mono-tabular text-lg font-bold text-[#FAF3EE]">
                    {watchedDetails.length}편
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2">
                  <div className="text-[11px] text-[#B8A59E]">평균 부여 별점</div>
                  <div className="mt-0.5 font-mono-tabular text-lg font-bold text-[#F5C068]">
                    ★ {avgUserRating}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2">
                  <div className="text-[11px] text-[#B8A59E]">최애 선호 장르</div>
                  <div className="mt-0.5 font-display text-base font-bold text-[#F5A88C] truncate">
                    {topGenre ? `${topGenre.genre} (${topGenre.sharePct}%)` : "-"}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 5: Taste Radar, AI Persona Diagnosis & Google Drive KMDb RAG Sync */}
            <div className="col-span-5 flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.1] bg-white/[0.03] p-5 overflow-y-auto min-h-0">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display text-base font-bold text-[#FAF3EE]">
                  {authUser ? `${authUser.displayName || "내"} 시청 성향 레이더` : "내 시청 성향 레이더"}
                </div>
                <button
                  type="button"
                  disabled={watchedDetails.length === 0 || personaLoading}
                  onClick={generatePersona}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E0647B]/45 bg-[#E0647B]/15 px-3.5 py-1.5 text-xs font-semibold text-[#FCD8DF] hover:bg-[#E0647B]/25 disabled:opacity-50"
                >
                  {personaLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F09472]" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-[#F09472]" />
                  )}
                  AI 성향 진단
                </button>
              </div>

              <div className="flex-1 flex items-center justify-center">
                <TasteRadarChart
                  theme="studio"
                  userAxes={userAxes}
                  baselineAxes={NATIONAL_AVG_AXES}
                />
              </div>

              <div className="border-t border-white/10 pt-3 text-xs">
                {personaError ? (
                  <div className="flex items-center justify-between text-[#F5A88C]">
                    <span>{personaError}</span>
                    <button type="button" onClick={generatePersona} className="underline font-semibold">
                      다시 시도
                    </button>
                  </div>
                ) : persona ? (
                  <div className="rounded-xl border border-white/[0.1] bg-white/[0.05] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-display text-sm font-bold text-[#F5A88C]">
                        {persona.personaTitle}
                      </div>
                      {authUser && (
                        <span className="text-[10px] text-[#88D49E] shrink-0">계정 저장됨</span>
                      )}
                    </div>
                    <p className="text-[#DFD2CC] leading-relaxed">{persona.personaSummary}</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#FAF3EE]">
                        {watchedDetails.length === 0
                          ? "실제로 본 작품을 먼저 체크해주세요"
                          : `몰입도 ${userAxes.immersion} · 긴장감 ${userAxes.tension} 중심 취향`}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#C9B8B0]">
                        {watchedDetails.length === 0
                          ? "왼쪽 체크리스트에서 1편 이상 체크하면 내 취향 레이더와 AI 진단을 실행할 수 있습니다."
                          : "위 ‘AI 성향 진단’을 누르면 실제 시청 내역 기반 시네마 페르소나를 분석해 드립니다."}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={watchedDetails.length === 0 || personaLoading}
                      onClick={generatePersona}
                      className="shrink-0 rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
                    >
                      진단 실행
                    </button>
                  </div>
                )}
              </div>

              <KmdbDriveSyncCard theme="studio" onSelectItem={setSelectedItem} />
            </div>
          </div>
        );
      },
    },
  ];

  const isStudioMode = viewMode === "studio";

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-300 ${
        viewMode === "scroll" ? "bg-[#FBF7F2] text-[#2E2320]" : "bg-[#110C0F] text-[#FAF3EE]"
      }`}
    >
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{" "}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{" "}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            aria-label="배너 닫기"
            className="text-amber-800 hover:text-amber-950 font-semibold shrink-0"
          >
            닫기
          </button>
        </div>
      )}
      {viewMode === "mobile" ? (
        <ErrorBoundary
          theme="studio"
          fallbackTitle="모바일 뷰를 표시하는 중 문제가 발생했습니다."
        >
          <MobileShell
          authUser={
            authUser
              ? {
                  uid: authUser.uid,
                  displayName: authUser.displayName,
                  photoURL: authUser.photoURL,
                }
              : null
          }
          authReady={authReady}
          authLoading={authLoading}
          authError={authError}
          cloudSyncing={cloudSyncing}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          kobisDate={kobisDate}
          kobisSyncedAt={kobisSyncedAt}
          kobisLoading={kobisLoading}
          onSyncKobis={() => void fetchKobisDaily(true)}
          heroScenes={heroScenes}
          activeSceneIdx={safeSceneIdx}
          onNextHeroScene={() => setActiveSceneIdx((prev) => (prev + 1) % Math.max(1, heroScenes.length))}
          catalog={catalog}
          ragStats={ragStats}
          unwatchedCatalog={unwatchedCatalog}
          filteredCatalog={filteredCatalog}
          sourceFilter={sourceFilter}
          onSourceFilterChange={setSourceFilter}
          gridPlatform={gridPlatform}
          onGridPlatformChange={setGridPlatform}
          gridGenre={gridGenre}
          onGridGenreChange={setGridGenre}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          gridSearch={gridSearch}
          onGridSearchChange={setGridSearch}
          agentMode={agentMode}
          onModeChange={setAgentMode}
          mood={mood}
          onMoodChange={setMood}
          genre={genre}
          onGenreChange={setGenre}
          situation={situation}
          onSituationChange={setSituation}
          platform={platform}
          onPlatformChange={setPlatform}
          promptInput={promptInput}
          onPromptInputChange={setPromptInput}
          agentLoading={agentLoading}
          agentError={agentError}
          qaTurns={qaTurns}
          onAskRecommend={runAiRecommend}
          onAskReview={runReviewSearch}
          onResetQa={() => {
            setQaTurns([]);
            setLatestMessage(null);
            setSearchedReviewItem(null);
            setAgentError(null);
          }}
          moodSwatches={MOOD_SWATCHES}
          comparedIds={comparedIds}
          comparedItems={comparedItems}
          compareMetric={compareMetric}
          onCompareMetricChange={setCompareMetric}
          onToggleCompare={handleToggleCompare}
          dailySnapshots={dailySnapshots}
          snapshotDays={snapshotDays}
          selectedItem={selectedItem}
          searchedReviewItem={searchedReviewItem}
          onSelectItem={setSelectedItem}
          watchedMap={watchedMap}
          watchedDetails={watchedDetails}
          genreStats={genreStats}
          userAxes={userAxes}
          baselineAxes={NATIONAL_AVG_AXES}
          checklistItems={checklistItems}
          checklistQuery={checklistQuery}
          onChecklistQueryChange={setChecklistQuery}
          checklistFilter={checklistFilter}
          onChecklistFilterChange={setChecklistFilter}
          onToggleWatchedChecklist={handleToggleWatchedChecklist}
          onSaveWatchRating={handleSaveWatchRating}
          onRemoveWatchRating={handleRemoveWatchRating}
          onClearLocalWatchLog={() => setWatchedLog([])}
          onSearchAndAddWatch={searchAndAddWatchItem}
          persona={persona}
          personaLoading={personaLoading}
          personaError={personaError}
          onGeneratePersona={generatePersona}
          onSwitchToDesktop={(mode) => {
            manualViewOverrideRef.current = true;
            setViewMode(mode);
          }}
        />
        </ErrorBoundary>
      ) : (
        <>
          {/* Unified Studio Header vs Warm Editorial Scroll Header */}
          <header
            className={`sticky top-0 z-40 border-b transition-colors duration-300 ${
              isStudioMode
                ? "border-white/10 bg-[#140E12]/95 text-[#FAF3EE]"
                : "border-[#E8DCD4] bg-[#FBF7F2]/92 backdrop-blur-md text-[#2E2320]"
            }`}
          >
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:gap-6 px-4 sm:px-8 py-1.5">
              <button
                type="button"
                onClick={() => navigateToSection(0, "top")}
                className={`font-display text-xl font-bold tracking-tight whitespace-nowrap shrink-0 ${
                  isStudioMode ? "text-[#FAF3EE]" : "text-[#2E2320]"
                }`}
              >
                CineMetric
              </button>

              <nav
                className={`hidden lg:flex items-center gap-3.5 text-sm font-medium ${
                  isStudioMode ? "text-[#C9B8B0]" : "text-[#5C4C47]"
                }`}
              >
                {[
                  { idx: 1, id: "curator", label: "AI 추천·리뷰" },
                  { idx: 2, id: "knowledge-graph", label: "지식 그래프 RAG" },
                  { idx: 3, id: "ranking", label: "박스오피스·OTT" },
                  { idx: 4, id: "compare", label: "재미 순위" },
                  { idx: 5, id: "compare", label: "화제성 vs 재미" },
                  { idx: 6, id: "taste", label: "시청 기록장" },
                ].map((nav) => {
                  const isActive = isStudioMode && activeWallIdx === nav.idx;
                  return (
                    <button
                      key={nav.label}
                      type="button"
                      onClick={() => navigateToSection(nav.idx, nav.id)}
                      className={`rounded-full px-3 py-1 transition-all duration-200 whitespace-nowrap shrink-0 hover:-translate-y-0.5 ${
                        isStudioMode
                          ? isActive
                            ? "bg-white/[0.12] text-[#F5A88C] font-semibold border border-white/20"
                            : "hover:text-[#FAF3EE] hover:bg-white/[0.06]"
                          : isActive
                          ? "bg-[#FDF3F5] text-[#8F2F45] font-semibold border border-[#E5B8C2]"
                          : "hover:text-[#8F2F45] hover:bg-[#F5ECE6]/70"
                      }`}
                    >
                      {nav.label}
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                <div
                  className={`flex items-center gap-0.5 rounded-full p-0.5 text-[11px] ${
                    isStudioMode
                      ? "bg-white/[0.06] border border-white/10"
                      : "bg-[#EFE5DE]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      manualViewOverrideRef.current = true;
                      setViewMode("studio");
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors whitespace-nowrap ${
                      isStudioMode
                        ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                        : "text-[#5C4C47] hover:text-[#2E2320]"
                    }`}
                  >
                    <Compass className="h-3 w-3" />
                    360° VR 스튜디오
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      manualViewOverrideRef.current = true;
                      setViewMode("scroll");
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors whitespace-nowrap ${
                      viewMode === "scroll"
                        ? "bg-[#FFFDF9] text-[#2E2320] font-semibold shadow-2xs"
                        : "text-[#C9B8B0] hover:text-[#FAF3EE]"
                    }`}
                  >
                    <LayoutList className="h-3 w-3" />
                    스크롤
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      manualViewOverrideRef.current = true;
                      setViewMode("mobile");
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors whitespace-nowrap ${
                      isStudioMode
                        ? "text-[#C9B8B0] hover:text-[#FAF3EE]"
                        : "text-[#5C4C47] hover:text-[#2E2320]"
                    }`}
                  >
                    <Smartphone className="h-3 w-3" />
                    모바일
                  </button>
                </div>

                {authUser ? (
                  <button
                    type="button"
                    onClick={() => navigateToSection(5, "taste")}
                    title="Google 계정 연결됨 · 내 시청 기록장으로 이동"
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isStudioMode
                        ? "border border-[#88D49E]/35 bg-[#88D49E]/10 text-[#D8F5E0] hover:bg-[#88D49E]/20"
                        : "border border-[#C9DEC9] bg-[#F2F8F3] text-[#2F5736] hover:bg-[#E7F2E9]"
                    }`}
                  >
                    {authUser.photoURL ? (
                      <img
                        src={authUser.photoURL}
                        alt={authUser.displayName || "프로필"}
                        referrerPolicy="no-referrer"
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    ) : (
                      <Cloud className="h-3.5 w-3.5" />
                    )}
                    <span className="max-w-[78px] truncate">
                      {authUser.displayName || "내 기록"}
                    </span>
                    <span className="font-mono-tabular opacity-80">
                      {watchedDetails.length}편
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!authReady || authLoading}
                    onClick={handleGoogleSignIn}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                      isStudioMode
                        ? "border border-white/20 bg-white/[0.1] text-[#FAF3EE] hover:bg-white/[0.16]"
                        : "border border-[#DDD0C8] bg-[#FFFDF9] text-[#2E2320] hover:bg-[#F5ECE6]"
                    }`}
                  >
                    {authLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LogIn className="h-3.5 w-3.5 text-[#E0647B]" />
                    )}
                    Google 로그인
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void fetchKobisDaily(true)}
                  disabled={kobisLoading}
                  title={
                    kobisDate
                      ? `KOBIS 전일 확정 집계 (${kobisDate})${
                          kobisSyncedAt
                            ? ` · 최근 갱신 ${new Date(kobisSyncedAt).toLocaleTimeString("ko-KR", {
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: false,
                                timeZone: "Asia/Seoul",
                              })} KST`
                            : ""
                        } · 클릭 시 즉시 재동기화`
                      : "매일 자동 동기화 · 클릭 시 즉시 재동기화"
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                    isStudioMode
                      ? "border border-white/15 bg-white/[0.08] text-[#FAF3EE] hover:border-[#F09472]/55 hover:bg-white/[0.14]"
                      : "bg-[#2E2320] text-white hover:bg-[#463733]"
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${kobisLoading ? "animate-spin" : ""}`} />
                  {kobisDate ? "매일 자동 동기화" : "KOBIS 동기화"}
                </button>
              </div>
            </div>
          </header>

          {viewMode === "studio" ? (
            <main id="top" className="flex-1">
              <PanoramaStudio3D
                walls={studioWalls}
                activeIndex={activeWallIdx}
                onActiveIndexChange={setActiveWallIdx}
              />
            </main>
          ) : (
        <main id="top" className="flex-1">
          {/* PURE CINEMATIC HERO: Full-Bleed Vivid Crossfading Movie Scenes + Editorial Headline + Tilted Quote Note */}
          <section className="relative overflow-hidden border-b border-[#E8DCD4]">
            <div className="relative min-h-[540px] lg:min-h-[600px] flex items-center bg-[#181115]">
            {/* Crossfading Scene Fallback + Official YouTube Trailer Background */}
            <div className="absolute inset-0">
              {heroScenes.map((scene, idx) => {
                const isActive = idx === safeSceneIdx;
                return (
                  <img
                    key={`${scene.workTitle}-${idx}`}
                    src={scene.src}
                    alt={scene.title}
                    referrerPolicy="no-referrer"
                    aria-hidden={!isActive}
                    onError={(e) => {
                      const fallback = HERO_SCENES[idx % HERO_SCENES.length].src;
                      if (e.currentTarget.src !== fallback) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                    className={`absolute inset-0 h-full w-full object-cover object-center transition-[opacity,transform] duration-[1600ms] ease-in-out will-change-[opacity,transform] ${
                      isActive ? "opacity-100 scale-105" : "opacity-0 scale-100"
                    }`}
                  />
                );
              })}

              {videoBgEnabled && activeYoutubeId && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  <iframe
                    key={activeYoutubeId}
                    src={heroEmbedSrc}
                    title={`${activeHeroScene.workTitle} 공식 예고편 명장면`}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    onLoad={() => setVideoLoadedId(activeYoutubeId)}
                    className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[132%] h-[132%] border-0 transition-opacity duration-1000 ${
                      videoLoadedId === activeYoutubeId ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </div>
              )}

              {/* Soft Left Editorial Scrim keeping Right Movie Video Vivid */}
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(96deg, rgba(251,247,242,0.95) 0%, rgba(251,247,242,0.82) 38%, rgba(251,247,242,0.28) 68%, rgba(251,247,242,0.06) 100%)",
                }}
              />
              {/* Subtle Bottom Fade-out into Cream Canvas */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#FBF7F2]"
              />
            </div>

            <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-8 py-14 lg:py-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                {/* Left: Clean Poetic Typography & Primary CTAs */}
                <div className="lg:col-span-7">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#A13D54]">
                    <span>국내 영화 · OTT 지식 그래프 RAG 큐레이션</span>
                    {kobisDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">KOBIS {kobisDate}</span>
                      </>
                    )}
                  </div>

                  <h1 className="mt-3 font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2E2320] leading-[1.22]">
                    오늘의 기분과 여운으로
                    <br />
                    만나는 나의 인생작.
                  </h1>

                  <p className="mt-4 max-w-md text-sm sm:text-base text-[#463733] leading-relaxed">
                    KOBIS·TMDB·KMDb 지식 그래프 RAG와 실시간 박스오피스·OTT 시청률, 웹 검증 리뷰를 연결해 지금 마음에 가장 잘 닿는 작품을 찾아드립니다.
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-5">
                    <button
                      type="button"
                      onClick={() => {
                        document.getElementById("curator")?.scrollIntoView({ behavior: "smooth" });
                        window.setTimeout(() => promptRef.current?.focus(), 350);
                      }}
                      className="inline-flex items-center gap-2 rounded-full bg-[#A13D54] hover:bg-[#8F2F45] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>AI 맞춤 추천 받기</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <a
                      href="#knowledge-graph"
                      className="text-sm font-semibold text-[#0284C7] underline decoration-[#7DD3FC] underline-offset-4 hover:text-[#0369A1] transition-colors whitespace-nowrap shrink-0"
                    >
                      지식 그래프 RAG 연결 지도
                    </a>

                    <a
                      href="#ranking"
                      className="text-sm font-medium text-[#463733] underline decoration-[#C9B3A9] underline-offset-4 hover:text-[#2E2320] transition-colors whitespace-nowrap shrink-0"
                    >
                      박스오피스 · OTT 차트 보기
                    </a>
                  </div>

                  {/* Subtle Scene Crossfade Switcher */}
                  <div className="mt-10 flex flex-wrap items-center gap-4 text-xs text-[#5C4C47]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-[#8F2F45]">
                        {String(safeSceneIdx + 1).padStart(2, "0")}/{String(heroScenes.length).padStart(2, "0")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-display font-bold text-[#2E2320]">
                        {activeHeroScene.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5" role="tablist" aria-label="배경 명장면 전환">
                      {heroScenes.map((scene, idx) => (
                        <button
                          key={`${scene.workTitle}-${idx}`}
                          type="button"
                          onClick={() => setActiveSceneIdx(idx)}
                          aria-label={`${scene.title} 장면 보기`}
                          className={`h-1.5 rounded-full transition-all duration-300 ${
                            idx === safeSceneIdx
                              ? "w-6 bg-[#A13D54]"
                              : "w-2 bg-[#C9B3A9]/80 hover:bg-[#A13D54]/60"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right: Single Tilted Washi-Tape Cinema Quote Note */}
                <div className="lg:col-span-5 flex lg:justify-end">
                  <aside
                    aria-label="오늘의 작품 한마디"
                    className="quote-slate-card group w-full max-w-[300px] rounded-2xl border border-[#E8DCD4] bg-[#FFFDF9]/95 p-6 shadow-md backdrop-blur-sm hover:border-[#D98A9A] hover:shadow-[0_18px_36px_rgba(161,61,84,0.16)]"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
                    >
                      <div className="quote-slate-sheen quote-slate-sheen-light" />
                    </div>
                    <div
                      aria-hidden="true"
                      className="quote-slate-clip relative z-10 mx-auto -mt-9 mb-4 h-4 w-12 rounded-sm border border-[#E5B8C2] bg-[#F5D6DD] shadow-xs"
                    />
                    <p className="relative z-10 text-xs font-semibold text-[#A13D54]">
                      {activeHeroScene.rank
                        ? `박스오피스 ${activeHeroScene.rank}위 · 오늘의 한마디`
                        : "오늘의 명장면 한마디"}
                    </p>
                    <blockquote className="relative z-10 font-display mt-3 text-[17px] leading-relaxed text-[#2E2320]">
                      “{activeHeroScene.quote}”
                    </blockquote>
                    <div className="mt-5 flex items-center justify-between border-t border-[#EFE5DE] pt-3 text-xs text-[#73625C]">
                      <button
                        type="button"
                        onClick={() => {
                          const match = catalog.find((c) => c.title === activeHeroScene.workTitle);
                          if (match) setSelectedItem(match);
                        }}
                        className="font-medium text-[#5C4C47] hover:text-[#8F2F45] transition-colors truncate"
                      >
                        {activeHeroScene.workTitle}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSceneIdx((prev) => (prev + 1) % Math.max(1, heroScenes.length))}
                        className="inline-flex items-center gap-1 text-[#5C4C47] hover:text-[#2E2320] transition-colors shrink-0"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>다른 장면</span>
                      </button>
                    </div>
                  </aside>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Main Workspace Canvas Below Hero */}
        <div className="mx-auto max-w-7xl px-4 sm:px-8 py-12 space-y-12">
          {/* SECTION 1: 12-Col Functional Workbench — AI Curator & Review Search (Left 7) + Taste Radar (Right 5) */}
          <section id="curator" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start scroll-mt-20">
            {/* Left: AI Curator & Review Search Card */}
            <div className="lg:col-span-7 rounded-2xl border border-[#E8DCD4] bg-[#FFFDF9] p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE5DE] pb-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#2E2320]">
                    AI 맞춤 추천 · 작품 리뷰 검색
                  </h2>
                  <p className="text-xs text-[#73625C] mt-1">
                    지금 기분과 상황을 고르거나 작품 제목을 검색해 재미 지수와 실관람 리뷰를 확인하세요.
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-full bg-[#EFE5DE] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setAgentMode("recommend")}
                    className={`rounded-full px-3.5 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                      agentMode === "recommend"
                        ? "bg-[#FFFDF9] text-[#8F2F45] font-semibold shadow-2xs"
                        : "text-[#5C4C47] hover:text-[#2E2320]"
                    }`}
                  >
                    AI 맞춤 추천
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgentMode("review")}
                    className={`rounded-full px-3.5 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                      agentMode === "review"
                        ? "bg-[#FFFDF9] text-[#8F2F45] font-semibold shadow-2xs"
                        : "text-[#5C4C47] hover:text-[#2E2320]"
                    }`}
                  >
                    작품 리뷰 검색
                  </button>
                </div>
              </div>

              {/* Mood Swatches (when in recommend mode) */}
              {agentMode === "recommend" && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#73625C]">
                    <span className="font-medium text-[#5C4C47]">오늘의 기분</span>
                    <span>클릭하면 바로 AI 추천을 시작합니다</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {MOOD_SWATCHES.map((item) => {
                      const active = mood === item.mood;
                      return (
                        <button
                          key={item.mood}
                          type="button"
                          disabled={agentLoading}
                          onClick={() => {
                            const nextMood = active ? "전체" : item.mood;
                            setMood(nextMood);
                            if (nextMood !== "전체") {
                              runAiRecommend(
                                `오늘 '${nextMood}' 기분일 때 보기 좋은 국내 영화나 OTT 작품을 시청률·재미 지수 기준으로 추천해줘.`,
                                nextMood
                              );
                            }
                          }}
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? item.activeClass
                              : "border-[#E6D9D1] bg-[#FBF6F0] text-[#5C4C47] hover:border-[#CFB8AF] hover:text-[#2E2320]"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-2.5 w-2.5 rounded-full border border-[#2E2320]/10 ${item.swatchClass}`}
                          />
                          <span>{item.mood}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Filters + Natural Prompt Form */}
              <div className="rounded-xl border border-[#DDD0C8] bg-[#FBF6F0]">
                {agentMode === "recommend" && (
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EFE5DE] px-3 py-2">
                    <FilterPopover label="장르" value={genre} options={GENRE_OPTIONS} onChange={setGenre} />
                    <FilterPopover
                      label="상황"
                      value={situation}
                      options={SITUATION_OPTIONS}
                      onChange={setSituation}
                    />
                    <FilterPopover
                      label="플랫폼"
                      value={platform}
                      options={PLATFORM_OPTIONS}
                      onChange={setPlatform}
                    />
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (agentMode === "recommend") {
                      runAiRecommend();
                    } else {
                      runReviewSearch(promptInput);
                    }
                  }}
                  className="flex items-center gap-2.5 px-3.5 py-2 bg-[#FFFDF9] rounded-xl"
                >
                  {agentMode === "review" ? (
                    <Search className="h-4 w-4 text-[#9C8B85] shrink-0" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-[#B84C63] shrink-0" />
                  )}
                  <input
                    ref={promptRef}
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder={
                      agentMode === "recommend"
                        ? "원하는 분위기나 상황을 자유롭게 적어주세요 (예: 비 오는 밤 몰입되는 추리 스릴러)"
                        : "리뷰와 재미 지수를 검색할 작품명을 입력하세요 (예: 폭싹 속았수다, 미키 17)"
                    }
                    className="flex-1 bg-transparent py-2 text-sm text-[#2E2320] placeholder:text-[#9C8B85] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={agentLoading}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2E2320] hover:bg-[#463733] px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {agentLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : agentMode === "recommend" ? (
                      <Send className="h-3.5 w-3.5" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    {agentLoading ? "분석 중" : agentMode === "recommend" ? "AI 추천" : "검색"}
                  </button>
                </form>
              </div>

              {/* Quick Prose Prompts */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#73625C]">
                {[
                  "비 오는 날 긴장감 넘치는 추리 스릴러",
                  "퇴근 후 웃으며 볼 수 있는 유쾌한 작품",
                  "주말 밤 정주행할 시청률 1위 인생 드라마",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={agentLoading}
                    onClick={() => {
                      setAgentMode("recommend");
                      runAiRecommend(preset);
                    }}
                    className="group inline-flex items-center gap-1 text-[#5C4C47] hover:text-[#8F2F45] transition-colors"
                  >
                    <span>{preset}</span>
                    <ArrowRight className="h-3 w-3 opacity-50 group-hover:translate-x-0.5 group-hover:opacity-100 transition-all" />
                  </button>
                ))}
              </div>

              {agentError && (
                <div className="rounded-xl border border-[#E5B8C2] bg-[#FDF3F5] px-4 py-3 text-xs text-[#8F2F45]">
                  {agentError}
                </div>
              )}

              {/* AI Recommendation Output */}
              {latestMessage && (
                <div className="border-t border-[#EFE5DE] pt-4 space-y-3.5">
                  <div>
                    <p className="font-display text-sm leading-relaxed text-[#2E2320]">
                      “{latestMessage.text}”
                    </p>
                    {latestMessage.crossCheckSummary && (
                      <p className="mt-1 text-[11px] font-mono-tabular text-[#334866]">
                        {latestMessage.crossCheckSummary}
                      </p>
                    )}
                  </div>
                  {latestMessage.recommendations && latestMessage.recommendations.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {latestMessage.recommendations.slice(0, 10).map((rec, idx) => {
                        const { resolved } = resolveRecommendationMedia(rec, catalog, idx);
                        return (
                          <div
                            key={idx}
                            className="flex gap-3 rounded-xl border border-[#E8DCD4] bg-[#FBF6F0] p-3"
                          >
                            <div className="w-16 shrink-0">
                              <PosterImage
                                title={rec.title}
                                type={rec.type === "영화" ? "영화" : "OTT 시리즈"}
                                genre={rec.genre}
                                year={rec.year ?? 2025}
                                posterUrl={resolved.posterUrl}
                                size="sm"
                              />
                            </div>
                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div>
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[#73625C] truncate">
                                    <strong className="font-mono-tabular text-[#8F2F45] mr-1">TOP {idx + 1}</strong>
                                    {rec.platform}
                                  </span>
                                  <span className="font-mono-tabular font-semibold text-[#8F2F45]">
                                    적합 {rec.matchPercent}%
                                  </span>
                                </div>
                                <div className="mt-0.5 font-display text-sm font-bold text-[#2E2320] truncate">
                                  {rec.title}
                                </div>
                                <div className="text-[11px] font-mono-tabular text-[#73625C] truncate">
                                  {rec.viewershipMetric} · 재미 {rec.funScore}
                                </div>
                                <p className="mt-1 text-[11px] text-[#5C4C47] line-clamp-2">
                                  {rec.matchReason}
                                </p>
                                {(rec.sourceSummary || rec.crossCheckStatus || resolved.sourceSummary) && (
                                  <div className="mt-1 text-[10px] font-mono-tabular text-[#334866] truncate">
                                    {rec.crossCheckStatus ? `${rec.crossCheckStatus} · ` : ""}
                                    {rec.sourceSummary || resolved.sourceSummary}
                                  </div>
                                )}
                              </div>
                              <div className="mt-2 flex items-center gap-3 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => runReviewSearch(rec.title)}
                                  className="text-[#334866] font-medium hover:underline"
                                >
                                  리뷰 분석
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedItem(resolved)}
                                  className="text-[#5C4C47] hover:text-[#2E2320]"
                                >
                                  상세·별점
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Live Searched Review Result Output */}
              {searchedReviewItem && (
                <div className="border-t border-[#EFE5DE] pt-4 flex flex-col sm:flex-row gap-4">
                  <div className="w-24 shrink-0">
                    <PosterImage
                      title={searchedReviewItem.title}
                      type={searchedReviewItem.type}
                      genre={searchedReviewItem.genre}
                      year={searchedReviewItem.year}
                      posterUrl={searchedReviewItem.posterUrl}
                      posterLicenseNote={searchedReviewItem.posterLicenseNote}
                      size="sm"
                    />
                  </div>
                  <div className="flex-1 min-w-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#2E2320]">
                        {searchedReviewItem.title}
                      </h3>
                      <span className="font-mono-tabular text-sm font-bold text-[#8F2F45]">
                        재미 {searchedReviewItem.funScore}점
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-[#73625C]">
                      {searchedReviewItem.viewershipMetric}
                    </div>
                    {(searchedReviewItem.sourceSummary || searchedReviewItem.verifiedAt) && (
                      <div className="mt-0.5 font-mono-tabular text-[11px] text-[#334866] truncate">
                        출처: {searchedReviewItem.sourceSummary || "CineMetric 사실 DB"}
                        {searchedReviewItem.verifiedAt ? ` · ${searchedReviewItem.verifiedAt}` : ""}
                      </div>
                    )}
                    <p className="mt-2 text-[#5C4C47] leading-relaxed">
                      {searchedReviewItem.criticSummary}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#2F5736] font-medium">
                      {searchedReviewItem.pros.slice(0, 2).map((p, i) => (
                        <span key={i}>+ {p}</span>
                      ))}
                    </div>
                    {searchedReviewItem.groundingSources &&
                      searchedReviewItem.groundingSources.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                          {searchedReviewItem.groundingSources.slice(0, 3).map((s, idx) => {
                            const safeHref = /^https?:\/\//i.test(s.uri) ? s.uri : "#";
                            if (safeHref === "#") return null;
                            return (
                              <a
                                key={idx}
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#334866] hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span className="max-w-[160px] truncate">{s.title}</span>
                              </a>
                            );
                          })}
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Taste Radar & AI Persona Card */}
            <div className="lg:col-span-5 rounded-2xl border border-[#E8DCD4] bg-[#FFFDF9] p-6 sm:p-7">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#2E2320]">
                    내 시청 성향 레이더
                  </h2>
                  <p className="text-xs text-[#73625C] mt-0.5">
                    기록된 {watchedDetails.length}편 기반 · 국내 OTT 평균 비교
                  </p>
                </div>
                <button
                  type="button"
                  disabled={watchedDetails.length === 0 || personaLoading}
                  onClick={generatePersona}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DFC7BF] bg-[#FBF6F0] px-3.5 py-1.5 text-xs font-semibold text-[#8F2F45] hover:border-[#B84C63] hover:bg-[#FDF3F5] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {personaLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B84C63]" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-[#B84C63]" />
                  )}
                  AI 성향 진단
                </button>
              </div>

              <TasteRadarChart userAxes={userAxes} baselineAxes={NATIONAL_AVG_AXES} />

              {(persona || personaError) && (
                <div className="mt-3 border-t border-[#EFE5DE] pt-3 text-xs">
                  {personaError ? (
                    <div className="flex items-center justify-between gap-3 text-[#8F2F45]">
                      <span>{personaError}</span>
                      <button
                        type="button"
                        onClick={generatePersona}
                        disabled={personaLoading}
                        className="shrink-0 font-semibold underline hover:text-[#2E2320]"
                      >
                        다시 시도
                      </button>
                    </div>
                  ) : (
                    persona && (
                      <div className="space-y-2">
                        <div className="font-display text-sm font-bold text-[#8F2F45]">
                          {persona.personaTitle}
                        </div>
                        <p className="text-[#5C4C47] leading-relaxed">
                          {persona.personaSummary}
                        </p>
                        {persona.keyPatterns && persona.keyPatterns.length > 0 && (
                          <ul className="space-y-1 text-[11px] text-[#73625C] pt-1">
                            {persona.keyPatterns.slice(0, 3).map((pt, i) => (
                              <li key={i}>• {pt}</li>
                            ))}
                          </ul>
                        )}
                        {persona.blindSpotAdvice && (
                          <p className="text-[11px] text-[#463733] bg-[#FBF6F0] rounded-xl px-3 py-2 border border-[#EFE5DE]">
                            {persona.blindSpotAdvice}
                          </p>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </section>

          {/* SECTION 1.5: Interactive 4-Stage Knowledge Graph RAG Live Map */}
          <section id="knowledge-graph" className="scroll-mt-20">
            <KnowledgeGraphRagMap
              theme="paper"
              catalog={catalog}
              ragStats={ragStats}
              latestMessage={latestMessage}
              searchedReviewItem={searchedReviewItem}
              comparedIds={comparedIds}
              watchedCount={watchedDetails.length}
              watchedIds={watchedIds}
              onSelectItem={setSelectedItem}
              onFilterByPlatform={(p) => {
                setGridPlatform(p);
                document.getElementById("ranking")?.scrollIntoView({ behavior: "smooth" });
              }}
              onNavigateCompare={() => {
                document.getElementById("compare")?.scrollIntoView({ behavior: "smooth" });
              }}
            />
          </section>

          {/* SECTION 2: Unified KOBIS Box Office + Korean OTT Futuristic Cinema Chart */}
          <section id="ranking" className="space-y-4 scroll-mt-20">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#2E2320]">
                국내 박스오피스 · TMDB OTT 차트 ({catalog.length}편)
              </h2>
              <p className="text-xs text-[#73625C] mt-1">
                KOBIS 박스오피스, TMDB 한국 OTT·개봉작 실시간 데이터 및 20년 명작 아카이브를 고화질 포스터와 함께 탐색하세요.
              </p>
            </div>

            <FuturisticChartBoard
              theme="paper"
              items={filteredCatalog}
              sourceFilter={sourceFilter}
              onSourceFilterChange={setSourceFilter}
              gridPlatform={gridPlatform}
              onGridPlatformChange={setGridPlatform}
              gridGenre={gridGenre}
              onGridGenreChange={setGridGenre}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              gridSearch={gridSearch}
              onGridSearchChange={setGridSearch}
              watchedMap={watchedMap}
              comparedIds={comparedIds}
              onToggleCompare={handleToggleCompare}
              onSelectItem={setSelectedItem}
            />
          </section>

          {/* SECTION 3: Fun Ranking & Popularity Scatter Graphs */}
          <section id="compare" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch scroll-mt-20">
            <div className="lg:col-span-6 rounded-2xl border border-[#E8DCD4] bg-[#FFFDF9] p-6 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#2E2320]">
                      재미 순위 실측 스냅샷 그래프
                    </h2>
                    <p className="text-xs text-[#73625C] mt-0.5">
                      {snapshotDays >= 2
                        ? `비교함 ${comparedItems.length}편 기준 · 실측 스냅샷 ${snapshotDays}일 추이 비교`
                        : `비교함 ${comparedItems.length}편 기준 · 실시간 실측 비교 (매일 1회 스냅샷 자동 누적)`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 rounded-full bg-[#F5ECE6] p-1 border border-[#E8DCD4] text-[11px]">
                    {[
                      { id: "funScore", label: "재미" },
                      { id: "popularityIndex", label: "화제성" },
                      { id: "immersion", label: "몰입도" },
                      { id: "rewatch", label: "재시청" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCompareMetric(tab.id as typeof compareMetric)}
                        className={`rounded-full px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                          compareMetric === tab.id
                            ? "bg-[#2E2320] text-white font-semibold"
                            : "text-[#5C4C47] hover:text-[#2E2320]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <FunRankingBars
                  items={comparedItems}
                  metric={compareMetric}
                  referenceDate={kobisDate}
                  snapshots={dailySnapshots}
                  onSelect={setSelectedItem}
                />
              </div>

              <div className="mt-5 pt-3 border-t border-[#EFE5DE] flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-[#9C8B85]">비교 항목:</span>
                {comparedItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleToggleCompare(item.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#FBF6F0] border border-[#E8DCD4] px-2.5 py-0.5 text-[#5C4C47] hover:border-[#B84C63] hover:text-[#2E2320] transition-colors"
                  >
                    <span>{item.title}</span>
                    <X className="h-3 w-3 text-[#9C8B85]" />
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl border border-[#E8DCD4] bg-[#FFFDF9] p-6">
              <div className="mb-3">
                <h2 className="font-display text-xl font-bold text-[#2E2320]">
                  시청률·화제성 vs 실관람 재미 분포
                </h2>
                <p className="text-xs text-[#73625C] mt-0.5">
                  대중적 화제성 대비 관람 만족도가 높은 숨은 명작을 한눈에 살핍니다.
                </p>
              </div>
              <FunVsPopularityScatter
                items={catalog}
                selectedId={selectedItem?.id ?? searchedReviewItem?.id}
                onSelect={setSelectedItem}
              />
            </div>
          </section>

          {/* SECTION 4: Cozy Watch Journal, Google Sync & Genre Breakdown */}
          <section
            id="taste"
            className="rounded-2xl border border-[#E8DCD4] bg-[#FFFDF9] p-6 sm:p-7 space-y-5 scroll-mt-20"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE5DE] pb-4">
              <div className="flex items-start gap-2.5">
                <BookOpen className="h-5 w-5 text-[#B84C63] mt-1 shrink-0" />
                <div>
                  <h2 className="font-display text-xl font-bold text-[#2E2320]">
                    나의 시청 기록장 · 장르 분포
                  </h2>
                  <p className="text-xs text-[#73625C] mt-0.5">
                    {authUser
                      ? `${authUser.displayName || "내"} Google 계정에 연결되어 실제 시청 작품을 체크하고 AI 취향 진단을 받을 수 있습니다.`
                      : "Google 로그인 후 내가 실제로 본 작품을 체크하면 상단 성향 레이더와 AI 추천이 개인화됩니다."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {authUser ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#C9DEC9] bg-[#F2F8F3] px-3 py-1 text-xs text-[#2F5736]">
                    <Cloud className="h-3.5 w-3.5" />
                    <span className="font-semibold">{authUser.displayName || "내 계정"}</span>
                    <button
                      type="button"
                      onClick={handleGoogleSignOut}
                      className="ml-1 text-[#5C4C47] hover:text-[#2E2320] underline"
                    >
                      로그아웃
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!authReady || authLoading}
                    onClick={handleGoogleSignIn}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2E2320] hover:bg-[#463733] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-60"
                  >
                    <LogIn className="h-3.5 w-3.5 text-[#F09472]" />
                    Google로 로그인
                  </button>
                )}

                <div className="flex items-center gap-1 rounded-full bg-[#EFE5DE] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setJournalTab("checklist")}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      journalTab === "checklist"
                        ? "bg-[#FFFDF9] text-[#8F2F45] font-semibold shadow-2xs"
                        : "text-[#5C4C47] hover:text-[#2E2320]"
                    }`}
                  >
                    본 작품 체크 ({watchedDetails.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalTab("summary")}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      journalTab === "summary"
                        ? "bg-[#FFFDF9] text-[#8F2F45] font-semibold shadow-2xs"
                        : "text-[#5C4C47] hover:text-[#2E2320]"
                    }`}
                  >
                    기록 & 장르 분포
                  </button>
                </div>

                <AddWatchPopover
                  items={unwatchedCatalog}
                  onSelectItem={(item, r) => handleSaveWatchRating(item.id, r, item)}
                  onWebSearchAdd={searchAndAddWatchItem}
                />

                {!authUser && watchedDetails.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setWatchedLog([])}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DDD0C8] bg-[#FBF6F0] px-3.5 py-1.5 text-xs text-[#5C4C47] hover:text-[#2E2320] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    전체 비우기
                  </button>
                )}
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-[#E5B8C2] bg-[#FDF3F5] px-4 py-2.5 text-xs text-[#8F2F45]">
                {authError}
              </div>
            )}

            <KmdbDriveSyncCard theme="paper" onSelectItem={setSelectedItem} />

            {journalTab === "checklist" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="h-3.5 w-3.5 text-[#9C8B85] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={checklistQuery}
                      onChange={(e) => setChecklistQuery(e.target.value)}
                      placeholder="내가 본 영화·OTT 제목 검색..."
                      className="w-full rounded-full border border-[#DDD0C8] bg-[#FBF6F0] pl-8 pr-3 py-1.5 text-xs text-[#2E2320] placeholder:text-[#9C8B85] focus:outline-none focus:border-[#B84C63]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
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
                          setChecklistFilter(f.id as "all" | "movie" | "ott" | "checked")
                        }
                        className={`rounded-full px-3 py-1 border transition-colors ${
                          checklistFilter === f.id
                            ? "border-[#B84C63] bg-[#FDF3F5] text-[#8F2F45] font-semibold"
                            : "border-[#E8DCD4] bg-[#FBF6F0] text-[#5C4C47] hover:text-[#2E2320]"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
                  {checklistItems.map((item) => {
                    const entry = watchedMap.get(item.id);
                    const isChecked = Boolean(entry);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center gap-3 rounded-xl border p-2.5 transition-colors ${
                          isChecked
                            ? "border-[#E5B8C2] bg-[#FDF3F5]"
                            : "border-[#E8DCD4] bg-[#FBF6F0] hover:border-[#CFB8AF]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleWatchedChecklist(item)}
                          aria-label={`${item.title} 시청 체크`}
                          className="shrink-0 text-[#B84C63]"
                        >
                          {isChecked ? (
                            <CheckSquare className="h-5 w-5 text-[#A13D54]" />
                          ) : (
                            <Square className="h-5 w-5 text-[#C9B3A9]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          className="w-11 shrink-0"
                        >
                          <PosterImage
                            title={item.title}
                            type={item.type}
                            genre={item.genre}
                            year={item.year}
                            posterUrl={item.posterUrl}
                            size="sm"
                          />
                        </button>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleWatchedChecklist(item)}
                            className="font-display text-xs font-bold text-[#2E2320] hover:text-[#8F2F45] truncate block text-left w-full"
                          >
                            {item.title}
                          </button>
                          <div className="text-[11px] text-[#73625C] truncate">
                            {item.platforms[0]} · {item.genre}
                          </div>
                          {isChecked && entry ? (
                            <div className="mt-1 flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => handleSaveWatchRating(item.id, s, item)}
                                  aria-label={`${s}점`}
                                >
                                  <Star
                                    className={`h-3 w-3 ${
                                      entry.userRating >= s
                                        ? "fill-[#B87D24] text-[#B87D24]"
                                        : "text-[#DDD0C8]"
                                    }`}
                                  />
                                </button>
                              ))}
                              <span className="ml-1 font-mono-tabular text-[11px] font-semibold text-[#7D5110]">
                                {entry.userRating.toFixed(1)}
                              </span>
                            </div>
                          ) : (
                            <div className="mt-1 text-[11px] text-[#9C8B85]">
                              클릭해 시청 기록 추가
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {checklistQuery.trim().length > 0 && (
                    <button
                      type="button"
                      disabled={checklistWebSearchBusy}
                      onClick={async () => {
                        setChecklistWebSearchBusy(true);
                        await searchAndAddWatchItem(checklistQuery, 4.5);
                        setChecklistWebSearchBusy(false);
                      }}
                      className="sm:col-span-2 lg:col-span-3 flex items-center justify-center gap-1.5 rounded-xl border border-[#334866]/35 bg-[#F2F5FA] px-3 py-2.5 text-xs font-semibold text-[#334866] hover:bg-[#E7EEF7] disabled:opacity-50"
                    >
                      {checklistWebSearchBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5" />
                      )}
                      <span>‘{checklistQuery.trim()}’ 실시간 웹 검색해서 체크 추가</span>
                    </button>
                  )}
                </div>
              </div>
            ) : watchedDetails.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DDD0C8] bg-[#FBF6F0] p-6 text-center space-y-2.5">
                <p className="font-display text-sm font-bold text-[#2E2320]">
                  아직 체크된 시청 기록이 없습니다
                </p>
                <p className="text-xs text-[#73625C]">
                  상단 ‘시청 작품 검색 추가’ 또는 ‘본 작품 체크’ 탭에서 실제로 본 작품을 검색·체크해 나만의 AI 취향 진단을 받아보세요.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setJournalTab("checklist")}
                    className="rounded-full bg-[#A13D54] px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    본 작품 체크하러 가기
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Genre Share Summary */}
                <div className="lg:col-span-4 space-y-3 border-b lg:border-b-0 lg:border-r border-[#EFE5DE] pb-4 lg:pb-0 lg:pr-6">
                  {genreStats.map((g) => (
                    <div key={g.genre}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-[#2E2320]">{g.genre}</span>
                        <span className="font-mono-tabular text-[#73625C]">
                          {g.count}편 ({g.sharePct}%) · ★ {g.avgRating.toFixed(1)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#EFE5DE] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#B84C63] to-[#C2623A]"
                          style={{ width: `${g.sharePct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Logged Items List */}
                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {watchedDetails.map(({ entry, item }) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-xl border border-[#E8DCD4] bg-[#FBF6F0] p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className="w-12 shrink-0 focus:outline-none"
                      >
                        <PosterImage
                          title={item.title}
                          type={item.type}
                          genre={item.genre}
                          year={item.year}
                          posterUrl={item.posterUrl}
                          size="sm"
                        />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedItem(item)}
                            className="font-display text-xs font-bold text-[#2E2320] hover:text-[#8F2F45] truncate text-left"
                          >
                            {item.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveWatchRating(item.id)}
                            aria-label={`${item.title} 삭제`}
                            className="text-[#9C8B85] hover:text-[#8F2F45]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="text-[11px] text-[#73625C] truncate">{item.genre}</div>
                        <div className="mt-1 flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => handleSaveWatchRating(item.id, s, item)}
                              aria-label={`${s}점`}
                            >
                              <Star
                                className={`h-3 w-3 ${
                                  entry.userRating >= s
                                    ? "fill-[#B87D24] text-[#B87D24]"
                                    : "text-[#DDD0C8]"
                                }`}
                              />
                            </button>
                          ))}
                          <span className="ml-1 font-mono-tabular text-[11px] font-semibold text-[#7D5110]">
                            {entry.userRating.toFixed(1)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
          )}
        </>
      )}

      {viewMode === "scroll" && (
        <footer className="border-t border-[#E8DCD4] bg-[#FBF6F0] py-6 px-4 sm:px-8 text-xs text-[#73625C]">
          <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-2">
            <span>CineMetric · 국내 영화 박스오피스(KOBIS) · OTT 시청률 감성 AI 큐레이터</span>
            <span>포스터 출처: KOBIS 공식 · TVMaze (CC BY-SA 4.0) · 오리지널 키아트</span>
          </div>
        </footer>
      )}

      {selectedItem && viewMode === "mobile" && (
        <MobileHologramZoomModal
          item={selectedItem}
          watchedEntry={activeWatchedLog.find((w) => w.itemId === selectedItem.id)}
          userAxes={userAxes}
          isCompared={comparedIds.includes(selectedItem.id)}
          onClose={() => setSelectedItem(null)}
          onToggleCompare={handleToggleCompare}
          onSaveWatchRating={handleSaveWatchRating}
          onRemoveWatchRating={handleRemoveWatchRating}
          onDeepSearchReview={(title) => {
            setSelectedItem(null);
            runReviewSearch(title);
          }}
        />
      )}

      {selectedItem && viewMode !== "mobile" && (
        <DetailModal
          item={selectedItem}
          watchedEntry={activeWatchedLog.find((w) => w.itemId === selectedItem.id)}
          userAxes={userAxes}
          isCompared={comparedIds.includes(selectedItem.id)}
          onClose={() => setSelectedItem(null)}
          onToggleCompare={handleToggleCompare}
          onSaveWatchRating={handleSaveWatchRating}
          onRemoveWatchRating={handleRemoveWatchRating}
          onDeepSearchReview={(title) => {
            setSelectedItem(null);
            runReviewSearch(title);
            if (viewMode === "studio") {
              setActiveWallIdx(1);
            } else {
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
          }}
        />
      )}
    </div>
  );
}
