import React, { useState, useEffect, useMemo } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine, Legend,
} from "recharts";
import { getPortfolioHistory } from "../../api/client.js";

const PERIODS = ["3m", "6m", "1y", "2y", "max"];
const PERIOD_LABELS = { "3m": "3M", "6m": "6M", "1y": "1A", "2y": "2A", "max": "Max" };

const fmtEur = (v) => v == null ? "—"
  : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
const fmtPct = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtDate = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  return dt.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
};

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const byKey = Object.fromEntries(payload.map((p) => [p.dataKey, p.value]));
  const pfPct = byKey["portfolio_pct"];
  const bPct  = byKey["benchmark_pct"];
  const alpha = (pfPct != null && bPct != null) ? +(pfPct - bPct).toFixed(2) : null;
  const raw   = payload[0]?.payload;

  return (
    <div className="custom-tooltip">
      <div className="text-xs text-muted mb-2 font-semibold">{label}</div>
      {pfPct != null && (
        <div>Portefeuille (TWR) : <span className="font-mono" style={{ color: pfPct >= 0 ? "#22c55e" : "#ef4444" }}>{fmtPct(pfPct)}</span></div>
      )}
      {bPct != null && (
        <div>Benchmark : <span className="font-mono" style={{ color: "#f59e0b" }}>{fmtPct(bPct)}</span></div>
      )}
      {alpha != null && (
        <div>Écart (alpha) : <span className="font-mono font-semibold" style={{ color: alpha >= 0 ? "#22c55e" : "#ef4444" }}>{alpha > 0 ? "+" : ""}{alpha.toFixed(2)}%</span></div>
      )}
      {raw?.market_value != null && (
        <div className="text-muted text-xs mt-1">Valeur : <span className="font-mono text-dark-text">{fmtEur(raw.market_value)}</span></div>
      )}
      {raw?.invested_capital != null && (
        <div className="text-muted text-xs">Investi : <span className="font-mono">{fmtEur(raw.invested_capital)}</span></div>
      )}
    </div>
  );
}

export default function PortfolioHistoryChart({ portfolioId, color = "#4f7fff" }) {
  const [period, setPeriod] = useState("1y");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showBenchmark, setShowBenchmark] = useState(true);

  useEffect(() => {
    if (!portfolioId) return;
    setLoading(true);
    setData(null);
    getPortfolioHistory(portfolioId, period)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [portfolioId, period]);

  // Fusionner TWR portefeuille + TWR benchmark (même axe %)
  const chartData = useMemo(() => {
    if (!data?.portfolio?.length) return [];
    const bench = data.benchmark || [];
    const benchMap = {};
    bench.forEach((b) => { benchMap[b.date] = b.twr_pct ?? null; });

    return data.portfolio
      .filter((d) => d.invested_capital > 0)
      .map((d) => ({
        ...d,
        portfolio_pct: +(d.twr_pct ?? 0).toFixed(2),
        benchmark_pct: benchMap[d.date] ?? null,
      }));
  }, [data]);

  // MWR pour l'affichage dans le header
  const mwr = data?.stats?.mwr ?? null;
  const twr = data?.stats?.twr_total ?? null;

  // Transaction markers (dates des achats/ventes)
  const txDates = useMemo(() => {
    if (!data?.transactions) return [];
    return data.transactions.map((t) => ({
      date: t.date,
      type: t.type,
      ticker: t.ticker,
    }));
  }, [data]);

  const stats = data?.stats || {};
  const hasData = chartData.length > 0;

  return (
    <div className="card flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm font-semibold" style={{ fontFamily: "DM Sans" }}>
            Évolution du portefeuille
          </span>
          {twr != null && (
            <span className="text-sm font-mono" style={{ color: twr >= 0 ? "#22c55e" : "#ef4444" }}>
              TWR {fmtPct(twr)}
            </span>
          )}
          {mwr != null && (
            <span
              className="text-xs font-mono text-muted cursor-help border-b border-dotted border-muted"
              title={`MWR (Rendement Pondéré par les Flux) : ${fmtPct(mwr)}\nTient compte du timing de vos apports.\nMWR < TWR → vous tendez à apporter du capital avant les baisses.`}
              style={{ borderBottom: "1px dashed #8888aa" }}
            >
              MWR {fmtPct(mwr)}
            </span>
          )}
          {twr != null && mwr != null && (
            <span className="text-xs text-muted">
              | {fmtEur(chartData.at(-1)?.market_value)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {/* Benchmark toggle */}
          {data?.benchmark_ticker && (
            <button
              onClick={() => setShowBenchmark((v) => !v)}
              className="text-xs px-2 py-1 rounded-lg border transition-colors"
              style={{
                borderColor: showBenchmark ? "#f59e0b55" : "#2a2a3d",
                color: showBenchmark ? "#f59e0b" : "#8888aa",
                background: showBenchmark ? "rgba(245,158,11,0.1)" : "transparent",
              }}
            >
              {data.benchmark_ticker}
            </button>
          )}
          {/* Period selector */}
          <div className="flex gap-1">
            {PERIODS.map((p) => (
              <button key={p} onClick={() => setPeriod(p)}
                className="px-2 py-0.5 rounded text-xs font-mono transition-all"
                style={{
                  background: period === p ? color : "transparent",
                  color: period === p ? "#fff" : "#8888aa",
                }}>
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chart */}
      {loading ? (
        <div className="skeleton h-52 rounded-xl" />
      ) : !hasData ? (
        <div className="flex items-center justify-center h-52 text-muted text-sm">
          Enregistrez des transactions pour voir l'évolution
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`grad-${portfolioId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                <stop offset="95%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" />
            <XAxis dataKey="date" tickFormatter={fmtDate}
              tick={{ fill: "#8888aa", fontSize: 10 }} axisLine={false} tickLine={false}
              interval="preserveStartEnd" />
            <YAxis tickFormatter={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`}
              tick={{ fill: "#8888aa", fontSize: 10 }} axisLine={false} tickLine={false} width={52} />
            <Tooltip content={<CustomTooltip />} />

            {/* Portefeuille : P&L latent % */}
            <Area type="monotone" dataKey="portfolio_pct" stroke={color} strokeWidth={2}
              fill={`url(#grad-${portfolioId})`} dot={false} name="P&L %" />
            {/* Ligne zéro de référence */}
            <ReferenceLine y={0} stroke="#2a2a3d" strokeDasharray="4 2" />
            {showBenchmark && data?.benchmark_ticker && (
              <Line type="monotone" dataKey="benchmark_pct" stroke="#f59e0b" strokeWidth={1.5}
                dot={false} name={data.benchmark_ticker} connectNulls />
            )}

            {/* Marqueurs transactions */}
            {txDates.map((tx, i) => (
              <ReferenceLine key={i} x={tx.date} stroke={tx.type === "buy" ? "#22c55e" : "#ef4444"}
                strokeWidth={1} strokeDasharray="2 4" strokeOpacity={0.6} />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      )}

      {/* Stats bar */}
      {hasData && (
        <div className="flex gap-4 text-xs text-muted pt-1 border-t border-subtle flex-wrap">
          {[
            ["Rend. ann.", stats.annualized_return != null ? fmtPct(stats.annualized_return) : "—", stats.annualized_return],
            ["Max DD", stats.max_drawdown != null ? fmtPct(stats.max_drawdown) : "—", stats.max_drawdown],
            ["Volatilité", stats.volatility != null ? `${stats.volatility?.toFixed(1)}%` : "—", null],
            ["Sharpe", stats.sharpe_ratio != null ? Number(stats.sharpe_ratio).toFixed(2) : "—", null],
            ["Meilleur J", stats.best_day ? `${fmtPct(stats.best_day.return_pct)} (${stats.best_day.date})` : "—", stats.best_day?.return_pct],
            ["Pire J", stats.worst_day ? `${fmtPct(stats.worst_day.return_pct)} (${stats.worst_day.date})` : "—", stats.worst_day?.return_pct],
          ].map(([label, val, pct]) => (
            <div key={label}>
              <span className="text-muted">{label}: </span>
              <span className="font-mono" style={{
                color: pct == null ? "#e8e8f0" : pct >= 0 ? "#22c55e" : "#ef4444"
              }}>{val}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
