import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Cell, Legend,
} from "recharts";
import { TrendingUp, TrendingDown, DollarSign, Activity, Star, ArrowRight } from "lucide-react";
import { useAppStore } from "../store/index.js";
import { getPortfolios, getPortfolioHistory, getSectorPerformance, getUpcomingEvents } from "../api/client.js";
import KPICard from "../components/ui/KPICard.jsx";
import WaterfallChart from "../components/charts/WaterfallChart.jsx";
import HeatmapChart from "../components/charts/HeatmapChart.jsx";

const fmtEur = (v) =>
  v == null
    ? "—"
    : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
const fmtPct = (v) =>
  v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtPrice = (v) =>
  v == null ? "—" : new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

function IndexChip({ name, data }) {
  if (!data) return null;
  const isPos = (data.change_pct || 0) >= 0;
  return (
    <div className="flex-shrink-0 px-4 py-2 rounded-lg border border-subtle bg-surface flex flex-col min-w-[120px]">
      <span className="text-xs text-muted uppercase tracking-wider">{name}</span>
      <span className="font-mono text-sm mt-0.5" style={{ color: "#e8e8f0" }}>{fmtPrice(data.price)}</span>
      <span className="font-mono text-xs mt-0.5" style={{ color: isPos ? "#22c55e" : "#ef4444" }}>
        {fmtPct(data.change_pct)}
      </span>
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div className="font-semibold mb-1 text-xs text-muted">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} style={{ color: p.color }}>
          {p.name}: {fmtPct(p.value)}
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const {
    marketOverview, refreshMarket, marketLoading,
    portfolioValue, refreshPortfolio, portfolioLoading, positions,
    watchlistGroups, refreshWatchlistGroups, watchlistGroupsLoading,
  } = useAppStore();

  const [perfData, setPerfData]       = useState([]);
  const [perfLoading, setPerfLoading] = useState(false);
  const [benchLabel, setBenchLabel]   = useState("Benchmark");
  const [dashPeriod, setDashPeriod]   = useState("1y");
  const [defaultPfId, setDefaultPfId] = useState(null);
  const [sectorData, setSectorData]   = useState(null);
  const [events, setEvents]           = useState([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const BENCH_NAMES = {
    "^GSPC": "S&P 500", "^FCHI": "CAC 40", "^GDAXI": "DAX",
    "^IXIC": "Nasdaq", "IWDA.AS": "MSCI World", "^N100": "Euronext 100",
    "^DJI": "Dow Jones", "^VIX": "VIX", "^STOXX50E": "Euro Stoxx 50",
  };

  const DASH_PERIODS = ["3m", "6m", "1y", "2y", "max"];
  const DASH_PERIOD_LABELS = { "3m": "3M", "6m": "6M", "1y": "1A", "2y": "2A", "max": "Max" };

  // Charge l'historique quand period ou portfolioId changent
  const loadPerfData = (pfId, period) => {
    if (!pfId) return;
    setPerfLoading(true);
    getPortfolioHistory(pfId, period).then((data) => {
      if (!data?.portfolio?.length) { setPerfData([]); return; }

      // Les deux courbes utilisent maintenant le TWR — même base, directement comparables
      const benchMap = {};
      (data.benchmark || []).forEach((b) => { benchMap[b.date] = b.twr_pct ?? null; });

      const chart = data.portfolio
        .filter((d) => d.invested_capital > 0)
        .map((d) => ({
          date: d.date.slice(5),
          portfolio: +(d.twr_pct ?? 0).toFixed(2),
          benchmark: benchMap[d.date] ?? null,
        }));

      setPerfData(chart);
    }).catch(() => setPerfData([])).finally(() => setPerfLoading(false));
  };

  useEffect(() => {
    refreshMarket();
    refreshPortfolio();
    refreshWatchlistGroups();
    getSectorPerformance().then(setSectorData).catch(() => {});

    getPortfolios().then((portfolios) => {
      const def = portfolios.find((p) => p.is_default) || portfolios[0];
      if (!def) return;
      setDefaultPfId(def.id);
      setBenchLabel(BENCH_NAMES[def.benchmark] || def.benchmark || "Benchmark");
      loadPerfData(def.id, dashPeriod);
    }).catch(() => {});

    // Les événements sont chargés une fois les positions disponibles
    // (déclenché par l'effet ci-dessous sur byPosition)

  }, []);

  useEffect(() => {
    if (defaultPfId) loadPerfData(defaultPfId, dashPeriod);
  }, [dashPeriod, defaultPfId]);

  // byPosition doit être déclaré AVANT tout useEffect qui l'utilise
  const kpiLoading = portfolioLoading;
  const totalVal = portfolioValue?.current_value;
  const totalPnl = portfolioValue?.total_pnl;
  const totalPnlPct = portfolioValue?.total_pnl_pct;
  const byPosition = portfolioValue?.by_position || [];

  // Charger les événements dès que les positions changent
  const tickerKey = byPosition.map((p) => p.ticker).join(",");
  useEffect(() => {
    if (!tickerKey) return;
    setEventsLoading(true);
    getUpcomingEvents(tickerKey)
      .then(setEvents)
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [tickerKey]);

  const best = useMemo(() =>
    byPosition.length ? byPosition.reduce((a, b) => (b.pnl_pct > a.pnl_pct ? b : a), byPosition[0]) : null,
    [byPosition]
  );
  const worst = useMemo(() =>
    byPosition.length ? byPosition.reduce((a, b) => (b.pnl_pct < a.pnl_pct ? b : a), byPosition[0]) : null,
    [byPosition]
  );

  // Toutes les positions triées par P&L % — pas de duplicates
  const positionsByPnl = useMemo(() =>
    [...byPosition].sort((a, b) => (b.pnl_pct ?? 0) - (a.pnl_pct ?? 0)),
    [byPosition]
  );

  // Contribution au P&L total en % (pour le chart de répartition)
  const contributionData = useMemo(() =>
    byPosition
      .filter((p) => p.pnl != null && p.pnl !== 0)
      .map((p) => ({
        ticker: p.ticker,
        pnl: p.pnl,
        pnl_pct: p.pnl_pct,
        contribution: totalPnl ? +((p.pnl / Math.abs(totalPnl)) * 100).toFixed(1) : 0,
      }))
      .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)),
    [byPosition, totalPnl]
  );

  const overview = marketOverview || {};

  return (
    <div className="flex flex-col gap-6">
      {/* KPI Row */}
      <div className="grid grid-cols-4 gap-4">
        <KPICard
          label="Valeur portefeuille"
          value={fmtEur(totalVal)}
          sub={totalPnlPct != null ? `${fmtPct(totalPnlPct)} sur investissement` : undefined}
          subColor={totalPnlPct >= 0 ? "#22c55e" : "#ef4444"}
          loading={kpiLoading}
          icon={DollarSign}
        />
        <KPICard
          label="P&L Total"
          value={fmtEur(totalPnl)}
          sub={fmtPct(totalPnlPct)}
          subColor={totalPnl >= 0 ? "#22c55e" : "#ef4444"}
          loading={kpiLoading}
          icon={Activity}
        />
        <KPICard
          label="Meilleure perf."
          value={best ? best.ticker : "—"}
          sub={best ? fmtPct(best.pnl_pct) : undefined}
          subColor="#22c55e"
          loading={kpiLoading}
          icon={TrendingUp}
        />
        <KPICard
          label="Pire perf."
          value={worst ? worst.ticker : "—"}
          sub={worst ? fmtPct(worst.pnl_pct) : undefined}
          subColor="#ef4444"
          loading={kpiLoading}
          icon={TrendingDown}
        />
      </div>

      {/* Indices bandeau */}
      <div className="flex gap-3 overflow-x-auto pb-1">
        {[
          ["S&P 500", overview.sp500],
          ["CAC 40", overview.cac40],
          ["DAX", overview.dax],
          ["Nasdaq", overview.nasdaq],
          ["VIX", overview.vix],
          ["EUR/USD", overview.eurusd],
          ["GBP/USD", overview.gbpusd],
          ["US 10Y", overview.us10y],
        ].map(([name, data]) => (
          <IndexChip key={name} name={name} data={data} />
        ))}
      </div>

      {/* Performance chart + Heatmap */}
      <div className="grid grid-cols-5 gap-4">
        <div className="col-span-3 card">
          <div className="flex items-center justify-between mb-4">
            <div className="text-sm font-semibold" style={{ fontFamily: "DM Sans" }}>
              Performance portefeuille vs {benchLabel}
            </div>
            <div className="flex gap-1">
              {DASH_PERIODS.map((p) => (
                <button key={p} onClick={() => setDashPeriod(p)}
                  className="px-2 py-0.5 rounded text-xs font-mono transition-all"
                  style={{ background: dashPeriod === p ? "#4f7fff" : "transparent",
                    color: dashPeriod === p ? "#fff" : "#8888aa" }}>
                  {DASH_PERIOD_LABELS[p]}
                </button>
              ))}
            </div>
          </div>
          {perfLoading ? (
            <div className="skeleton h-48 rounded-xl" />
          ) : perfData.length === 0 ? (
            <div className="flex items-center justify-center h-48 text-muted text-sm">
              {byPosition.length === 0 ? "Ajoutez des positions pour voir la performance" : "Aucune donnée"}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={perfData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" />
                <XAxis dataKey="date" tick={{ fill: "#8888aa", fontSize: 10 }} axisLine={false} tickLine={false}
                  interval={Math.floor(perfData.length / 5)} />
                <YAxis tickFormatter={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`}
                  tick={{ fill: "#8888aa", fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ color: "#8888aa", fontSize: 12 }} />
                <Line type="monotone" dataKey="portfolio" name="Portefeuille" stroke="#4f7fff" dot={false} strokeWidth={2} connectNulls />
                <Line type="monotone" dataKey="benchmark" name={benchLabel} stroke="#f59e0b" dot={false} strokeWidth={1.5} strokeDasharray="4 2" connectNulls />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="col-span-2 card">
          <div className="text-sm font-semibold mb-4" style={{ fontFamily: "DM Sans" }}>
            Heatmap sectorielle
          </div>
          {sectorData
            ? <HeatmapChart data={sectorData} />
            : <div className="flex items-center justify-center h-48 text-muted text-sm">Chargement…</div>
          }
        </div>
      </div>

      {/* Prochains événements + Performance */}
      <div className="grid grid-cols-2 gap-4">

        {/* Gauche : prochains événements corporate */}
        <div className="card flex flex-col">
          <div className="text-sm font-semibold mb-1" style={{ fontFamily: "DM Sans" }}>
            Prochains événements
          </div>
          <div className="text-xs text-muted mb-4">Résultats, dividendes des entreprises en portefeuille</div>

          {eventsLoading ? (
            <div className="flex flex-col gap-2">
              {[1,2,3].map((i) => <div key={i} className="skeleton h-10 rounded-lg" />)}
            </div>
          ) : events.length === 0 ? (
            <div className="flex items-center justify-center flex-1 text-muted text-sm py-8 text-center">
              {byPosition.length === 0
                ? "Ajoutez des positions pour voir les événements"
                : "Aucun événement trouvé dans les prochains mois"}
            </div>
          ) : (
            <div className="flex flex-col gap-2 overflow-y-auto" style={{ maxHeight: 260 }}>
              {events.map((ev, i) => {
                const today = new Date();
                const evDate = new Date(ev.date);
                const diffDays = Math.round((evDate - today) / (1000 * 60 * 60 * 24));
                const daysLabel = diffDays === 0 ? "Aujourd'hui"
                  : diffDays === 1 ? "Demain"
                  : diffDays < 7 ? `Dans ${diffDays} jours`
                  : diffDays < 30 ? `Dans ${Math.round(diffDays / 7)} sem.`
                  : evDate.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });

                const TYPE_COLOR = {
                  earnings: "#4f7fff",
                  ex_dividend: "#f59e0b",
                  dividend: "#22c55e",
                };
                const color = TYPE_COLOR[ev.type] || "#8888aa";

                return (
                  <div key={i}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-subtle"
                    style={{ background: "#12121a" }}>
                    <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                    <span className="font-mono text-sm font-semibold flex-shrink-0" style={{ color, minWidth: 70 }}>
                      {ev.ticker}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm" style={{ color: "#e8e8f0" }}>{ev.label}</div>
                      {ev.detail && <div className="text-xs text-muted">{ev.detail}</div>}
                    </div>
                    <div className="text-xs font-mono text-right flex-shrink-0" style={{
                      color: diffDays <= 7 ? "#f59e0b" : "#8888aa"
                    }}>
                      {daysLabel}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Légende types */}
          {events.length > 0 && (
            <div className="flex gap-4 mt-3 pt-3 border-t border-subtle">
              {[["earnings","#4f7fff","Résultats"],["ex_dividend","#f59e0b","Ex-div."],["dividend","#22c55e","Dividende"]].map(([type, color, label]) => (
                events.some((e) => e.type === type) && (
                  <div key={type} className="flex items-center gap-1.5 text-xs text-muted">
                    <div className="w-2 h-2 rounded-full" style={{ background: color }} />
                    {label}
                  </div>
                )
              ))}
            </div>
          )}
        </div>

        {/* Droite : Performance % de chaque position */}
        <div className="card">
          <div className="text-sm font-semibold mb-1" style={{ fontFamily: "DM Sans" }}>
            Performance des positions
          </div>
          <div className="text-xs text-muted mb-4">Rendement % depuis le prix d'achat moyen</div>
          {positionsByPnl.length === 0 ? (
            <div className="flex items-center justify-center h-48 text-muted text-sm">Aucune position</div>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(180, positionsByPnl.length * 44)}>
              <BarChart data={positionsByPnl} layout="vertical" margin={{ left: 4, right: 50, top: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" horizontal={false} />
                <XAxis type="number"
                  tickFormatter={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`}
                  tick={{ fill: "#8888aa", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="ticker"
                  tick={{ fill: "#8888aa", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={false} tickLine={false} width={65} />
                <Tooltip
                  formatter={(v) => [`${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`, "Rendement"]}
                  contentStyle={{ background: "#1a1a26", border: "1px solid #2a2a3d", color: "#e8e8f0", borderRadius: 8 }} />
                <Bar dataKey="pnl_pct" radius={[0, 4, 4, 0]} maxBarSize={22}
                  label={{ position: "right", formatter: (v) => `${v >= 0 ? "+" : ""}${Number(v).toFixed(1)}%`, fill: "#8888aa", fontSize: 10 }}>
                  {positionsByPnl.map((d, i) => (
                    <Cell key={i} fill={(d.pnl_pct ?? 0) >= 0 ? "#22c55e" : "#ef4444"} opacity={0.85} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

      </div>

      {/* Watchlists groups */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm font-semibold" style={{ fontFamily: "DM Sans" }}>Mes Watchlists</div>
          <button
            onClick={() => navigate("/watchlist")}
            className="flex items-center gap-1.5 text-xs text-muted hover:text-accent transition-colors"
          >
            Gérer <ArrowRight size={13} />
          </button>
        </div>

        {watchlistGroupsLoading ? (
          <div className="grid grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="skeleton h-20 rounded-xl" />
            ))}
          </div>
        ) : watchlistGroups.length === 0 ? (
          <div className="text-muted text-sm py-4 text-center">
            Aucune watchlist.{" "}
            <button onClick={() => navigate("/watchlist")} className="text-accent hover:underline">
              Créer une watchlist →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {watchlistGroups.map((g) => (
              <button
                key={g.id}
                onClick={() => navigate("/watchlist")}
                className="text-left bg-elevated rounded-xl px-4 py-3 border border-subtle hover:border-accent/40 transition-all group"
              >
                <div className="flex items-center gap-2 mb-2">
                  <Star size={13} style={{ color: "#4f7fff" }} />
                  <span className="text-sm font-medium group-hover:text-accent transition-colors truncate">
                    {g.name}
                  </span>
                </div>
                <div className="font-mono text-2xl font-semibold" style={{ color: "#e8e8f0" }}>
                  {g.count}
                </div>
                <div className="text-xs text-muted mt-0.5">
                  titre{g.count !== 1 ? "s" : ""}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
