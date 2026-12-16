import React, { useEffect, useId, useMemo, useState } from "react";
import {
  X,
  Star,
  ExternalLink,
  Plus,
  Check,
  ThumbsUp,
  AlertCircle,
  Radar,
  RotateCw,
  Sparkles,
} from "lucide-react";
import type { MediaItem, RagEvidenceRef, TasteAxes, WatchedEntry } from "../types/media";
import { NATIONAL_AVG_AXES } from "../data/koreanCatalog";
import { PosterImage } from "./PosterImage";
import { NearbyTheaterLocator } from "./NearbyTheaterLocator";
import { CommerceAndChannelSection } from "./CommerceAndChannelSection";

interface DetailModalProps {
  item: MediaItem;
  watchedEntry?: WatchedEntry;
  userAxes?: TasteAxes;
  isCompared: boolean;
  onClose: () => void;
  onToggleCompare: (itemId: string) => void;
  onSaveWatchRating: (itemId: string, rating: number) => void;
  onRemoveWatchRating: (itemId: string) => void;
  onDeepSearchReview: (title: string) => void;
}

const AXIS_LABELS: Array<{ key: keyof TasteAxes; label: string; desc: string }> = [
  { key: "immersion", label: "몰입도", desc: "서사 흡인력 및 정주행 집중도" },
  { key: "tension", label: "긴장감", desc: "서스펜스·반전·스릴 강도" },
  { key: "pacing", label: "전개 속도", desc: "컷 호흡과 사건 전개 밀도" },
  { key: "humor", label: "유쾌함", desc: "위트·코미디·긴장 완화 밸런스" },
  { key: "emotion", label: "감동·여운", desc: "인물 서사와 엔딩 잔향 깊이" },
  { key: "rewatch", label: "재시청", desc: "N차 관람·명대사·소장 가치" },
];

const CHUNK_TYPE_LABELS: Record<RagEvidenceRef["chunkType"], string> = {
  kobis_stat: "KOBIS 흥행 통계",
  overview: "작품 사실 DB",
  review_quote: "실관람 리뷰",
  pros_cons: "장단점 요약",
  web_grounding: "실시간 웹 근거",
  kmdb_archive: "한국영상자료원 KMDb",
  tmdb_meta: "TMDB 공식 메타·OTT",
  netflix_top10: "Netflix 공식 TOP 10",
};

export const DetailModal: React.FC<DetailModalProps> = ({
  item,
  watchedEntry,
  userAxes,
  isCompared,
  onClose,
  onToggleCompare,
  onSaveWatchRating,
  onRemoveWatchRating,
  onDeepSearchReview,
}) => {
  const uid = useId().replace(/:/g, "");
  const [draftRating, setDraftRating] = useState<number>(watchedEntry?.userRating ?? 4.5);
  const [hoveredAxis, setHoveredAxis] = useState<keyof TasteAxes | null>(null);
  const [showUserOverlay, setShowUserOverlay] = useState(Boolean(userAxes));
  const [showNationalOverlay, setShowNationalOverlay] = useState(true);
  const [scanCycle, setScanCycle] = useState(0);
  const [deployProgress, setDeployProgress] = useState(0);

  useEffect(() => {
    setDraftRating(watchedEntry?.userRating ?? 4.5);
  }, [item.id, watchedEntry?.userRating]);

  // Dynamic holographic expansion of radar telemetry polygon on open or rescan
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDeployProgress(1);
      return;
    }
    setDeployProgress(0.06);
    let raf = 0;
    const start = performance.now();
    const duration = 680;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Elastic cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      setDeployProgress(eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [item.id, scanCycle]);

  // Taste sync percentage relative to userAxes
  const syncRate = useMemo(() => {
    if (!userAxes) return item.funScore;
    let totalDiff = 0;
    for (const a of AXIS_LABELS) {
      totalDiff += Math.abs(item.axes[a.key] - userAxes[a.key]);
    }
    const avgDiff = totalDiff / AXIS_LABELS.length;
    return Math.round(Math.max(68, Math.min(99, 100 - avgDiff * 0.85)));
  }, [item, userAxes]);

  const size = 430;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 148;
  const levels = [25, 50, 75, 100];

  const getPoint = (index: number, value: number, scaleFactor = 1) => {
    const angle = (Math.PI * 2 * index) / AXIS_LABELS.length - Math.PI / 2;
    const r = ((Math.max(0, Math.min(100, value)) / 100) * maxR) * scaleFactor;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      angle,
    };
  };

  const toPolygonPoints = (axes: TasteAxes, scaleFactor = 1) =>
    AXIS_LABELS.map((ax, idx) => {
      const pt = getPoint(idx, axes[ax.key], scaleFactor);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }).join(" ");

  const activeAxisInfo = AXIS_LABELS.find((a) => a.key === hoveredAxis) ?? AXIS_LABELS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06070B]/82 backdrop-blur-md p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        key={`${item.id}-${scanCycle}`}
        className="animate-radar-deploy relative max-h-[93vh] w-full max-w-6xl overflow-y-auto rounded-3xl border border-[#38BDF8]/30 bg-[#0B0D15]/98 text-[#F4F6FA] shadow-[0_30px_110px_rgba(0,0,0,0.85),0_0_55px_rgba(56,189,248,0.12)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient Holographic Grid & Radial Stage Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            background:
              "radial-gradient(circle at 72% 28%, rgba(56, 189, 248, 0.14), transparent 52%), radial-gradient(circle at 20% 20%, rgba(224, 100, 123, 0.14), transparent 48%)",
          }}
        />

        {/* Animated Top-to-Bottom Laser Scanline Sweep on Open */}
        <div
          aria-hidden="true"
          className="animate-radar-laser-scan pointer-events-none absolute inset-x-0 top-0 z-30 h-24 bg-gradient-to-b from-transparent via-[#38BDF8]/22 to-transparent border-b border-[#38BDF8]/65"
        />

        {/* Corner HUD Brackets */}
        <div aria-hidden="true" className="pointer-events-none absolute top-3 left-3 h-5 w-5 border-t-2 border-l-2 border-[#38BDF8]/60 rounded-tl-lg" />
        <div aria-hidden="true" className="pointer-events-none absolute top-3 right-3 h-5 w-5 border-t-2 border-r-2 border-[#38BDF8]/60 rounded-tr-lg" />
        <div aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 h-5 w-5 border-b-2 border-l-2 border-[#F09472]/60 rounded-bl-lg" />
        <div aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 h-5 w-5 border-b-2 border-r-2 border-[#F09472]/60 rounded-br-lg" />

        {/* Top Futuristic Telemetry Header Bar */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-[#0B0D15]/94 px-4 sm:px-6 py-3 sm:py-3.5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/45 bg-[#38BDF8]/12 px-2.5 sm:px-3 py-1 font-mono-tabular text-[11px] font-bold text-[#7DD3FC]">
              <Radar className="h-3.5 w-3.5" />
              HOLO TELEMETRY · 6축 감성 레이더
            </span>
            <span className="font-mono-tabular text-[#A7B2C6]">
              {item.type} · {item.genre} · {item.year} · {item.runtimeLabel}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScanCycle((c) => c + 1)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-3 py-1 text-[11px] font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/20 transition-colors"
            >
              <RotateCw className="h-3 w-3" />
              레이더 재스캔
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="rounded-full border border-white/15 bg-white/[0.06] p-1.5 text-[#C7D0E0] hover:border-[#F09472]/60 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Hero Console: Left Metadata & Actions + Right GIANT Dynamic Holo Radar */}
        <div className="relative z-10 p-4 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-7 items-center">
            {/* LEFT 5 COLS: Poster HUD Frame + Metrics + Watchlist Rating */}
            <div className="lg:col-span-5 space-y-5">
              <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-center sm:items-start">
                <div className="relative w-36 sm:w-40 shrink-0 rounded-2xl p-1 border border-[#38BDF8]/35 bg-[#121624] shadow-[0_18px_45px_rgba(0,0,0,0.6)]">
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
                  <div className="mt-1.5 flex items-center justify-between px-1.5 pb-0.5 font-mono-tabular text-[10px]">
                    <span className="text-[#7DD3FC]">취향 싱크</span>
                    <span className="font-bold text-[#34D399]">{syncRate}%</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                      {item.title}
                    </h2>
                    <p className="text-xs text-[#9AA6BD] mt-0.5 truncate">{item.originalTitle}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="rounded-xl border border-[#F09472]/35 bg-[#F09472]/10 px-3 py-2">
                      <div className="text-[10px] text-[#F5C0A9]">종합 재미 지수</div>
                      <div className="font-mono-tabular text-xl font-bold text-[#F09472]">
                        {item.funScore}
                        <span className="text-[11px] font-normal text-[#C9B8B0]"> /100</span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-2">
                      <div className="text-[10px] text-[#BAE6FD]">국내 화제성</div>
                      <div className="font-mono-tabular text-xl font-bold text-[#38BDF8]">
                        {item.popularityIndex}
                        <span className="text-[11px] font-normal text-[#9AA6BD]"> /100</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs space-y-1">
                    <div>
                      <span className="text-[#9AA6BD]">시청률·흥행: </span>
                      <span className="font-semibold text-white">{item.viewershipMetric}</span>
                    </div>
                    {item.netflixTop10Meta && (
                      <div className="text-[11px] font-mono-tabular text-[#FB7185]">
                        Netflix 한국 공식 TOP 10 · {item.netflixTop10Meta.category} {item.netflixTop10Meta.rank}위 ({item.netflixTop10Meta.weeksInTop10}주 진입)
                      </div>
                    )}
                    {item.tmdbMeta && item.tmdbMeta.voteAverage > 0 && (
                      <div className="text-[11px] font-mono-tabular text-[#F5C068]">
                        TMDB 공식 평점 ★{item.tmdbMeta.voteAverage}/10 · 참여 {item.tmdbMeta.voteCount.toLocaleString()}명
                      </div>
                    )}
                    {(item.sourceSummary || item.verifiedAt) && (
                      <div className="text-[11px] font-mono-tabular text-[#7DD3FC] truncate">
                        출처: {item.sourceSummary || "CineMetric 사실 DB"}
                        {item.verifiedAt ? ` · 검증 ${item.verifiedAt}` : ""}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#D7DFEC] border-l-2 border-[#38BDF8]/60 pl-3.5">
                {item.criticSummary}
              </p>

              <div className="text-xs text-[#9AA6BD] flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  플랫폼: <strong className="text-[#F4F6FA]">{item.platforms.join(" · ")}</strong>
                </span>
                <span className="opacity-30">|</span>
                <span>
                  추천 상황: <strong className="text-[#F4F6FA]">{item.situations.join(" · ")}</strong>
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onToggleCompare(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    isCompared
                      ? "bg-[#38BDF8] text-[#071018]"
                      : "border border-white/20 bg-white/[0.06] text-[#E2E8F0] hover:border-[#38BDF8]/60 hover:text-white"
                  }`}
                >
                  {isCompared ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {isCompared ? "그래프 비교중" : "재미 순위 비교함 담기"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDeepSearchReview(item.title);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap shadow-[0_8px_24px_rgba(224,100,123,0.3)]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  실시간 웹 리뷰 검색 분석
                </button>
              </div>

              {/* Personal Watch Log Star Rating Deck */}
              <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-white">내 시청 기록장에 별점 남기기</div>
                  <p className="text-[11px] text-[#9AA6BD] mt-0.5">
                    성향 레이더와 AI 맞춤 추천에 즉시 반영됩니다.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setDraftRating(star)}
                        className="p-0.5 hover:scale-110 transition-transform"
                        aria-label={`${star}점`}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            draftRating >= star
                              ? "fill-[#F5C068] text-[#F5C068]"
                              : "text-white/20"
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-1.5 font-mono-tabular text-xs font-bold text-[#F5C068]">
                      {draftRating.toFixed(1)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSaveWatchRating(item.id, draftRating)}
                    className="rounded-full bg-white text-[#0B0D15] px-3.5 py-1.5 text-xs font-bold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
                  >
                    {watchedEntry ? "평점 수정" : "시청 기록"}
                  </button>
                  {watchedEntry && (
                    <button
                      type="button"
                      onClick={() => onRemoveWatchRating(item.id)}
                      className="text-[11px] text-[#9AA6BD] hover:text-[#F09472] transition-colors"
                    >
                      삭제
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT 7 COLS: HUGE DYNAMIC FUTURISTIC 6-AXIS POLAR RADAR */}
            <div className="lg:col-span-7 rounded-2xl border border-[#38BDF8]/25 bg-[#0E121D]/90 p-5 sm:p-6 flex flex-col justify-between gap-3 relative overflow-hidden">
              {/* Top Radar Controls & Overlay Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                  <span className="font-display text-sm font-bold text-white">
                    {item.title} · 다이내믹 6축 텔레메트리 레이더
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {userAxes && (
                    <button
                      type="button"
                      onClick={() => setShowUserOverlay((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors ${
                        showUserOverlay
                          ? "border-[#E0647B]/65 bg-[#E0647B]/18 text-[#FCD8DF]"
                          : "border-white/15 text-[#9AA6BD] hover:text-white"
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full bg-[#E0647B]" />
                      내 시청 성향
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNationalOverlay((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors ${
                      showNationalOverlay
                        ? "border-white/35 bg-white/10 text-white"
                        : "border-white/15 text-[#9AA6BD] hover:text-white"
                    }`}
                  >
                    <span className="h-0.5 w-3 border-t-2 border-dashed border-white/60" />
                    국내 평균
                  </button>
                </div>
              </div>

              {/* Giant SVG Dynamic Holo Radar */}
              <div className="relative mx-auto w-full max-w-[470px]">
                <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto overflow-visible">
                  <defs>
                    <radialGradient id={`holo-bg-${uid}`} cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.16" />
                      <stop offset="65%" stopColor="#38BDF8" stopOpacity="0.04" />
                      <stop offset="100%" stopColor="#0B0D15" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id={`holo-poly-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.46" />
                      <stop offset="55%" stopColor="#818CF8" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#F09472" stopOpacity="0.34" />
                    </linearGradient>
                    <linearGradient id={`sweep-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.0" />
                      <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.26" />
                    </linearGradient>
                  </defs>

                  {/* Ambient Polar Halo */}
                  <circle cx={cx} cy={cy} r={maxR + 18} fill={`url(#holo-bg-${uid})`} />

                  {/* Outer Calibrated Degree Ring */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={maxR + 14}
                    fill="none"
                    stroke="rgba(56, 189, 248, 0.2)"
                    strokeDasharray="2 6"
                  />
                  {Array.from({ length: 36 }).map((_, tickIdx) => {
                    const rad = (Math.PI * 2 * tickIdx) / 36;
                    const r1 = maxR + 10;
                    const r2 = tickIdx % 3 === 0 ? maxR + 18 : maxR + 14;
                    return (
                      <line
                        key={tickIdx}
                        x1={cx + r1 * Math.cos(rad)}
                        y1={cy + r1 * Math.sin(rad)}
                        x2={cx + r2 * Math.cos(rad)}
                        y2={cy + r2 * Math.sin(rad)}
                        stroke={tickIdx % 3 === 0 ? "rgba(56, 189, 248, 0.5)" : "rgba(255,255,255,0.14)"}
                        strokeWidth={tickIdx % 3 === 0 ? 1.4 : 0.8}
                      />
                    );
                  })}

                  {/* Concentric Circular & Hexagonal Telemetry Rings */}
                  {levels.map((lvl) => {
                    const r = (lvl / 100) * maxR;
                    const pts = AXIS_LABELS.map((_, idx) => {
                      const pt = getPoint(idx, lvl);
                      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                    }).join(" ");
                    return (
                      <g key={lvl}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r}
                          fill="none"
                          stroke="rgba(56, 189, 248, 0.1)"
                          strokeDasharray="3 5"
                        />
                        <polygon
                          points={pts}
                          fill="none"
                          stroke={lvl === 100 ? "rgba(56, 189, 248, 0.35)" : "rgba(255, 255, 255, 0.12)"}
                          strokeWidth={lvl === 100 ? 1.3 : 1}
                        />
                        <text
                          x={cx + 5}
                          y={cy - r + 4}
                          className="text-[9px] font-mono-tabular fill-[#7DD3FC]/70"
                        >
                          {lvl}
                        </text>
                      </g>
                    );
                  })}

                  {/* Rotating 360° Polar Radar Sweep Beam */}
                  <g className="animate-radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
                    <path
                      d={`M ${cx} ${cy} L ${cx} ${cy - maxR - 8} A ${maxR + 8} ${maxR + 8} 0 0 1 ${
                        cx + (maxR + 8) * Math.sin(Math.PI / 4)
                      } ${cy - (maxR + 8) * Math.cos(Math.PI / 4)} Z`}
                      fill={`url(#sweep-grad-${uid})`}
                    />
                    <line
                      x1={cx}
                      y1={cy}
                      x2={cx + (maxR + 8) * Math.sin(Math.PI / 4)}
                      y2={cy - (maxR + 8) * Math.cos(Math.PI / 4)}
                      stroke="#38BDF8"
                      strokeOpacity={0.55}
                      strokeWidth={1.4}
                    />
                  </g>

                  {/* Center Expanding Sonar Pulse Ring */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={28}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={1.2}
                    className="animate-radar-pulse-ring"
                    style={{ transformOrigin: `${cx}px ${cy}px` }}
                  />

                  {/* Axis Spokes + Interactive Vertex Labels */}
                  {AXIS_LABELS.map((ax, idx) => {
                    const outer = getPoint(idx, 100);
                    const labelPos = getPoint(idx, 128);
                    const isFocused = activeAxisInfo.key === ax.key;
                    const val = item.axes[ax.key];
                    return (
                      <g key={ax.key}>
                        <line
                          x1={cx}
                          y1={cy}
                          x2={outer.x}
                          y2={outer.y}
                          stroke={isFocused ? "rgba(56, 189, 248, 0.85)" : "rgba(255, 255, 255, 0.14)"}
                          strokeWidth={isFocused ? 1.6 : 1}
                        />
                        <g
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredAxis(ax.key)}
                          onMouseLeave={() => setHoveredAxis(null)}
                          onClick={() => setHoveredAxis(ax.key)}
                        >
                          <text
                            x={labelPos.x}
                            y={labelPos.y - 6}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            className={`text-[12.5px] font-bold transition-colors ${
                              isFocused ? "fill-[#7DD3FC]" : "fill-[#E2E8F0]"
                            }`}
                          >
                            {ax.label}
                          </text>
                          <text
                            x={labelPos.x}
                            y={labelPos.y + 10}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            className={`text-[11px] font-mono-tabular font-bold ${
                              isFocused ? "fill-[#F09472]" : "fill-[#38BDF8]"
                            }`}
                          >
                            {val}
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {/* National Baseline Polygon */}
                  {showNationalOverlay && (
                    <polygon
                      points={toPolygonPoints(NATIONAL_AVG_AXES)}
                      fill="rgba(255,255,255,0.03)"
                      stroke="rgba(255,255,255,0.38)"
                      strokeWidth={1.3}
                      strokeDasharray="4 4"
                    />
                  )}

                  {/* User Taste Comparison Polygon */}
                  {userAxes && showUserOverlay && (
                    <polygon
                      points={toPolygonPoints(userAxes)}
                      fill="rgba(224, 100, 123, 0.12)"
                      stroke="#E0647B"
                      strokeWidth={1.8}
                      strokeDasharray="5 3"
                    />
                  )}

                  {/* Item's Dynamic Deployed Holo Polygon */}
                  <polygon
                    points={toPolygonPoints(item.axes, deployProgress)}
                    fill={`url(#holo-poly-${uid})`}
                    stroke="#38BDF8"
                    strokeWidth={2.5}
                  />

                  {/* Glowing Interactive Vertices */}
                  {AXIS_LABELS.map((ax, idx) => {
                    const pt = getPoint(idx, item.axes[ax.key], deployProgress);
                    const isFocused = activeAxisInfo.key === ax.key;
                    return (
                      <g
                        key={`v-${ax.key}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredAxis(ax.key)}
                        onMouseLeave={() => setHoveredAxis(null)}
                      >
                        {isFocused && (
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={10}
                            fill="#38BDF8"
                            fillOpacity={0.28}
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isFocused ? 6 : 4.5}
                          fill={isFocused ? "#F09472" : "#38BDF8"}
                          stroke="#0B0D15"
                          strokeWidth={2}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Active Axis Live Telemetry Readout Bar */}
              <div className="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[#7DD3FC]">{activeAxisInfo.label}</span>
                  <span className="mx-2 text-white/25">·</span>
                  <span className="text-[#CBD5E1]">{activeAxisInfo.desc}</span>
                </div>
                <div className="font-mono-tabular flex items-center gap-3 shrink-0">
                  <span className="text-white font-bold">
                    작품 {item.axes[activeAxisInfo.key]}점
                  </span>
                  {userAxes && (
                    <span
                      className={`font-semibold ${
                        item.axes[activeAxisInfo.key] >= userAxes[activeAxisInfo.key]
                          ? "text-[#34D399]"
                          : "text-[#F09472]"
                      }`}
                    >
                      내 취향 {userAxes[activeAxisInfo.key]} (
                      {item.axes[activeAxisInfo.key] - userAxes[activeAxisInfo.key] >= 0 ? "+" : ""}
                      {item.axes[activeAxisInfo.key] - userAxes[activeAxisInfo.key]})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 6-Axis Interactive Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {AXIS_LABELS.map((ax) => {
              const val = item.axes[ax.key];
              const isFocused = activeAxisInfo.key === ax.key;
              return (
                <button
                  key={ax.key}
                  type="button"
                  onMouseEnter={() => setHoveredAxis(ax.key)}
                  onClick={() => setHoveredAxis(ax.key)}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    isFocused
                      ? "border-[#38BDF8]/65 bg-[#38BDF8]/12"
                      : "border-white/10 bg-white/[0.03] hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">{ax.label}</span>
                    <span className="font-mono-tabular font-bold text-[#7DD3FC]">{val}</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] via-[#818CF8] to-[#F09472] transition-all duration-500"
                      style={{ width: `${val * deployProgress}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom Intelligence Cards: Pros / Cons + Highlights & Sources */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-white/10 pt-5">
            <div className="rounded-2xl border border-[#34D399]/25 bg-[#34D399]/[0.06] p-4">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#34D399] mb-2.5">
                <ThumbsUp className="h-3.5 w-3.5" />
                시청자 호평 포인트
              </h4>
              <ul className="space-y-1.5 text-xs text-[#D7DFEC] leading-relaxed">
                {item.pros.map((p, idx) => (
                  <li key={idx}>• {p}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[#F09472]/25 bg-[#F09472]/[0.06] p-4">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#F09472] mb-2.5">
                <AlertCircle className="h-3.5 w-3.5" />
                호불호 · 참고 사항
              </h4>
              <ul className="space-y-1.5 text-xs text-[#D7DFEC] leading-relaxed">
                {item.cons.map((c, idx) => (
                  <li key={idx}>• {c}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-white">핵심 관람평 하이라이트</h4>
              {item.sampleReviews.length > 0 ? (
                <div className="space-y-2">
                  {item.sampleReviews.map((rev, idx) => (
                    <div key={idx} className="text-xs text-[#CBD5E1] border-b border-white/10 pb-2 last:border-b-0 last:pb-0">
                      <span className="text-[#9AA6BD]">{rev.source}</span>
                      <span className="mx-1.5 opacity-30">·</span>
                      <span className={rev.sentiment === "호평" ? "text-[#34D399] font-medium" : "text-[#F09472] font-medium"}>
                        {rev.sentiment}
                      </span>
                      <p className="mt-1 font-display text-white">“{rev.quote}”</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#9AA6BD]">실시간 웹 리뷰 검색으로 더 많은 관람평을 확인할 수 있습니다.</p>
              )}

              {item.groundingSources && item.groundingSources.length > 0 && (
                <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                  {item.groundingSources.map((src, idx) => {
                    const safeHref = /^https?:\/\//i.test(src.uri) ? src.uri : "#";
                    if (safeHref === "#") return null;
                    return (
                      <a
                        key={idx}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#7DD3FC] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span className="max-w-[180px] truncate">{src.title}</span>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Factual Evidence & Source Documents Panel */}
          {(item.evidenceRefs?.length || item.sourceSummary || item.groundingSources?.length) && (
            <div className="rounded-2xl border border-[#38BDF8]/25 bg-[#0E1320]/85 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[#7DD3FC]">
                  사실 근거 · 출처 문서
                </h4>
                <span className="font-mono-tabular text-[11px] text-[#9AA6BD]">
                  {item.sourceSummary || "CineMetric 사실 DB"}
                  {item.verifiedAt ? ` · 검증일 ${item.verifiedAt}` : ""}
                </span>
              </div>

              {item.evidenceRefs && item.evidenceRefs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {item.evidenceRefs.map((ev, idx) => {
                    const safeUrl =
                      ev.sourceUrl && /^https?:\/\//i.test(ev.sourceUrl) ? ev.sourceUrl : null;
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-[#F5A88C] truncate">
                            {ev.sourceName} ·{" "}
                            {ev.chunkType === "review_quote"
                              ? item.isUserSearched
                                ? "실관람 웹 리뷰"
                                : "큐레이션 인용"
                              : CHUNK_TYPE_LABELS[ev.chunkType] ?? "사실 근거"}
                          </span>
                          <span className="font-mono-tabular text-[#9AA6BD] shrink-0">
                            {ev.capturedAt}
                          </span>
                        </div>
                        <p className="text-[#D7DFEC] leading-relaxed">{ev.snippet}</p>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[#7DD3FC] hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>원문 출처 확인</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {(!item.evidenceRefs || item.evidenceRefs.length === 0) &&
                item.groundingSources &&
                item.groundingSources.length > 0 && (
                  <p className="text-xs text-[#CBD5E1]">
                    실시간 웹 검색 그라운딩 출처 {item.groundingSources.length}건을 통해 검증되었습니다.
                  </p>
                )}
            </div>
          )}

          {/* Original Book / Goods / OST / OTT Deep Links */}
          <CommerceAndChannelSection item={item} />

          {/* Nearby Cinema Map & Booking Deep Links */}
          <NearbyTheaterLocator movieTitle={item.title} />
        </div>
      </div>
    </div>
  );
};
