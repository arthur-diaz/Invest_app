import React from "react";

const SCENARIOS = [-20, -10, -5, +5, +10, +20];

function scenarioColor(pct) {
  if (pct < -10) return { background: "rgba(239,68,68,0.35)", color: "#ef4444" };
  if (pct < -3) return { background: "rgba(239,68,68,0.18)", color: "#fca5a5" };
  if (pct < 0) return { background: "rgba(239,68,68,0.08)", color: "#fca5a5" };
  if (pct > 10) return { background: "rgba(34,197,94,0.35)", color: "#22c55e" };
  if (pct > 3) return { background: "rgba(34,197,94,0.18)", color: "#86efac" };
  return { background: "rgba(34,197,94,0.08)", color: "#86efac" };
}

function fmtEur(v) {
  if (v == null) return "—";
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
    signDisplay: "always",
  }).format(v);
}

export default function SensitivityTable({ positions, portfolioValue }) {
  if (!positions?.length) {
    return <div className="text-muted text-sm py-4">Aucune position</div>;
  }

  const total = portfolioValue?.current_value || 0;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm font-mono border-collapse">
        <thead>
          <tr>
            <th className="text-left py-2 pr-4 text-muted font-medium text-xs">Position</th>
            {SCENARIOS.map((s) => (
              <th key={s} className="text-center py-2 px-2 text-muted font-medium text-xs">
                {s > 0 ? `+${s}%` : `${s}%`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {positions.map((pos) => {
            const currentVal = pos.current || 0;
            return (
              <tr key={pos.ticker} className="border-t border-subtle">
                <td className="py-2 pr-4 font-semibold" style={{ color: "#4f7fff" }}>
                  {pos.ticker}
                </td>
                {SCENARIOS.map((s) => {
                  const impact = currentVal * (s / 100);
                  const style = scenarioColor(s);
                  return (
                    <td key={s} className="py-1.5 px-2 text-center rounded" style={style}>
                      {fmtEur(impact)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {/* Total row */}
          <tr className="border-t-2" style={{ borderColor: "#4f7fff" }}>
            <td className="py-2 pr-4 font-bold text-accent">Total</td>
            {SCENARIOS.map((s) => {
              const impact = total * (s / 100);
              const style = scenarioColor(s);
              return (
                <td key={s} className="py-1.5 px-2 text-center font-bold rounded" style={{ ...style, opacity: 1 }}>
                  {fmtEur(impact)}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
