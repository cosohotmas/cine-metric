import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cuboid,
  LayoutGrid,
  Plus,
  Radar,
  Search,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import type { GenreOption, MediaItem, PlatformName, WatchedEntry } from "../types/media";
import type { ChartSortBy, ChartSourceFilter } from "./FuturisticChartBoard";
import { GENRE_OPTIONS, PLATFORM_OPTIONS } from "../data/koreanCatalog";
import { PosterImage } from "./PosterImage";

interface MobileSpatialCarouselProps {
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
  parallaxRef: React.MutableRefObject<{ x: number; y: number }>;
}

const MINI_AXES: Array<{ key: keyof MediaItem["axes"]; label: string }> = [
  { key: "immersion", label: "몰입" },
  { key: "tension", label: "긴장" },
  { key: "pacing", label: "템포" },
  { key: "humor", label: "유쾌" },
  { key: "emotion", label: "여운" },
  { key: "rewatch", label: "재시청" },
];

function MiniHoloRadar({ axes }: { axes: MediaItem["axes"] }) {
  const cx = 34;
  const cy = 34;
  const maxR = 23;
  const pts = MINI_AXES.map((a, idx) => {
    const angle = (Math.PI * 2 * idx) / MINI_AXES.length - Math.PI / 2;
    const r = (Math.max(15, Math.min(100, axes[a.key])) / 100) * maxR;
    return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");

  const outerPts = MINI_AXES.map((_, idx) => {
    const angle = (Math.PI * 2 * idx) / MINI_AXES.length - Math.PI / 2;
    return `${(cx + maxR * Math.cos(angle)).toFixed(1)},${(cy + maxR * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");

  return (
    <svg viewBox="0 0 68 68" className="h-14 w-14 shrink-0">
      <polygon
        points={outerPts}
        fill="rgba(56,189,248,0.06)"
        stroke="rgba(56,189,248,0.28)"
        strokeWidth="0.9"
      />
      <circle
        cx={cx}
        cy={cy}
        r={maxR * 0.55}
        fill="none"
        stroke="rgba(255,255,255,0.12)"
        strokeDasharray="2 2"
      />
      <polygon
        points={pts}
        fill="rgba(56,189,248,0.34)"
        stroke="#38BDF8"
        strokeWidth="1.4"
      />
    </svg>
  );
}

export const MobileSpatialCarousel: React.FC<MobileSpatialCarouselProps> = ({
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
  parallaxRef,
}) => {
  const [viewMode, setViewMode] = useState<"spatial" | "list">("spatial");
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    setActiveIndex(0);
  }, [sourceFilter, gridPlatform, gridGenre, sortBy, gridSearch]);

  const safeIdx = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;
  const activeItem = items[safeIdx] ?? null;

  // Floating offset as continuous index delta for silky 3D motion during finger swipe
  const fractionalDelta = dragOffsetPx / 170;

  const visibleSlots = useMemo(() => {
    const slots: Array<{ item: MediaItem; idx: number; offset: number }> = [];
    for (let i = 0; i < items.length; i++) {
      const offset = i - safeIdx + fractionalDelta;
      if (Math.abs(offset) <= 3.35) {
        slots.push({ item: items[i], idx: i, offset });
      }
    }
    return slots;
  }, [items, safeIdx, fractionalDelta]);

  const stepTo = (next: number) => {
    if (items.length === 0) return;
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    setActiveIndex(clamped);
    parallaxRef.current.x = (clamped % 5) * 0.16 - 0.32;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (Math.hypot(dx, dy) > 8) {
      state.moved = true;
      suppressClickRef.current = true;
    }
    setDragOffsetPx(dx);
    parallaxRef.current.x = Math.max(-1.1, Math.min(1.1, -dx / 180));
    parallaxRef.current.y = Math.max(-0.5, Math.min(0.5, dy / 260));
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release
      }
    }
    const state = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);

    if (state?.moved) {
      const steps = Math.round(-dragOffsetPx / 95);
      if (steps !== 0) {
        stepTo(safeIdx + steps);
      }
    }
    setDragOffsetPx(0);
    parallaxRef.current.y = 0;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);
  };

  const activeWatched = activeItem ? watchedMap.get(activeItem.id) : undefined;
  const activeCompared = activeItem ? comparedIds.includes(activeItem.id) : false;

  return (
    <div className="space-y-3 holo-stage">
      {/* Compact Spatial Filter Strip */}
      <div className="holo-panel rounded-2xl p-2.5 space-y-2">
        <span aria-hidden="true" className="holo-corner-tl" />
        <span aria-hidden="true" className="holo-corner-tr" />
        <span aria-hidden="true" className="holo-corner-bl" />
        <span aria-hidden="true" className="holo-corner-br" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {[
              { id: "all", label: "전체" },
              { id: "kobis", label: "KOBIS" },
              { id: "ott", label: "OTT" },
              { id: "archive20y", label: "20년 명작" },
            ].map((tab) => {
              const active = sourceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSourceFilterChange(tab.id as ChartSourceFilter)}
                  className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                      : "text-[#C9B8B0] hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 rounded-full border border-white/12 bg-[#0E090E] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("spatial")}
              aria-label="3D 공간 캐러셀"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                viewMode === "spatial"
                  ? "bg-[#38BDF8]/25 text-[#7DD3FC]"
                  : "text-[#A8968E]"
              }`}
            >
              <Cuboid className="h-3.5 w-3.5" />
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="리스트 보기"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                viewMode === "list"
                  ? "bg-white/15 text-white"
                  : "text-[#A8968E]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              목록
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="h-3.5 w-3.5 text-[#9A8880] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={gridSearch}
              onChange={(e) => onGridSearchChange(e.target.value)}
              placeholder="20년 아카이브·박스오피스 검색..."
              className="w-full rounded-full border border-white/12 bg-[#0E090E]/90 pl-8 pr-8 py-1.5 text-xs text-[#FAF3EE] placeholder:text-[#9A8880] focus:border-[#38BDF8]/60 focus:outline-none"
            />
            {gridSearch && (
              <button
                type="button"
                onClick={() => onGridSearchChange("")}
                aria-label="검색어 지우기"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A8880]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className="min-h-[34px] rounded-full border border-white/12 bg-white/[0.04] px-3 text-[11px] text-[#DFD2CC] whitespace-nowrap shrink-0"
          >
            {showMoreFilters ? "필터 닫기" : "세부 필터"}
          </button>
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10 text-[11px]">
            <select
              value={gridPlatform}
              onChange={(e) => onGridPlatformChange(e.target.value as "전체" | PlatformName)}
              aria-label="플랫폼 필터"
              className="rounded-lg border border-white/12 bg-[#0E090E] px-2 py-1.5 text-[#FAF3EE]"
            >
              {PLATFORM_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p === "전체" ? "전체 플랫폼" : p}
                </option>
              ))}
            </select>
            <select
              value={gridGenre}
              onChange={(e) => onGridGenreChange(e.target.value as GenreOption)}
              aria-label="장르 필터"
              className="rounded-lg border border-white/12 bg-[#0E090E] px-2 py-1.5 text-[#FAF3EE]"
            >
              {GENRE_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g === "전체" ? "전체 장르" : g}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => onSortByChange(e.target.value as ChartSortBy)}
              aria-label="정렬 기준"
              className="rounded-lg border border-white/12 bg-[#0E090E] px-2 py-1.5 text-[#FAF3EE]"
            >
              <option value="popularity">화제성순</option>
              <option value="fun">재미순</option>
              <option value="immersion">몰입순</option>
            </select>
          </div>
        )}
      </div>

      {/* Empty State */}
      {items.length === 0 && (
        <div className="holo-panel rounded-2xl p-8 text-center space-y-2">
          <span aria-hidden="true" className="holo-corner-tl" />
          <span aria-hidden="true" className="holo-corner-tr" />
          <p className="font-display text-sm font-bold text-[#FAF3EE]">
            조건에 맞는 작품이 없습니다
          </p>
          <p className="text-xs text-[#B8A59E]">
            필터나 검색어를 초기화하면 전체 20년 DB와 실시간 차트를 볼 수 있습니다.
          </p>
        </div>
      )}

      {/* MODE A: 3D FLOATING SPATIAL CAROUSEL */}
      {items.length > 0 && viewMode === "spatial" && activeItem && (
        <div className="space-y-3">
          {/* 3D Floating Stage */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            className="relative h-[335px] w-full overflow-hidden select-none touch-pan-y cursor-grab active:cursor-grabbing"
            style={{ perspective: "1050px" }}
          >
            {/* Holographic Floor Projection Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 bottom-3 -translate-x-1/2 h-16 w-64 rounded-full"
              style={{
                background:
                  "radial-gradient(ellipse at center, rgba(56,189,248,0.28) 0%, rgba(224,100,123,0.16) 48%, transparent 75%)",
                transform: "translateX(-50%) rotateX(72deg)",
              }}
            />

            <div
              className="relative h-full w-full flex items-center justify-center"
              style={{ transformStyle: "preserve-3d" }}
            >
              {visibleSlots.map(({ item, idx, offset }) => {
                const abs = Math.abs(offset);
                const isFront = abs < 0.48;
                const tx = offset * 136;
                const tz = -abs * 115 + (isFront ? 36 : -10);
                const ry = Math.max(-44, Math.min(44, -offset * 24));
                const scale = Math.max(0.62, 1 - abs * 0.14);
                const opacity = Math.max(0.24, 1 - abs * 0.28);
                const zIndex = Math.round(50 - abs * 10);

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      if (idx === safeIdx) {
                        onSelectItem(item);
                      } else {
                        stepTo(idx);
                      }
                    }}
                    style={{
                      transform: `translate3d(${tx.toFixed(1)}px, ${(abs * 8).toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(1)}deg) scale(${scale.toFixed(3)})`,
                      opacity,
                      zIndex,
                      transition: isDragging
                        ? "none"
                        : "transform 420ms cubic-bezier(0.16, 1, 0.3, 1), opacity 300ms ease",
                    }}
                    className={`absolute w-[184px] rounded-2xl border p-2 text-left shadow-[0_22px_50px_rgba(0,0,0,0.68)] ${
                      isFront
                        ? "border-[#38BDF8]/65 bg-[#16101B]/95"
                        : "border-white/15 bg-[#120D15]/88"
                    }`}
                  >
                    <div className="relative overflow-hidden rounded-xl">
                      <PosterImage
                        theme="studio"
                        title={item.title}
                        originalTitle={item.originalTitle}
                        type={item.type}
                        genre={item.genre}
                        year={item.year}
                        posterUrl={item.posterUrl}
                        cleanOverlay
                        size="md"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0D0810] via-[#0D0810]/65 to-transparent" />
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between text-xs">
                        <span className="font-mono-tabular font-bold text-[#7DD3FC]">
                          #{String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="font-mono-tabular font-bold text-[#F5A88C]">
                          재미 {item.funScore}
                        </span>
                      </div>
                    </div>

                    {isFront && (
                      <div className="mt-2 px-1 flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="font-display text-sm font-bold text-[#FAF3EE] truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] text-[#B8A59E] truncate">
                            {item.year} · {item.platforms[0]}
                          </div>
                        </div>
                        <MiniHoloRadar axes={item.axes} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Focused Work Floating Telemetry Deck + Zoom-In Action */}
          <div className="holo-panel rounded-2xl p-3.5 space-y-3">
            <span aria-hidden="true" className="holo-corner-tl" />
            <span aria-hidden="true" className="holo-corner-tr" />
            <span aria-hidden="true" className="holo-corner-bl" />
            <span aria-hidden="true" className="holo-corner-br" />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#9AA6BD]">
                  <span>{activeItem.type}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeItem.genre}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{activeItem.year}</span>
                  {activeItem.rankDelta !== undefined && activeItem.rankDelta !== 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center font-mono-tabular font-semibold ${
                          activeItem.rankDelta > 0 ? "text-[#88D49E]" : "text-[#F09472]"
                        }`}
                      >
                        {activeItem.rankDelta > 0 ? (
                          <TrendingUp className="h-3 w-3 mr-0.5" />
                        ) : (
                          <TrendingDown className="h-3 w-3 mr-0.5" />
                        )}
                        {Math.abs(activeItem.rankDelta)}
                      </span>
                    </>
                  )}
                </div>
                <h3 className="mt-0.5 font-display text-lg font-bold text-[#FAF3EE] truncate">
                  {activeItem.title}
                </h3>
                <p className="text-xs font-mono-tabular text-[#DFD2CC] truncate">
                  {activeItem.viewershipMetric}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => stepTo(safeIdx - 1)}
                  disabled={safeIdx === 0}
                  aria-label="이전 작품"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#FAF3EE] disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepTo(safeIdx + 1)}
                  disabled={safeIdx >= items.length - 1}
                  aria-label="다음 작품"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#FAF3EE] disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[#D7DFEC] line-clamp-2">
              {activeItem.criticSummary}
            </p>

            {/* Primary Thumb Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectItem(activeItem)}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#38BDF8] via-[#818CF8] to-[#E0647B] px-4 py-2.5 text-xs font-bold text-white shadow-[0_10px_28px_rgba(56,189,248,0.28)] active:scale-[0.98] transition-transform"
              >
                <Radar className="h-4 w-4" />
                3D 홀로그램 공간으로 줌인
              </button>

              <button
                type="button"
                onClick={() => onToggleCompare(activeItem.id)}
                className={`min-h-[44px] inline-flex items-center gap-1 rounded-full border px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                  activeCompared
                    ? "border-[#F09472]/70 bg-[#F09472]/20 text-[#FAF3EE]"
                    : "border-white/18 bg-white/[0.06] text-[#DFD2CC]"
                }`}
              >
                {activeCompared ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {activeCompared ? "비교중" : "비교"}
              </button>
            </div>

            {activeWatched && (
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-[#F5C068]">
                <span>내 시청 기록에 등록됨</span>
                <span className="inline-flex items-center gap-1 font-mono-tabular font-bold">
                  <Star className="h-3 w-3 fill-[#F5C068]" />
                  {activeWatched.userRating.toFixed(1)}
                </span>
              </div>
            )}

            {/* Quick Spatial Index Scrubber */}
            <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-[#9A8880]">
              <span>좌우 스와이프로 3D 캐러셀 회전 · 가운데 포스터 탭 시 3D 줌인</span>
              <span className="font-mono-tabular text-[#7DD3FC] shrink-0">
                {safeIdx + 1} / {items.length}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MODE B: COMPACT GRID LIST FOR RAPID TEXT SCANNING */}
      {items.length > 0 && viewMode === "list" && (
        <div className="space-y-2">
          {items.map((item, idx) => {
            const isCompared = comparedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className="holo-panel flex items-center gap-3 rounded-2xl p-2.5"
              >
                <button
                  type="button"
                  onClick={() => onSelectItem(item)}
                  className="w-14 shrink-0"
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
                <button
                  type="button"
                  onClick={() => onSelectItem(item)}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="text-[10px] text-[#9AA6BD] font-mono-tabular">
                    #{String(idx + 1).padStart(2, "0")} · {item.platforms[0]} · {item.year}
                  </div>
                  <div className="font-display text-sm font-bold text-[#FAF3EE] truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[#DFD2CC] truncate">
                    {item.genre} · 재미 {item.funScore} · 화제 {item.popularityIndex}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleCompare(item.id)}
                  aria-label={`${item.title} 비교함 토글`}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full border ${
                    isCompared
                      ? "border-[#38BDF8]/60 bg-[#38BDF8]/20 text-[#7DD3FC]"
                      : "border-white/15 bg-white/[0.05] text-[#C9B8B0]"
                  }`}
                >
                  {isCompared ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
