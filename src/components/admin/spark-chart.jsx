"use client";

import { useId, useMemo, useState } from "react";

const PAD = { top: 8, right: 4, bottom: 18, left: 4 };
const HEIGHT = 96;

/**
 * Minimal area+line chart. Deliberately dependency-free: the dashboard already
 * ships no chart library and this only needs a polyline, a gradient fill and
 * one label per few ticks.
 */
export function SparkChart({ data, tone = "accent", label }) {
  const gradientId = useId();
  const [hover, setHover] = useState(null);

  const { points, ticks, max } = useMemo(() => {
    if (!data?.length) return { points: [], ticks: [], max: 0 };
    const maxValue = Math.max(1, ...data.map((d) => d.value));
    const innerW = 100;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const step = data.length > 1 ? innerW / (data.length - 1) : 0;
    const pts = data.map((d, i) => ({
      x: PAD.left + i * step,
      y: PAD.top + innerH - (d.value / maxValue) * innerH,
      key: d.key,
      value: d.value,
    }));
    // At most 6 x-axis labels, evenly spaced, so dense ranges stay readable.
    const every = Math.max(1, Math.ceil(data.length / 6));
    const tickList = data
      .map((d, i) => ({ ...d, i }))
      .filter((d) => d.i % every === 0 || d.i === data.length - 1)
      .map((d) => ({ x: PAD.left + d.i * step, key: d.key }));
    return { points: pts, ticks: tickList, max: maxValue };
  }, [data]);

  if (!data?.length) {
    return (
      <div className="grid h-24 place-items-center rounded-lg border border-line bg-surface/40">
        <span className="text-xs text-muted">{label}</span>
      </div>
    );
  }

  const line = points.map((p) => `${p.x},${p.y}`).join(" ");
  const area = `${PAD.left},${HEIGHT - PAD.bottom} ${line} ${PAD.left + 100},${HEIGHT - PAD.bottom}`;
  const stroke = tone === "success" ? "var(--color-success)" : "var(--color-accent)";
  const allZero = max <= 1 && data.every((d) => d.value === 0);

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 108 ${HEIGHT}`}
        preserveAspectRatio="none"
        className="h-24 w-full"
        role="img"
        aria-label={label}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <polygon points={area} fill={`url(#${gradientId})`} />
        <polyline
          points={line}
          fill="none"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {points.map((p) => (
          <g key={p.key}>
            <circle
              cx={p.x}
              cy={p.y}
              r={hover === p.key ? 2.5 : 1.6}
              fill={stroke}
              opacity={hover === null || hover === p.key ? 1 : 0.4}
            />
            {/* Wide invisible hit area so hover works without pixel-perfect aim. */}
            <rect
              x={p.x - 2}
              y={0}
              width={4}
              height={HEIGHT}
              fill="transparent"
              onMouseEnter={() => setHover(p.key)}
            />
          </g>
        ))}
      </svg>
      <div className="flex justify-between px-1 text-[10px] tabular-nums text-muted">
        {ticks.map((tk) => (
          <span key={tk.key}>{tk.key.length > 7 ? tk.key.slice(2) : tk.key}</span>
        ))}
      </div>
      {hover ? (
        <div className="pointer-events-none absolute inset-x-0 -top-1 text-center">
          <span className="rounded bg-elevated px-1.5 py-0.5 text-[11px] tabular-nums text-primary">
            {points.find((p) => p.key === hover)?.value ?? 0}
          </span>
        </div>
      ) : null}
      {allZero ? (
        <p className="absolute inset-0 grid place-items-center text-xs text-muted">{label}</p>
      ) : null}
    </div>
  );
}
