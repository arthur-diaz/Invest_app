import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { X, Plus, Check } from "lucide-react";
import {
  getHistory, getFundamentals, getTechnical, createTransaction,
  getSectorMedians, getPiotroski, getAnalystData,
} from "../../api/client.js";

/* ── Formatters ──────────────────────────────────────────────────────────── */
const fmtP   = (v) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtBig = (v) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9)  return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6)  return `${(v / 1e6).toFixed(0)}M`;
  return Number(v).toFixed(0);
};
const fmtN = (v, d = 2) => v == null ? "—" : Number(v).toFixed(d);

const PERIODS = [
  { label: "1S", period: "5d",  interval: "1d" },
  { label: "1M", period: "1mo", interval: "1d" },
  { label: "3M", period: "3mo", interval: "1d" },
  { label: "6M", period: "6mo", interval: "1d" },
  { label: "1A", period: "1y",  interval: "1d" },
  { label: "5A", period: "5y",  interval: "1wk" },
];

const COUNTRY_TO_MARKET = {
  "France": "france", "United States": "america", "Germany": "germany",
  "United Kingdom": "uk", "Netherlands": "netherlands", "Switzerland": "switzerland",
  "Japan": "japan", "Spain": "spain", "Italy": "italy", "Canada": "canada",
  "Belgium": "belgium", "Portugal": "portugal", "Sweden": "sweden",
  "Norway": "norway", "Denmark": "denmark", "Australia": "australia",
  "Hong Kong": "hongkong", "Mainland China": "china", "India": "india",
  "South Korea": "korea", "Singapore": "singapore",
};
const COUNTRY_YF_SUFFIX = {
  "France": ".PA", "Germany": ".DE", "United Kingdom": ".L",
  "Netherlands": ".AS", "Belgium": ".BR", "Portugal": ".LS",
  "Spain": ".MC", "Italy": ".MI", "Switzerland": ".SW",
  "Japan": ".T", "Canada": ".TO", "Australia": ".AX",
  "Hong Kong": ".HK", "Sweden": ".ST", "Norway": ".OL",
  "Denmark": ".CO", "Finland": ".HE", "Austria": ".VI",
  "Singapore": ".SI", "United States": "", "South Korea": ".KS",
};

function resolveApiTicker(stock) {
  if (!stock) return null;
  if (stock.yf_ticker) return stock.yf_ticker;
  if (stock.country && stock.country in COUNTRY_YF_SUFFIX)
    return stock.ticker + COUNTRY_YF_SUFFIX[stock.country];
  return stock.ticker;
}

/* ── Score helpers ───────────────────────────────────────────────────────── */
const scoreColor = (s) => s == null ? "#8888aa" : s >= 7 ? "#22c55e" : s >= 5 ? "#f97316" : "#ef4444";
const scoreBg    = (s) => s == null ? "rgba(136,136,170,0.08)" : s >= 7 ? "rgba(34,197,94,0.1)" : s >= 5 ? "rgba(249,115,22,0.1)" : "rgba(239,68,68,0.1)";

function calcQualityScore(s, fund) {
  const roe = s?.roe ?? (fund?.roe != null ? fund.roe * 100 : null);
  const roa = s?.roa ?? (fund?.roa != null ? fund.roa * 100 : null);
  const nm  = s?.net_margin ?? (fund?.net_margin != null ? fund.net_margin * 100 : null);
  if (roe == null && roa == null && nm == null) return null;
  let pts = 0, max = 0;
  if (roe != null) { max += 3; pts += roe > 15 ? 3 : roe > 10 ? 2 : roe > 5 ? 1 : 0; }
  if (roa != null) { max += 3; pts += roa > 5  ? 3 : roa > 3  ? 2 : roa > 1  ? 1 : 0; }
  if (nm  != null) { max += 4; pts += nm  > 10 ? 4 : nm  > 5  ? 3 : nm  > 2  ? 1 : 0; }
  return max > 0 ? Math.round((pts / max) * 10) : null;
}
function calcMomentumScore(s) {
  const rsi = s?.rsi, above = s?.above_ma200, macd = s?.macd, ms = s?.macd_signal_line;
  if (rsi == null && above == null) return null;
  let pts = 0;
  if (rsi != null)   pts += (rsi >= 40 && rsi <= 70) ? 4 : (rsi >= 30 && rsi <= 80) ? 2 : 0;
  if (above != null) pts += above ? 3 : 0;
  if (macd != null && ms != null) pts += macd > ms ? 3 : macd === ms ? 1 : 0;
  return Math.min(10, Math.round(pts));
}
function calcValuationScore(s, medians) {
  if (!medians || !Object.keys(medians).length) return null;
  const rate = (v, med) => { if (v == null || med == null || med <= 0) return null; return v <= med ? 10 : v <= med * 1.3 ? 6 : 2; };
  const scores = [rate(s?.pe_ratio, medians.pe_median), rate(s?.pb_ratio, medians.pb_median), rate(s?.ev_ebitda, medians.ev_ebitda_median)].filter((x) => x != null);
  return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
}
function calcPioScore(criteria) {
  const vals = Object.values(criteria).filter((v) => v !== null);
  return vals.length ? Math.round((vals.filter(Boolean).length / 9) * 10) : null;
}

function getMomentumSummary(rsi, close, sma200, macd, macdSignal, weekLow, weekHigh, above) {
  if (close == null) return null;
  const pos = weekLow != null && weekHigh != null && weekHigh > weekLow ? (close - weekLow) / (weekHigh - weekLow) : null;
  const trending = sma200 != null ? close > sma200 : above;
  const macdBull = macd != null && macdSignal != null ? macd > macdSignal : null;
  const r = rsi != null ? Number(rsi) : null;
  if (trending === true  && macdBull === true  && r != null && r > 40 && r < 70)
    return { text: "Signal haussier — tendance solide, momentum positif", color: "#22c55e" };
  if (trending === false && macdBull === false && r != null && r < 40)
    return { text: "Signal baissier — tendance faible, momentum négatif", color: "#ef4444" };
  if (trending === true  && macdBull === false)
    return { text: "Signal mixte — tendance long terme positive mais momentum court terme négatif", color: "#f97316" };
  if (trending === false && macdBull === true)
    return { text: "Signal mixte — tendance long terme négative mais momentum court terme positif", color: "#f97316" };
  if (pos != null && pos < 0.2) return { text: "Prix proche du plus bas annuel — zone de vigilance", color: "#f97316" };
  if (pos != null && pos > 0.8) return { text: "Prix proche du plus haut annuel — zone de résistance", color: "#f97316" };
  return { text: "Signal neutre — pas de direction claire", color: "#8888aa" };
}

/* ── Section title ───────────────────────────────────────────────────────── */
const SectionTitle = ({ children }) => (
  <div style={{ fontSize: 13, fontWeight: 600, color: "#e8e8f0", marginBottom: 4 }}>{children}</div>
);

/* ── Sub-components ──────────────────────────────────────────────────────── */
function Skel({ h = 20 }) {
  return <div style={{ height: h, borderRadius: 6, background: "#1e293b", animation: "pulse 1.5s ease-in-out infinite" }} />;
}

function MA200Badge({ above }) {
  if (above == null) return null;
  return (
    <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, fontFamily: "monospace", background: above ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)", color: above ? "#22c55e" : "#ef4444" }}>
      {above ? "↑ MA200" : "↓ MA200"}
    </span>
  );
}

function RSISemiCircle({ value }) {
  const v = value == null ? 50 : Math.min(Math.max(Number(value), 0), 100);
  const color = v > 70 ? "#ef4444" : v < 30 ? "#22c55e" : "#4f7fff";
  const label = v > 70 ? "Suracheté" : v < 30 ? "Survendu" : "Neutre";
  const cx = 80, cy = 75, r = 58;
  const pt = (pct) => { const a = Math.PI * (1 - pct / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const [nx, ny] = pt(v);
  const [x30, y30] = pt(30);
  const [x70, y70] = pt(70);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <svg width="160" height="90" viewBox="0 0 160 90">
        <path d={`M ${cx-r} ${cy} A ${r} ${r} 0 0 1 ${cx+r} ${cy}`} fill="none" stroke="#2a2a3d" strokeWidth="14" strokeLinecap="round" />
        <path d={`M ${cx-r} ${cy} A ${r} ${r} 0 0 1 ${x30} ${y30}`} fill="none" stroke="rgba(34,197,94,0.3)" strokeWidth="14" strokeLinecap="round" />
        <path d={`M ${x70} ${y70} A ${r} ${r} 0 0 1 ${cx+r} ${cy}`} fill="none" stroke="rgba(239,68,68,0.3)" strokeWidth="14" strokeLinecap="round" />
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r="5" fill={color} />
        <text x={cx} y={cy+14} textAnchor="middle" fill={color} fontSize="15" fontWeight="700" fontFamily="monospace">
          {value == null ? "—" : v.toFixed(0)}
        </text>
      </svg>
      <span style={{ fontSize: 12, fontWeight: 500, color }}>{label}</span>
    </div>
  );
}

function Range52Week({ low, high, current }) {
  if (low == null || high == null || current == null || high <= low) return null;
  const pct = Math.min(Math.max((current - low) / (high - low), 0), 1);
  const color = pct >= 0.5 ? "#22c55e" : "#ef4444";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#8888aa" }}>
        <span>{fmtP(low)}</span><span style={{ color: "#e8e8f0", fontWeight: 500 }}>Plage 52 sem.</span><span>{fmtP(high)}</span>
      </div>
      <div style={{ position: "relative", height: 8, borderRadius: 4, background: "#2a2a3d" }}>
        <div style={{ position: "absolute", inset: "0 auto 0 0", width: `${pct * 100}%`, borderRadius: 4, background: color }} />
        <div style={{ position: "absolute", top: "50%", left: `${pct * 100}%`, transform: "translate(-50%,-50%)", width: 12, height: 12, borderRadius: "50%", background: color, border: "2px solid #fff" }} />
      </div>
    </div>
  );
}

function MarginBar({ label, value, thresholds }) {
  if (value == null) return null;
  const v = Number(value);
  const [t1, t2] = thresholds;
  const color = v > t2 ? "#22c55e" : v > t1 ? "#f97316" : "#ef4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ fontSize: 12, color: "#8888aa", width: 160, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, position: "relative", height: 8, borderRadius: 4, background: "#2a2a3d" }}>
        <div style={{ position: "absolute", inset: "0 auto 0 0", width: `${Math.min(Math.max(v, 0), 100)}%`, borderRadius: 4, background: color }} />
      </div>
      <span style={{ fontSize: 12, fontFamily: "monospace", width: 48, textAlign: "right", color }}>{v.toFixed(1)}%</span>
    </div>
  );
}

function MiniSpark({ data, color }) {
  const pts = (data || []).map((v, i) => ({ i, v })).filter((d) => d.v != null);
  if (pts.length < 2) return <div style={{ height: 40, width: 64, background: "#1e293b", borderRadius: 4 }} />;
  return (
    <ResponsiveContainer width={64} height={40}>
      <LineChart data={pts} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
        <Line type="monotone" dataKey="v" stroke={color} dot={false} strokeWidth={1.5} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function QuickAddForm({ ticker, name, currentPrice, onClose }) {
  const [qty, setQty]     = useState("");
  const [price, setPrice] = useState(currentPrice ? String(Number(currentPrice).toFixed(2)) : "");
  const [loading, setL]   = useState(false);
  const [done, setDone]   = useState(false);
  const [err, setErr]     = useState("");
  const submit = async () => {
    if (!qty || !price) { setErr("Quantité et prix requis"); return; }
    setL(true); setErr("");
    try {
      await createTransaction({ ticker, name: name || ticker, type: "buy", quantity: Number(qty), price: Number(price), fees: 0, date: new Date().toISOString().slice(0, 10), asset_type: "stock", currency: "EUR" });
      setDone(true); setTimeout(onClose, 1500);
    } catch (e) { setErr(e?.response?.data?.detail || "Erreur"); }
    finally { setL(false); }
  };
  if (done) return <div style={{ color: "#22c55e", display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}><Check size={16} /> Position ajoutée !</div>;
  return (
    <div style={{ background: "#1a1a26", border: "1px solid #2a2a3d", borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>Ajouter au portefeuille</div>
      {err && <div style={{ fontSize: 12, color: "#ef4444" }}>{err}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        {[["Quantité", qty, setQty, "10"], ["Prix d'achat", price, setPrice, ""]].map(([lbl, val, setter, ph]) => (
          <div key={lbl} style={{ flex: 1 }}>
            <label style={{ fontSize: 11, color: "#8888aa", display: "block", marginBottom: 4 }}>{lbl}</label>
            <input type="number" min="0" step="any" value={val} onChange={(e) => setter(e.target.value)} placeholder={ph}
              style={{ width: "100%", padding: "6px 10px", background: "#12121a", border: "1px solid #2a2a3d", borderRadius: 8, color: "#e8e8f0", fontFamily: "monospace", fontSize: 13, boxSizing: "border-box" }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={submit} disabled={loading} style={{ flex: 1, padding: 8, borderRadius: 8, background: "#4f7fff", color: "#fff", fontWeight: 600, fontSize: 14, border: "none", cursor: "pointer" }}>
          {loading ? "Ajout…" : "Confirmer"}
        </button>
        <button onClick={onClose} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #2a2a3d", background: "transparent", color: "#8888aa", cursor: "pointer" }}>
          Annuler
        </button>
      </div>
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#1a1a26", border: "1px solid #2a2a3d", borderRadius: 8, padding: "6px 10px" }}>
      <div style={{ fontSize: 11, color: "#8888aa", marginBottom: 2 }}>{label}</div>
      <div style={{ fontFamily: "monospace", fontWeight: 600 }}>{fmtP(payload[0]?.value)}</div>
    </div>
  );
}

function AnalystBloc({ data, loading, currentPrice }) {
  if (loading) return <Skel h={120} />;
  const rec   = data?.recommendations;
  const total = rec ? Object.values(rec).reduce((a, b) => a + b, 0) : 0;
  const { target_mean, target_low, target_high, n_analysts } = data || {};
  if (!total && target_low == null)
    return <p style={{ fontSize: 13, color: "#8888aa", fontStyle: "italic" }}>Données analystes non disponibles pour cette action</p>;

  const bars = [
    { key: "strongBuy",  label: "Achat fort", color: "#16a34a" },
    { key: "buy",        label: "Achat",       color: "#22c55e" },
    { key: "hold",       label: "Neutre",      color: "#8888aa" },
    { key: "sell",       label: "Vente",       color: "#ef4444" },
    { key: "strongSell", label: "Vente f.",    color: "#b91c1c" },
  ];
  const maxCount = total > 0 ? Math.max(...bars.map(({ key }) => rec?.[key] || 0), 1) : 1;
  const pricePct = target_low != null && target_high != null && currentPrice != null && target_high > target_low
    ? Math.min(Math.max((currentPrice - target_low) / (target_high - target_low), 0), 1) : null;
  const meanPct = target_low != null && target_high != null && target_mean != null && target_high > target_low
    ? Math.min(Math.max((target_mean - target_low) / (target_high - target_low), 0), 1) : null;
  const potential = target_mean != null && currentPrice != null ? (target_mean - currentPrice) / currentPrice * 100 : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {n_analysts != null && <div style={{ fontSize: 12, color: "#8888aa" }}>{n_analysts} analyste{n_analysts > 1 ? "s" : ""}</div>}
      {total > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", height: 80 }}>
          {bars.map(({ key, label, color }) => {
            const count = rec?.[key] || 0;
            const barH  = Math.round((count / maxCount) * 56);
            return (
              <div key={key} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <span style={{ fontFamily: "monospace", fontWeight: 600, fontSize: 12, color }}>{count}</span>
                <div style={{ width: "100%", display: "flex", alignItems: "flex-end", height: 56 }}>
                  <div style={{ width: "100%", height: Math.max(barH, 2), background: color, borderRadius: "3px 3px 0 0" }} />
                </div>
                <span style={{ fontSize: 10, color: "#8888aa", textAlign: "center", lineHeight: 1.2 }}>{label}</span>
              </div>
            );
          })}
        </div>
      )}
      {target_low != null && target_high != null && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 12, borderTop: "1px solid #2a2a3d" }}>
          <div style={{ fontSize: 12, color: "#8888aa", fontWeight: 500 }}>Objectif de cours</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span style={{ color: "#8888aa" }}>{fmtP(target_low)}</span>
            <span style={{ fontFamily: "monospace", fontWeight: 600 }}>{fmtP(target_mean)} <span style={{ color: "#8888aa", fontWeight: 400 }}>(moyen)</span></span>
            <span style={{ color: "#8888aa" }}>{fmtP(target_high)}</span>
          </div>
          <div style={{ position: "relative", height: 8, borderRadius: 4, background: "#2a2a3d" }}>
            {meanPct != null && <div style={{ position: "absolute", top: "50%", left: `${meanPct * 100}%`, transform: "translate(-50%,-50%)", width: 4, height: 20, background: "#4f7fff", borderRadius: 2 }} />}
            {pricePct != null && <div style={{ position: "absolute", top: "50%", left: `${pricePct * 100}%`, transform: "translate(-50%,-50%)", width: 12, height: 12, background: "#e8e8f0", border: "2px solid #8888aa", borderRadius: "50%" }} />}
          </div>
          {potential != null && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
              <span style={{ color: "#8888aa" }}>Prix actuel : {fmtP(currentPrice)}</span>
              <span style={{ fontFamily: "monospace", fontWeight: 600, color: potential >= 0 ? "#22c55e" : "#ef4444" }}>
                → {potential >= 0 ? "+" : ""}{potential.toFixed(1)}% potentiel
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Main Drawer ─────────────────────────────────────────────────────────── */
export default function StockDetailDrawer({ stock, onClose, extraActions }) {
  const [period,     setPeriod]   = useState(PERIODS[4]);
  const [history,    setHistory]  = useState([]);
  const [histLoading, setHL]      = useState(false);
  const [fund,       setFund]     = useState(null);
  const [tech,       setTech]     = useState(null);
  const [pioData,    setPioData]  = useState(null);
  const [pioLoading, setPioL]     = useState(true);
  const [analyst,    setAnalyst]  = useState(null);
  const [analLoading, setAnalL]   = useState(true);
  const [medians,    setMedians]  = useState(null);
  const [showAdd,    setShowAdd]  = useState(false);

  const apiTicker = resolveApiTicker(stock);

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  useEffect(() => {
    if (!stock) return;
    setHL(true);
    getHistory(apiTicker, period.period, period.interval)
      .then((d) => setHistory((d.data || []).map((r) => ({ date: String(r.Date || "").slice(0, 10), close: r.Close != null ? Number(r.Close) : null })).filter((r) => r.close != null)))
      .catch(() => setHistory([]))
      .finally(() => setHL(false));
  }, [apiTicker, period]);

  useEffect(() => {
    if (!stock) return;
    setFund(null); setTech(null); setPioData(null); setPioL(true); setAnalyst(null); setAnalL(true); setMedians(null);
    getFundamentals(apiTicker).then(setFund).catch(() => {});
    getTechnical(apiTicker, "1y").then(setTech).catch(() => {});
    getPiotroski(apiTicker).then(setPioData).catch(() => {}).finally(() => setPioL(false));
    getAnalystData(apiTicker).then(setAnalyst).catch(() => {}).finally(() => setAnalL(false));
    const sector = stock.sector;
    const market = COUNTRY_TO_MARKET[stock.country] || "america";
    if (sector) getSectorMedians(sector, market).then(setMedians).catch(() => {});
  }, [apiTicker]);

  if (!stock) return null;

  const s          = stock;
  const signals    = tech?.signals || {};
  const lastClose  = history.at(-1)?.close;
  const firstClose = history[0]?.close;
  const chartPnl   = firstClose && lastClose ? ((lastClose - firstClose) / firstClose) * 100 : null;
  const chartColor = chartPnl == null || chartPnl >= 0 ? "#22c55e" : "#ef4444";
  const rsi        = s.rsi ?? tech?.data?.at(-1)?.RSI_14;
  const trends     = pioData?.financial_trends;
  const n1         = pioData?.n1 || {};

  const qualScore = calcQualityScore(s, fund);
  const momScore  = calcMomentumScore(s);
  const valScore  = calcValuationScore(s, medians);
  const criteria  = {
    c1: s.roa != null ? s.roa > 0 : null,
    c2: s.free_cash_flow != null ? s.free_cash_flow > 0 : null,
    c3: s.free_cash_flow != null && s.net_income != null ? s.free_cash_flow > s.net_income : null,
    c4: s.roa != null && n1.roa != null ? s.roa > n1.roa : null,
    c5: s.total_debt != null && s.total_assets != null && n1.debt_ratio != null ? (s.total_debt / s.total_assets) < n1.debt_ratio : null,
    c6: s.current_ratio != null && n1.current_ratio != null ? s.current_ratio > n1.current_ratio : null,
    c7: n1.shares != null ? true : null,
    c8: s.gross_margin != null && n1.gross_margin != null ? s.gross_margin > n1.gross_margin : null,
    c9: s.total_revenue != null && s.total_assets != null && n1.asset_rotation != null ? (s.total_revenue / s.total_assets) > n1.asset_rotation : null,
  };
  const pioScore = pioLoading ? null : calcPioScore(criteria);
  const pioRaw   = Object.values(criteria).filter((v) => v === true).length;
  const globalScore = useMemo(() => {
    const sc = [valScore, qualScore, momScore, pioScore].filter((x) => x != null);
    return sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null;
  }, [valScore, qualScore, momScore, pioScore]);
  const globalLabel = globalScore == null ? "" : globalScore >= 7 ? "Bon profil" : globalScore >= 5 ? "Profil moyen" : "Profil faible";

  const macdLabel = signals.macd_signal === "buy" ? "Haussier 🟢" : signals.macd_signal === "sell" ? "Baissier 🔴" : "Neutre";
  const momSummary = getMomentumSummary(rsi, s.price, s.sma200, s.macd, s.macd_signal_line, s.low_52w, s.high_52w, s.above_ma200);

  const card = (emoji, label, score, sub) => (
    <div style={{ borderRadius: 12, border: "1px solid #2a2a3d", padding: 12, background: scoreBg(score), display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 20 }}>{emoji}</span>
        <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 20, color: scoreColor(score) }}>{score ?? "—"}</span>
      </div>
      <div style={{ fontSize: 12, color: "#8888aa", fontWeight: 500 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: "#555577" }}>{sub}</div>}
    </div>
  );

  const section = (style = {}) => ({ borderRadius: 12, border: "1px solid #2a2a3d", padding: 16, background: "#12121a", display: "flex", flexDirection: "column", gap: 12, ...style });

  const allMetrics = [
    ["P/E",          s.pe_ratio != null ? fmtN(s.pe_ratio) : null],
    ["P/B",          s.pb_ratio != null ? fmtN(s.pb_ratio) : null],
    ["EV/EBITDA",    s.ev_ebitda != null ? fmtN(s.ev_ebitda) : null],
    ["Beta",         s.beta != null ? fmtN(s.beta) : null],
    ["ROE",          s.roe != null ? `${fmtN(s.roe)}%` : null],
    ["ROA",          s.roa != null ? `${fmtN(s.roa)}%` : null],
    ["Dividende",    s.dividend_yield != null ? `${fmtN(s.dividend_yield)}%` : null],
    ["Mkt Cap",      s.market_cap != null ? fmtBig(s.market_cap) : null],
    ["Revenus",      s.total_revenue != null ? fmtBig(s.total_revenue) : (fund?.revenue != null ? fmtBig(fund.revenue) : null)],
    ["Résultat net", s.net_income != null ? fmtBig(s.net_income) : (fund?.net_income != null ? fmtBig(fund.net_income) : null)],
    ["FCF",          s.free_cash_flow != null ? fmtBig(s.free_cash_flow) : (fund?.free_cash_flow != null ? fmtBig(fund.free_cash_flow) : null)],
    ["Dette totale", s.total_debt != null ? fmtBig(s.total_debt) : (fund?.total_debt != null ? fmtBig(fund.total_debt) : null)],
    ["Ratio courant", s.current_ratio != null ? fmtN(s.current_ratio) : null],
    ["Employés",     s.employees != null ? Number(s.employees).toLocaleString("fr-FR") : null],
    ["Secteur",      s.sector ?? fund?.sector],
    ["Industrie",    s.industry ?? fund?.industry],
    ["Pays",         s.country ?? fund?.country],
    ["Devise",       s.currency ?? fund?.currency],
  ].filter(([, v]) => v != null);

  return createPortal(
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(0,0,0,0.5)" }} />
      <div style={{
          position: "fixed", top: 0, right: 0, height: "100vh", zIndex: 9999,
          width: "70vw", display: "flex", flexDirection: "column", overflow: "hidden",
          background: "#0d0d15", borderLeft: "1px solid #2a2a3d",
          boxShadow: "-8px 0 48px rgba(0,0,0,0.6)", animation: "slideInRight 0.22s ease",
        }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", padding: "16px 24px", borderBottom: "1px solid #2a2a3d", flexShrink: 0 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "monospace", fontSize: 22, fontWeight: 700, color: "#4f7fff" }}>{s.display_ticker || s.ticker}</span>
              {s.change_pct != null && <span style={{ fontFamily: "monospace", fontSize: 15, color: s.change_pct >= 0 ? "#22c55e" : "#ef4444" }}>{fmtPct(s.change_pct)}</span>}
              <MA200Badge above={s.above_ma200} />
            </div>
            <div style={{ fontSize: 13, color: "#8888aa", marginTop: 2, maxWidth: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name || "—"}</div>
            <div style={{ fontFamily: "monospace", fontSize: 24, fontWeight: 700, color: "#e8e8f0", marginTop: 4 }}>{fmtP(s.price)}</div>
          </div>
          <button onClick={onClose} style={{ padding: 8, borderRadius: 8, color: "#8888aa", background: "none", border: "none", cursor: "pointer" }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px", display: "flex", flexDirection: "column", gap: 16 }}>

          {/* Bouton portfolio */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => setShowAdd((v) => !v)}
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderRadius: 8, fontSize: 13, fontWeight: 500, background: "#4f7fff22", color: "#4f7fff", border: "1px solid #4f7fff55", cursor: "pointer" }}>
              <Plus size={15} /> Portefeuille
            </button>
            {extraActions}
          </div>
          {showAdd && <QuickAddForm ticker={s.ticker} name={s.name} currentPrice={s.price} onClose={() => setShowAdd(false)} />}

          {/* ── Score global ── */}
          <div style={section()}>
            <SectionTitle>Score global</SectionTitle>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, position: "relative", height: 16, borderRadius: 8, background: "#2a2a3d", overflow: "hidden" }}>
                {globalScore != null && <div style={{ position: "absolute", inset: "0 auto 0 0", width: `${globalScore * 10}%`, background: scoreColor(globalScore), borderRadius: 8 }} />}
                {[0, 5, 10].map((t) => <div key={t} style={{ position: "absolute", top: 0, bottom: 0, left: `${t * 10}%`, width: 1, background: "rgba(255,255,255,0.15)" }} />)}
              </div>
              <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 20, color: scoreColor(globalScore), width: 40, textAlign: "right" }}>{globalScore ?? "—"}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: scoreColor(globalScore), width: 110, flexShrink: 0 }}>{globalLabel}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
              {card("💰", "Valorisation", valScore, medians ? `P/E méd. ${medians.pe_median?.toFixed(1) ?? "—"}` : "Chargement…")}
              {card("📊", "Qualité",      qualScore, s.roe != null ? `ROE ${fmtN(s.roe)}%` : null)}
              {card("📈", "Momentum",     momScore,  rsi != null ? `RSI ${fmtN(rsi, 0)}` : null)}
              {card("🏆", "Piotroski",    pioScore,  pioLoading ? "Chargement…" : `${pioRaw}/9 critères`)}
            </div>
          </div>

          {/* ── Cours ── */}
          <div style={section()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <SectionTitle>Cours{chartPnl != null && <span style={{ fontFamily: "monospace", fontSize: 13, marginLeft: 8, color: chartColor }}>{fmtPct(chartPnl)}</span>}</SectionTitle>
              <div style={{ display: "flex", gap: 4 }}>
                {PERIODS.map((p) => (
                  <button key={p.label} onClick={() => setPeriod(p)} style={{ padding: "2px 8px", borderRadius: 4, fontSize: 11, fontFamily: "monospace", border: "none", cursor: "pointer", background: period.label === p.label ? "#4f7fff" : "transparent", color: period.label === p.label ? "#fff" : "#8888aa" }}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            {histLoading ? <Skel h={140} /> :
             history.length === 0 ? <div style={{ height: 140, display: "flex", alignItems: "center", justifyContent: "center", color: "#8888aa", fontSize: 13 }}>Indisponible</div> : (
              <ResponsiveContainer width="100%" height={140}>
                <LineChart data={history} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" />
                  <XAxis dataKey="date" hide />
                  <YAxis domain={["auto", "auto"]} tick={{ fill: "#8888aa", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtP} />
                  <Tooltip content={<ChartTooltip />} />
                  <Line type="monotone" dataKey="close" stroke={chartColor} dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* ── Momentum technique ── */}
          <div style={section()}>
            <SectionTitle>Momentum technique</SectionTitle>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
              <RSISemiCircle value={rsi} />
              <div style={{ display: "flex", flexDirection: "column", gap: 12, justifyContent: "center" }}>
                <Range52Week low={s.low_52w} high={s.high_52w} current={s.price} />
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 24px" }}>
                  {[
                    ["Tendance", signals.trend === "bullish" ? "🟢 Haussière" : signals.trend === "bearish" ? "🔴 Baissière" : "⚫ Neutre"],
                    ["MACD",    macdLabel],
                    ["Golden Cross", signals.golden_cross ? "🟢 Oui" : "⚫ Non"],
                  ].map(([lbl, txt]) => (
                    <div key={lbl} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 11, color: "#8888aa" }}>{lbl}</span>
                      <span style={{ fontSize: 12, fontWeight: 500 }}>{txt}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {momSummary && <p style={{ fontSize: 12, fontStyle: "italic", color: momSummary.color, margin: 0 }}>{momSummary.text}</p>}
          </div>

          {/* ── Recommandations analystes ── */}
          <div style={section()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <SectionTitle>Recommandations analystes</SectionTitle>
              {analyst?.n_analysts != null && <span style={{ fontSize: 12, color: "#8888aa" }}>{analyst.n_analysts} analystes</span>}
            </div>
            <AnalystBloc data={analyst} loading={analLoading} currentPrice={s.price} />
          </div>

          {/* ── Marges ── */}
          <div style={section()}>
            <SectionTitle>Marges</SectionTitle>
            {s.gross_margin != null || s.operating_margin != null || s.net_margin != null ? (
              <>
                <MarginBar label="Marge brute"          value={s.gross_margin}     thresholds={[20, 40]} />
                <MarginBar label="Marge opérationnelle" value={s.operating_margin} thresholds={[5,  15]} />
                <MarginBar label="Marge nette"          value={s.net_margin}       thresholds={[3,  10]} />
              </>
            ) : (
              <p style={{ fontSize: 13, color: "#8888aa", fontStyle: "italic", margin: 0 }}>Données non disponibles</p>
            )}
          </div>

          {/* ── Tendance financière ── */}
          <div style={section()}>
            <SectionTitle>Tendance financière (3 ans)</SectionTitle>
            {pioLoading ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>{[0,1,2,3].map((i) => <Skel key={i} h={80} />)}</div>
            ) : !trends ? (
              <p style={{ fontSize: 13, color: "#8888aa", fontStyle: "italic", margin: 0 }}>Données indisponibles</p>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
                {[
                  { label: "Revenus",        data: trends.revenues,       fmt: fmtBig },
                  { label: "Résultat net",   data: trends.net_incomes,    fmt: fmtBig },
                  { label: "Free Cash Flow", data: trends.fcfs,           fmt: fmtBig },
                  { label: "Marge brute %",  data: trends.gross_margins,  fmt: (v) => v != null ? `${v.toFixed(1)}%` : "—" },
                ].map(({ label, data, fmt }) => {
                  const valid = (data || []).filter((v) => v != null);
                  const last  = valid[0], first = valid[valid.length - 1];
                  const up    = last != null && first != null && last >= first;
                  const color = valid.length < 2 ? "#8888aa" : up ? "#22c55e" : "#ef4444";
                  return (
                    <div key={label} style={{ borderRadius: 8, border: "1px solid #2a2a3d", padding: 10, background: "#0d0d15", display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ fontSize: 11, color: "#8888aa" }}>{label}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontFamily: "monospace", fontWeight: 600, fontSize: 13 }}>{fmt(last)}</span>
                        {valid.length >= 2 && <span style={{ color }}>{up ? "↗" : "↘"}</span>}
                      </div>
                      <MiniSpark data={(data || []).slice().reverse()} color={color} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Piotroski ── */}
          <div style={section()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <SectionTitle>Score Piotroski</SectionTitle>
              {!pioLoading && <span style={{ fontFamily: "monospace", fontWeight: 700, color: scoreColor(pioScore) }}>{pioRaw}/9</span>}
            </div>
            {pioLoading ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{[0,1,2,3,4,5,6,7,8].map((i) => <Skel key={i} h={16} />)}</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {[
                  [criteria.c1, "ROA positif"],
                  [criteria.c2, "Free Cash Flow positif"],
                  [criteria.c3, "FCF > Résultat net"],
                  [criteria.c4, "ROA en hausse vs N-1"],
                  [criteria.c5, "Levier financier en baisse"],
                  [criteria.c6, "Ratio courant en hausse"],
                  [criteria.c7, "Pas de dilution actions"],
                  [criteria.c8, "Marge brute en hausse"],
                  [criteria.c9, "Rotation des actifs en hausse"],
                ].map(([val, lbl], i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                    <span style={{ color: val === true ? "#22c55e" : val === false ? "#ef4444" : "#555577", fontSize: 16, width: 16, flexShrink: 0 }}>
                      {val === true ? "✓" : val === false ? "✗" : "·"}
                    </span>
                    <span style={{ color: val === true ? "#e8e8f0" : val === false ? "#8888aa" : "#555577" }}>{lbl}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Détails ── */}
          <div style={section()}>
            <SectionTitle>Détails</SectionTitle>
            {allMetrics.map(([label, value], i) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13, borderTop: i > 0 ? "1px solid #1e1e2e" : undefined }}>
                <span style={{ color: "#8888aa" }}>{label}</span>
                <span style={{ fontFamily: "monospace", color: "#e8e8f0" }}>{value}</span>
              </div>
            ))}
            {fund?.description && (
              <DescriptionBlock text={fund.description} />
            )}
          </div>

        </div>
      </div>
      <style>{`
        @keyframes slideInRight { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
      `}</style>
    </>,
    document.body
  );
}

function DescriptionBlock({ text }) {
  const [exp, setExp] = useState(false);
  return (
    <div style={{ paddingTop: 12, borderTop: "1px solid #1e1e2e" }}>
      <p style={{ fontSize: 12, color: "#8888aa", lineHeight: 1.6, display: "-webkit-box", WebkitLineClamp: exp ? "none" : 3, WebkitBoxOrient: "vertical", overflow: "hidden", margin: 0 }}>
        {text}
      </p>
      <button onClick={() => setExp((v) => !v)} style={{ fontSize: 12, color: "#4f7fff", marginTop: 4, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
        {exp ? "Voir moins" : "Voir plus"}
      </button>
    </div>
  );
}
