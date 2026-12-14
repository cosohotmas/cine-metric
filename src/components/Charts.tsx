import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pause,
  Play,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { DailySnapshotPoint, MediaItem, TasteAxes } from "../types/media";

interface TasteRadarChartProps {
  userAxes: TasteAxes;
  baselineAxes: TasteAxes;
  theme?: "paper" | "studio";
}

const AXIS_LABELS: Array<{ key: keyof TasteAxes; label: string; desc: string }> = [
  { key: "immersion", label: "몰입도", desc: "서사 흡인력 및 정주행 집중도" },
  { key: "tension", label: "긴장감", desc: "서스펜스·반전·스릴 선호도" },
  { key: "pacing", label: "전개 속도", desc: "빠른 호흡과 속도감 있는 진행" },
  { key: "humor", label: "유쾌함", desc: "코미디·위트·따뜻한 웃음 비중" },
  { key: "emotion", label: "감동·여운", desc: "휴머니즘·감정선·긴 여운" },
  { key: "rewatch", label: "재시청 가치", desc: "N차 관람·명대사·소장 가치" },
];

export const TasteRadarChart: React.FC<TasteRadarChartProps> = ({
  userAxes,
  baselineAxes,
  theme = "paper",
}) => {
  const isStudio = theme === "studio";
  const [hoveredAxis, setHoveredAxis] = useState<keyof TasteAxes | null>(null);
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 112;
  const levels = [25, 50, 75, 100];

  const getPoint = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / AXIS_LABELS.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, value)) / 100) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const toPolygonPoints = (axes: TasteAxes) =>
    AXIS_LABELS.map((item, idx) => {
      const pt = getPoint(idx, axes[item.key]);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }).join(" ");

  const activeAxisInfo = AXIS_LABELS.find((a) => a.key === hoveredAxis);

  return (
    <div className="w-full flex flex-col items-center">
      <div className={`relative w-full ${isStudio ? "max-w-[390px]" : "max-w-[320px]"}`}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto overflow-visible">
          <defs>
            <linearGradient id={`radarUserGrad-${theme}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isStudio ? "#F09472" : "#B84C63"} stopOpacity={isStudio ? "0.38" : "0.26"} />
              <stop offset="100%" stopColor={isStudio ? "#E0647B" : "#C2623A"} stopOpacity={isStudio ? "0.24" : "0.16"} />
            </linearGradient>
          </defs>

          {/* Grid rings */}
          {levels.map((lvl) => {
            const pts = AXIS_LABELS.map((_, idx) => {
              const pt = getPoint(idx, lvl);
              return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
            }).join(" ");
            return (
              <polygon
                key={lvl}
                points={pts}
                fill="none"
                stroke={isStudio ? "rgba(255, 255, 255, 0.14)" : "rgba(46, 35, 32, 0.09)"}
                strokeWidth="1"
              />
            );
          })}

          {/* Axis spokes */}
          {AXIS_LABELS.map((item, idx) => {
            const outer = getPoint(idx, 100);
            const labelPos = getPoint(idx, 123);
            const isHovered = hoveredAxis === item.key;
            return (
              <g key={item.key}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke={
                    isHovered
                      ? isStudio
                        ? "rgba(240, 148, 114, 0.85)"
                        : "rgba(184, 76, 99, 0.65)"
                      : isStudio
                      ? "rgba(255, 255, 255, 0.14)"
                      : "rgba(46, 35, 32, 0.10)"
                  }
                  strokeWidth="1"
                />
                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className={`${isStudio ? "text-[12px]" : "text-[11px]"} font-medium cursor-pointer transition-colors ${
                    isHovered
                      ? isStudio
                        ? "fill-[#F5A88C] font-semibold"
                        : "fill-[#8F2F45] font-semibold"
                      : isStudio
                      ? "fill-[#E8DCD4]"
                      : "fill-[#5C4C47]"
                  }`}
                  onMouseEnter={() => setHoveredAxis(item.key)}
                  onMouseLeave={() => setHoveredAxis(null)}
                >
                  {item.label}
                </text>
              </g>
            );
          })}

          {/* National baseline polygon */}
          <polygon
            points={toPolygonPoints(baselineAxes)}
            fill={isStudio ? "rgba(255, 255, 255, 0.04)" : "rgba(156, 139, 133, 0.08)"}
            stroke={isStudio ? "rgba(255, 255, 255, 0.42)" : "#9C8B85"}
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />

          {/* User taste polygon */}
          <polygon
            points={toPolygonPoints(userAxes)}
            fill={`url(#radarUserGrad-${theme})`}
            stroke={isStudio ? "#F09472" : "#B84C63"}
            strokeWidth="2.2"
          />

          {/* Interactive vertices */}
          {AXIS_LABELS.map((item, idx) => {
            const pt = getPoint(idx, userAxes[item.key]);
            const isHovered = hoveredAxis === item.key;
            return (
              <circle
                key={item.key}
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 6 : 4}
                fill={
                  isHovered
                    ? isStudio
                      ? "#FAF3EE"
                      : "#2E2320"
                    : isStudio
                    ? "#F09472"
                    : "#B84C63"
                }
                stroke={isStudio ? "#1C141A" : "#FFFDF9"}
                strokeWidth="2"
                className="cursor-pointer transition-all"
                onMouseEnter={() => setHoveredAxis(item.key)}
                onMouseLeave={() => setHoveredAxis(null)}
              />
            );
          })}
        </svg>
      </div>

      {/* Legend & Hovered Readout */}
      <div
        className={`mt-1 flex flex-wrap items-center justify-center gap-6 text-xs ${
          isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"
        }`}
      >
        <span className="flex items-center gap-2">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-sm bg-gradient-to-r ${
              isStudio ? "from-[#F09472] to-[#E0647B]" : "from-[#B84C63] to-[#C2623A]"
            }`}
          />
          내 시청 성향
        </span>
        <span className="flex items-center gap-2">
          <span
            className={`inline-block h-0.5 w-4 border-t-2 border-dashed ${
              isStudio ? "border-white/45" : "border-[#9C8B85]"
            }`}
          />
          국내 OTT 평균
        </span>
      </div>

      <div
        className={`mt-4 w-full border-t pt-3 text-xs ${
          isStudio ? "border-white/10" : "border-[#EFE5DE]"
        }`}
      >
        {activeAxisInfo ? (
          <div className={`flex items-center justify-between ${isStudio ? "text-[#DFD2CC]" : "text-[#5C4C47]"}`}>
            <div>
              <span className={`font-semibold ${isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}`}>
                {activeAxisInfo.label}
              </span>
              <span className={`mx-2 ${isStudio ? "text-white/25" : "text-[#D7C4BA]"}`}>·</span>
              <span className={isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"}>
                {activeAxisInfo.desc}
              </span>
            </div>
            <div className="font-mono-tabular shrink-0">
              <span className={`font-semibold ${isStudio ? "text-[#F09472]" : "text-[#8F2F45]"}`}>
                {userAxes[activeAxisInfo.key]}
              </span>
              <span className={isStudio ? "text-[#A8968E]" : "text-[#9C8B85]"}>
                {" "}
                / 평균 {baselineAxes[activeAxisInfo.key]}
              </span>
            </div>
          </div>
        ) : (
          <div className={`grid gap-2.5 ${isStudio ? "grid-cols-3" : "grid-cols-3 sm:grid-cols-6"}`}>
            {AXIS_LABELS.map((item) => {
              const diff = userAxes[item.key] - baselineAxes[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setHoveredAxis(item.key)}
                  onMouseLeave={() => setHoveredAxis(null)}
                  className={`text-left rounded-xl p-2 transition-colors ${
                    isStudio
                      ? "border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08]"
                      : "hover:bg-[#FBF6F0]"
                  }`}
                >
                  <div className={`text-[11px] ${isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"}`}>
                    {item.label}
                  </div>
                  <div
                    className={`font-mono-tabular ${isStudio ? "text-base" : "text-sm"} font-bold ${
                      isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"
                    }`}
                  >
                    {userAxes[item.key]}
                    <span
                      className={`ml-1.5 text-[11px] font-normal ${
                        diff >= 0
                          ? isStudio
                            ? "text-[#88D49E]"
                            : "text-[#2F5736]"
                          : isStudio
                          ? "text-[#F09472]"
                          : "text-[#8C3E1E]"
                      }`}
                    >
                      {diff >= 0 ? `+${diff}` : diff}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface FunVsPopularityScatterProps {
  items: MediaItem[];
  selectedId?: string;
  onSelect: (item: MediaItem) => void;
  theme?: "paper" | "studio";
}

export const FunVsPopularityScatter: React.FC<FunVsPopularityScatterProps> = ({
  items,
  selectedId,
  onSelect,
  theme = "paper",
}) => {
  const isStudio = theme === "studio";
  const uid = useId().replace(/:/g, "");
  const [hovered, setHovered] = useState<MediaItem | null>(null);
  const [typeFilter, setTypeFilter] = useState<"전체" | "OTT 시리즈" | "영화">("전체");
  const [showAnalytics, setShowAnalytics] = useState(true);

  // Interactive domain window [min, max] for zoom & pan (base: 70..100)
  const [domain, setDomain] = useState<{ xMin: number; xMax: number; yMin: number; yMax: number }>({
    xMin: 70,
    xMax: 100,
    yMin: 70,
    yMax: 100,
  });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const domainRef = useRef(domain);
  domainRef.current = domain;

  const filteredItems = useMemo(() => {
    if (typeFilter === "전체") return items;
    return items.filter((item) => item.type === typeFilter);
  }, [items, typeFilter]);

  const width = isStudio ? 720 : 580;
  const height = isStudio ? 430 : 340;
  const pad = { top: 30, right: 34, bottom: 46, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const spanX = Math.max(6, domain.xMax - domain.xMin);
  const spanY = Math.max(6, domain.yMax - domain.yMin);
  const zoomRatio = Number((30 / spanX).toFixed(1));
  const isZoomed = spanX < 29.5 || spanY < 29.5;

  const clampVal = (v: number) => Math.max(70, Math.min(100, v));
  const scaleX = (v: number) =>
    pad.left + ((v - domain.xMin) / spanX) * plotW;
  const scaleY = (v: number) =>
    pad.top + plotH - ((v - domain.yMin) / spanY) * plotH;

  const clampDomainWindow = (
    nextXMin: number,
    nextXMax: number,
    nextYMin: number,
    nextYMax: number
  ) => {
    const sx = Math.max(6, Math.min(30, nextXMax - nextXMin));
    const sy = Math.max(6, Math.min(30, nextYMax - nextYMin));
    const zoomed = sx < 29.5 || sy < 29.5;
    const minBound = zoomed ? 66 : 70;
    const maxBound = zoomed ? 103 : 100;
    const xMin = Math.max(minBound, Math.min(maxBound - sx, nextXMin));
    const yMin = Math.max(minBound, Math.min(maxBound - sy, nextYMin));
    return {
      xMin,
      xMax: xMin + sx,
      yMin,
      yMax: yMin + sy,
    };
  };

  const applyDomain = (nextXMin: number, nextXMax: number, nextYMin: number, nextYMax: number) => {
    setDomain(clampDomainWindow(nextXMin, nextXMax, nextYMin, nextYMax));
  };

  const zoomBy = (factor: number, anchorXVal?: number, anchorYVal?: number) => {
    const cur = domainRef.current;
    const curSpanX = Math.max(6, cur.xMax - cur.xMin);
    const curSpanY = Math.max(6, cur.yMax - cur.yMin);
    const nextSpanX = Math.max(6, Math.min(30, curSpanX * factor));
    const nextSpanY = Math.max(6, Math.min(30, curSpanY * factor));
    const ax = anchorXVal ?? (cur.xMin + cur.xMax) / 2;
    const ay = anchorYVal ?? (cur.yMin + cur.yMax) / 2;
    const relX = (ax - cur.xMin) / curSpanX;
    const relY = (ay - cur.yMin) / curSpanY;
    setDomain(
      clampDomainWindow(
        ax - relX * nextSpanX,
        ax - relX * nextSpanX + nextSpanX,
        ay - relY * nextSpanY,
        ay - relY * nextSpanY + nextSpanY
      )
    );
  };

  const panBy = (dxVal: number, dyVal: number) => {
    setDomain((cur) =>
      clampDomainWindow(cur.xMin + dxVal, cur.xMax + dxVal, cur.yMin + dyVal, cur.yMax + dyVal)
    );
  };

  const resetZoom = () => setDomain({ xMin: 70, xMax: 100, yMin: 70, yMax: 100 });
  const focusCluster84 = () => setDomain({ xMin: 83, xMax: 101, yMin: 83, yMax: 101 });
  const focusElite90 = () => setDomain({ xMin: 89.5, xMax: 101, yMin: 89.5, yMax: 101 });

  const isClusterPreset =
    Math.abs(domain.xMin - 83) < 0.8 && Math.abs(domain.xMax - 101) < 0.8;
  const isElitePreset =
    Math.abs(domain.xMin - 89.5) < 0.8 && Math.abs(domain.xMax - 101) < 0.8;
  const isFullPreset = !isZoomed;

  const midX = scaleX(88);
  const midY = scaleY(88);

  // Separate identical (X, Y) coordinate stacks with a tiny deterministic micro-offset (<= 0.28 units)
  const positionedPoints = useMemo(() => {
    const groups = new Map<string, MediaItem[]>();
    for (const item of filteredItems) {
      const key = `${item.popularityIndex}:${item.funScore}`;
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    return filteredItems.map((item) => {
      const key = `${item.popularityIndex}:${item.funScore}`;
      const list = groups.get(key) ?? [item];
      let dx = 0;
      let dy = 0;
      if (list.length > 1) {
        const idx = list.findIndex((x) => x.id === item.id);
        const angle = (Math.PI * 2 * idx) / list.length;
        const mag = Math.min(0.32, 0.16 + Math.floor(idx / 6) * 0.12);
        dx = Math.cos(angle) * mag;
        dy = Math.sin(angle) * mag;
      }
      const plotX = item.popularityIndex + dx;
      const plotY = item.funScore + dy;
      const baseR =
        (isZoomed ? 3.4 : 2.8) +
        (Math.max(0, Math.min(40, item.axes.immersion - 60)) / 40) * (isZoomed ? 2.4 : 1.9);
      return {
        item,
        plotX,
        plotY,
        px: scaleX(plotX),
        py: scaleY(plotY),
        baseR,
      };
    });
  }, [filteredItems, domain, isZoomed, width, height]);

  // Real OLS linear regression, Pearson correlation r, R^2, and residual sigma
  const stats = useMemo(() => {
    const n = filteredItems.length;
    if (n < 2) {
      return {
        slope: 0.45,
        intercept: 50,
        r: 0,
        rSquared: 0,
        sigma: 3.5,
        meanX: 88,
        meanY: 88,
      };
    }
    const meanX = filteredItems.reduce((s, d) => s + d.popularityIndex, 0) / n;
    const meanY = filteredItems.reduce((s, d) => s + d.funScore, 0) / n;
    let ssXX = 0;
    let ssYY = 0;
    let ssXY = 0;
    for (const d of filteredItems) {
      const dx = d.popularityIndex - meanX;
      const dy = d.funScore - meanY;
      ssXX += dx * dx;
      ssYY += dy * dy;
      ssXY += dx * dy;
    }
    const slope = ssXX > 0 ? ssXY / ssXX : 0;
    const intercept = meanY - slope * meanX;
    const r = ssXX > 0 && ssYY > 0 ? ssXY / Math.sqrt(ssXX * ssYY) : 0;
    let sqErr = 0;
    for (const d of filteredItems) {
      const pred = slope * d.popularityIndex + intercept;
      sqErr += Math.pow(d.funScore - pred, 2);
    }
    const sigma = Math.max(1.8, Math.sqrt(sqErr / Math.max(1, n - 2)));
    return {
      slope,
      intercept,
      r,
      rSquared: r * r,
      sigma,
      meanX,
      meanY,
    };
  }, [filteredItems]);

  // Regression trendline endpoints & +-0.85 sigma confidence corridor polygon
  const regressionGeom = useMemo(() => {
    const sampleXs = [70, 77.5, 85, 92.5, 100];
    const band = stats.sigma * 0.85;
    const upperPts = sampleXs.map((vx) => ({
      x: scaleX(vx),
      y: scaleY(stats.slope * vx + stats.intercept + band),
    }));
    const lowerPts = [...sampleXs].reverse().map((vx) => ({
      x: scaleX(vx),
      y: scaleY(stats.slope * vx + stats.intercept - band),
    }));
    const corridorPoints = [...upperPts, ...lowerPts]
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");

    return {
      corridorPoints,
      lineStart: { x: scaleX(70), y: scaleY(stats.slope * 70 + stats.intercept) },
      lineEnd: { x: scaleX(100), y: scaleY(stats.slope * 100 + stats.intercept) },
    };
  }, [stats, domain, width, height]);

  // Dynamic ticks based on zoom span
  const axisTicks = useMemo(() => {
    const step = spanX <= 12 ? 2 : spanX <= 20 ? 3 : 5;
    const startX = Math.ceil(domain.xMin / step) * step;
    const xTicks: number[] = [];
    for (let v = startX; v <= domain.xMax + 0.01; v += step) {
      xTicks.push(Math.round(v));
    }
    const startY = Math.ceil(domain.yMin / step) * step;
    const yTicks: number[] = [];
    for (let v = startY; v <= domain.yMax + 0.01; v += step) {
      yTicks.push(Math.round(v));
    }
    return { xTicks, yTicks };
  }, [domain, spanX]);

  // Dot-aware & label-aware collision-free placements
  const labelPlacements = useMemo(() => {
    const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const result = new Map<
      string,
      { lx: number; ly: number; anchor: "middle" | "start" | "end"; text: string; priority: boolean }
    >();

    const visiblePoints = positionedPoints.filter(
      (pt) =>
        pt.px >= pad.left - 4 &&
        pt.px <= pad.left + plotW + 4 &&
        pt.py >= pad.top - 4 &&
        pt.py <= pad.top + plotH + 4
    );

    const candidates = [...visiblePoints]
      .filter(({ item }) => {
        const residual = item.funScore - (stats.slope * item.popularityIndex + stats.intercept);
        if (isZoomed) return true; // In zoomed view, try labeling all visible points cleanly!
        return (
          item.id === selectedId ||
          item.id === hovered?.id ||
          item.funScore >= 93 ||
          item.popularityIndex >= 96 ||
          residual >= stats.sigma * 0.75 ||
          (item.popularityIndex < 88 && item.funScore >= 87) ||
          (item.popularityIndex >= 94 && item.funScore <= 86)
        );
      })
      .sort((a, b) => {
        const aPrio =
          (a.item.id === hovered?.id ? 1000 : 0) +
          (a.item.id === selectedId ? 500 : 0) +
          a.item.funScore;
        const bPrio =
          (b.item.id === hovered?.id ? 1000 : 0) +
          (b.item.id === selectedId ? 500 : 0) +
          b.item.funScore;
        return bPrio - aPrio;
      });

    const offsets: Array<{ dx: number; dy: number; anchor: "middle" | "start" | "end" }> = [
      { dx: 0, dy: -9, anchor: "middle" },
      { dx: 0, dy: 15, anchor: "middle" },
      { dx: 8, dy: 3, anchor: "start" },
      { dx: -8, dy: 3, anchor: "end" },
      { dx: 8, dy: -8, anchor: "start" },
      { dx: -8, dy: -8, anchor: "end" },
      { dx: 8, dy: 13, anchor: "start" },
      { dx: -8, dy: 13, anchor: "end" },
    ];

    const maxLabels = isZoomed ? 28 : 15;

    for (const { item, px, py } of candidates) {
      const isForced = item.id === hovered?.id || item.id === selectedId;
      if (!isForced && result.size >= maxLabels) continue;

      const shortText = item.title.length > 9 ? `${item.title.slice(0, 8)}…` : item.title;
      const charW = isZoomed ? 6.6 : 6.0;
      const estW = Math.max(38, shortText.length * charW);
      const estH = 12;

      let chosen: { lx: number; ly: number; anchor: "middle" | "start" | "end" } | null = null;
      for (const off of offsets) {
        const lx = px + off.dx;
        const ly = py + off.dy;
        const x1 =
          off.anchor === "middle" ? lx - estW / 2 : off.anchor === "start" ? lx : lx - estW;
        const x2 = x1 + estW;
        const y1 = ly - estH + 2;
        const y2 = ly + 2;

        if (
          x1 < pad.left + 4 ||
          x2 > pad.left + plotW - 4 ||
          y1 < pad.top + 18 ||
          y2 > pad.top + plotH - 14
        ) {
          continue;
        }
        const overlapsLabel = placed.some(
          (b) => !(x2 < b.x1 - 5 || x1 > b.x2 + 5 || y2 < b.y1 - 4 || y1 > b.y2 + 4)
        );
        if (overlapsLabel) continue;

        // Avoid overlapping nearby data circles so dots remain crisp and clickable
        if (!isForced) {
          const overlapsDot = visiblePoints.some((other) => {
            if (other.item.id === item.id) return false;
            const padDot = other.baseR + 2;
            return (
              other.px >= x1 - padDot &&
              other.px <= x2 + padDot &&
              other.py >= y1 - padDot &&
              other.py <= y2 + padDot
            );
          });
          if (overlapsDot) continue;
        }

        chosen = { lx, ly, anchor: off.anchor };
        placed.push({ x1, y1, x2, y2 });
        break;
      }

      if (!chosen && isForced) {
        const lx = Math.max(pad.left + 32, Math.min(pad.left + plotW - 32, px));
        const ly = py < pad.top + 38 ? py + 16 : py - 10;
        chosen = { lx, ly, anchor: "middle" };
      }

      if (chosen) {
        result.set(item.id, { ...chosen, text: shortText, priority: isForced });
      }
    }

    return result;
  }, [positionedPoints, selectedId, hovered, stats, isZoomed, width, height]);

  const activePoint =
    positionedPoints.find((p) => p.item.id === (hovered?.id ?? selectedId)) ?? null;
  const activeItem = activePoint?.item ?? null;
  const activeResidual = activeItem
    ? activeItem.funScore - (stats.slope * activeItem.popularityIndex + stats.intercept)
    : 0;

  // Native non-passive wheel listener: stops browser zoom / 3D wall scroll interference completely
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const cur = domainRef.current;
      const curSpanX = Math.max(6, cur.xMax - cur.xMin);
      const curSpanY = Math.max(6, cur.yMax - cur.yMin);
      const curZoomed = curSpanX < 29.5 || curSpanY < 29.5;

      // Two-finger trackpad pan when zoomed (horizontal motion or Shift+Wheel) without pinch modifier
      if (curZoomed && !e.ctrlKey && !e.metaKey && (Math.abs(e.deltaX) > 0.5 || e.shiftKey)) {
        const svgPlotW = (plotW / width) * rect.width;
        const svgPlotH = (plotH / height) * rect.height;
        const dxVal = (e.deltaX / Math.max(1, svgPlotW)) * curSpanX;
        const dyVal = (-e.deltaY / Math.max(1, svgPlotH)) * curSpanY;
        setDomain(
          clampDomainWindow(
            cur.xMin + dxVal,
            cur.xMax + dxVal,
            cur.yMin + dyVal,
            cur.yMax + dyVal
          )
        );
        return;
      }

      const relX = Math.max(
        0,
        Math.min(1, (((e.clientX - rect.left) / rect.width) * width - pad.left) / plotW)
      );
      const relY = Math.max(
        0,
        Math.min(1, 1 - (((e.clientY - rect.top) / rect.height) * height - pad.top) / plotH)
      );
      const anchorX = cur.xMin + relX * curSpanX;
      const anchorY = cur.yMin + relY * curSpanY;
      const factor = e.deltaY < 0 ? 0.85 : 1.18;
      zoomBy(factor, anchorX, anchorY);
    };

    svg.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onNativeWheel);
  }, [width, height, plotW, plotH, pad.left, pad.top]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const onDot = Boolean((e.target as HTMLElement).closest("[data-scatter-point='true']"));
    if (onDot && !isZoomed) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error if synthetic
    }
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      xMin: domain.xMin,
      xMax: domain.xMax,
      yMin: domain.yMin,
      yMax: domain.yMax,
      moved: false,
    };
    setIsPanning(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const start = panStartRef.current;
    const svg = svgRef.current;
    if (!start || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxPx = e.clientX - start.clientX;
    const dyPx = e.clientY - start.clientY;
    if (Math.hypot(dxPx, dyPx) > 4) {
      start.moved = true;
      suppressClickRef.current = true;
    }
    if (!start.moved) return;
    const sx = start.xMax - start.xMin;
    const sy = start.yMax - start.yMin;
    const svgPlotW = (plotW / width) * rect.width;
    const svgPlotH = (plotH / height) * rect.height;
    const dValX = (-dxPx / Math.max(1, svgPlotW)) * sx;
    const dValY = (dyPx / Math.max(1, svgPlotH)) * sy;
    applyDomain(
      start.xMin + dValX,
      start.xMax + dValX,
      start.yMin + dValY,
      start.yMax + dValY
    );
  };

  const handlePointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panStartRef.current) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release error
      }
    }
    panStartRef.current = null;
    setIsPanning(false);
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 60);
  };

  return (
    <div data-no-pan="true" className="w-full h-full flex flex-col justify-between gap-2">
      {/* Top Analytical Control, Density Zoom & Correlation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-full p-0.5 border border-white/10 bg-white/[0.04]">
            {(["전체", "OTT 시리즈", "영화"] as const).map((tab) => {
              const active = typeFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTypeFilter(tab)}
                  className={`rounded-full px-2.5 py-0.5 transition-colors whitespace-nowrap ${
                    active
                      ? isStudio
                        ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white font-semibold"
                        : "bg-[#2E2320] text-white font-semibold"
                      : isStudio
                      ? "text-[#C9B8B0] hover:text-[#FAF3EE]"
                      : "text-[#73625C] hover:text-[#2E2320]"
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* Cluster Zoom Presets & +/- Controls */}
          <div
            className={`flex items-center gap-0.5 rounded-full p-0.5 border ${
              isStudio
                ? "border-white/12 bg-white/[0.04]"
                : "border-[#E8DCD4] bg-[#FBF6F0]"
            }`}
          >
            <button
              type="button"
              onClick={resetZoom}
              className={`rounded-full px-2 py-0.5 transition-colors whitespace-nowrap ${
                isFullPreset
                  ? isStudio
                    ? "bg-white/15 text-[#FAF3EE] font-semibold"
                    : "bg-[#2E2320] text-white font-semibold"
                  : isStudio
                  ? "text-[#B5A39B] hover:text-white"
                  : "text-[#73625C] hover:text-[#2E2320]"
              }`}
            >
              전체
            </button>
            <button
              type="button"
              onClick={focusCluster84}
              title="작품이 몰려있는 84~100 구간 확대"
              className={`rounded-full px-2 py-0.5 transition-colors whitespace-nowrap ${
                isClusterPreset
                  ? isStudio
                    ? "bg-[#38BDF8]/25 text-[#7DD3FC] font-semibold"
                    : "bg-[#334866] text-white font-semibold"
                  : isStudio
                  ? "text-[#B5A39B] hover:text-white"
                  : "text-[#73625C] hover:text-[#2E2320]"
              }`}
            >
              밀집 84+
            </button>
            <button
              type="button"
              onClick={focusElite90}
              title="최상위 90~100 구간 초정밀 확대"
              className={`rounded-full px-2 py-0.5 transition-colors whitespace-nowrap ${
                isElitePreset
                  ? isStudio
                    ? "bg-[#38BDF8]/25 text-[#7DD3FC] font-semibold"
                    : "bg-[#334866] text-white font-semibold"
                  : isStudio
                  ? "text-[#B5A39B] hover:text-white"
                  : "text-[#73625C] hover:text-[#2E2320]"
              }`}
            >
              90+ 확대
            </button>
            <button
              type="button"
              onClick={() => zoomBy(0.75, 93, 93)}
              aria-label="그래프 확대"
              title="확대 (+)"
              className={`rounded-full p-1 transition-colors ${
                isStudio ? "text-[#DFD2CC] hover:bg-white/10" : "text-[#5C4C47] hover:bg-[#EFE5DE]"
              }`}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.33)}
              disabled={!isZoomed}
              aria-label="그래프 축소"
              title="축소 (-)"
              className={`rounded-full p-1 transition-colors disabled:opacity-35 ${
                isStudio ? "text-[#DFD2CC] hover:bg-white/10" : "text-[#5C4C47] hover:bg-[#EFE5DE]"
              }`}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            {isZoomed && (
              <>
                <span aria-hidden="true" className="mx-0.5 h-3 w-px bg-white/15" />
                <button
                  type="button"
                  onClick={() => panBy(0, spanY * 0.22)}
                  aria-label="그래프 위로 이동"
                  title="위로 이동"
                  className={`rounded-full p-1 transition-colors ${
                    isStudio ? "text-[#DFD2CC] hover:bg-white/10" : "text-[#5C4C47] hover:bg-[#EFE5DE]"
                  }`}
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => panBy(0, -spanY * 0.22)}
                  aria-label="그래프 아래로 이동"
                  title="아래로 이동"
                  className={`rounded-full p-1 transition-colors ${
                    isStudio ? "text-[#DFD2CC] hover:bg-white/10" : "text-[#5C4C47] hover:bg-[#EFE5DE]"
                  }`}
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => panBy(-spanX * 0.22, 0)}
                  aria-label="그래프 왼쪽으로 이동"
                  title="왼쪽으로 이동"
                  className={`rounded-full p-1 transition-colors ${
                    isStudio ? "text-[#DFD2CC] hover:bg-white/10" : "text-[#5C4C47] hover:bg-[#EFE5DE]"
                  }`}
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => panBy(spanX * 0.22, 0)}
                  aria-label="그래프 오른쪽으로 이동"
                  title="오른쪽으로 이동"
                  className={`rounded-full p-1 transition-colors ${
                    isStudio ? "text-[#DFD2CC] hover:bg-white/10" : "text-[#5C4C47] hover:bg-[#EFE5DE]"
                  }`}
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  aria-label="확대 초기화"
                  title="원래 비율로"
                  className={`rounded-full p-1 transition-colors ${
                    isStudio ? "text-[#F5A88C] hover:bg-white/10" : "text-[#8F2F45] hover:bg-[#EFE5DE]"
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
          <span
            className={`rounded-full px-2.5 py-0.5 border ${
              isStudio
                ? "border-white/12 bg-white/[0.04] text-[#DFD2CC]"
                : "border-[#E8DCD4] bg-[#FBF6F0] text-[#5C4C47]"
            }`}
          >
            {isZoomed ? `${zoomRatio}x · ` : ""}
            r=<strong className={isStudio ? "text-[#38BDF8]" : "text-[#334866]"}>{stats.r.toFixed(2)}</strong>
            <span className="mx-1 opacity-35">·</span>
            R²={stats.rSquared.toFixed(2)}
          </span>
          <button
            type="button"
            onClick={() => setShowAnalytics((v) => !v)}
            className={`rounded-full px-2.5 py-0.5 border transition-colors ${
              showAnalytics
                ? isStudio
                  ? "border-[#38BDF8]/45 bg-[#38BDF8]/12 text-[#7DD3FC]"
                  : "border-[#334866]/40 bg-[#F2F5FA] text-[#334866] font-medium"
                : isStudio
                ? "border-white/10 text-[#A8968E] hover:text-[#FAF3EE]"
                : "border-[#E8DCD4] text-[#9C8B85] hover:text-[#2E2320]"
            }`}
          >
            추세선·등고선
          </button>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className={`w-full h-auto overflow-visible select-none touch-none ${
            isZoomed ? (isPanning ? "cursor-grabbing" : "cursor-grab") : "cursor-default"
          }`}
        >
          <defs>
            <clipPath id={`scatter-clip-${uid}`}>
              <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
            </clipPath>
            <linearGradient id={`corridor-grad-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isStudio ? "#38BDF8" : "#334866"} stopOpacity="0.06" />
              <stop offset="100%" stopColor={isStudio ? "#F09472" : "#B84C63"} stopOpacity="0.14" />
            </linearGradient>
            <radialGradient id={`sweetspot-glow-${uid}`} cx="85%" cy="15%" r="55%">
              <stop offset="0%" stopColor="#E0647B" stopOpacity={isStudio ? "0.2" : "0.1"} />
              <stop offset="100%" stopColor="#E0647B" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`gem-glow-${uid}`} cx="20%" cy="15%" r="55%">
              <stop offset="0%" stopColor="#88D49E" stopOpacity={isStudio ? "0.18" : "0.1"} />
              <stop offset="100%" stopColor="#88D49E" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Outer Plot Frame */}
          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={plotH}
            rx={6}
            fill={isStudio ? "rgba(10, 12, 18, 0.45)" : "rgba(251, 246, 240, 0.5)"}
            stroke={isStudio ? "rgba(255,255,255,0.12)" : "rgba(46,35,32,0.12)"}
          />

          {/* Ambient Quadrant Glows, Contours & Trendline */}
          <g clipPath={`url(#scatter-clip-${uid})`}>
            <rect x={midX} y={pad.top} width={Math.max(0, pad.left + plotW - midX)} height={Math.max(0, midY - pad.top)} fill={`url(#sweetspot-glow-${uid})`} />
            <rect x={pad.left} y={pad.top} width={Math.max(0, midX - pad.left)} height={Math.max(0, midY - pad.top)} fill={`url(#gem-glow-${uid})`} />

            {showAnalytics &&
              [85, 90, 95].map((iso) => {
                const xAtTop = clampVal(iso * 2 - 100);
                const yAtRight = clampVal(iso * 2 - 100);
                const xAtLeft = clampVal(iso * 2 - 70);
                const p1 = {
                  x: scaleX(Math.max(70, xAtTop)),
                  y: scaleY(Math.min(100, iso * 2 - Math.max(70, xAtTop))),
                };
                const p2 = {
                  x: scaleX(Math.min(100, xAtLeft)),
                  y: scaleY(Math.max(70, yAtRight)),
                };
                const midCtrlX = (p1.x + p2.x) / 2 + 12;
                const midCtrlY = (p1.y + p2.y) / 2 + 12;
                const d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${midCtrlX.toFixed(1)} ${midCtrlY.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
                return (
                  <g key={iso}>
                    <path
                      d={d}
                      fill="none"
                      stroke={
                        iso === 95
                          ? isStudio
                            ? "rgba(240, 148, 114, 0.34)"
                            : "rgba(184, 76, 99, 0.25)"
                          : isStudio
                          ? "rgba(255, 255, 255, 0.1)"
                          : "rgba(46, 35, 32, 0.09)"
                      }
                      strokeWidth={iso === 95 ? 1.3 : 1}
                      strokeDasharray="2 4"
                    />
                    <text
                      x={p2.x - 6}
                      y={p2.y - 4}
                      textAnchor="end"
                      className={`text-[9px] font-mono-tabular ${
                        isStudio ? "fill-[#A8968E]" : "fill-[#9C8B85]"
                      }`}
                    >
                      종합 {iso}
                    </text>
                  </g>
                );
              })}

            {showAnalytics && (
              <>
                <polygon
                  points={regressionGeom.corridorPoints}
                  fill={`url(#corridor-grad-${uid})`}
                />
                <line
                  x1={regressionGeom.lineStart.x}
                  y1={regressionGeom.lineStart.y}
                  x2={regressionGeom.lineEnd.x}
                  y2={regressionGeom.lineEnd.y}
                  stroke={isStudio ? "#38BDF8" : "#334866"}
                  strokeWidth={1.6}
                  strokeDasharray="6 4"
                  opacity={0.78}
                />
              </>
            )}

            {/* Reference Quadrant Dividers inside clip */}
            <line
              x1={midX}
              y1={pad.top}
              x2={midX}
              y2={pad.top + plotH}
              stroke={isStudio ? "rgba(255, 255, 255, 0.22)" : "rgba(46, 35, 32, 0.18)"}
              strokeDasharray="3 4"
            />
            <line
              x1={pad.left}
              y1={midY}
              x2={pad.left + plotW}
              y2={midY}
              stroke={isStudio ? "rgba(255, 255, 255, 0.22)" : "rgba(46, 35, 32, 0.18)"}
              strokeDasharray="3 4"
            />
          </g>

          {/* Dynamic Grid Lines & Axis Ticks */}
          {axisTicks.xTicks.map((tick) => (
            <g key={`xt-${tick}`}>
              <line
                x1={scaleX(tick)}
                y1={pad.top}
                x2={scaleX(tick)}
                y2={pad.top + plotH}
                stroke={isStudio ? "rgba(255, 255, 255, 0.08)" : "rgba(46, 35, 32, 0.07)"}
              />
              <text
                x={scaleX(tick)}
                y={pad.top + plotH + 17}
                textAnchor="middle"
                className={`text-[10.5px] font-mono-tabular ${isStudio ? "fill-[#B5A39B]" : "fill-[#9C8B85]"}`}
              >
                {tick}
              </text>
            </g>
          ))}
          {axisTicks.yTicks.map((tick) => (
            <g key={`yt-${tick}`}>
              <line
                x1={pad.left}
                y1={scaleY(tick)}
                x2={pad.left + plotW}
                y2={scaleY(tick)}
                stroke={isStudio ? "rgba(255, 255, 255, 0.08)" : "rgba(46, 35, 32, 0.07)"}
              />
              <text
                x={pad.left - 10}
                y={scaleY(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                className={`text-[10.5px] font-mono-tabular ${isStudio ? "fill-[#B5A39B]" : "fill-[#9C8B85]"}`}
              >
                {tick}
              </text>
            </g>
          ))}

          {/* Quadrant Corner Telemetry Labels */}
          <text
            x={pad.left + 10}
            y={pad.top + 15}
            className={`text-[10px] font-semibold ${isStudio ? "fill-[#88D49E]" : "fill-[#2F5736]"}`}
          >
            기대 초과 수작 (+Δ)
          </text>
          <text
            x={pad.left + plotW - 10}
            y={pad.top + 15}
            textAnchor="end"
            className={`text-[10px] font-semibold ${isStudio ? "fill-[#F28C9F]" : "fill-[#8F2F45]"}`}
          >
            고화제 · 고만족 명작
          </text>
          <text
            x={pad.left + plotW - 10}
            y={pad.top + plotH - 9}
            textAnchor="end"
            className={`text-[10px] font-medium ${isStudio ? "fill-[#F09472]" : "fill-[#8C3E1E]"}`}
          >
            화제성 중심 · 호불호 분기 (-Δ)
          </text>

          {/* Axis Titles */}
          <text
            x={pad.left + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            className={`text-[11px] ${isStudio ? "fill-[#C9B8B0]" : "fill-[#73625C]"}`}
          >
            국내 시청률 · 화제성 지수 (X) →
          </text>
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
            className={`text-[11px] ${isStudio ? "fill-[#C9B8B0]" : "fill-[#73625C]"}`}
          >
            실관람 재미 지수 (Y) →
          </text>

          {/* Clipped Points, Crosshair & Collision-Free Labels */}
          <g clipPath={`url(#scatter-clip-${uid})`}>
            {activePoint &&
              activePoint.px >= pad.left &&
              activePoint.px <= pad.left + plotW &&
              activePoint.py >= pad.top &&
              activePoint.py <= pad.top + plotH && (
                <g className="pointer-events-none">
                  <line
                    x1={activePoint.px}
                    y1={activePoint.py}
                    x2={activePoint.px}
                    y2={pad.top + plotH}
                    stroke={isStudio ? "#38BDF8" : "#8F2F45"}
                    strokeWidth={1.1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                  <line
                    x1={pad.left}
                    y1={activePoint.py}
                    x2={activePoint.px}
                    y2={activePoint.py}
                    stroke={isStudio ? "#38BDF8" : "#8F2F45"}
                    strokeWidth={1.1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                </g>
              )}

            {/* Smaller, Crisp Dots */}
            {positionedPoints.map(({ item, px, py, baseR }) => {
              const isSelected = selectedId === item.id;
              const isHovered = hovered?.id === item.id;
              const isActive = isSelected || isHovered;
              const radius = isActive ? baseR + 2 : baseR;
              const color = isSelected
                ? isStudio
                  ? "#FAF3EE"
                  : "#2E2320"
                : item.type === "영화"
                ? isStudio
                  ? "#F09472"
                  : "#C2623A"
                : isStudio
                ? "#E0647B"
                : "#B84C63";
              return (
                <g
                  key={item.id}
                  data-scatter-point="true"
                  className="cursor-pointer"
                  onMouseEnter={() => setHovered(item)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelect(item);
                  }}
                >
                  {isActive && (
                    <circle
                      cx={px}
                      cy={py}
                      r={radius + 4.5}
                      fill="none"
                      stroke={isStudio ? "#38BDF8" : "#8F2F45"}
                      strokeWidth={1.2}
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    cx={px}
                    cy={py}
                    r={radius}
                    fill={color}
                    fillOpacity={isActive ? 1 : 0.88}
                    stroke={isStudio ? "#110D13" : "#FFFDF9"}
                    strokeWidth={1.25}
                  />
                </g>
              );
            })}

            {/* Render Labels in Top Layer Above Dots */}
            {positionedPoints.map(({ item }) => {
              const placement = labelPlacements.get(item.id);
              if (!placement) return null;
              const isActive = selectedId === item.id || hovered?.id === item.id;
              return (
                <text
                  key={`lbl-${item.id}`}
                  x={placement.lx}
                  y={placement.ly}
                  textAnchor={placement.anchor}
                  paintOrder="stroke"
                  stroke={isStudio ? "#120E14" : "#FFFDF9"}
                  strokeWidth="3.4"
                  strokeLinejoin="round"
                  className={`${isZoomed ? "text-[10.5px]" : "text-[9.5px]"} pointer-events-none ${
                    isActive
                      ? isStudio
                        ? "fill-[#FAF3EE] font-bold"
                        : "fill-[#2E2320] font-bold"
                      : isStudio
                      ? "fill-[#E6DAD4] font-medium"
                      : "fill-[#5C4C47] font-medium"
                  }`}
                >
                  {placement.text}
                </text>
              );
            })}
          </g>

          {/* Axis Readout Pills Outside Clip */}
          {activeItem &&
            activePoint &&
            activePoint.px >= pad.left &&
            activePoint.px <= pad.left + plotW &&
            activePoint.py >= pad.top &&
            activePoint.py <= pad.top + plotH && (() => {
              const accent = isStudio ? "#38BDF8" : "#8F2F45";
              return (
                <g className="pointer-events-none">
                  <rect
                    x={activePoint.px - 15}
                    y={pad.top + plotH + 4}
                    width={30}
                    height={16}
                    rx={4}
                    fill={accent}
                  />
                  <text
                    x={activePoint.px}
                    y={pad.top + plotH + 15}
                    textAnchor="middle"
                    className="text-[10px] font-mono-tabular font-bold fill-white"
                  >
                    {activeItem.popularityIndex}
                  </text>
                  <rect
                    x={pad.left - 34}
                    y={activePoint.py - 8}
                    width={29}
                    height={16}
                    rx={4}
                    fill={accent}
                  />
                  <text
                    x={pad.left - 19.5}
                    y={activePoint.py + 3.5}
                    textAnchor="middle"
                    className="text-[10px] font-mono-tabular font-bold fill-white"
                  >
                    {activeItem.funScore}
                  </text>
                </g>
              );
            })()}
        </svg>
      </div>

      {/* Bottom Legend + Residual Telemetry Readout */}
      <div
        className={`mt-1 flex flex-wrap items-center justify-between gap-3 border-t pt-2.5 text-xs ${
          isStudio ? "border-white/10" : "border-[#EFE5DE]"
        }`}
      >
        <div className={`flex flex-wrap items-center gap-3.5 ${isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"}`}>
          <span className="flex items-center gap-1.5">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${isStudio ? "bg-[#E0647B]" : "bg-[#B84C63]"}`} />
            OTT 시리즈
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${isStudio ? "bg-[#F09472]" : "bg-[#C2623A]"}`} />
            영화
          </span>
          <span className="hidden sm:inline text-[11px] opacity-80">
            · 휠/버튼 확대 · 드래그 이동 · 점 클릭 시 상세 레이더
          </span>
        </div>
        {activeItem ? (
          <div className={`font-mono-tabular text-[11.5px] ${isStudio ? "text-[#DFD2CC]" : "text-[#5C4C47]"}`}>
            <span className={`font-semibold ${isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}`}>
              {activeItem.title}
            </span>
            <span className="mx-1.5 opacity-35">·</span>
            <span>화제성 {activeItem.popularityIndex}</span>
            <span className="mx-1 opacity-35">/</span>
            <span className={`font-semibold ${isStudio ? "text-[#F09472]" : "text-[#8F2F45]"}`}>
              재미 {activeItem.funScore}
            </span>
            <span className="mx-1.5 opacity-35">·</span>
            <span
              className={`font-semibold ${
                activeResidual >= 0
                  ? isStudio
                    ? "text-[#88D49E]"
                    : "text-[#2F5736]"
                  : isStudio
                  ? "text-[#F09472]"
                  : "text-[#8C3E1E]"
              }`}
            >
              기대 대비 {activeResidual >= 0 ? `+${activeResidual.toFixed(1)}` : activeResidual.toFixed(1)}Δ
            </span>
          </div>
        ) : (
          <span className={`text-[11px] ${isStudio ? "text-[#A8968E]" : "text-[#9C8B85]"}`}>
            {isZoomed
              ? "드래그로 이동하거나 ‘전체’를 눌러 원래 비율로 돌아갑니다"
              : "밀집 구간(84+)을 확대하거나 점을 클릭해 상세 리뷰를 확인하세요"}
          </span>
        )}
      </div>
    </div>
  );
};

interface FunRankingBarsProps {
  items: MediaItem[];
  metric: "funScore" | "popularityIndex" | "immersion" | "rewatch";
  onSelect: (item: MediaItem) => void;
  theme?: "paper" | "studio";
  referenceDate?: string | null;
  snapshots?: DailySnapshotPoint[];
}

const SERIES_COLORS = [
  "#E0647B", // Rose Crimson
  "#F09472", // Warm Coral
  "#F5C068", // Amber Gold
  "#7EC492", // Sage Mint
  "#7AA2E3", // Cobalt Sky
  "#C792EA", // Soft Plum
];

interface SnapshotDateInfo {
  idx: number;
  dateStr: string;
  shortDate: string;
  label: string;
}

function normalizeTitleLookup(value: string): string {
  return value.toLowerCase().replace(/[\s·:\-!?,.()[\]'"‘’“”]/g, "");
}

function getMetricValue(
  item: MediaItem,
  metric: "funScore" | "popularityIndex" | "immersion" | "rewatch"
): number {
  if (metric === "funScore") return item.funScore;
  if (metric === "popularityIndex") return item.popularityIndex;
  if (metric === "immersion") return item.axes.immersion;
  return item.axes.rewatch;
}

function getSnapshotMetricValue(
  snap: DailySnapshotPoint | undefined,
  item: MediaItem,
  metric: "funScore" | "popularityIndex" | "immersion" | "rewatch"
): number {
  if (!snap) return getMetricValue(item, metric);
  if (metric === "funScore") return snap.funScore;
  if (metric === "popularityIndex") return snap.popularityIndex;
  if (metric === "immersion") return item.axes.immersion;
  return item.axes.rewatch;
}

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length === 3) return `${parts[1]}.${parts[2]}`;
  return dateStr;
}

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export const FunRankingBars: React.FC<FunRankingBarsProps> = ({
  items,
  metric,
  onSelect,
  theme = "paper",
  referenceDate,
  snapshots = [],
}) => {
  const isStudio = theme === "studio";
  const uid = useId().replace(/:/g, "");
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Build real chronological snapshot dates from persisted DB snapshots only
  const snapshotDateList = useMemo<SnapshotDateInfo[]>(() => {
    const comparedIdSet = new Set(items.map((i) => i.id));
    const comparedKeySet = new Set(items.map((i) => normalizeTitleLookup(i.title)));

    const relevantSnaps = snapshots.filter(
      (s) => comparedIdSet.has(s.workId) || comparedKeySet.has(normalizeTitleLookup(s.title))
    );
    const sourceSnaps = relevantSnaps.length > 0 ? relevantSnaps : snapshots;
    const uniqueDates = Array.from(new Set(sourceSnaps.map((s) => s.snapshotDate))).sort((a, b) =>
      a.localeCompare(b)
    );

    if (uniqueDates.length === 0) {
      const todayFallback = referenceDate?.replace(/\./g, "-") || "실시간 기준";
      return [
        {
          idx: 0,
          dateStr: todayFallback,
          shortDate: formatShortDate(todayFallback),
          label: "현재 실측",
        },
      ];
    }

    return uniqueDates.slice(-14).map((d, idx) => ({
      idx,
      dateStr: d,
      shortDate: formatShortDate(d),
      label: `D${idx + 1}`,
    }));
  }, [items, snapshots, referenceDate]);

  const hasMultiDaySeries = snapshotDateList.length >= 2;
  const maxDateIdx = Math.max(0, snapshotDateList.length - 1);

  useEffect(() => {
    setSelectedIdx(maxDateIdx);
    setHoveredIdx(null);
    setIsPlaying(false);
  }, [maxDateIdx]);

  const activeDateIdx = Math.min(maxDateIdx, hoveredIdx ?? selectedIdx);
  const activeDateInfo = snapshotDateList[activeDateIdx] ?? snapshotDateList[maxDateIdx];
  const firstDateInfo = snapshotDateList[0];

  useEffect(() => {
    if (!isPlaying || !hasMultiDaySeries) return;
    const timer = window.setInterval(() => {
      setSelectedIdx((prev) => {
        if (prev >= maxDateIdx) {
          setIsPlaying(false);
          return maxDateIdx;
        }
        return prev + 1;
      });
    }, 680);
    return () => window.clearInterval(timer);
  }, [isPlaying, hasMultiDaySeries, maxDateIdx]);

  const handleTogglePlay = () => {
    if (!hasMultiDaySeries) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    setHoveredIdx(null);
    if (selectedIdx >= maxDateIdx) {
      setSelectedIdx(0);
    }
    setIsPlaying(true);
  };

  // Map each item to its real snapshot values across distinct real snapshot dates
  const seriesList = useMemo(() => {
    const ordered = [...items].sort(
      (a, b) => getMetricValue(b, metric) - getMetricValue(a, metric)
    );

    return ordered.map((item, idx) => {
      const normTitle = normalizeTitleLookup(item.title);
      const itemSnaps = snapshots.filter(
        (s) => s.workId === item.id || normalizeTitleLookup(s.title) === normTitle
      );
      const byDate = new Map(itemSnaps.map((s) => [s.snapshotDate, s]));

      let lastKnown = getMetricValue(item, metric);
      const values = snapshotDateList.map((dInfo) => {
        const snap = byDate.get(dInfo.dateStr);
        if (snap) {
          lastKnown = getSnapshotMetricValue(snap, item, metric);
        }
        return lastKnown;
      });

      return {
        item,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        values,
        hasRealSnaps: itemSnaps.length > 0,
      };
    });
  }, [items, metric, snapshots, snapshotDateList]);

  const { yMin, yMax, yTicks } = useMemo(() => {
    let minVal = 85;
    for (const s of seriesList) {
      for (const v of s.values) {
        if (v < minVal) minVal = v;
      }
    }
    const floored = Math.max(50, Math.floor((minVal - 4) / 5) * 5);
    const maxVal = 100;
    const ticks: number[] = [];
    const step = maxVal - floored > 25 ? 10 : 5;
    for (let t = floored; t <= maxVal; t += step) {
      ticks.push(t);
    }
    if (ticks[ticks.length - 1] !== maxVal) ticks.push(maxVal);
    return { yMin: floored, yMax: maxVal, yTicks: ticks };
  }, [seriesList]);

  const liveRanked = useMemo(() => {
    return [...seriesList]
      .map((s) => {
        const currentVal = s.values[activeDateIdx] ?? s.values[s.values.length - 1] ?? 0;
        const firstVal = s.values[0] ?? currentVal;
        const launchDelta = Number((currentVal - firstVal).toFixed(1));
        return { ...s, currentVal, launchDelta };
      })
      .sort((a, b) => b.currentVal - a.currentVal);
  }, [seriesList, activeDateIdx]);

  const focusedSeries =
    seriesList.find((s) => s.item.id === hoveredId) ?? liveRanked[0] ?? seriesList[0];

  const width = isStudio ? 720 : 680;
  const height = isStudio ? 395 : 295;
  const pad = { top: 24, right: 24, bottom: 44, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const scaleX = (idx: number) =>
    maxDateIdx === 0 ? pad.left + plotW / 2 : pad.left + (idx / maxDateIdx) * plotW;
  const scaleY = (val: number) =>
    pad.top + plotH - ((val - yMin) / Math.max(1, yMax - yMin)) * plotH;

  const activeX = scaleX(activeDateIdx);
  const clipWidth = Math.max(4, activeX - pad.left + 8);

  const handleSvgPointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!hasMultiDaySeries) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - pad.left) / plotW));
    const nearest = Math.round(ratio * maxDateIdx);
    setHoveredIdx(nearest);
  };

  if (seriesList.length === 0) {
    return (
      <div
        className={`rounded-xl border p-6 text-center text-xs ${
          isStudio
            ? "border-white/10 bg-white/[0.04] text-[#C9B8B0]"
            : "border-[#E8DCD4] bg-[#FBF6F0] text-[#73625C]"
        }`}
      >
        비교함에 작품을 추가하면 실제 누적 스냅샷 기반 순위와 지표 비교를 확인할 수 있습니다.
      </div>
    );
  }

  return (
    <div className={isStudio ? "flex-1 min-h-0 grid grid-cols-12 gap-5 items-stretch" : "space-y-4"}>
      {/* Left/Main Panel: Multi-Day Real Snapshot Curve OR Honest Single-Day Bar Comparison */}
      <div
        className={`${
          isStudio
            ? "col-span-8 rounded-2xl border border-white/[0.1] bg-white/[0.03] p-5"
            : "rounded-2xl border border-[#E8DCD4] bg-[#FBF6F0]/70 p-3.5"
        } flex flex-col justify-between gap-2.5`}
      >
        {hasMultiDaySeries ? (
          <>
            {/* Real Snapshot Date Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                    isPlaying
                      ? "bg-gradient-to-r from-[#E0647B] to-[#F09472] text-white"
                      : isStudio
                      ? "border border-white/15 bg-white/[0.08] text-[#FAF3EE] hover:border-[#F09472]/60"
                      : "border border-[#DDD0C8] bg-[#FFFDF9] text-[#2E2320] hover:border-[#B84C63]"
                  }`}
                >
                  {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {isPlaying ? "재생 중" : "실측 추이 재생"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setHoveredIdx(null);
                    setSelectedIdx(maxDateIdx);
                  }}
                  aria-label="전체 누적 일자 보기"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    isStudio
                      ? "text-[#C9B8B0] hover:bg-white/[0.08] hover:text-[#FAF3EE]"
                      : "text-[#73625C] hover:bg-[#EFE5DE] hover:text-[#2E2320]"
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  최신
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {snapshotDateList.map((dInfo) => {
                  const active = dInfo.idx === activeDateIdx;
                  return (
                    <button
                      key={dInfo.dateStr}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setHoveredIdx(null);
                        setSelectedIdx(dInfo.idx);
                      }}
                      title={`실측 스냅샷 (${dInfo.dateStr})`}
                      className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] transition-colors whitespace-nowrap ${
                        active
                          ? isStudio
                            ? "bg-[#F09472]/25 text-[#F5A88C] border border-[#F09472]/50 font-bold"
                            : "bg-[#2E2320] text-white font-bold"
                          : isStudio
                          ? "text-[#A8968E] hover:text-[#FAF3EE] hover:bg-white/[0.06]"
                          : "text-[#73625C] hover:text-[#2E2320] hover:bg-[#EFE5DE]"
                      }`}
                    >
                      {dInfo.shortDate}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SVG Real Multi-Day Spline & Area Chart */}
            <div className="relative w-full">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                onMouseMove={handleSvgPointerMove}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => {
                  if (hoveredIdx !== null) {
                    setIsPlaying(false);
                    setSelectedIdx(hoveredIdx);
                  }
                }}
                className="w-full h-auto cursor-crosshair select-none"
              >
                <defs>
                  <clipPath id={`ts-clip-${uid}`}>
                    <rect x={pad.left - 4} y={0} width={clipWidth} height={height} />
                  </clipPath>
                  {focusedSeries && (
                    <linearGradient id={`ts-area-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor={focusedSeries.color} stopOpacity={isStudio ? "0.32" : "0.22"} />
                      <stop offset="100%" stopColor={focusedSeries.color} stopOpacity="0.0" />
                    </linearGradient>
                  )}
                </defs>

                {yTicks.map((tick) => {
                  const y = scaleY(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={pad.left}
                        y1={y}
                        x2={pad.left + plotW}
                        y2={y}
                        stroke={isStudio ? "rgba(255,255,255,0.08)" : "rgba(46,35,32,0.08)"}
                        strokeDasharray={tick === yMin ? undefined : "3 4"}
                      />
                      <text
                        x={pad.left - 8}
                        y={y}
                        textAnchor="end"
                        dominantBaseline="middle"
                        className={`text-[10px] font-mono-tabular ${
                          isStudio ? "fill-[#A8968E]" : "fill-[#9C8B85]"
                        }`}
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {snapshotDateList.map((dInfo) => {
                  const x = scaleX(dInfo.idx);
                  const isCurrent = dInfo.idx === activeDateIdx;
                  return (
                    <g key={dInfo.dateStr}>
                      <line
                        x1={x}
                        y1={pad.top}
                        x2={x}
                        y2={pad.top + plotH}
                        stroke={
                          isCurrent
                            ? isStudio
                              ? "rgba(240,148,114,0.45)"
                              : "rgba(184,76,99,0.4)"
                            : isStudio
                            ? "rgba(255,255,255,0.04)"
                            : "rgba(46,35,32,0.04)"
                        }
                        strokeWidth={isCurrent ? 1.5 : 1}
                      />
                      <text
                        x={x}
                        y={pad.top + plotH + 16}
                        textAnchor="middle"
                        className={`text-[10px] font-mono-tabular ${
                          isCurrent
                            ? isStudio
                              ? "fill-[#F5A88C] font-bold"
                              : "fill-[#8F2F45] font-bold"
                            : isStudio
                            ? "fill-[#DFD2CC]"
                            : "fill-[#73625C]"
                        }`}
                      >
                        {dInfo.label}
                      </text>
                      <text
                        x={x}
                        y={pad.top + plotH + 30}
                        textAnchor="middle"
                        className={`text-[9.5px] font-mono-tabular ${
                          isCurrent
                            ? isStudio
                              ? "fill-[#F09472] font-semibold"
                              : "fill-[#8F2F45] font-semibold"
                            : isStudio
                            ? "fill-[#8E7D76]"
                            : "fill-[#9C8B85]"
                        }`}
                      >
                        {dInfo.shortDate}
                      </text>
                    </g>
                  );
                })}

                <g clipPath={`url(#ts-clip-${uid})`}>
                  {focusedSeries && (() => {
                    const pts = focusedSeries.values.map((v, idx) => ({
                      x: scaleX(idx),
                      y: scaleY(v),
                    }));
                    const linePath = buildSmoothPath(pts);
                    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
                    return <path d={areaPath} fill={`url(#ts-area-${uid})`} />;
                  })()}

                  {seriesList.map((s) => {
                    const pts = s.values.map((v, idx) => ({ x: scaleX(idx), y: scaleY(v) }));
                    const pathD = buildSmoothPath(pts);
                    const isFocused = focusedSeries?.item.id === s.item.id;
                    const dimmed = Boolean(hoveredId && hoveredId !== s.item.id);
                    return (
                      <g key={s.item.id}>
                        <path
                          d={pathD}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={isFocused ? 3.2 : 2}
                          strokeLinecap="round"
                          opacity={dimmed ? 0.24 : isFocused ? 1 : 0.78}
                          className="transition-opacity duration-200 cursor-pointer"
                          onMouseEnter={() => setHoveredId(s.item.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(s.item);
                          }}
                        />
                      </g>
                    );
                  })}
                </g>

                {seriesList.map((s) => {
                  const val = s.values[activeDateIdx] ?? s.values[s.values.length - 1];
                  const cx = activeX;
                  const cy = scaleY(val);
                  const isFocused = focusedSeries?.item.id === s.item.id;
                  const dimmed = Boolean(hoveredId && hoveredId !== s.item.id);
                  return (
                    <g
                      key={`node-${s.item.id}`}
                      opacity={dimmed ? 0.28 : 1}
                      className="cursor-pointer transition-opacity duration-200"
                      onMouseEnter={() => setHoveredId(s.item.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect(s.item);
                      }}
                    >
                      {isFocused && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={9}
                          fill={s.color}
                          fillOpacity={0.22}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isFocused ? 5 : 3.8}
                        fill={s.color}
                        stroke={isStudio ? "#171116" : "#FFFDF9"}
                        strokeWidth={1.8}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </>
        ) : (
          /* Honest Single-Day Factual Comparison Bars (zero fabricated historical curves) */
          <div className="flex-1 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className={`font-mono-tabular font-semibold ${isStudio ? "text-[#7DD3FC]" : "text-[#8F2F45]"}`}>
                실측 스냅샷 {snapshots.length > 0 ? "1일분 적재" : "기준 시점"} ({activeDateInfo.dateStr})
              </span>
              <span className={isStudio ? "text-[#A8968E]" : "text-[#73625C]"}>
                2일 이상 누적 시 날짜별 실제 추이 곡선이 열립니다
              </span>
            </div>

            <div className="space-y-2.5 flex-1 flex flex-col justify-center">
              {liveRanked.map((entry, idx) => {
                const pct = Math.max(12, Math.min(100, entry.currentVal));
                const isFocused = focusedSeries?.item.id === entry.item.id;
                return (
                  <button
                    key={entry.item.id}
                    type="button"
                    onMouseEnter={() => setHoveredId(entry.item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => onSelect(entry.item)}
                    className={`w-full text-left rounded-xl border px-3 py-2 transition-colors ${
                      isStudio
                        ? isFocused
                          ? "border-[#F09472]/55 bg-white/[0.08]"
                          : "border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]"
                        : isFocused
                        ? "border-[#B84C63]/50 bg-[#FFFDF9]"
                        : "border-[#E8DCD4] bg-[#FFFDF9]/80 hover:border-[#CFB8AF]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-tabular font-bold w-5 text-[11px] opacity-70">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className={`font-display font-bold truncate ${isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}`}>
                          {entry.item.title}
                        </span>
                        <span className={`hidden sm:inline truncate text-[11px] ${isStudio ? "text-[#A8968E]" : "text-[#73625C]"}`}>
                          {entry.item.viewershipMetric}
                        </span>
                      </div>
                      <span className={`font-mono-tabular font-bold shrink-0 ${isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"}`}>
                        {entry.currentVal.toFixed(entry.currentVal % 1 === 0 ? 0 : 1)}점
                      </span>
                    </div>
                    <div className={`h-2 w-full rounded-full overflow-hidden ${isStudio ? "bg-white/10" : "bg-[#EFE5DE]"}`}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: entry.color,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Focused Series Bottom Insight Strip with Real Snapshot Dates */}
        {focusedSeries && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs ${
              isStudio ? "border-white/10" : "border-[#E8DCD4]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: focusedSeries.color }}
              />
              <span className={`font-display font-bold truncate ${isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}`}>
                {focusedSeries.item.title}
              </span>
              <span className={`truncate hidden sm:inline ${isStudio ? "text-[#C9B8B0]" : "text-[#73625C]"}`}>
                {focusedSeries.item.sourceSummary || `${focusedSeries.item.genre} · ${focusedSeries.item.platforms[0]}`}
              </span>
            </div>
            <div className={`flex items-center gap-3 font-mono-tabular text-[11px] ${isStudio ? "text-[#DFD2CC]" : "text-[#5C4C47]"}`}>
              {hasMultiDaySeries ? (
                <span>
                  {firstDateInfo.shortDate} {focusedSeries.values[0].toFixed(1)} → {activeDateInfo.shortDate}{" "}
                  <strong className={isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"}>
                    {focusedSeries.values[activeDateIdx].toFixed(1)}점
                  </strong>
                </span>
              ) : (
                <span>
                  실측 기준{" "}
                  <strong className={isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"}>
                    {focusedSeries.values[0].toFixed(1)}점
                  </strong>
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelect(focusedSeries.item)}
                className={`font-semibold hover:underline ${isStudio ? "text-[#F5A88C]" : "text-[#8F2F45]"}`}
              >
                근거·상세 →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right / Bottom Live Real Snapshot Rank Ladder */}
      <div
        className={`${
          isStudio
            ? "col-span-4 rounded-2xl border border-white/[0.1] bg-white/[0.03] p-5"
            : "rounded-2xl border border-[#E8DCD4] bg-[#FBF6F0]/70 p-3.5"
        } flex flex-col justify-between gap-3`}
      >
        <div
          className={`flex items-center justify-between gap-2 border-b pb-2.5 text-xs ${
            isStudio ? "border-white/10" : "border-[#E8DCD4]"
          }`}
        >
          <div>
            <span className={`font-display ${isStudio ? "text-sm font-bold text-[#FAF3EE]" : "font-bold text-[#2E2320]"}`}>
              {hasMultiDaySeries ? "누적 스냅샷 순위" : "실측 비교 순위"}
            </span>
            <span className={`ml-1.5 font-mono-tabular text-[11px] ${isStudio ? "text-[#F09472]" : "text-[#8F2F45]"}`}>
              {activeDateInfo.dateStr}
            </span>
          </div>
          <span className={`font-mono-tabular text-[10.5px] shrink-0 ${isStudio ? "text-[#A8968E]" : "text-[#73625C]"}`}>
            {hasMultiDaySeries ? `${firstDateInfo.shortDate} 대비` : `${snapshotDateList.length}일 스냅샷`}
          </span>
        </div>

        <div className={`flex-1 flex flex-col ${isStudio ? "justify-evenly gap-1.5" : "space-y-1.5"}`}>
          {liveRanked.map((entry, rankIdx) => {
            const isHovered = hoveredId === entry.item.id;
            const deltaPositive = entry.launchDelta >= 0;
            return (
              <button
                key={entry.item.id}
                type="button"
                onMouseEnter={() => setHoveredId(entry.item.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelect(entry.item)}
                className={`w-full flex items-center justify-between gap-2 rounded-xl border ${
                  isStudio ? "px-3.5 py-2.5" : "px-2.5 py-1.5"
                } text-left transition-all ${
                  isStudio
                    ? isHovered
                      ? "border-[#F09472]/55 bg-white/[0.1]"
                      : "border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.07]"
                    : isHovered
                    ? "border-[#B84C63]/50 bg-[#FFFDF9]"
                    : "border-transparent bg-[#FFFDF9]/75 hover:border-[#E8DCD4]"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono-tabular text-[11px] font-bold w-4 shrink-0 ${
                      rankIdx === 0
                        ? isStudio
                          ? "text-[#F5A88C]"
                          : "text-[#8F2F45]"
                        : isStudio
                        ? "text-[#A8968E]"
                        : "text-[#9C8B85]"
                    }`}
                  >
                    {String(rankIdx + 1).padStart(2, "0")}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: entry.color }}
                  />
                  <span
                    className={`truncate text-xs font-semibold ${
                      isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"
                    }`}
                  >
                    {entry.item.title}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 font-mono-tabular text-[11px]">
                  {hasMultiDaySeries && activeDateIdx > 0 && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] ${
                        deltaPositive
                          ? isStudio
                            ? "text-[#88D49E]"
                            : "text-[#2F5736]"
                          : isStudio
                          ? "text-[#F09472]"
                          : "text-[#8C3E1E]"
                      }`}
                    >
                      {deltaPositive ? (
                        <TrendingUp className="h-2.5 w-2.5" />
                      ) : (
                        <TrendingDown className="h-2.5 w-2.5" />
                      )}
                      {deltaPositive ? `+${entry.launchDelta.toFixed(1)}` : entry.launchDelta.toFixed(1)}
                    </span>
                  )}
                  <span className={`font-bold ${isStudio ? "text-[#FAF3EE]" : "text-[#2E2320]"}`}>
                    {entry.currentVal.toFixed(entry.currentVal % 1 === 0 ? 0 : 1)}점
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
