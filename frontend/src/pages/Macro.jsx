import React, { useEffect, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from "recharts";
import client from "../api/client.js";

/* ── Helpers ─────────────────────────────────────────────────────────────── */
const fmtPct = (v, d = 2) => v == null ? "—" : `${Number(v).toFixed(d)}%`;
const fmtNum = (v, d = 2)  => v == null ? "—" : Number(v).toFixed(d);
const chgColor = (v)        => v == null ? "#8888aa" : v >= 0 ? "#22c55e" : "#ef4444";
const fmtChg  = (v)         => v == null ? "" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

/* ── Chip marché ─────────────────────────────────────────────────────────── */
function Chip({ label, value, change_pct, unit = "" }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3 rounded-lg border border-subtle bg-surface min-w-[100px]">
      <span className="text-xs text-muted uppercase tracking-wider truncate">{label}</span>
      <span className="font-mono text-sm font-semibold" style={{ color: "#e8e8f0" }}>
        {value}{unit && value !== "—" ? ` ${unit}` : ""}
      </span>
      {change_pct != null && (
        <span className="font-mono text-xs" style={{ color: chgColor(change_pct) }}>
          {fmtChg(change_pct)}
        </span>
      )}
    </div>
  );
}

/* ── SignalCard ──────────────────────────────────────────────────────────── */
function SignalCard({ label, value, signal, desc, tooltip }) {
  const palette = {
    positive: { border: "#22c55e33", bg: "rgba(34,197,94,0.05)",  val: "#22c55e" },
    negative: { border: "#ef444433", bg: "rgba(239,68,68,0.05)",  val: "#ef4444" },
    neutral:  { border: "#2a2a3d",   bg: "rgba(255,255,255,0.02)", val: "#f59e0b" },
  };
  const c = palette[signal] || palette.neutral;

  return (
    <div
      className="relative group p-4 rounded-lg"
      style={{ border: `1px solid ${c.border}`, background: c.bg }}
      title={tooltip}
    >
      <p className="text-xs text-muted mb-1">{label}</p>
      <p className="text-xl font-mono font-bold" style={{ color: c.val }}>{value}</p>
      <p className="text-xs text-muted mt-1">{desc}</p>
      {tooltip && (
        <div className="pointer-events-none absolute bottom-full left-0 mb-2 w-64 p-2 rounded text-xs text-muted z-10 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ background: "#1a1a26", border: "1px solid #2a2a3d" }}>
          {tooltip}
        </div>
      )}
    </div>
  );
}

/* ── Indicateurs disponibles par pays ───────────────────────────────────── */
const INDICATOR_LABELS = {
  inflation:           { label: "Inflation",      unit: "%", color: "#ef4444" },
  unemployment:        { label: "Chômage",        unit: "%", color: "#f59e0b" },
  gdp_growth:          { label: "PIB",            unit: "%", color: "#22c55e" },
  policy_rate:         { label: "Taux direct.",   unit: "%", color: "#4f7fff" },
  pmi_manufacturing:   { label: "PMI Manuf.",     unit: "",  color: "#a855f7" },
  consumer_confidence: { label: "Conf. Conso.",   unit: "",  color: "#06b6d4" },
};

/* ── Carte pays ─────────────────────────────────────────────────────────── */
function CountryCard({ data }) {
  const [tab, setTab] = useState("inflation");
  if (!data) return null;

  // Filtrer les onglets disponibles (série non vide)
  const availableTabs = Object.keys(INDICATOR_LABELS).filter(
    (key) => data[key]?.length > 0
  );
  const activeTab = availableTabs.includes(tab) ? tab : (availableTabs[0] || "inflation");

  const series = (data[activeTab] || []).slice(-36);
  const latest = data[`${activeTab}_latest`];
  const prev   = data[`${activeTab}_prev`];
  const delta  = latest != null && prev != null ? latest - prev : null;
  const ind    = INDICATOR_LABELS[activeTab] || INDICATOR_LABELS.inflation;

  return (
    <div className="card flex flex-col gap-3">
      {/* Header pays */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xl">{data.flag}</span>
          <div>
            <div className="text-xs font-semibold text-muted uppercase tracking-wider">{data.name}</div>
            <div className="font-mono text-lg font-bold" style={{ color: ind.color }}>
              {latest != null ? `${Number(latest).toFixed(2)}${ind.unit}` : "—"}
              {delta != null && (
                <span className="ml-2 text-xs font-normal" style={{ color: chgColor(delta) }}>
                  {delta >= 0 ? "+" : ""}{delta.toFixed(2)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Sélecteur onglets */}
        <div className="flex gap-1 flex-wrap justify-end">
          {availableTabs.map(key => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className="px-2 py-0.5 rounded text-xs font-mono transition-all"
              style={{
                background: activeTab === key ? INDICATOR_LABELS[key].color : "transparent",
                color:      activeTab === key ? "#fff" : "#8888aa",
                border:     `1px solid ${activeTab === key ? INDICATOR_LABELS[key].color : "#2a2a3d"}`,
              }}
            >
              {INDICATOR_LABELS[key].label}
            </button>
          ))}
        </div>
      </div>

      {/* Mini graphique */}
      {series.length > 1 ? (
        <ResponsiveContainer width="100%" height={90}>
          <LineChart data={series} margin={{ top: 2, right: 4, left: -30, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" />
            <XAxis dataKey="date" hide />
            <YAxis tick={{ fill: "#8888aa", fontSize: 9 }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{ background: "#1a1a26", border: "1px solid #2a2a3d", color: "#e8e8f0", borderRadius: 8, fontSize: 11 }}
              formatter={(v) => [`${Number(v).toFixed(2)}${ind.unit}`, ind.label]}
              labelStyle={{ color: "#8888aa" }}
            />
            <Line type="monotone" dataKey="value" stroke={ind.color} dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex items-center justify-center h-[90px] text-muted text-xs">
          Données indisponibles
        </div>
      )}
    </div>
  );
}

/* ── Page principale ─────────────────────────────────────────────────────── */
export default function Macro() {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    client.get("/api/macro/overview")
      .then(r => setData(r.data))
      .catch(() => setError("Impossible de charger les données macro."))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="flex items-center justify-center h-64 text-muted text-sm">
      Chargement des données macro… (peut prendre 20-30s au premier appel)
    </div>
  );
  if (error) return (
    <div className="flex items-center justify-center h-64 text-red-400 text-sm">{error}</div>
  );

  const market    = data?.market         || {};
  const countries = data?.countries      || {};
  const ecb       = data?.ecb            || {};
  const gs        = data?.global_signals || {};

  const bonds      = ["bond_us_10y", "bond_us_2y", "bond_de_10y", "bond_fr_10y", "bond_uk_10y", "bond_jp_10y"];
  const commodities= ["oil_brent", "oil_wti", "gold", "gas", "btc"];
  const sentiment  = ["vix", "dxy"];
  const currencies = ["eurusd", "usdjpy", "gbpusd", "usdcny", "usdchf", "usdcad"];

  return (
    <div className="flex flex-col gap-6">

      {/* ── Signaux avancés ── */}
      {(gs.yield_curve || gs.cape_shiller || gs.hy_spread || gs.ted_spread) && (
        <div>
          <div className="text-xs text-muted uppercase tracking-wider mb-3">Signaux avancés</div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">

            {gs.yield_curve && (
              <SignalCard
                label="Courbe des taux US (10Y-2Y)"
                value={`${gs.yield_curve.value >= 0 ? "+" : ""}${gs.yield_curve.value.toFixed(3)}%`}
                signal={gs.yield_curve.signal === "inverted" ? "negative" : "positive"}
                desc={gs.yield_curve.signal_label}
                tooltip="Spread 10Y-2Y. Négatif = courbe inversée = signal historique de récession."
              />
            )}

            {gs.cape_shiller != null && (
              <SignalCard
                label="CAPE Shiller (S&P 500)"
                value={Number(gs.cape_shiller).toFixed(1)}
                signal={gs.cape_shiller > 30 ? "negative" : gs.cape_shiller > 20 ? "neutral" : "positive"}
                desc={gs.cape_shiller > 30 ? "⚠️ Marché cher (>30)" : gs.cape_shiller > 20 ? "Valorisation modérée" : "✅ Marché abordable"}
                tooltip="CAPE > 30 = marché historiquement surévalué. Moyenne long terme : ~17."
              />
            )}

            {gs.hy_spread != null && (
              <SignalCard
                label="Spread HY (stress crédit)"
                value={`${Number(gs.hy_spread).toFixed(2)}%`}
                signal={gs.hy_spread > 6 ? "negative" : gs.hy_spread > 4 ? "neutral" : "positive"}
                desc={gs.hy_spread > 6 ? "⚠️ Stress élevé" : gs.hy_spread > 4 ? "Stress modéré" : "✅ Marché calme"}
                tooltip="Spread obligataire High Yield. >6% = stress financier élevé."
              />
            )}

            {gs.ted_spread != null && (
              <SignalCard
                label="TED Spread (stress bancaire)"
                value={`${Number(gs.ted_spread).toFixed(2)}%`}
                signal={gs.ted_spread > 0.5 ? "negative" : gs.ted_spread > 0.3 ? "neutral" : "positive"}
                desc={gs.ted_spread > 0.5 ? "⚠️ Stress interbancaire" : "✅ Système bancaire stable"}
                tooltip="LIBOR 3M - T-Bill 3M. >0.5% = tensions interbancaires."
              />
            )}
          </div>
        </div>
      )}

      {/* ── Taux BCE ── */}
      {ecb.rate_current != null && (
        <div className="card flex items-center gap-6 flex-wrap">
          <div>
            <div className="text-xs text-muted uppercase tracking-wider mb-1">Taux BCE (dépôt)</div>
            <div className="font-mono text-2xl font-bold" style={{ color: "#4f7fff" }}>
              {fmtPct(ecb.rate_current)}
            </div>
          </div>
          {ecb.rate_prev != null && (
            <div className="text-xs text-muted">
              Précédent : <span className="font-mono" style={{ color: "#e8e8f0" }}>{fmtPct(ecb.rate_prev)}</span>
              <span className="ml-2" style={{ color: chgColor(ecb.rate_current - ecb.rate_prev) }}>
                {ecb.rate_current >= ecb.rate_prev ? "▲" : "▼"}
                {Math.abs(ecb.rate_current - ecb.rate_prev).toFixed(2)}%
              </span>
            </div>
          )}
          {ecb.rate_history?.length > 1 && (
            <div className="flex-1" style={{ minWidth: 200 }}>
              <ResponsiveContainer width="100%" height={50}>
                <LineChart data={ecb.rate_history.slice(-60)}>
                  <Line type="stepAfter" dataKey="value" stroke="#4f7fff" dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* ── Sentiment ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Sentiment & Dollar</div>
        <div className="flex gap-3 flex-wrap">
          {sentiment.map(key => market[key] && (
            <Chip key={key} label={market[key].label} value={fmtNum(market[key].value, 2)} change_pct={market[key].change_pct} />
          ))}
        </div>
      </div>

      {/* ── Taux obligataires ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Taux obligataires 10 ans</div>
        <div className="flex gap-3 flex-wrap">
          {bonds.map(key => market[key] && (
            <Chip key={key} label={market[key].label} value={fmtNum(market[key].value, 3)} change_pct={market[key].change_pct} unit="%" />
          ))}
        </div>
      </div>

      {/* ── Devises ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Devises</div>
        <div className="flex gap-3 flex-wrap">
          {currencies.map(key => market[key] && (
            <Chip key={key} label={market[key].label} value={fmtNum(market[key].value, 4)} change_pct={market[key].change_pct} />
          ))}
        </div>
      </div>

      {/* ── Matières premières ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Matières premières & Crypto</div>
        <div className="flex gap-3 flex-wrap">
          {commodities.map(key => market[key] && (
            <Chip key={key} label={market[key].label} value={fmtNum(market[key].value, key === "btc" ? 0 : 2)} change_pct={market[key].change_pct} unit="$" />
          ))}
        </div>
      </div>

      {/* ── Pays G7 + Chine ── */}
      {Object.keys(countries).length > 0 ? (
        <div>
          <div className="text-xs text-muted uppercase tracking-wider mb-3">
            G7 + Chine — FRED (inflation YoY, chômage, PIB, taux directeurs)
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {Object.entries(countries).map(([code, cdata]) => (
              <CountryCard key={code} data={cdata} />
            ))}
          </div>
        </div>
      ) : (
        <div className="card text-center py-8">
          <p className="text-muted text-sm">
            Données pays indisponibles —{" "}
            <span className="font-mono text-accent">FRED_API_KEY</span> non configurée.
          </p>
          <p className="text-muted text-xs mt-1">
            Clé gratuite sur{" "}
            <a href="https://fred.stlouisfed.org/docs/api/api_key.html" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              fred.stlouisfed.org
            </a>
          </p>
        </div>
      )}

      {data?.updated_at && (
        <p className="text-xs text-muted text-right">
          Mis à jour : {new Date(data.updated_at).toLocaleString("fr-FR")}
        </p>
      )}
    </div>
  );
}
