import React, { useEffect, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, AreaChart, Area,
} from "recharts";
import client from "../api/client.js";

/* ── Helpers ─────────────────────────────────────────────────────────────── */
const fmtPct = (v, d = 2) => v == null ? "—" : `${Number(v).toFixed(d)}%`;
const fmtNum = (v, d = 2) => v == null ? "—" : Number(v).toFixed(d);
const chgColor = (v) => v == null ? "#8888aa" : v >= 0 ? "#22c55e" : "#ef4444";
const fmtChg  = (v) => v == null ? "" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

const C = {
  text:"#e8e8f0", muted:"#8888aa",
  border:"#2a2a3d", surface:"#12121a", surface2:"#1a1a26",
  green:"#22c55e", red:"#ef4444", amber:"#f59e0b",
  accent:"#4f7fff", purple:"#a855f7", cyan:"#06b6d4",
};

/* ── Mini sparkline (optionnelle, dégradée si pas de série) ──────────────── */
function Spark({ data, color = C.accent, height = 32 }) {
  if (!data || data.length < 2) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`spark-${color}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={1.5} fill={`url(#spark-${color})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* ── HeroKpi : tuile clé du bandeau supérieur ────────────────────────────── */
function HeroKpi({ label, value, change, suffix = "", color = C.accent, sparkline, signal }) {
  return (
    <div style={{
      background: C.surface2,
      border: `1px solid ${C.border}`,
      borderRadius: 10,
      padding: "14px 16px",
      display: "flex", flexDirection: "column", gap: 4,
      minWidth: 0, position: "relative", overflow: "hidden",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</span>
        {signal && (
          <span style={{
            fontSize: 9, fontFamily: "monospace",
            padding: "1px 6px", borderRadius: 3,
            background: signal === "neg" ? "rgba(239,68,68,0.15)" : signal === "pos" ? "rgba(34,197,94,0.15)" : "rgba(245,158,11,0.15)",
            color: signal === "neg" ? C.red : signal === "pos" ? C.green : C.amber,
            border: `1px solid ${signal === "neg" ? "rgba(239,68,68,0.3)" : signal === "pos" ? "rgba(34,197,94,0.3)" : "rgba(245,158,11,0.3)"}`,
          }}>{signal === "neg" ? "ALERTE" : signal === "pos" ? "OK" : "WATCH"}</span>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <span className="font-mono" style={{ fontSize: 22, fontWeight: 700, color, lineHeight: 1 }}>
          {value}{suffix}
        </span>
        {change != null && (
          <span className="font-mono" style={{ fontSize: 11, color: chgColor(change), fontWeight: 600 }}>
            {fmtChg(change)}
          </span>
        )}
      </div>
      {sparkline && sparkline.length > 1 && (
        <div style={{ marginTop: 4, marginLeft: -4, marginRight: -4 }}>
          <Spark data={sparkline} color={color} height={28} />
        </div>
      )}
    </div>
  );
}

/* ── EcbCard : grosse tuile BCE qui occupe 2 colonnes du hero ────────────── */
function EcbCard({ ecb }) {
  if (!ecb || ecb.rate_current == null) return null;
  const delta = ecb.rate_prev != null ? ecb.rate_current - ecb.rate_prev : null;
  return (
    <div style={{
      background: "linear-gradient(135deg, rgba(79,127,255,0.10), rgba(79,127,255,0.02))",
      border: "1px solid rgba(79,127,255,0.3)",
      borderRadius: 10, padding: "14px 16px",
      display: "flex", flexDirection: "column", gap: 4,
      gridColumn: "span 2",
      minWidth: 0,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>
          Taux BCE (dépôt)
        </span>
        {ecb.rate_prev != null && (
          <span style={{ fontSize: 10, color: C.muted, fontFamily: "monospace" }}>
            précédent {fmtPct(ecb.rate_prev)}
          </span>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <span className="font-mono" style={{ fontSize: 28, fontWeight: 700, color: C.accent, lineHeight: 1 }}>
          {fmtPct(ecb.rate_current)}
        </span>
        {delta != null && (
          <span className="font-mono" style={{ fontSize: 12, color: chgColor(-delta), fontWeight: 600 }}>
            {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(2)}%
          </span>
        )}
      </div>
      {ecb.rate_history?.length > 1 && (
        <div style={{ marginTop: 4, marginLeft: -4, marginRight: -4 }}>
          <Spark data={ecb.rate_history.slice(-60)} color={C.accent} height={36} />
        </div>
      )}
    </div>
  );
}

/* ── SignalCard ──────────────────────────────────────────────────────────── */
function SignalCard({ label, value, signal, desc, tooltip }) {
  const palette = {
    positive: { border: "#22c55e44", bg: "rgba(34,197,94,0.06)", val: C.green },
    negative: { border: "#ef444444", bg: "rgba(239,68,68,0.06)", val: C.red },
    neutral:  { border: C.border,    bg: "rgba(255,255,255,0.02)", val: C.amber },
  };
  const c = palette[signal] || palette.neutral;
  return (
    <div
      className="relative group"
      style={{
        border: `1px solid ${c.border}`, background: c.bg,
        borderRadius: 10, padding: 14,
        display: "flex", flexDirection: "column", gap: 4,
      }}
      title={tooltip}
    >
      <span style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</span>
      <span className="font-mono" style={{ fontSize: 20, fontWeight: 700, color: c.val }}>{value}</span>
      <span style={{ fontSize: 11, color: C.muted }}>{desc}</span>
      {tooltip && (
        <div className="pointer-events-none absolute bottom-full left-0 mb-2 w-64 p-2 rounded text-xs text-muted z-10 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
          {tooltip}
        </div>
      )}
    </div>
  );
}

/* ── MarketBlock : un bloc compact (Taux / Devises / etc.) ───────────────── */
function MarketBlock({ title, color, items, market, decimals = 2, unit = "" }) {
  const available = items.filter(k => market[k]);
  if (available.length === 0) return null;
  return (
    <div style={{
      background: C.surface2,
      border: `1px solid ${C.border}`,
      borderRadius: 10,
      padding: "12px 14px",
      display: "flex", flexDirection: "column",
      minWidth: 0,
    }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 6,
        fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.08em",
        marginBottom: 8, paddingBottom: 8, borderBottom: `1px solid ${C.border}`,
      }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: color }} />
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        {available.map((key, i) => {
          const m = market[key];
          const dec = decimals;
          return (
            <div key={key} style={{
              display: "grid",
              gridTemplateColumns: "1fr auto auto",
              gap: 10,
              alignItems: "baseline",
              padding: "6px 0",
              borderBottom: i === available.length - 1 ? "none" : `1px solid ${C.border}`,
              fontSize: 12,
            }}>
              <span style={{ color: C.muted, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {m.label}
              </span>
              <span className="font-mono" style={{ color: C.text, fontWeight: 600, fontSize: 12.5 }}>
                {m.value == null ? "—" : Number(m.value).toFixed(dec)}{unit || ""}
              </span>
              <span className="font-mono" style={{
                color: chgColor(m.change_pct), fontSize: 10.5, fontWeight: 500,
                minWidth: 50, textAlign: "right",
              }}>
                {fmtChg(m.change_pct)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Indicateurs par pays (inchangé fonctionnellement) ─────────────────── */
const INDICATOR_LABELS = {
  inflation:           { label: "Inflation",      unit: "%", color: C.red },
  unemployment:        { label: "Chômage",        unit: "%", color: C.amber },
  gdp_growth:          { label: "PIB",            unit: "%", color: C.green },
  policy_rate:         { label: "Taux direct.",   unit: "%", color: C.accent },
  pmi_manufacturing:   { label: "PMI Manuf.",     unit: "",  color: C.purple },
  consumer_confidence: { label: "Conf. Conso.",   unit: "",  color: C.cyan },
};

/* ── Carte pays compacte ────────────────────────────────────────────────── */
function CountryCard({ code, data }) {
  const [tab, setTab] = useState("inflation");
  if (!data) return null;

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
    <div className="card flex flex-col" style={{ padding: 14, gap: 10 }}>
      {/* Header : badge pays + nom + valeur sur 1 ligne */}
      <div className="flex items-center gap-3" style={{ minHeight: 38 }}>
        <span style={{
          width: 32, height: 32, borderRadius: 8,
          background: `linear-gradient(135deg, ${ind.color}33, ${ind.color}11)`,
          border: `1px solid ${ind.color}55`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontFamily: "ui-monospace, monospace",
          fontSize: 11, fontWeight: 700, color: ind.color,
          flexShrink: 0, letterSpacing: "0.02em",
        }}>{code}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{
            fontSize: 10, color: C.muted,
            textTransform: "uppercase", letterSpacing: "0.06em",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>{data.name}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span className="font-mono" style={{ fontSize: 18, fontWeight: 700, color: ind.color, lineHeight: 1.1 }}>
              {latest != null ? `${Number(latest).toFixed(2)}${ind.unit}` : "—"}
            </span>
            {delta != null && (
              <span className="font-mono" style={{ fontSize: 11, fontWeight: 500, color: chgColor(delta) }}>
                {delta >= 0 ? "+" : ""}{delta.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Onglets compacts colorés par indicateur */}
      <div className="flex gap-1 flex-wrap">
        {availableTabs.map(key => {
          const tabColor = INDICATOR_LABELS[key].color;
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              className="font-mono transition-all"
              style={{
                padding: "2px 7px", borderRadius: 4, fontSize: 10,
                background: isActive ? tabColor : "transparent",
                color:      isActive ? "#fff" : C.muted,
                border:     `1px solid ${isActive ? tabColor : C.border}`,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {INDICATOR_LABELS[key].label}
            </button>
          );
        })}
      </div>

      {/* Sparkline — couleur suit l'onglet sélectionné */}
      {series.length > 1 ? (
        <ResponsiveContainer width="100%" height={84}>
          <AreaChart data={series} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
            <defs>
              <linearGradient id={`country-${code}-${activeTab}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ind.color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={ind.color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
            <XAxis dataKey="date" hide />
            <YAxis tick={{ fill: C.muted, fontSize: 9 }} axisLine={false} tickLine={false} width={28} />
            <Tooltip
              contentStyle={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 8, fontSize: 11 }}
              formatter={(v) => [`${Number(v).toFixed(2)}${ind.unit}`, ind.label]}
              labelStyle={{ color: C.muted }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={ind.color}
              strokeWidth={1.8}
              fill={`url(#country-${code}-${activeTab})`}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex items-center justify-center text-muted" style={{ height: 84, fontSize: 11 }}>
          Données indisponibles
        </div>
      )}
    </div>
  );
}

/* ═════════════════════════════════════════════════════════════════════════ */
/* ═══════════════════════════ PAGE PRINCIPALE ═════════════════════════════ */
/* ═════════════════════════════════════════════════════════════════════════ */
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

  const sectionTitle = "text-xs text-muted uppercase tracking-wider mb-3";

  return (
    <div className="flex flex-col gap-5">

      {/* ════════ HERO BAND : BCE + KPI clés ════════ */}
      {(ecb.rate_current != null || market.vix || market.dxy || market.bond_us_10y || market.gold) && (
        <div>
          <div className={sectionTitle}>Indicateurs clés</div>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <EcbCard ecb={ecb} />
            {market.vix && (
              <HeroKpi
                label="VIX (volatilité)"
                value={fmtNum(market.vix.value, 2)}
                change={market.vix.change_pct}
                color={market.vix.value > 25 ? C.red : market.vix.value > 18 ? C.amber : C.green}
                signal={market.vix.value > 25 ? "neg" : market.vix.value > 18 ? "neutral" : "pos"}
              />
            )}
            {market.dxy && (
              <HeroKpi
                label="DXY (dollar index)"
                value={fmtNum(market.dxy.value, 2)}
                change={market.dxy.change_pct}
                color={C.accent}
              />
            )}
            {market.bond_us_10y && (
              <HeroKpi
                label="US 10Y yield"
                value={fmtNum(market.bond_us_10y.value, 2)}
                suffix="%"
                change={market.bond_us_10y.change_pct}
                color={C.purple}
              />
            )}
            {market.gold && (
              <HeroKpi
                label="Or"
                value={fmtNum(market.gold.value, 0)}
                suffix="$"
                change={market.gold.change_pct}
                color={C.amber}
              />
            )}
            {gs.cape_shiller != null && (
              <HeroKpi
                label="P/E S&P 500 (TTM)"
                value={Number(gs.cape_shiller).toFixed(1)}
                color={gs.cape_shiller > 25 ? C.red : gs.cape_shiller > 18 ? C.amber : C.green}
                signal={gs.cape_shiller > 25 ? "neg" : gs.cape_shiller > 18 ? "neutral" : "pos"}
                tooltip="P/E trailing 12 mois du S&P 500 (via SPY). Historiquement : <15 = bon marché, 15-20 = neutre, >25 = cher."
              />
            )}
          </div>
        </div>
      )}

      {/* ════════ SIGNAUX AVANCÉS ════════ */}
      {(gs.yield_curve || gs.cape_shiller || gs.hy_spread || gs.ted_spread) && (
        <div>
          <div className={sectionTitle}>Signaux avancés</div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">

            {gs.yield_curve && (
              <SignalCard
                label="Courbe taux US (10Y-2Y)"
                value={`${gs.yield_curve.value >= 0 ? "+" : ""}${gs.yield_curve.value.toFixed(3)}%`}
                signal={gs.yield_curve.signal === "inverted" ? "negative" : "positive"}
                desc={gs.yield_curve.signal_label}
                tooltip="Spread 10Y-2Y. Négatif = courbe inversée = signal historique de récession."
              />
            )}

            {gs.cape_shiller != null && (
              <SignalCard
                label="P/E S&P 500 (TTM)"
                value={Number(gs.cape_shiller).toFixed(1)}
                signal={gs.cape_shiller > 25 ? "negative" : gs.cape_shiller > 18 ? "neutral" : "positive"}
                desc={gs.cape_shiller > 25 ? "Marché cher (>25x)" : gs.cape_shiller > 18 ? "Valorisation modérée" : "Marché abordable"}
                tooltip="P/E trailing 12 mois du S&P 500 via SPY ETF. >25x = historiquement cher. Moyenne long terme : ~16."
              />
            )}

            {gs.hy_spread != null && (
              <SignalCard
                label="Spread HY (stress crédit)"
                value={`${Number(gs.hy_spread).toFixed(2)}%`}
                signal={gs.hy_spread > 6 ? "negative" : gs.hy_spread > 4 ? "neutral" : "positive"}
                desc={gs.hy_spread > 6 ? "Stress élevé" : gs.hy_spread > 4 ? "Stress modéré" : "Marché calme"}
                tooltip="Spread obligataire High Yield. >6% = stress financier élevé."
              />
            )}

            {gs.ted_spread != null && (
              <SignalCard
                label="TED Spread (stress bancaire)"
                value={`${Number(gs.ted_spread).toFixed(2)}%`}
                signal={gs.ted_spread > 0.5 ? "negative" : gs.ted_spread > 0.3 ? "neutral" : "positive"}
                desc={gs.ted_spread > 0.5 ? "Stress interbancaire" : "Système bancaire stable"}
                tooltip="LIBOR 3M - T-Bill 3M. >0.5% = tensions interbancaires."
              />
            )}
          </div>
        </div>
      )}

      {/* ════════ MARCHÉS : grille dense 4 colonnes ════════ */}
      <div>
        <div className={sectionTitle}>Marchés</div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <MarketBlock
            title="Taux obligataires"
            color={C.purple}
            items={["bond_us_10y","bond_us_2y","bond_de_10y","bond_fr_10y","bond_uk_10y","bond_jp_10y","bond_it_10y","bond_es_10y"]}
            market={market}
            decimals={3}
            unit="%"
          />
          <MarketBlock
            title="Devises"
            color={C.cyan}
            items={["eurusd","usdjpy","gbpusd","usdcny","usdchf","usdcad"]}
            market={market}
            decimals={4}
          />
          <MarketBlock
            title="Matières premières"
            color={C.amber}
            items={["oil_brent","oil_wti","gold","silver","copper","gas","wheat","coffee"]}
            market={market}
            decimals={2}
            unit="$"
          />
          <MarketBlock
            title="Crypto"
            color={C.green}
            items={["btc","eth","sol","xrp","bnb","ada","doge","avax"]}
            market={market}
            decimals={2}
            unit="$"
          />
        </div>
      </div>

      {/* ════════ G7 + CHINE ════════ */}
      {Object.keys(countries).length > 0 ? (
        <div>
          <div className={sectionTitle}>
            G7 + Chine — FRED (inflation YoY, chômage, PIB, taux directeurs)
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {Object.entries(countries).map(([code, cdata]) => (
              <CountryCard key={code} code={code} data={cdata} />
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
