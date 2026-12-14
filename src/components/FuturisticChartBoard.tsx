import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Layers,
  LayoutGrid,
  Pause,
  Play,
  Plus,
  Radar,
  Search,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { GenreOption, MediaItem, PlatformName, WatchedEntry } from "../types/media";
import { GENRE_OPTIONS, PLATFORM_OPTIONS } from "../data/koreanCatalog";
import { PosterImage } from "./PosterImage";

export type ChartViewStyle = "spotlight" | "coverflow" | "bento";
export type ChartSourceFilter = "all" | "kobis" | "ott" | "movie" | "archive20y";
export type ChartSortBy = "popularity" | "fun" | "immersion";

interface FuturisticChartBoardProps {
  theme?: "studio" | "paper";
  items: MediaItem[];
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
  watchedMap: Map<string, WatchedEntry>;
  comparedIds: string[];
  onToggleCompare: (id: string) => void;
  onSelectItem: (item: MediaItem) => void;
}

const AXIS_PREVIEW_LIST: Array<{ key: keyof MediaItem["axes"]; label: string }> = [
  { key: "immersion", label: "몰입" },
  { key: "tension", label: "긴장" },
  { key: "humor", label: "유머" },
  { key: "emotion", label: "여운" },
  { key: "pacing", label: "템포" },
];

export const FuturisticChartBoard: React.FC<FuturisticChartBoardProps> = ({
  theme = "studio",
  items,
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
  watchedMap,
  comparedIds,
  onToggleCompare,
  onSelectItem,
}) => {
  const isStudio = theme === "studio";
  const [viewStyle, setViewStyle] = useState<ChartViewStyle>("spotlight");
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoScroll, setAutoScroll] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    }
    return true;
  });
  const [isRailHovered, setIsRailHovered] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveIndex(0);
    if (railRef.current) railRef.current.scrollLeft = 0;
  }, [sourceFilter, gridPlatform, gridGenre, sortBy, gridSearch]);

  const safeIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;
  const activeItem = items[safeIndex] ?? null;

  const activeWatched = activeItem ? watchedMap.get(activeItem.id) : undefined;
  const activeIsCompared = activeItem ? comparedIds.includes(activeItem.id) : false;

  const isSeamlessLoop = items.length >= 4;
  const railEntries = useMemo(
    () =>
      (isSeamlessLoop ? [...items, ...items] : items).map((item, idx) => ({
        item,
        origIdx: idx % Math.max(1, items.length),
        loopKey: `${item.id}-${idx}`,
      })),
    [items, isSeamlessLoop]
  );

  // Smooth continuous auto-scroll loop for bottom poster rail
  useEffect(() => {
    if (viewStyle !== "spotlight" || !autoScroll || isRailHovered || items.length < 2) {
      return;
    }
    let raf = 0;
    let lastTime = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const el = railRef.current;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (el) {
        carry += dt * 44; // ~44px/sec smooth cinematic marquee
        if (carry >= 1) {
          const px = Math.floor(carry);
          carry -= px;
          el.scrollLeft += px;
          const half = el.scrollWidth / 2;
          if (isSeamlessLoop && half > 0 && el.scrollLeft >= half) {
            el.scrollLeft -= half;
          } else if (!isSeamlessLoop && el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) {
            el.scrollLeft = 0;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [viewStyle, autoScroll, isRailHovered, items.length, isSeamlessLoop]);

  const scrollRailBy = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    if (isSeamlessLoop && dir < 0 && el.scrollLeft < 24) {
      el.scrollLeft += el.scrollWidth / 2;
    }
    el.scrollBy({ left: dir * 420, behavior: "smooth" });
  };

  const stepCoverflow = (dir: -1 | 1) => {
    if (items.length === 0) return;
    setActiveIndex((prev) => (prev + dir + items.length) % items.length);
  };

  const coverflowOffsets = useMemo(() => {
    return [-3, -2, -1, 0, 1, 2, 3];
  }, []);

  const surfacePrimary = isStudio
    ? "border-white/[0.14] bg-[#161015]/92 text-[#FAF3EE]"
    : "border-[#E4D6CD] bg-[#FFFDF9] text-[#2E2320]";
  const surfaceSubtle = isStudio
    ? "border-white/[0.1] bg-white/[0.04] text-[#DFD2CC]"
    : "border-[#E8DCD4] bg-[#F8F1EC] text-[#5C4C47]";
  const textMuted = isStudio ? "text-[#B8A59E]" : "text-[#73625C]";

  const renderRankDelta = (delta: number) => {
    if (delta > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[11px] font-semibold text-[#7AD99E]">
          <TrendingUp className="h-3 w-3" />+{delta}
        </span>
      );
    }
    if (delta < 0) {
      return (
        <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[11px] font-semibold text-[#F08C9D]">
          <TrendingDown className="h-3 w-3" />
          {delta}
        </span>
      );
    }
    return (
      <span className={`font-mono-tabular text-[11px] ${textMuted}`}>—</span>
    );
  };

  return (
    <div className={isStudio ? "h-full flex flex-col justify-between gap-4" : "space-y-4"}>
      {/* Top Unified Filter & Futuristic View Mode Switcher */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2.5 border-b pb-3 ${
          isStudio ? "border-white/10" : "border-[#E8DCD4]"
        }`}
      >
        {/* Left: Source Segments */}
        <div
          className={`flex max-w-full overflow-x-auto items-center gap-1 rounded-xl border p-1 text-xs ${
            isStudio
              ? "border-white/[0.12] bg-white/[0.04]"
              : "border-[#E8DCD4] bg-[#F5ECE6]"
          }`}
        >
          {[
            { id: "all", label: "전체 차트" },
            { id: "kobis", label: "KOBIS 박스오피스" },
            { id: "ott", label: "OTT 시리즈" },
            { id: "movie", label: "영화" },
            { id: "archive20y", label: "20년 명작 DB" },
          ].map((tab) => {
            const active = sourceFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSourceFilterChange(tab.id as ChartSourceFilter)}
                className={`rounded-lg px-3 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? isStudio
                      ? "bg-[#E0647B] text-white font-semibold"
                      : "bg-[#2E2320] text-white font-semibold"
                    : isStudio
                    ? "text-[#C9B8B0] hover:text-white"
                    : "text-[#5C4C47] hover:text-[#2E2320]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Center/Right: Selects, Search & Future View Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={gridPlatform}
              onChange={(e) => onGridPlatformChange(e.target.value as "전체" | PlatformName)}
              aria-label="플랫폼 필터"
              className={`rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${
                isStudio
                  ? "border-white/[0.14] bg-[#1E151B] text-[#FAF3EE] focus:border-[#F09472]"
                  : "border-[#E2D4CB] bg-[#FFFDF9] text-[#2E2320] focus:border-[#B84C63]"
              }`}
            >
              {PLATFORM_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "전체" ? "전체 플랫폼" : opt}
                </option>
              ))}
            </select>

            <select
              value={gridGenre}
              onChange={(e) => onGridGenreChange(e.target.value as GenreOption)}
              aria-label="장르 필터"
              className={`rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${
                isStudio
                  ? "border-white/[0.14] bg-[#1E151B] text-[#FAF3EE] focus:border-[#F09472]"
                  : "border-[#E2D4CB] bg-[#FFFDF9] text-[#2E2320] focus:border-[#B84C63]"
              }`}
            >
              {GENRE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "전체" ? "전체 장르" : opt}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => onSortByChange(e.target.value as ChartSortBy)}
              aria-label="정렬 기준"
              className={`rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${
                isStudio
                  ? "border-white/[0.14] bg-[#1E151B] text-[#FAF3EE] focus:border-[#F09472]"
                  : "border-[#E2D4CB] bg-[#FFFDF9] text-[#2E2320] focus:border-[#B84C63]"
              }`}
            >
              <option value="popularity">화제성·흥행순</option>
              <option value="fun">재미 지수순</option>
              <option value="immersion">몰입도순</option>
            </select>
          </div>

          <div className="relative w-36 sm:w-44">
            <Search
              className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${textMuted}`}
            />
            <input
              type="text"
              value={gridSearch}
              onChange={(e) => onGridSearchChange(e.target.value)}
              placeholder="작품 찾기…"
              className={`w-full rounded-lg border pl-8 pr-2.5 py-1.5 text-xs focus:outline-none ${
                isStudio
                  ? "border-white/[0.14] bg-white/[0.05] text-[#FAF3EE] placeholder:text-[#8E7D76] focus:border-[#F09472]"
                  : "border-[#DDD0C8] bg-[#FFFDF9] text-[#2E2320] placeholder:text-[#9C8B85] focus:border-[#B84C63]"
              }`}
            />
          </div>

          {/* 3 Industry-Hot / Futuristic List Modes */}
          <div
            className={`flex max-w-full overflow-x-auto items-center gap-0.5 rounded-xl border p-0.5 text-[11px] ${
              isStudio
                ? "border-white/[0.14] bg-[#1A1217]"
                : "border-[#E2D4CB] bg-[#F5ECE6]"
            }`}
          >
            {[
              { id: "spotlight", label: "스포트라이트 레일", icon: Sparkles },
              { id: "coverflow", label: "3D 커버플로우 HUD", icon: Layers },
              { id: "bento", label: "시네마 매트릭스", icon: LayoutGrid },
            ].map((mode) => {
              const Icon = mode.icon;
              const active = viewStyle === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewStyle(mode.id as ChartViewStyle)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? isStudio
                        ? "bg-white/[0.14] text-[#FAF3EE] font-semibold"
                        : "bg-[#FFFDF9] text-[#8F2F45] font-semibold shadow-2xs"
                      : isStudio
                      ? "text-[#B8A59E] hover:text-white"
                      : "text-[#6E5C56] hover:text-[#2E2320]"
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {items.length === 0 && (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border py-14 text-center ${surfacePrimary}`}
        >
          <Film className={`h-8 w-8 mb-2 ${textMuted}`} />
          <p className="font-display text-base font-bold">조건에 맞는 작품이 없습니다</p>
          <p className={`mt-1 text-xs ${textMuted}`}>
            플랫폼이나 장르 필터를 ‘전체’로 바꾸면 실시간 KOBIS·OTT 작품을 다시 볼 수 있습니다.
          </p>
          <button
            type="button"
            onClick={() => {
              onSourceFilterChange("all");
              onGridPlatformChange("전체");
              onGridGenreChange("전체");
              onGridSearchChange("");
            }}
            className="mt-4 rounded-lg bg-[#E0647B] px-4 py-1.5 text-xs font-semibold text-white hover:brightness-110 transition-all"
          >
            필터 초기화
          </button>
        </div>
      )}

      {/* VIEW MODE 1: SPOTLIGHT STAGE + NETFLIX TOP-10 MONUMENTAL RANK RAIL */}
      {items.length > 0 && viewStyle === "spotlight" && activeItem && (
        <div className={isStudio ? "flex-1 min-h-0 flex flex-col justify-between gap-5" : "space-y-4"}>
          {/* Active Spotlight Cinema Stage */}
          <div
            className={`relative overflow-hidden rounded-2xl border p-4 sm:p-6 ${surfacePrimary}`}
          >
            {/* Ambient Poster Color Backlight (Zero blur over WebGL) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{
                background: isStudio
                  ? "radial-gradient(circle at 18% 45%, rgba(224, 100, 123, 0.22), transparent 52%), radial-gradient(circle at 86% 20%, rgba(240, 148, 114, 0.14), transparent 48%)"
                  : "radial-gradient(circle at 18% 45%, rgba(184, 76, 99, 0.1), transparent 52%)",
              }}
            />

            <div className="relative grid grid-cols-12 gap-4 sm:gap-5 items-center">
              {/* Left: Large Crisp Key-Art Poster + Monumental Rank Number */}
              <div className="col-span-12 sm:col-span-4 lg:col-span-3 flex items-end justify-center sm:justify-start gap-2">
                <div
                  className={`font-display font-black leading-[0.82] tracking-tighter select-none font-mono-tabular ${
                    isStudio ? "text-white/20" : "text-[#2E2320]/15"
                  } text-5xl sm:text-7xl -mr-3 sm:-mr-4 z-0 pb-1`}
                >
                  {String(safeIndex + 1).padStart(2, "0")}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectItem(activeItem)}
                  className={`group relative z-10 shrink-0 text-left focus:outline-none ${
                    isStudio ? "w-32 sm:w-52" : "w-32 sm:w-44"
                  }`}
                >
                  <PosterImage
                    theme={theme}
                    title={activeItem.title}
                    originalTitle={activeItem.originalTitle}
                    type={activeItem.type}
                    genre={activeItem.genre}
                    year={activeItem.year}
                    posterUrl={activeItem.posterUrl}
                    cleanOverlay
                    size="lg"
                    className={
                      isStudio
                        ? "shadow-[0_18px_40px_rgba(0,0,0,0.65)] ring-1 ring-white/20"
                        : "shadow-[0_14px_30px_rgba(46,35,32,0.18)]"
                    }
                  />
                </button>
              </div>

              {/* Center: Metadata, Telemetry Story & Critic Hook */}
              <div className="col-span-12 sm:col-span-8 lg:col-span-5 space-y-2.5 min-w-0">
                <div className={`flex flex-wrap items-center gap-2 text-xs ${textMuted}`}>
                  <span
                    className={`font-mono-tabular font-bold ${
                      isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"
                    }`}
                  >
                    {activeItem.kobisMeta
                      ? `KOBIS 박스오피스 ${activeItem.kobisMeta.rank}위`
                      : `차트 #${safeIndex + 1}`}
                  </span>
                  {renderRankDelta(activeItem.rankDelta)}
                  <span aria-hidden="true">·</span>
                  <span>{activeItem.platforms.join(" / ")}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeItem.genre}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{activeItem.runtimeLabel}</span>
                </div>

                <div>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight truncate">
                    {activeItem.title}
                  </h3>
                  <p className={`mt-0.5 text-xs font-mono-tabular ${textMuted}`}>
                    {activeItem.originalTitle} · {activeItem.viewershipMetric}
                  </p>
                </div>

                <p
                  className={`text-sm leading-relaxed line-clamp-2 ${
                    isStudio ? "text-[#E6DAD4]" : "text-[#4D3E3A]"
                  }`}
                >
                  {activeItem.criticSummary}
                </p>

                {activeItem.pros[0] && (
                  <p className={`text-xs font-medium truncate ${isStudio ? "text-[#88D49E]" : "text-[#2F5736]"}`}>
                    + {activeItem.pros[0]}
                  </p>
                )}
                {activeItem.sourceSummary && (
                  <p className={`text-[11px] font-mono-tabular truncate ${isStudio ? "text-[#7DD3FC]" : "text-[#334866]"}`}>
                    출처: {activeItem.sourceSummary}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectItem(activeItem)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#E0647B] to-[#F09472] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all shadow-[0_6px_18px_rgba(224,100,123,0.3)]"
                  >
                    <Radar className="h-3.5 w-3.5" />
                    <span>상세 리뷰 · 별점 · 레이더</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCompare(activeItem.id)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                      activeIsCompared
                        ? isStudio
                          ? "border-[#F09472]/70 bg-[#F09472]/20 text-[#FAF3EE]"
                          : "border-[#2E2320] bg-[#2E2320] text-white"
                        : isStudio
                        ? "border-white/20 bg-white/[0.06] text-[#FAF3EE] hover:border-[#F09472]/60"
                        : "border-[#D8C8BF] bg-[#FFFDF9] text-[#2E2320] hover:bg-[#F5ECE6]"
                    }`}
                  >
                    {activeIsCompared ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    <span>{activeIsCompared ? "그래프 비교중" : "비교함에 추가"}</span>
                  </button>
                  {activeWatched && (
                    <span
                      className={`inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold ${
                        isStudio ? "text-[#F5C08C]" : "text-[#8A5A12]"
                      }`}
                    >
                      <Star className="h-3.5 w-3.5 fill-current" />
                      내 평점 {activeWatched.userRating.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>

              {/* Right: Clean Futuristic 6-Axis Telemetry Panel */}
              <div className={`col-span-12 lg:col-span-4 rounded-xl border p-3.5 space-y-2.5 ${surfaceSubtle}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">실관람 재미 & 화제성 지수</span>
                  <div className="flex items-center gap-3 font-mono-tabular">
                    <span className={isStudio ? "text-[#F5A88C] font-bold" : "text-[#8F2F45] font-bold"}>
                      재미 {activeItem.funScore}점
                    </span>
                    <span className={textMuted}>화제 {activeItem.popularityIndex}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {AXIS_PREVIEW_LIST.map((axis) => {
                    const val = activeItem.axes[axis.key];
                    return (
                      <div key={axis.key} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                        <span className={`col-span-2 ${textMuted}`}>{axis.label}</span>
                        <div
                          className={`col-span-8 h-1.5 overflow-hidden rounded-full ${
                            isStudio ? "bg-white/10" : "bg-[#E6D9D1]"
                          }`}
                        >
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] transition-all duration-300"
                            style={{ width: `${val}%` }}
                          />
                        </div>
                        <span className="col-span-2 text-right font-mono-tabular font-semibold">
                          {val}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom: Seamless Auto-Scrolling Monumental Rank Rail */}
          <div
            className="relative"
            onMouseEnter={() => setIsRailHovered(true)}
            onMouseLeave={() => setIsRailHovered(false)}
          >
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className={textMuted}>
                카드를 올리거나 클릭하면 스포트라이트와 레이더가 전환됩니다 · 전체{" "}
                <strong className={isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}>
                  {items.length}편
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoScroll((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 h-7 text-[11px] font-medium transition-colors ${
                    autoScroll
                      ? isStudio
                        ? "border-[#F09472]/45 bg-[#F09472]/15 text-[#F5A88C]"
                        : "border-[#B84C63]/40 bg-[#FDF3F5] text-[#8F2F45]"
                      : `${surfaceSubtle}`
                  }`}
                >
                  {autoScroll && !isRailHovered ? (
                    <Pause className="h-3 w-3" />
                  ) : (
                    <Play className="h-3 w-3" />
                  )}
                  <span>{autoScroll ? (isRailHovered ? "일시 대기" : "자동 흐름") : "자동 정지"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollRailBy(-1)}
                  aria-label="차트 레일 왼쪽 스크롤"
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${surfaceSubtle} hover:border-[#F09472]`}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollRailBy(1)}
                  aria-label="차트 레일 오른쪽 스크롤"
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${surfaceSubtle} hover:border-[#F09472]`}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              ref={railRef}
              data-no-pan="true"
              className="flex items-end gap-4 overflow-x-auto overscroll-contain pb-2 pt-2"
            >
              {railEntries.map(({ item, origIdx, loopKey }, renderIdx) => {
                const isSelected = origIdx === safeIndex;
                const isCompared = comparedIds.includes(item.id);
                const waveOffset = renderIdx % 2 === 0 ? "translate-y-0" : "-translate-y-0.5";
                return (
                  <div
                    key={loopKey}
                    onMouseEnter={() => setActiveIndex(origIdx)}
                    className={`group relative flex shrink-0 items-end transition-transform duration-300 ${
                      isSelected ? "-translate-y-2 scale-[1.03]" : `${waveOffset} hover:-translate-y-1.5`
                    }`}
                  >
                    {/* Giant Monumental Rank Numeral Behind Poster Shoulder */}
                    <span
                      aria-hidden="true"
                      className={`font-display font-black leading-[0.78] tracking-tighter select-none font-mono-tabular transition-colors ${
                        origIdx < 9 ? "text-[68px]" : "text-[56px]"
                      } -mr-3 pb-7 z-0 ${
                        isSelected
                          ? isStudio
                            ? "text-[#F09472]/75"
                            : "text-[#B84C63]/70"
                          : isStudio
                          ? "text-white/18 group-hover:text-white/35"
                          : "text-[#2E2320]/14 group-hover:text-[#2E2320]/30"
                      }`}
                    >
                      {origIdx + 1}
                    </span>

                    <div className={`relative z-10 ${isStudio ? "w-36 sm:w-40" : "w-32 sm:w-36"}`}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelected) onSelectItem(item);
                          else setActiveIndex(origIdx);
                        }}
                        className="block w-full text-left focus:outline-none"
                      >
                        <PosterImage
                          theme={theme}
                          title={item.title}
                          originalTitle={item.originalTitle}
                          type={item.type}
                          genre={item.genre}
                          year={item.year}
                          posterUrl={item.posterUrl}
                          cleanOverlay
                          size="md"
                          className={`transition-all duration-300 ${
                            isSelected
                              ? "ring-2 ring-[#F09472] shadow-[0_14px_30px_rgba(224,100,123,0.34)]"
                              : isStudio
                              ? "opacity-90 group-hover:opacity-100"
                              : "opacity-95 group-hover:opacity-100"
                          }`}
                        />
                      </button>

                      <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => onSelectItem(item)}
                          className={`font-display font-bold truncate text-left ${
                            isSelected
                              ? isStudio
                                ? "text-[#F5A88C]"
                                : "text-[#8F2F45]"
                              : isStudio
                              ? "text-[#FAF3EE]"
                              : "text-[#2E2320]"
                          }`}
                        >
                          {item.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCompare(item.id)}
                          title={isCompared ? "비교함에서 빼기" : "비교함에 추가"}
                          className={`shrink-0 rounded p-0.5 transition-colors ${
                            isCompared
                              ? "text-[#F09472]"
                              : `${textMuted} hover:text-[#F09472]`
                          }`}
                        >
                          {isCompared ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <div className={`text-[10px] font-mono-tabular truncate ${textMuted}`}>
                        {item.platforms[0]} · 재미 {item.funScore}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: 3D HOLOGRAPHIC COVERFLOW HUD (SCI-FI CINEMA ARCHIVE STYLE) */}
      {items.length > 0 && viewStyle === "coverflow" && activeItem && (
        <div
          className={`relative overflow-hidden rounded-2xl border p-4 sm:p-6 ${surfacePrimary}`}
        >
          {/* Subtle Concentric HUD Calibration Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-45"
            style={{
              background: isStudio
                ? "radial-gradient(circle at 50% 42%, rgba(240, 148, 114, 0.16), transparent 60%)"
                : "radial-gradient(circle at 50% 42%, rgba(184, 76, 99, 0.08), transparent 60%)",
            }}
          />

          {/* 3D Perspective Stage */}
          <div
            className={`relative mx-auto flex w-full items-center justify-center overflow-hidden ${
              isStudio ? "h-[410px]" : "h-[310px] sm:h-[340px]"
            }`}
            style={{ perspective: "1350px" }}
          >
            {coverflowOffsets.map((offset) => {
              const targetIdx = safeIndex + offset;
              if (targetIdx < 0 || targetIdx >= items.length) return null;
              const item = items[targetIdx];
              const abs = Math.abs(offset);
              const isCenter = offset === 0;
              const translateX = offset * 145 - Math.sign(offset) * (abs > 1 ? 26 : 0);
              const translateZ = isCenter ? 70 : -abs * 95;
              const rotateY = offset * -24;
              const scale = isCenter ? 1.06 : Math.max(0.64, 0.9 - abs * 0.11);
              const opacity = isCenter ? 1 : Math.max(0.32, 0.85 - abs * 0.22);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => (isCenter ? onSelectItem(item) : setActiveIndex(targetIdx))}
                  style={{
                    transform: `translate3d(${translateX}px, 0, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                    opacity,
                    zIndex: 20 - abs,
                  }}
                  className="absolute w-44 sm:w-48 transition-all duration-300 ease-out focus:outline-none text-left"
                >
                  <div className="relative">
                    <span
                      className={`font-mono-tabular absolute -top-5 left-1 text-[11px] font-bold ${
                        isCenter
                          ? isStudio
                            ? "text-[#F5A88C]"
                            : "text-[#8F2F45]"
                          : textMuted
                      }`}
                    >
                      #{String(targetIdx + 1).padStart(2, "0")}
                    </span>
                    <PosterImage
                      theme={theme}
                      title={item.title}
                      originalTitle={item.originalTitle}
                      type={item.type}
                      genre={item.genre}
                      year={item.year}
                      posterUrl={item.posterUrl}
                      cleanOverlay
                      size="lg"
                      className={
                        isCenter
                          ? isStudio
                            ? "ring-2 ring-[#F09472] shadow-[0_24px_50px_rgba(0,0,0,0.7)]"
                            : "ring-2 ring-[#B84C63] shadow-[0_20px_40px_rgba(46,35,32,0.22)]"
                          : "shadow-xl"
                      }
                    />
                  </div>
                </button>
              );
            })}

            {/* Side Step Controls */}
            <button
              type="button"
              onClick={() => stepCoverflow(-1)}
              aria-label="이전 작품"
              className={`absolute left-2 top-1/2 -translate-y-1/2 z-30 flex h-10 w-10 items-center justify-center rounded-full border transition-all ${surfacePrimary} hover:border-[#F09472]`}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => stepCoverflow(1)}
              aria-label="다음 작품"
              className={`absolute right-2 top-1/2 -translate-y-1/2 z-30 flex h-10 w-10 items-center justify-center rounded-full border transition-all ${surfacePrimary} hover:border-[#F09472]`}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          {/* Center HUD Readout Strip */}
          <div
            className={`relative mt-2 grid grid-cols-12 items-center gap-4 rounded-xl border p-3.5 ${surfaceSubtle}`}
          >
            <div className="col-span-12 md:col-span-5 min-w-0">
              <div className={`flex items-center gap-2 text-[11px] font-mono-tabular ${textMuted}`}>
                <span className={isStudio ? "text-[#F5A88C] font-bold" : "text-[#8F2F45] font-bold"}>
                  RANK {String(safeIndex + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
                </span>
                {renderRankDelta(activeItem.rankDelta)}
                <span>·</span>
                <span className="truncate">{activeItem.platforms.join(" · ")}</span>
              </div>
              <h3 className="mt-0.5 font-display text-lg font-bold truncate">
                {activeItem.title}
              </h3>
              <p className={`text-xs truncate ${textMuted}`}>{activeItem.viewershipMetric}</p>
            </div>

            <div className="col-span-12 md:col-span-4 grid grid-cols-3 gap-2 text-center font-mono-tabular">
              <div className="rounded-lg border border-white/[0.08] bg-black/10 px-2 py-1.5">
                <div className={`text-[10px] ${textMuted}`}>재미 지수</div>
                <div className={`text-sm font-bold ${isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"}`}>
                  {activeItem.funScore}점
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-black/10 px-2 py-1.5">
                <div className={`text-[10px] ${textMuted}`}>몰입도</div>
                <div className="text-sm font-bold">{activeItem.axes.immersion}</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-black/10 px-2 py-1.5">
                <div className={`text-[10px] ${textMuted}`}>화제성</div>
                <div className="text-sm font-bold">{activeItem.popularityIndex}</div>
              </div>
            </div>

            <div className="col-span-12 md:col-span-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onToggleCompare(activeItem.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  activeIsCompared
                    ? "border-[#F09472] bg-[#F09472]/20"
                    : "border-white/15 hover:border-[#F09472]"
                }`}
              >
                {activeIsCompared ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {activeIsCompared ? "비교중" : "비교"}
              </button>
              <button
                type="button"
                onClick={() => onSelectItem(activeItem)}
                className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#E0647B] to-[#F09472] px-3.5 py-1.5 text-xs font-semibold text-white hover:brightness-110"
              >
                상세
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 3: EDITORIAL BENTO MATRIX (#1 HERO FEATURE + CRISP HIGH-RES TILES) */}
      {items.length > 0 && viewStyle === "bento" && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          {/* Lead #1 Flagship Feature Tile */}
          {items[0] && (
            <article
              className={`md:col-span-5 relative overflow-hidden rounded-2xl border p-4 flex flex-col justify-between ${surfacePrimary}`}
            >
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={() => onSelectItem(items[0])}
                  className="w-32 sm:w-36 shrink-0 focus:outline-none text-left"
                >
                  <PosterImage
                    theme={theme}
                    title={items[0].title}
                    originalTitle={items[0].originalTitle}
                    type={items[0].type}
                    genre={items[0].genre}
                    year={items[0].year}
                    posterUrl={items[0].posterUrl}
                    cleanOverlay
                    size="lg"
                  />
                </button>
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className={`flex items-center gap-2 text-xs font-mono-tabular ${textMuted}`}>
                      <span className={isStudio ? "text-[#F5A88C] font-bold" : "text-[#8F2F45] font-bold"}>
                        NO. 01
                      </span>
                      {renderRankDelta(items[0].rankDelta)}
                      <span>· 재미 {items[0].funScore}점</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectItem(items[0])}
                      className="mt-1 block w-full text-left font-display text-xl font-bold hover:text-[#F5A88C] truncate"
                    >
                      {items[0].title}
                    </button>
                    <p className={`text-xs ${textMuted}`}>
                      {items[0].platforms[0]} · {items[0].genre}
                    </p>
                    <p
                      className={`mt-2 text-xs leading-relaxed line-clamp-3 ${
                        isStudio ? "text-[#DFD2CC]" : "text-[#5C4C47]"
                      }`}
                    >
                      {items[0].criticSummary}
                    </p>
                    {items[0].sourceSummary && (
                      <p className={`mt-1 text-[10px] font-mono-tabular truncate ${isStudio ? "text-[#7DD3FC]" : "text-[#334866]"}`}>
                        출처: {items[0].sourceSummary}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectItem(items[0])}
                      className="rounded-lg bg-gradient-to-r from-[#E0647B] to-[#F09472] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      상세 리뷰
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCompare(items[0].id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs ${surfaceSubtle}`}
                    >
                      {comparedIds.includes(items[0].id) ? "비교중" : "+ 비교"}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          )}

          {/* Remaining High-Density Sleek Bento Rows */}
          <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {items.slice(1, isStudio ? 10 : 7).map((item, idx) => {
              const rank = idx + 2;
              const isCompared = comparedIds.includes(item.id);
              const watched = watchedMap.get(item.id);
              return (
                <article
                  key={item.id}
                  className={`group flex items-center gap-3 rounded-xl border p-2.5 transition-colors ${surfacePrimary} hover:border-[#F09472]/60`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectItem(item)}
                    className="w-16 shrink-0 focus:outline-none text-left"
                  >
                    <PosterImage
                      theme={theme}
                      title={item.title}
                      originalTitle={item.originalTitle}
                      type={item.type}
                      genre={item.genre}
                      year={item.year}
                      posterUrl={item.posterUrl}
                      cleanOverlay
                      size="sm"
                    />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`flex items-center justify-between text-[10px] font-mono-tabular ${textMuted}`}>
                      <span className="font-bold">#{String(rank).padStart(2, "0")}</span>
                      <span className={isStudio ? "text-[#F5A88C] font-semibold" : "text-[#8F2F45] font-semibold"}>
                        재미 {item.funScore}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectItem(item)}
                      className="mt-0.5 block w-full text-left font-display text-xs font-bold truncate hover:text-[#F5A88C]"
                    >
                      {item.title}
                    </button>
                    <div className={`text-[10px] truncate ${textMuted}`}>
                      {item.platforms[0]} · {item.genre}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px]">
                      <button
                        type="button"
                        onClick={() => onToggleCompare(item.id)}
                        className={isCompared ? "text-[#F09472] font-semibold" : textMuted}
                      >
                        {isCompared ? "✓ 비교중" : "+ 비교"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className={textMuted}
                      >
                        {watched ? `★ ${watched.userRating.toFixed(1)}` : "상세"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
