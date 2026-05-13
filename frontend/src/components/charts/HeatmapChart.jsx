import React from "react";

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function perfToColor(pct) {
  if (pct == null) return "#2a2a3d";
  const clamped = Math.max(-10, Math.min(10, pct));
  const t = (clamped + 10) / 20; // 0..1
  if (t < 0.5) {
    const ft = t / 0.5;
    const r = Math.round(lerp(239, 42, ft));
    const g = Math.round(lerp(68, 42, ft));
    const b = Math.round(lerp(68, 61, ft));
    return `rgb(${r},${g},${b})`;
  } else {
    const ft = (t - 0.5) / 0.5;
    const r = Math.round(lerp(42, 34, ft));
    const g = Math.round(lerp(42, 197, ft));
    const b = Math.round(lerp(61, 94, ft));
    return `rgb(${r},${g},${b})`;
  }
}

const PERIODS = ["1J", "1S", "1M", "3M", "1A"];
const SECTORS = [
  "Technology", "Healthcare", "Financials", "Energy",
  "Consumer Disc.", "Industrials", "Utilities", "Materials",
];

export default function HeatmapChart({ data, onCellClick }) {
  return (
    <div className="overflow-auto">
      <div
        className="grid text-xs"
        style={{
          gridTemplateColumns: `140px repeat(${PERIODS.length}, 1fr)`,
          gap: 2,
          minWidth: 360,
        }}
      >
        {/* Header row */}
        <div />
        {PERIODS.map((p) => (
          <div key={p} className="text-center font-mono text-muted py-1">
            {p}
          </div>
        ))}

        {/* Data rows */}
        {SECTORS.map((sector) => (
          <React.Fragment key={sector}>
            <div className="flex items-center text-muted pr-2 truncate">{sector}</div>
            {PERIODS.map((period) => {
              const val = data?.[sector]?.[period];
              const bg = perfToColor(val);
              const textColor = val == null ? "#8888aa" : "#e8e8f0";
              return (
                <div
                  key={period}
                  title={`${sector} ${period}: ${val != null ? (val > 0 ? "+" : "") + val.toFixed(1) + "%" : "—"}`}
                  onClick={() => onCellClick?.({ sector, period })}
                  className="flex items-center justify-center rounded font-mono cursor-pointer transition-opacity hover:opacity-80"
                  style={{
                    background: bg,
                    color: textColor,
                    height: 32,
                    fontSize: 11,
                  }}
                >
                  {val != null ? `${val > 0 ? "+" : ""}${val.toFixed(1)}%` : "—"}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
