import React, { useMemo, useState } from "react";

export interface ChartPoint {
  label: string;
  subLabel?: string;
  value: number | null;
  secondaryValue?: number | null;
  meta?: string;
}

interface InteractiveLineChartProps {
  title: string;
  unit: string;
  points: ChartPoint[];
  strokeColor?: string;
  secondaryLabel?: string;
  secondaryColor?: string;
  fillGradientId?: string;
  height?: number;
  fixedMin?: number;
  fixedMax?: number;
  decimals?: number;
  emptyText?: string;
}

/**
 * Lightweight, zero-dependency interactive SVG line/area chart designed for smooth
 * scrolling and touch point inspection on both low-end Android phones and desktop.
 */
export const InteractiveLineChart: React.FC<InteractiveLineChartProps> = React.memo(
  ({
    title,
    unit,
    points,
    strokeColor = "#0284C7",
    secondaryLabel,
    secondaryColor = "#F97316",
    fillGradientId = "wxLineGrad",
    height = 152,
    fixedMin,
    fixedMax,
    decimals = 1,
    emptyText = "No data available for chart."
  }) => {
    const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
    const width = 520;
    const padL = 34;
    const padR = 12;
    const padT = 14;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const validNums = useMemo(() => {
      const vals: number[] = [];
      for (const p of points) {
        if (typeof p.value === "number" && Number.isFinite(p.value)) vals.push(p.value);
        if (typeof p.secondaryValue === "number" && Number.isFinite(p.secondaryValue)) {
          vals.push(p.secondaryValue);
        }
      }
      return vals;
    }, [points]);

    if (points.length < 2 || validNums.length === 0) {
      return (
        <div className="wx-chart-empty body-sm" role="status">
          {emptyText}
        </div>
      );
    }

    const rawMin = fixedMin !== undefined ? fixedMin : Math.min(...validNums);
    const rawMax = fixedMax !== undefined ? fixedMax : Math.max(...validNums);
    const span = rawMax > rawMin ? rawMax - rawMin : Math.max(1, Math.abs(rawMax) * 0.2 || 4);
    const yMin = fixedMin !== undefined ? fixedMin : rawMin - span * 0.1;
    const yMax = fixedMax !== undefined ? fixedMax : rawMax + span * 0.14;
    const ySpan = Math.max(0.001, yMax - yMin);

    const xOf = (i: number) => padL + (i / Math.max(1, points.length - 1)) * plotW;
    const yOf = (v: number) => padT + (1 - (v - yMin) / ySpan) * plotH;

    const buildPath = (getter: (p: ChartPoint) => number | null | undefined) => {
      const segs: string[] = [];
      let penDown = false;
      for (let i = 0; i < points.length; i++) {
        const v = getter(points[i]);
        if (typeof v !== "number" || !Number.isFinite(v)) {
          penDown = false;
          continue;
        }
        segs.push(`${penDown ? "L" : "M"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`);
        penDown = true;
      }
      return segs.join(" ");
    };

    const primaryPath = buildPath((p) => p.value);
    const secondaryPath = secondaryLabel ? buildPath((p) => p.secondaryValue) : "";

    const firstValidIdx = points.findIndex((p) => typeof p.value === "number" && Number.isFinite(p.value));
    let lastValidIdx = -1;
    for (let i = points.length - 1; i >= 0; i--) {
      if (typeof points[i].value === "number" && Number.isFinite(points[i].value)) {
        lastValidIdx = i;
        break;
      }
    }
    const areaPath =
      firstValidIdx >= 0 && lastValidIdx > firstValidIdx && primaryPath
        ? `${primaryPath} L${xOf(lastValidIdx).toFixed(1)},${(padT + plotH).toFixed(1)} L${xOf(firstValidIdx).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
        : "";

    const activeIdx =
      selectedIdx !== null && selectedIdx >= 0 && selectedIdx < points.length
        ? selectedIdx
        : firstValidIdx >= 0
          ? firstValidIdx
          : 0;
    const activePt = points[activeIdx];
    const tickStep = Math.max(1, Math.ceil(points.length / 6));
    const midY = (yMin + yMax) / 2;

    return (
      <div className="wx-chart-wrap">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
          <div className="label-xs" style={{ color: "var(--ink)" }}>
            {title}
          </div>
          {activePt && (
            <div className="label-xs" style={{ color: strokeColor, fontWeight: 800 }}>
              {activePt.subLabel || activePt.label}:{" "}
              {activePt.value !== null && activePt.value !== undefined
                ? `${activePt.value.toFixed(decimals)}${unit}`
                : "—"}
              {secondaryLabel &&
              activePt.secondaryValue !== null &&
              activePt.secondaryValue !== undefined
                ? ` · ${secondaryLabel} ${activePt.secondaryValue.toFixed(decimals)}${unit}`
                : ""}
              {activePt.meta ? ` · ${activePt.meta}` : ""}
            </div>
          )}
        </div>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="wx-chart-svg"
          role="img"
          aria-label={`${title} interactive chart`}
        >
          <defs>
            <linearGradient id={fillGradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[yMax, midY, yMin].map((val, idx) => {
            const yy = yOf(val);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={yy}
                  x2={width - padR}
                  y2={yy}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 5}
                  y={yy + 3}
                  textAnchor="end"
                  fontSize="9"
                  fill="currentColor"
                  fillOpacity="0.6"
                >
                  {decimals === 0 ? Math.round(val) : val.toFixed(decimals === 2 ? 1 : 0)}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill={`url(#${fillGradientId})`} />}
          {secondaryPath && (
            <path
              d={secondaryPath}
              fill="none"
              stroke={secondaryColor}
              strokeWidth="1.8"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
          )}
          {primaryPath && (
            <path
              d={primaryPath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {activePt && typeof activePt.value === "number" && (
            <g>
              <line
                x1={xOf(activeIdx)}
                y1={padT}
                x2={xOf(activeIdx)}
                y2={padT + plotH}
                stroke={strokeColor}
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              <circle
                cx={xOf(activeIdx)}
                cy={yOf(activePt.value)}
                r="4.5"
                fill={strokeColor}
                stroke="#ffffff"
                strokeWidth="1.8"
              />
            </g>
          )}

          {points.map((p, i) => {
            const colW = plotW / points.length;
            return (
              <g key={`${p.label}-${i}`}>
                {(i % tickStep === 0 || i === points.length - 1) && (
                  <text
                    x={xOf(i)}
                    y={height - 7}
                    textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
                    fontSize="9"
                    fill="currentColor"
                    fillOpacity="0.65"
                  >
                    {p.label}
                  </text>
                )}
                <rect
                  x={Math.max(padL, xOf(i) - colW / 2)}
                  y={padT}
                  width={Math.max(8, colW)}
                  height={plotH + padB}
                  fill="transparent"
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedIdx(i)}
                  onMouseEnter={() => setSelectedIdx(i)}
                />
              </g>
            );
          })}
        </svg>
        {secondaryLabel && (
          <div className="row" style={{ gap: 12, marginTop: 2 }}>
            <span className="label-xs" style={{ color: strokeColor }}>
              ━━ Primary
            </span>
            <span className="label-xs" style={{ color: secondaryColor }}>
              ╌╌ {secondaryLabel}
            </span>
            <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
              Tap chart to inspect values
            </span>
          </div>
        )}
      </div>
    );
  }
);

interface InteractiveBarChartProps {
  title: string;
  unit: string;
  points: ChartPoint[];
  barColor?: string;
  secondaryLabel?: string;
  secondaryColor?: string;
  height?: number;
  fixedMax?: number;
  decimals?: number;
  emptyText?: string;
}

export const InteractiveBarChart: React.FC<InteractiveBarChartProps> = React.memo(
  ({
    title,
    unit,
    points,
    barColor = "#0284C7",
    secondaryLabel,
    secondaryColor = "#94A3B8",
    height = 148,
    fixedMax,
    decimals = 1,
    emptyText = "No data available for chart."
  }) => {
    const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
    const width = 520;
    const padL = 34;
    const padR = 10;
    const padT = 14;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const maxVal = useMemo(() => {
      if (fixedMax !== undefined) return fixedMax;
      let m = 0;
      for (const p of points) {
        if (typeof p.value === "number" && p.value > m) m = p.value;
        if (typeof p.secondaryValue === "number" && p.secondaryValue > m) m = p.secondaryValue;
      }
      return m > 0 ? m * 1.15 : 5;
    }, [fixedMax, points]);

    if (!points.length) {
      return <div className="wx-chart-empty body-sm">{emptyText}</div>;
    }

    const activeIdx =
      selectedIdx !== null && selectedIdx >= 0 && selectedIdx < points.length ? selectedIdx : 0;
    const activePt = points[activeIdx];
    const slotW = plotW / points.length;
    const hasSecondary = Boolean(secondaryLabel);
    const tickStep = Math.max(1, Math.ceil(points.length / 8));

    return (
      <div className="wx-chart-wrap">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
          <div className="label-xs" style={{ color: "var(--ink)" }}>
            {title}
          </div>
          {activePt && (
            <div className="label-xs" style={{ color: barColor, fontWeight: 800 }}>
              {activePt.subLabel || activePt.label}:{" "}
              {activePt.value !== null && activePt.value !== undefined
                ? `${activePt.value.toFixed(decimals)}${unit}`
                : "—"}
              {secondaryLabel &&
              activePt.secondaryValue !== null &&
              activePt.secondaryValue !== undefined
                ? ` · ${secondaryLabel} ${activePt.secondaryValue.toFixed(decimals)}${unit}`
                : ""}
              {activePt.meta ? ` · ${activePt.meta}` : ""}
            </div>
          )}
        </div>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="wx-chart-svg"
          role="img"
          aria-label={`${title} interactive bar chart`}
        >
          {[maxVal, maxVal / 2, 0].map((val, idx) => {
            const yy = padT + (1 - val / maxVal) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={yy}
                  x2={width - padR}
                  y2={yy}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 5}
                  y={yy + 3}
                  textAnchor="end"
                  fontSize="9"
                  fill="currentColor"
                  fillOpacity="0.6"
                >
                  {maxVal >= 10 ? Math.round(val) : val.toFixed(1)}
                </text>
              </g>
            );
          })}

          {points.map((p, i) => {
            const cx = padL + i * slotW + slotW / 2;
            const bw = hasSecondary
              ? Math.max(3, Math.min(14, slotW * 0.36))
              : Math.max(4, Math.min(22, slotW * 0.64));
            const v1 = typeof p.value === "number" && p.value > 0 ? p.value : 0;
            const h1 = (Math.min(maxVal, v1) / maxVal) * plotH;
            const v2 =
              hasSecondary && typeof p.secondaryValue === "number" && p.secondaryValue > 0
                ? p.secondaryValue
                : 0;
            const h2 = (Math.min(maxVal, v2) / maxVal) * plotH;
            const isSel = i === activeIdx;

            return (
              <g
                key={`${p.label}-${i}`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedIdx(i)}
                onMouseEnter={() => setSelectedIdx(i)}
              >
                <rect
                  x={padL + i * slotW}
                  y={padT}
                  width={slotW}
                  height={plotH + padB}
                  fill={isSel ? "rgba(2,132,199,0.08)" : "transparent"}
                />
                {hasSecondary && h2 > 0 && (
                  <rect
                    x={cx - bw - 1}
                    y={padT + plotH - h2}
                    width={bw}
                    height={Math.max(1.5, h2)}
                    rx="2"
                    fill={secondaryColor}
                    fillOpacity={isSel ? 0.95 : 0.65}
                  />
                )}
                {h1 > 0 && (
                  <rect
                    x={hasSecondary ? cx + 1 : cx - bw / 2}
                    y={padT + plotH - h1}
                    width={bw}
                    height={Math.max(2, h1)}
                    rx="2.5"
                    fill={barColor}
                    fillOpacity={isSel ? 1 : 0.78}
                  />
                )}
                {(i % tickStep === 0 || i === points.length - 1) && (
                  <text
                    x={cx}
                    y={height - 7}
                    textAnchor="middle"
                    fontSize="9"
                    fill="currentColor"
                    fillOpacity={isSel ? 0.95 : 0.65}
                    fontWeight={isSel ? 700 : 400}
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {secondaryLabel && (
          <div className="row" style={{ gap: 12, marginTop: 2 }}>
            <span className="label-xs" style={{ color: barColor }}>
              ■ Latest period
            </span>
            <span className="label-xs" style={{ color: secondaryColor }}>
              ■ {secondaryLabel}
            </span>
          </div>
        )}
      </div>
    );
  }
);
