import React, { useEffect, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";
import client from "../api/client.js";

/* ── Helpers ──────────────────────────────────────────────────────────────── */
const fmtPct = (v) => v == null ? "—" : `${Number(v).toFixed(2)}%`;
const fmtNum = (v, d = 2) => v == null ? "—" : Number(v).toFixed(d);
const fmtChg = (v) => v == null ? null : v >= 0 ? `+${v.toFixed(2)}%` : `${v.toFixed(2)}%`;

function Chip({ label, value, change, unit = "" }) {
  const isPos = change == null ? null : change >= 0;
  return (
    <div className="flex flex-col gap-1 px-4 py-3 rounded-lg border border-subtle bg-surface min-w-[110px]">
      <span className="text-xs text-muted uppercase tracking-wider truncate">{label}</span>
      <span className="font-mono text-sm font-semibold" style={{ color: "#e8e8f0" }}>
        {value}{unit && value !== "—" ? ` ${unit}` : ""}
      </span>
      {change != null && (
        <span className="font-mono text-xs" style={{ color: isPos ? "#22c55e" : "#ef4444" }}>
          {fmtChg(change)}
        </span>
      )}
    </div>
  );
}

const INDICATOR_LABELS = {
  inflation:    { label: "Inflation",    unit: "%", color: "#ef4444" },
  unemployment: { label: "Chômage",      unit: "%", color: "#f59e0b" },
  gdp_growth:   { label: "Croissance PIB", unit: "%", color: "#22c55e" },
  policy_rate:  { label: "Taux directeur", unit: "%", color: "#4f7fff" },
};

function CountryCard({ code, data }) {
  const [tab, setTab] = useState("inflation");
  if (!data) return null;

  const series = (data[tab] || []).slice(-36); // 3 ans max
  const latest = data[`${tab}_latest`];
  const prev   = data[`${tab}_prev`];
  const delta  = latest != null && prev != null ? latest - prev : null;
  const ind    = INDICATOR_LABELS[tab];

  return (
    <div className="card flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xl">{data.flag}</span>
          <div>
            <div className="text-sm font-semibold" style={{ fontFamily: "DM Sans" }}>{data.name}</div>
            <div className="font-mono text-lg font-bold" style={{ color: ind.color }}>
              {latest != null ? `${Number(latest).toFixed(2)}${ind.unit}` : "—"}
              {delta != null && (
                <span className="ml-2 text-xs font-normal" style={{ color: delta >= 0 ? "#ef4444" : "#22c55e" }}>
                  {delta >= 0 ? "+" : ""}{delta.toFixed(2)}
                </span>
              )}
            </div>
          </div>
        </div>
        {/* Onglets indicateurs */}
        <div className="flex gap-1 flex-wrap justify-end">
          {Object.entries(INDICATOR_LABELS).map(([key, { label }]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className="px-2 py-0.5 rounded text-xs font-mono transition-all"
              style={{
                background: tab === key ? ind.color : "transparent",
                color:      tab === key ? "#fff" : "#8888aa",
                border:     `1px solid ${tab === key ? ind.color : "#2a2a3d"}`,
              }}
            >
              {label}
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
          {series.length === 0 ? "Données indisponibles" : "Chargement…"}
        </div>
      )}
    </div>
  );
}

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
      Chargement des données macro…
    </div>
  );
  if (error) return (
    <div className="flex items-center justify-center h-64 text-red-400 text-sm">{error}</div>
  );

  const market    = data?.market    || {};
  const countries = data?.countries || {};
  const ecb       = data?.ecb       || {};

  /* Groupes pour l'affichage des indicateurs marché */
  const bonds = ["bond_us_10y", "bond_de_10y", "bond_fr_10y", "bond_uk_10y", "bond_jp_10y"];
  const commodities = ["oil_brent", "oil_wti", "gold", "gas", "btc"];
  const sentiment   = ["vix", "dxy"];

  return (
    <div className="flex flex-col gap-6">

      {/* ── Taux directeur BCE ── */}
      {ecb.rate_current != null && (
        <div className="card flex items-center gap-6">
          <div>
            <div className="text-xs text-muted uppercase tracking-wider mb-1">Taux BCE (dépôt)</div>
            <div className="font-mono text-2xl font-bold" style={{ color: "#4f7fff" }}>
              {fmtPct(ecb.rate_current)}
            </div>
          </div>
          {ecb.rate_prev != null && (
            <div className="text-xs text-muted">
              Précédent : <span className="font-mono text-dark-text">{fmtPct(ecb.rate_prev)}</span>
              <span className="ml-2" style={{ color: ecb.rate_current >= ecb.rate_prev ? "#ef4444" : "#22c55e" }}>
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

      {/* ── Sentiment & Devises ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Sentiment & Devises</div>
        <div className="flex gap-3 flex-wrap">
          {sentiment.map(key => market[key] && (
            <Chip
              key={key}
              label={market[key].label}
              value={fmtNum(market[key].value, 2)}
              change={market[key].change_pct}
            />
          ))}
        </div>
      </div>

      {/* ── Taux obligataires 10 ans ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Taux obligataires 10 ans</div>
        <div className="flex gap-3 flex-wrap">
          {bonds.map(key => market[key] && (
            <Chip
              key={key}
              label={market[key].label}
              value={fmtNum(market[key].value, 3)}
              change={market[key].change_pct}
              unit="%"
            />
          ))}
        </div>
      </div>

      {/* ── Matières premières ── */}
      <div>
        <div className="text-xs text-muted uppercase tracking-wider mb-3">Matières premières & Crypto</div>
        <div className="flex gap-3 flex-wrap">
          {commodities.map(key => market[key] && (
            <Chip
              key={key}
              label={market[key].label}
              value={fmtNum(market[key].value, key === "btc" ? 0 : 2)}
              change={market[key].change_pct}
              unit="$"
            />
          ))}
        </div>
      </div>

      {/* ── Pays G7 + Chine ── */}
      {Object.keys(countries).length > 0 ? (
        <div>
          <div className="text-xs text-muted uppercase tracking-wider mb-3">
            G7 + Chine — Données FRED
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {Object.entries(countries).map(([code, cdata]) => (
              <CountryCard key={code} code={code} data={cdata} />
            ))}
          </div>
        </div>
      ) : (
        <div className="card text-center py-8">
          <p className="text-muted text-sm">
            Données FRED indisponibles —{" "}
            <span className="text-accent">FRED_API_KEY</span> non configurée.
          </p>
          <p className="text-muted text-xs mt-1">
            Obtenir une clé gratuite sur{" "}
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
