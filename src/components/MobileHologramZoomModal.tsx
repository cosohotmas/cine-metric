import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  ExternalLink,
  FlipHorizontal2,
  MapPin,
  Pause,
  Play,
  Plus,
  Radar,
  RotateCw,
  ShoppingBag,
  Sparkles,
  Star,
  ThumbsUp,
  X,
} from "lucide-react";
import type { MediaItem, RagEvidenceRef, TasteAxes, WatchedEntry } from "../types/media";
import { NATIONAL_AVG_AXES } from "../data/koreanCatalog";
import { PosterImage } from "./PosterImage";
import { NearbyTheaterLocator } from "./NearbyTheaterLocator";
import { CommerceAndChannelSection } from "./CommerceAndChannelSection";

interface MobileHologramZoomModalProps {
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

export const MobileHologramZoomModal: React.FC<MobileHologramZoomModalProps> = ({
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
  const [stageTab, setStageTab] = useState<"poster3d" | "radar" | "reviews" | "theaters">("poster3d");
  const [draftRating, setDraftRating] = useState<number>(watchedEntry?.userRating ?? 4.5);

  // 3D Poster Volumetric Slab Rotation + Inertia Physics
  const [rotY, setRotY] = useState(-14);
  const [rotX, setRotX] = useState(5);
  const [autoSpin, setAutoSpin] = useState(false);
  const [isSpinningTouch, setIsSpinningTouch] = useState(false);
  const spinDragRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    baseRotY: number;
    baseRotX: number;
    velY: number;
  } | null>(null);
  const inertiaVelRef = useRef(0);

  // Hologram Radar State
  const [hoveredAxis, setHoveredAxis] = useState<keyof TasteAxes | null>(null);
  const [showUserOverlay, setShowUserOverlay] = useState(Boolean(userAxes));
  const [showNationalOverlay, setShowNationalOverlay] = useState(true);
  const [scanCycle, setScanCycle] = useState(0);
  const [deployProgress, setDeployProgress] = useState(0);
  const [radarTilt, setRadarTilt] = useState({ x: 14, y: -6 });

  useEffect(() => {
    setDraftRating(watchedEntry?.userRating ?? 4.5);
  }, [item.id, watchedEntry?.userRating]);

  // Reset initial 3D angle smoothly when switching items
  useEffect(() => {
    setRotY(-16);
    setRotX(5);
    inertiaVelRef.current = 0;
  }, [item.id]);

  // Continuous inertia coasting & optional gentle auto-orbit for 3D poster slab
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || stageTab !== "poster3d") return;

    let raf = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!spinDragRef.current) {
        if (Math.abs(inertiaVelRef.current) > 0.04) {
          setRotY((prev) => prev + inertiaVelRef.current * (dt * 60));
          inertiaVelRef.current *= Math.pow(0.92, dt * 60);
        } else if (autoSpin) {
          setRotY((prev) => prev + 22 * dt);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoSpin, stageTab]);

  // Dynamic Hologram Radar deploy expansion
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDeployProgress(1);
      return;
    }
    setDeployProgress(0.08);
    let raf = 0;
    const start = performance.now();
    const duration = 640;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDeployProgress(eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [item.id, scanCycle, stageTab]);

  const syncRate = useMemo(() => {
    if (!userAxes) return item.funScore;
    let totalDiff = 0;
    for (const a of AXIS_LABELS) {
      totalDiff += Math.abs(item.axes[a.key] - userAxes[a.key]);
    }
    const avgDiff = totalDiff / AXIS_LABELS.length;
    return Math.round(Math.max(68, Math.min(99, 100 - avgDiff * 0.85)));
  }, [item, userAxes]);

  const handleSlabPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture
    }
    setAutoSpin(false);
    setIsSpinningTouch(true);
    inertiaVelRef.current = 0;
    spinDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      baseRotY: rotY,
      baseRotX: rotX,
      velY: 0,
    };
  };

  const handleSlabPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = spinDragRef.current;
    if (!drag) return;
    const dxTotal = e.clientX - drag.startX;
    const dyTotal = e.clientY - drag.startY;
    const stepDx = e.clientX - drag.lastX;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.velY = stepDx * 0.45;
    setRotY(drag.baseRotY + dxTotal * 0.72);
    setRotX(Math.max(-26, Math.min(26, drag.baseRotX - dyTotal * 0.25)));
  };

  const handleSlabPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (spinDragRef.current) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release
      }
      inertiaVelRef.current = Math.max(-14, Math.min(14, spinDragRef.current.velY));
    }
    spinDragRef.current = null;
    setIsSpinningTouch(false);
  };

  // Determine normalized angle so sheen & side hint react naturally
  const normAngle = ((rotY % 360) + 360) % 360;
  const isShowingBack = normAngle > 90 && normAngle < 270;
  const sheenShiftPct = 50 + Math.sin((rotY * Math.PI) / 180) * 42;

  // Radar Geometry
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 104;
  const levels = [25, 50, 75, 100];

  const getPoint = (index: number, value: number, scaleFactor = 1) => {
    const angle = (Math.PI * 2 * index) / AXIS_LABELS.length - Math.PI / 2;
    const r = ((Math.max(0, Math.min(100, value)) / 100) * maxR) * scaleFactor;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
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
      className="fixed inset-0 z-50 flex flex-col bg-[#08050B]/95 text-[#FAF3EE]"
      onClick={onClose}
    >
      {/* Spatial Depth Radial Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 28%, rgba(56,189,248,0.16), transparent 52%), radial-gradient(circle at 50% 82%, rgba(224,100,123,0.18), transparent 55%)",
        }}
      />

      {/* Zoom-In Hologram Workspace */}
      <div
        key={item.id}
        onClick={(e) => e.stopPropagation()}
        className="animate-holo-zoom-in relative z-10 flex h-full w-full flex-col overflow-hidden"
      >
        {/* Top Compact Hologram HUD Header */}
        <header className="shrink-0 border-b border-white/10 bg-[#0C0811]/95 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-mono-tabular text-[#7DD3FC] truncate">
                {item.type} · {item.genre} · {item.year} · {item.runtimeLabel}
              </div>
              <h2 className="font-display text-lg font-bold text-white truncate">
                {item.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="3D 공간 닫기"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#DFD2CC]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 4-Way Stage Switcher */}
          <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-white/12 bg-[#140E1A] p-1 text-[11px]">
            {[
              { id: "poster3d", label: "3D 포스터" },
              { id: "radar", label: "홀로 레이더" },
              { id: "reviews", label: "리뷰·스펙" },
              { id: "theaters", label: "극장·굿즈" },
            ].map((tab) => {
              const active = stageTab === tab.id;
              const isTheaterTab = tab.id === "theaters";
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setStageTab(tab.id as "poster3d" | "radar" | "reviews" | "theaters")
                  }
                  className={`relative min-h-[38px] rounded-lg font-medium whitespace-nowrap px-1 transition-all flex items-center justify-center gap-1 active:scale-95 ${
                    active
                      ? isTheaterTab
                        ? "bg-gradient-to-r from-[#10B981] via-[#06B6D4] to-[#F09472] text-[#051014] font-bold shadow-[0_0_16px_rgba(16,185,129,0.45)]"
                        : "bg-gradient-to-r from-[#38BDF8] via-[#818CF8] to-[#E0647B] text-white font-semibold"
                      : isTheaterTab
                        ? "cinema-tab-glow bg-[#0E2422]/90 text-[#6EE7B7] font-semibold"
                        : "text-[#C9B8B0]"
                  }`}
                >
                  {isTheaterTab && (
                    <span className="relative inline-flex h-3 w-3 shrink-0 items-center justify-center">
                      {!active && (
                        <span
                          aria-hidden="true"
                          className="cinema-beacon-ring absolute inline-flex h-full w-full rounded-full bg-[#34D399]"
                        />
                      )}
                      <MapPin
                        className={`relative h-3 w-3 ${
                          active ? "text-[#051014]" : "text-[#34D399] cinema-pin-bounce"
                        }`}
                      />
                    </span>
                  )}
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* Scrollable Spatial Stage Body */}
        <div className="flex-1 overflow-y-auto px-4 pt-3 pb-6 space-y-4">
          {/* STAGE 1: TOUCH-ROTATABLE 3D VOLUMETRIC POSTER SLAB */}
          {stageTab === "poster3d" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] text-[#B8A59E]">
                <span>손가락으로 드래그해 360° 돌려보세요</span>
                <span className="font-mono-tabular text-[#7DD3FC]">
                  {isShowingBack ? "뒷면 · 작품 스펙" : "앞면 · 공식 아트워크"}
                </span>
              </div>

              {/* 3D Touch Stage */}
              <div
                onPointerDown={handleSlabPointerDown}
                onPointerMove={handleSlabPointerMove}
                onPointerUp={handleSlabPointerEnd}
                onPointerCancel={handleSlabPointerEnd}
                className="relative mx-auto flex h-[348px] w-full items-center justify-center select-none touch-none cursor-grab active:cursor-grabbing"
                style={{ perspective: "1050px" }}
              >
                {/* Volumetric Hologram Emitter Pedestal Below Slab */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2 left-1/2 h-16 w-60 rounded-full"
                  style={{
                    transform: "translateX(-50%) rotateX(74deg)",
                    background:
                      "radial-gradient(ellipse at center, rgba(56,189,248,0.42) 0%, rgba(224,100,123,0.18) 52%, transparent 78%)",
                    boxShadow: "0 0 40px rgba(56,189,248,0.28)",
                  }}
                />

                {/* 3D Cinema Acrylic Slab (216 x 312 x 26px) */}
                <div
                  style={{
                    width: "216px",
                    height: "312px",
                    transformStyle: "preserve-3d",
                    transform: `rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg)`,
                    transition: isSpinningTouch ? "none" : "transform 160ms ease-out",
                  }}
                  className="relative"
                >
                  {/* FRONT FACE (+Z = 13px) */}
                  <div
                    style={{
                      transform: "translateZ(13px)",
                      backfaceVisibility: "hidden",
                    }}
                    className="absolute inset-0 overflow-hidden rounded-2xl border border-[#38BDF8]/65 bg-[#120D18] shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
                  >
                    <PosterImage
                      theme="studio"
                      title={item.title}
                      originalTitle={item.originalTitle}
                      type={item.type}
                      genre={item.genre}
                      year={item.year}
                      posterUrl={item.posterUrl}
                      cleanOverlay
                      size="lg"
                    />
                    {/* Dynamic Optical Sheen Tracking Rotation */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background: `linear-gradient(112deg, transparent ${Math.max(
                          0,
                          sheenShiftPct - 24
                        )}%, rgba(255,255,255,0.22) ${sheenShiftPct}%, transparent ${Math.min(
                          100,
                          sheenShiftPct + 24
                        )}%)`,
                      }}
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#09060E] via-[#09060E]/82 to-transparent p-3.5">
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                        <span className="text-[#7DD3FC]">취향 싱크 {syncRate}%</span>
                        <span className="font-bold text-[#F5A88C]">재미 {item.funScore}점</span>
                      </div>
                      <div className="mt-0.5 font-display text-base font-bold text-white truncate">
                        {item.title}
                      </div>
                    </div>
                  </div>

                  {/* BACK FACE (-Z = 13px, rotated 180deg) -> Holographic Spec Card! */}
                  <div
                    style={{
                      transform: "rotateY(180deg) translateZ(13px)",
                      backfaceVisibility: "hidden",
                    }}
                    className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-2xl border border-[#F09472]/60 bg-[#110C18] p-4 text-left shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#7DD3FC]">
                        <span>BACK SPEC · {item.year}</span>
                        <span>화제 {item.popularityIndex}</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-white leading-tight">
                        {item.title}
                      </h3>
                      <p className="text-[11px] font-mono-tabular text-[#F5A88C]">
                        {item.viewershipMetric}
                      </p>
                      <p className="text-[11px] leading-relaxed text-[#D7DFEC] line-clamp-5">
                        {item.criticSummary}
                      </p>
                    </div>

                    <div className="space-y-1.5 border-t border-white/10 pt-2.5 text-[10px]">
                      {item.pros[0] && (
                        <div className="text-[#34D399] line-clamp-2">+ {item.pros[0]}</div>
                      )}
                      {item.cons[0] && (
                        <div className="text-[#F09472] line-clamp-2">· {item.cons[0]}</div>
                      )}
                      <div className="pt-1 font-mono-tabular text-[#9AA6BD]">
                        {item.platforms.join(" · ")}
                      </div>
                    </div>
                  </div>

                  {/* RIGHT 3D ACRYLIC THICKNESS EDGE (26px deep) */}
                  <div
                    aria-hidden="true"
                    style={{
                      width: "26px",
                      height: "288px",
                      top: "12px",
                      right: "-13px",
                      transform: "rotateY(90deg)",
                      background:
                        "linear-gradient(180deg, #38BDF8 0%, #24192E 45%, #E0647B 100%)",
                    }}
                    className="absolute rounded-sm opacity-90"
                  />

                  {/* LEFT 3D ACRYLIC THICKNESS EDGE (26px deep) */}
                  <div
                    aria-hidden="true"
                    style={{
                      width: "26px",
                      height: "288px",
                      top: "12px",
                      left: "-13px",
                      transform: "rotateY(-90deg)",
                      background:
                        "linear-gradient(180deg, #F09472 0%, #24192E 50%, #38BDF8 100%)",
                    }}
                    className="absolute rounded-sm opacity-90"
                  />

                  {/* TOP 3D EDGE */}
                  <div
                    aria-hidden="true"
                    style={{
                      width: "192px",
                      height: "26px",
                      left: "12px",
                      top: "-13px",
                      transform: "rotateX(90deg)",
                      background:
                        "linear-gradient(90deg, #38BDF8, #818CF8, #F09472)",
                    }}
                    className="absolute rounded-sm opacity-85"
                  />

                  {/* BOTTOM 3D EDGE */}
                  <div
                    aria-hidden="true"
                    style={{
                      width: "192px",
                      height: "26px",
                      left: "12px",
                      bottom: "-13px",
                      transform: "rotateX(-90deg)",
                      background:
                        "linear-gradient(90deg, #E0647B, #2B1F36, #38BDF8)",
                    }}
                    className="absolute rounded-sm opacity-85"
                  />
                </div>
              </div>

              {/* 3D Slab Quick Controls */}
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAutoSpin(false);
                    setRotY(isShowingBack ? -14 : 180);
                    setRotX(4);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-3.5 py-1.5 text-xs font-semibold text-[#7DD3FC]"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  {isShowingBack ? "앞면 포스터 보기" : "180° 뒷면 스펙 보기"}
                </button>

                <button
                  type="button"
                  onClick={() => setAutoSpin((v) => !v)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                    autoSpin
                      ? "border-[#F09472]/60 bg-[#F09472]/18 text-[#FAF3EE]"
                      : "border-white/15 bg-white/[0.05] text-[#DFD2CC]"
                  }`}
                >
                  {autoSpin ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {autoSpin ? "회전 정지" : "자동 회전"}
                </button>

                <button
                  type="button"
                  onClick={() => setStageTab("radar")}
                  className="min-h-[40px] inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-[#FAF3EE]"
                >
                  <Radar className="h-3.5 w-3.5 text-[#38BDF8]" />
                  레이더
                </button>
              </div>

              {/* Quick Movie Synopsis & Spec Preview right below 3D Poster */}
              <div className="rounded-2xl border border-[#38BDF8]/25 bg-[#101828]/85 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono-tabular text-[#F5A88C] truncate">
                    {item.viewershipMetric}
                  </span>
                  <span className="shrink-0 text-[#7DD3FC]">
                    {item.platforms.join(" · ")}
                  </span>
                </div>
                <p className="text-[12px] leading-relaxed text-[#E2E8F0] line-clamp-3">
                  {item.criticSummary}
                </p>
                {item.pros[0] && (
                  <p className="text-[11px] text-[#34D399] line-clamp-1">
                    + {item.pros[0]}
                  </p>
                )}
                {item.tmdbMeta && item.tmdbMeta.voteAverage > 0 && (
                  <p className="text-[10px] font-mono-tabular text-[#F5C068]">
                    TMDB 공식 평점 ★{item.tmdbMeta.voteAverage}/10 · 참여 {item.tmdbMeta.voteCount.toLocaleString()}명
                  </p>
                )}
                {(item.sourceSummary || item.verifiedAt) && (
                  <p className="text-[10px] font-mono-tabular text-[#7DD3FC] truncate">
                    출처: {item.sourceSummary || "CineMetric 사실 DB"}
                    {item.verifiedAt ? ` · ${item.verifiedAt}` : ""}
                  </p>
                )}
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  {/* Eye-catching Animated Mobile Theater & Goods CTA */}
                  <button
                    type="button"
                    onClick={() => setStageTab("theaters")}
                    className="cinema-cta-shimmer group relative w-full min-h-[56px] flex items-center justify-between gap-3 rounded-2xl border border-[#34D399]/65 bg-gradient-to-r from-[#0F2E28] via-[#0E2836] to-[#2B1B24] px-3.5 py-2.5 text-left shadow-[0_10px_28px_rgba(16,185,129,0.22)] active:scale-[0.98] transition-transform"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#34D399] to-[#38BDF8] text-[#051316] shadow-[0_0_16px_rgba(52,211,153,0.45)]">
                        <span
                          aria-hidden="true"
                          className="cinema-beacon-ring absolute inset-0 rounded-xl border border-[#6EE7B7]"
                        />
                        <MapPin className="cinema-pin-bounce relative h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[13px] font-bold text-white leading-tight">
                          <span className="truncate">주변 영화관 · 원작 굿즈</span>
                          <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#F5C0A9]" />
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-[#A7F3D0] truncate">
                          반경 5km 지도 · CGV/롯데/메가박스 · 도서/OST
                        </div>
                      </div>
                    </div>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#6EE7B7] transition-transform group-hover:translate-x-0.5">
                      <ChevronRight className="h-4 w-4" />
                    </span>
                  </button>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setStageTab("reviews")}
                      className="min-h-[40px] inline-flex items-center text-xs font-semibold text-[#7DD3FC] hover:underline px-1"
                    >
                      전체 리뷰 · 스펙 보기 →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onDeepSearchReview(item.title);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-full border border-[#F09472]/50 bg-[#F09472]/15 px-3.5 text-[11px] font-semibold text-[#F5A88C] active:scale-95 transition-transform"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      실시간 리뷰 검색
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STAGE 2: 3D PROJECTED HOLOGRAM 6-AXIS RADAR */}
          {stageTab === "radar" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  {userAxes && (
                    <button
                      type="button"
                      onClick={() => setShowUserOverlay((v) => !v)}
                      className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                        showUserOverlay
                          ? "border-[#E0647B]/65 bg-[#E0647B]/18 text-[#FCD8DF]"
                          : "border-white/15 text-[#9AA6BD]"
                      }`}
                    >
                      내 취향
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNationalOverlay((v) => !v)}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                      showNationalOverlay
                        ? "border-white/35 bg-white/10 text-white"
                        : "border-white/15 text-[#9AA6BD]"
                    }`}
                  >
                    국내 평균
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setScanCycle((c) => c + 1)}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-3 py-1 font-semibold text-[#7DD3FC]"
                >
                  <RotateCw className="h-3 w-3" />
                  레이더 재스캔
                </button>
              </div>

              {/* 3D Tilted Hologram Projection Stage */}
              <div
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -22 + 12;
                  const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 24;
                  setRadarTilt({ x: rx, y: ry });
                }}
                onPointerLeave={() => setRadarTilt({ x: 14, y: -6 })}
                className="relative mx-auto rounded-2xl border border-[#38BDF8]/30 bg-[#0D101B] p-3 overflow-hidden"
                style={{ perspective: "900px" }}
              >
                <div
                  aria-hidden="true"
                  className="animate-radar-laser-scan pointer-events-none absolute inset-x-0 top-0 z-20 h-16 bg-gradient-to-b from-transparent via-[#38BDF8]/25 to-transparent border-b border-[#38BDF8]/70"
                />

                <div
                  style={{
                    transform: `rotateX(${radarTilt.x.toFixed(1)}deg) rotateY(${radarTilt.y.toFixed(1)}deg)`,
                    transition: "transform 220ms ease-out",
                  }}
                  className="mx-auto max-w-[330px]"
                >
                  <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto overflow-visible">
                    <defs>
                      <radialGradient id={`m-holo-bg-${uid}`} cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.2" />
                        <stop offset="70%" stopColor="#38BDF8" stopOpacity="0.04" />
                        <stop offset="100%" stopColor="#0D101B" stopOpacity="0" />
                      </radialGradient>
                      <linearGradient id={`m-holo-poly-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.48" />
                        <stop offset="55%" stopColor="#818CF8" stopOpacity="0.3" />
                        <stop offset="100%" stopColor="#F09472" stopOpacity="0.36" />
                      </linearGradient>
                      <linearGradient id={`m-sweep-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
                        <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.28" />
                      </linearGradient>
                    </defs>

                    <circle cx={cx} cy={cy} r={maxR + 14} fill={`url(#m-holo-bg-${uid})`} />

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
                            stroke="rgba(56,189,248,0.12)"
                            strokeDasharray="3 4"
                          />
                          <polygon
                            points={pts}
                            fill="none"
                            stroke={lvl === 100 ? "rgba(56,189,248,0.4)" : "rgba(255,255,255,0.12)"}
                            strokeWidth={1}
                          />
                        </g>
                      );
                    })}

                    <g className="animate-radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
                      <path
                        d={`M ${cx} ${cy} L ${cx} ${cy - maxR - 6} A ${maxR + 6} ${maxR + 6} 0 0 1 ${
                          cx + (maxR + 6) * Math.sin(Math.PI / 4)
                        } ${cy - (maxR + 6) * Math.cos(Math.PI / 4)} Z`}
                        fill={`url(#m-sweep-grad-${uid})`}
                      />
                      <line
                        x1={cx}
                        y1={cy}
                        x2={cx + (maxR + 6) * Math.sin(Math.PI / 4)}
                        y2={cy - (maxR + 6) * Math.cos(Math.PI / 4)}
                        stroke="#38BDF8"
                        strokeOpacity={0.6}
                        strokeWidth={1.3}
                      />
                    </g>

                    {AXIS_LABELS.map((ax, idx) => {
                      const outer = getPoint(idx, 100);
                      const labelPos = getPoint(idx, 128);
                      const isFocused = activeAxisInfo.key === ax.key;
                      const val = item.axes[ax.key];
                      return (
                        <g key={ax.key} onClick={() => setHoveredAxis(ax.key)} className="cursor-pointer">
                          <line
                            x1={cx}
                            y1={cy}
                            x2={outer.x}
                            y2={outer.y}
                            stroke={isFocused ? "rgba(56,189,248,0.85)" : "rgba(255,255,255,0.14)"}
                            strokeWidth={isFocused ? 1.6 : 1}
                          />
                          <text
                            x={labelPos.x}
                            y={labelPos.y - 5}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            className={`text-[11px] font-bold ${
                              isFocused ? "fill-[#7DD3FC]" : "fill-[#E2E8F0]"
                            }`}
                          >
                            {ax.label}
                          </text>
                          <text
                            x={labelPos.x}
                            y={labelPos.y + 9}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            className={`text-[10.5px] font-mono-tabular font-bold ${
                              isFocused ? "fill-[#F09472]" : "fill-[#38BDF8]"
                            }`}
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {showNationalOverlay && (
                      <polygon
                        points={toPolygonPoints(NATIONAL_AVG_AXES)}
                        fill="rgba(255,255,255,0.03)"
                        stroke="rgba(255,255,255,0.38)"
                        strokeWidth={1.2}
                        strokeDasharray="4 4"
                      />
                    )}

                    {userAxes && showUserOverlay && (
                      <polygon
                        points={toPolygonPoints(userAxes)}
                        fill="rgba(224,100,123,0.14)"
                        stroke="#E0647B"
                        strokeWidth={1.6}
                        strokeDasharray="5 3"
                      />
                    )}

                    <polygon
                      points={toPolygonPoints(item.axes, deployProgress)}
                      fill={`url(#m-holo-poly-${uid})`}
                      stroke="#38BDF8"
                      strokeWidth={2.2}
                    />

                    {AXIS_LABELS.map((ax, idx) => {
                      const pt = getPoint(idx, item.axes[ax.key], deployProgress);
                      const isFocused = activeAxisInfo.key === ax.key;
                      return (
                        <circle
                          key={ax.key}
                          cx={pt.x}
                          cy={pt.y}
                          r={isFocused ? 5.5 : 4}
                          fill={isFocused ? "#F09472" : "#38BDF8"}
                          stroke="#0D101B"
                          strokeWidth={1.8}
                          onClick={() => setHoveredAxis(ax.key)}
                        />
                      );
                    })}
                  </svg>
                </div>

                {/* Selected Axis Readout */}
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs">
                  <div className="truncate">
                    <span className="font-bold text-[#7DD3FC]">{activeAxisInfo.label}</span>
                    <span className="mx-1.5 text-white/30">·</span>
                    <span className="text-[#CBD5E1]">{activeAxisInfo.desc}</span>
                  </div>
                  <span className="font-mono-tabular font-bold text-white shrink-0">
                    {item.axes[activeAxisInfo.key]}점
                  </span>
                </div>
              </div>

              {/* 6-Axis Compact Telemetry Bars */}
              <div className="grid grid-cols-2 gap-2">
                {AXIS_LABELS.map((ax) => {
                  const val = item.axes[ax.key];
                  return (
                    <button
                      key={ax.key}
                      type="button"
                      onClick={() => setHoveredAxis(ax.key)}
                      className={`rounded-xl border p-2.5 text-left ${
                        activeAxisInfo.key === ax.key
                          ? "border-[#38BDF8]/65 bg-[#38BDF8]/12"
                          : "border-white/10 bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#CBD5E1]">{ax.label}</span>
                        <span className="font-mono-tabular font-bold text-[#7DD3FC]">{val}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] via-[#818CF8] to-[#F09472]"
                          style={{ width: `${val * deployProgress}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STAGE 3: DETAILED REVIEWS & SPECS */}
          {stageTab === "reviews" && (
            <div className="space-y-3 text-xs">
              <div className="rounded-2xl border border-white/12 bg-[#140E1A] p-3.5 space-y-1.5">
                <div className="font-mono-tabular text-[#F5A88C]">{item.viewershipMetric}</div>
                <p className="text-[13px] leading-relaxed text-[#E2E8F0]">{item.criticSummary}</p>
                <div className="pt-1 text-[11px] text-[#9AA6BD]">
                  플랫폼: {item.platforms.join(" · ")} | 추천 상황: {item.situations.join(" · ")}
                </div>
                {(item.sourceSummary || item.verifiedAt) && (
                  <div className="text-[10px] font-mono-tabular text-[#7DD3FC] truncate">
                    출처: {item.sourceSummary || "CineMetric 사실 DB"}
                    {item.verifiedAt ? ` · 검증 ${item.verifiedAt}` : ""}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#34D399]/25 bg-[#34D399]/[0.06] p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#34D399]">
                  <ThumbsUp className="h-3.5 w-3.5" />
                  호평 포인트
                </div>
                {item.pros.map((p, i) => (
                  <p key={i} className="text-[#D7DFEC] leading-relaxed">
                    • {p}
                  </p>
                ))}
              </div>

              <div className="rounded-2xl border border-[#F09472]/25 bg-[#F09472]/[0.06] p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#F09472]">
                  <AlertCircle className="h-3.5 w-3.5" />
                  참고 · 호불호
                </div>
                {item.cons.map((c, i) => (
                  <p key={i} className="text-[#D7DFEC] leading-relaxed">
                    • {c}
                  </p>
                ))}
              </div>

              {item.sampleReviews.length > 0 && (
                <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-3.5 space-y-2">
                  <div className="font-semibold text-white">핵심 관람평</div>
                  {item.sampleReviews.map((rev, i) => (
                    <div key={i} className="border-b border-white/10 pb-2 last:border-b-0 last:pb-0">
                      <span className="text-[#9AA6BD]">
                        {rev.source} · {rev.sentiment}
                      </span>
                      <p className="mt-0.5 font-display text-white">“{rev.quote}”</p>
                    </div>
                  ))}
                </div>
              )}

              {(item.evidenceRefs?.length || item.sourceSummary || item.groundingSources?.length) && (
                <div className="rounded-2xl border border-[#38BDF8]/25 bg-[#0F1726]/90 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#7DD3FC]">사실 근거 · 출처 문서</span>
                    {item.verifiedAt && (
                      <span className="font-mono-tabular text-[10px] text-[#9AA6BD]">
                        검증 {item.verifiedAt}
                      </span>
                    )}
                  </div>
                  {item.evidenceRefs && item.evidenceRefs.length > 0 && (
                    <div className="space-y-2">
                      {item.evidenceRefs.map((ev, i) => {
                        const safeUrl =
                          ev.sourceUrl && /^https?:\/\//i.test(ev.sourceUrl) ? ev.sourceUrl : null;
                        return (
                          <div
                            key={i}
                            className="border-b border-white/10 pb-2 last:border-b-0 last:pb-0 space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px]">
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
                            <p className="text-[11px] text-[#D7DFEC] leading-relaxed">
                              {ev.snippet}
                            </p>
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-[#7DD3FC] hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>원문 링크</span>
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {item.groundingSources && item.groundingSources.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {item.groundingSources.map((src, i) => {
                    const safeHref = /^https?:\/\//i.test(src.uri) ? src.uri : "#";
                    if (safeHref === "#") return null;
                    return (
                      <a
                        key={i}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#7DD3FC] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span className="max-w-[200px] truncate">{src.title}</span>
                      </a>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => setStageTab("theaters")}
                className="cinema-cta-shimmer w-full min-h-[48px] inline-flex items-center justify-between gap-2 rounded-2xl border border-[#34D399]/55 bg-gradient-to-r from-[#0F2E28] via-[#0E2836] to-[#2B1B24] px-4 py-2.5 text-xs font-bold text-[#A7F3D0] active:scale-[0.98] transition-transform"
              >
                <span className="inline-flex items-center gap-2">
                  <MapPin className="cinema-pin-bounce h-4 w-4 text-[#34D399]" />
                  주변 영화관 찾기 · 원작 도서/굿즈 보기
                </span>
                <ChevronRight className="h-4 w-4 text-[#6EE7B7]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDeepSearchReview(item.title);
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#E0647B] to-[#F09472] px-4 py-2.5 text-xs font-bold text-white active:scale-[0.98] transition-transform"
              >
                <Sparkles className="h-3.5 w-3.5" />
                세린 실시간 웹 리뷰 검색 분석
              </button>
            </div>
          )}

          {/* STAGE 4: NEARBY CINEMA MAP, BOOKING & BOOK/GOODS AFFILIATE LINKS */}
          {stageTab === "theaters" && (
            <div className="cinema-stage-enter space-y-3.5">
              <NearbyTheaterLocator movieTitle={item.title} compact />
              <CommerceAndChannelSection item={item} compact />
            </div>
          )}
        </div>

        {/* Thumb-Reachable Bottom Watch Rating & Compare Bar */}
        <footer className="shrink-0 border-t border-white/10 bg-[#0C0811]/96 px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setDraftRating(star)}
                  aria-label={`${star}점`}
                  className="p-1"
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
              <span className="ml-1 font-mono-tabular text-xs font-bold text-[#F5C068]">
                {draftRating.toFixed(1)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleCompare(item.id)}
                className={`min-h-[38px] inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  isCompared
                    ? "border-[#38BDF8]/65 bg-[#38BDF8]/18 text-[#7DD3FC]"
                    : "border-white/15 bg-white/[0.06] text-[#E2E8F0]"
                }`}
              >
                {isCompared ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                비교
              </button>

              <button
                type="button"
                onClick={() => onSaveWatchRating(item.id, draftRating)}
                className="min-h-[38px] rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B0D15]"
              >
                {watchedEntry ? "평점 수정" : "시청 기록"}
              </button>

              {watchedEntry && (
                <button
                  type="button"
                  onClick={() => onRemoveWatchRating(item.id)}
                  className="min-h-[38px] px-2 text-xs text-[#9AA6BD]"
                >
                  삭제
                </button>
              )}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
