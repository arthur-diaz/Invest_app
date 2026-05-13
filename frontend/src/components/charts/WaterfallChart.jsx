import React, { useMemo } from "react";
import {
  ComposedChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from "recharts";

const fmt = (v) =>
  v == null ? "—" : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="custom-tooltip">
      <div className="font-semibold mb-1">{d.label}</div>
      <div>P&L: <span style={{ color: d.value >= 0 ? "#22c55e" : "#ef4444" }}>{fmt(d.pnl)}</span></div>
      {d.contribution != null && (
        <div className="text-muted">Contribution: {d.contribution > 0 ? "+" : ""}{d.contribution?.toFixed(1)}%</div>
      )}
    </div>
  );
}

export default function WaterfallChart({ data }) {
  const chartData = useMemo(() => {
    if (!data?.length) return [];
    let runningBase = 0;
    const items = data.map((d, i) => {
      const base = runningBase;
      runningBase += d.pnl;
      return {
        label: d.ticker,
        base,
        pnl: d.pnl,
        value: d.pnl,
        isTotal: false,
        contribution: d.contribution,
      };
    });
    const total = items.reduce((s, d) => s + d.pnl, 0);
    items.push({ label: "Total", base: 0, pnl: total, value: total, isTotal: true });
    return items;
  }, [data]);

  if (!chartData.length) {
    return (
      <div className="flex items-center justify-center h-48 text-muted text-sm">
        Aucune donnée
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" vertical={false} />
        <XAxis dataKey="label" tick={{ fill: "#8888aa", fontSize: 12, fontFamily: "JetBrains Mono" }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(0)}€`} tick={{ fill: "#8888aa", fontSize: 11, fontFamily: "JetBrains Mono" }} axisLine={false} tickLine={false} width={70} />
        <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(79,127,255,0.05)" }} />
        <ReferenceLine y={0} stroke="#2a2a3d" />
        {/* invisible base bar for stacking */}
        <Bar dataKey="base" stackId="a" fill="transparent" />
        <Bar dataKey="pnl" stackId="a" radius={[3, 3, 0, 0]} maxBarSize={48}>
          {chartData.map((d, i) => (
            <Cell
              key={i}
              fill={d.isTotal ? "#4f7fff" : d.pnl >= 0 ? "#22c55e" : "#ef4444"}
              opacity={0.9}
            />
          ))}
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
  );
}
