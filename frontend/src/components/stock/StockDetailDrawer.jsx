import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { X, Plus, Check, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { getHistory, getFundamentals, getTechnical, createTransaction } from "../../api/client.js";

/* ── Formatters ──────────────────────────────────────────────────────────── */
const fmtP  = (v) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtBig = (v) => {
  if (v == null) return "—";
  if (Math.abs(v) >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (Math.abs(v) >= 1e9)  return `${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6)  return `${(v / 1e6).toFixed(0)}M`;
  return String(v);
};
const fmtN  = (v, d = 2) => v == null ? "—" : Number(v).toFixed(d);

const PERIODS = [
  { label: "1S", period: "5d",  interval: "1d" },
  { label: "1M", period: "1mo", interval: "1d" },
  { label: "3M", period: "3mo", interval: "1d" },
  { label: "6M", period: "6mo", interval: "1d" },
  { label: "1A", period: "1y",  interval: "1d" },
  { label: "5A", period: "5y",  interval: "1wk" },
];

/* ── Sub-components ──────────────────────────────────────────────────────── */
function MA200Badge({ above }) {
  if (above == null) return <span className="text-muted text-xs">—</span>;
  return (
    <span className="text-xs px-2 py-0.5 rounded-full font-mono"
      style={{ background: above ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)", color: above ? "#22c55e" : "#ef4444" }}>
      {above ? "↑ MA200" : "↓ MA200"}
    </span>
  );
}

function RSIGauge({ value }) {
  if (value == null) return <span className="text-muted text-sm">—</span>;
  const v   = Number(value);
  const pct = Math.min(Math.max(v, 0), 100);
  const color = v > 70 ? "#ef4444" : v < 30 ? "#22c55e" : "#4f7fff";
  const label = v > 70 ? "Suracheté" : v < 30 ? "Survendu" : "Neutre";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between text-xs">
        <span className="text-muted">0</span>
        <span className="font-mono font-semibold" style={{ color }}>{v.toFixed(1)} — {label}</span>
        <span className="text-muted">100</span>
      </div>
      <div className="h-2 rounded-full relative" style={{ background: "#2a2a3d" }}>
        <div className="absolute inset-y-0 rounded-full" style={{ left: 0, width: "30%", background: "rgba(34,197,94,0.15)" }} />
        <div className="absolute inset-y-0 rounded-full" style={{ left: "70%", right: 0, background: "rgba(239,68,68,0.15)" }} />
        <div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white"
          style={{ left: `calc(${pct}% - 6px)`, background: color, transition: "left 0.4s ease" }} />
      </div>
    </div>
  );
}

function QuickAddForm({ ticker, name, currentPrice, onClose }) {
  const [qty, setQty]     = useState("");
  const [price, setPrice] = useState(currentPrice ? String(Number(currentPrice).toFixed(2)) : "");
  const [loading, setLoading] = useState(false);
  const [done, setDone]   = useState(false);
  const [err, setErr]     = useState("");

  const submit = async () => {
    if (!qty || !price) { setErr("Quantité et prix requis"); return; }
    setLoading(true); setErr("");
    try {
      await createTransaction({ ticker, name: name || ticker, type: "buy", quantity: Number(qty), price: Number(price), fees: 0, date: new Date().toISOString().slice(0, 10), asset_type: "stock", currency: "EUR" });
      setDone(true);
      setTimeout(onClose, 1500);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Erreur");
    } finally { setLoading(false); }
  };

  if (done) return (
    <div className="flex items-center gap-2 text-sm py-2" style={{ color: "#22c55e" }}>
      <Check size={16} /> Position ajoutée !
    </div>
  );
  return (
    <div className="flex flex-col gap-3 p-4 rounded-xl border border-subtle" style={{ background: "#1a1a26" }}>
      <div className="text-sm font-semibold">Ajouter au portefeuille</div>
      {err && <div className="text-xs" style={{ color: "#ef4444" }}>{err}</div>}
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="text-xs text-muted block mb-1">Quantité</label>
          <input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-subtle text-sm font-mono"
            style={{ background: "#12121a", color: "#e8e8f0" }} placeholder="10" />
        </div>
        <div className="flex-1">
          <label className="text-xs text-muted block mb-1">Prix d'achat</label>
          <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-subtle text-sm font-mono"
            style={{ background: "#12121a", color: "#e8e8f0" }} />
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={submit} disabled={loading} className="flex-1 py-2 rounded-lg text-sm font-semibold"
          style={{ background: "#4f7fff", color: "#fff" }}>
          {loading ? "Ajout…" : "Confirmer"}
        </button>
        <button onClick={onClose} className="px-3 py-2 rounded-lg border border-subtle text-sm text-muted">
          Annuler
        </button>
      </div>
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div className="text-xs text-muted mb-0.5">{label}</div>
      <div className="font-mono font-semibold">{fmtP(payload[0]?.value)}</div>
    </div>
  );
}

/* ── Résolution du ticker yfinance ───────────────────────────────────────── */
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
  // 1. yf_ticker explicite fourni par le backend (screener)
  if (stock.yf_ticker) return stock.yf_ticker;
  // 2. Dériver depuis le pays si disponible (ex: résultats en cache sans yf_ticker)
  if (stock.country && stock.country in COUNTRY_YF_SUFFIX) {
    return stock.ticker + COUNTRY_YF_SUFFIX[stock.country];
  }
  // 3. Ticker tel quel (positions portfolio, watchlist avec ticker complet)
  return stock.ticker;
}

/* ── Main Drawer ─────────────────────────────────────────────────────────── */
export default function StockDetailDrawer({ stock, onClose, extraActions }) {
  const [period, setPeriod]     = useState(PERIODS[4]);
  const [history, setHistory]   = useState([]);
  const [histLoading, setHL]    = useState(false);
  const [fund, setFund]         = useState(null);
  const [tech, setTech]         = useState(null);
  const [showAddForm, setAddForm] = useState(false);

  const apiTicker = resolveApiTicker(stock);

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  useEffect(() => {
    if (!stock) return;
    setHL(true);
    getHistory(apiTicker, period.period, period.interval)
      .then((d) => setHistory(
        (d.data || []).map((r) => ({ date: String(r.Date || "").slice(0, 10), close: r.Close != null ? Number(r.Close) : null }))
          .filter((r) => r.close != null)
      ))
      .catch(() => setHistory([]))
      .finally(() => setHL(false));
  }, [apiTicker, period]);

  useEffect(() => {
    if (!stock) return;
    setFund(null); setTech(null);
    getFundamentals(apiTicker).then(setFund).catch(() => {});
    getTechnical(apiTicker, "1y").then(setTech).catch(() => {});
  }, [apiTicker]);

  if (!stock) return null;

  const signals    = tech?.signals || {};
  const lastClose  = history.at(-1)?.close;
  const firstClose = history[0]?.close;
  const chartPnl   = firstClose && lastClose ? ((lastClose - firstClose) / firstClose) * 100 : null;
  const chartColor = chartPnl == null || chartPnl >= 0 ? "#22c55e" : "#ef4444";
  const rsi        = tech?.data?.at(-1)?.RSI_14;
  const macdLabel  = signals.macd_signal === "buy" ? { text: "Haussier", color: "#22c55e" }
                   : signals.macd_signal === "sell" ? { text: "Baissier", color: "#ef4444" }
                   : { text: "Neutre", color: "#8888aa" };

  const fundRows = [
    ["Secteur",        fund?.sector],
    ["Industrie",      fund?.industry],
    ["Pays",           fund?.country],
    ["Devise",         fund?.currency],
    ["Beta",           fund?.beta != null ? fmtN(fund.beta) : null],
    ["P/E",            fund?.pe_ratio != null ? fmtN(fund.pe_ratio) : null],
    ["P/B",            fund?.pb_ratio != null ? fmtN(fund.pb_ratio) : null],
    ["ROE",            fund?.roe != null ? fmtPct(fund.roe * 100) : null],
    ["ROA",            fund?.roa != null ? fmtPct(fund.roa * 100) : null],
    ["Marge brute",    fund?.gross_margin != null ? fmtPct(fund.gross_margin * 100) : null],
    ["Marge opér.",    fund?.operating_margin != null ? fmtPct(fund.operating_margin * 100) : null],
    ["Revenus",        fund?.revenue != null ? fmtBig(fund.revenue) : null],
    ["Résultat net",   fund?.net_income != null ? fmtBig(fund.net_income) : null],
    ["Free Cash Flow", fund?.free_cash_flow != null ? fmtBig(fund.free_cash_flow) : null],
    ["Dette totale",   fund?.total_debt != null ? fmtBig(fund.total_debt) : null],
  ].filter(([, v]) => v != null);

  const DRAWER_WIDTH = "45vw";

  return createPortal(
    <>
      <div style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(0,0,0,0.45)" }} onClick={onClose} />
      <div style={{
          position: "fixed", top: 0, right: 0, height: "100vh", zIndex: 9999,
          width: DRAWER_WIDTH, display: "flex", flexDirection: "column", overflow: "hidden",
          background: "#0d0d15", borderLeft: "1px solid #2a2a3d",
          boxShadow: "-8px 0 40px rgba(0,0,0,0.5)", animation: "slideInRight 0.22s ease",
        }}>

        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-subtle flex-shrink-0">
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xl font-bold text-accent">{stock.display_ticker || stock.ticker}</span>
              {stock.change_pct != null && (
                <span className="text-sm font-mono" style={{ color: stock.change_pct >= 0 ? "#22c55e" : "#ef4444" }}>
                  {fmtPct(stock.change_pct)}
                </span>
              )}
            </div>
            <div className="text-sm text-muted mt-0.5 truncate max-w-[360px]">{stock.name || "—"}</div>
            <div className="font-mono text-2xl font-semibold mt-1" style={{ color: "#e8e8f0" }}>
              {fmtP(stock.price)}
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-muted hover:text-dark-text hover:bg-white/5 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">

          {/* Actions */}
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setAddForm((v) => !v)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium"
              style={{ background: "#4f7fff22", color: "#4f7fff", border: "1px solid #4f7fff55" }}>
              <Plus size={15} /> Portefeuille
            </button>
            {extraActions}
          </div>

          {showAddForm && (
            <QuickAddForm ticker={stock.ticker} name={stock.name}
              currentPrice={stock.price} onClose={() => setAddForm(false)} />
          )}

          {/* Chart */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold" style={{ fontFamily: "DM Sans" }}>
                Cours
                {chartPnl != null && (
                  <span className="ml-2 font-mono text-sm" style={{ color: chartColor }}>{fmtPct(chartPnl)}</span>
                )}
              </span>
              <div className="flex gap-1">
                {PERIODS.map((p) => (
                  <button key={p.label} onClick={() => setPeriod(p)}
                    className="px-2 py-0.5 rounded text-xs font-mono transition-all"
                    style={{ background: period.label === p.label ? "#4f7fff" : "transparent",
                      color: period.label === p.label ? "#fff" : "#8888aa" }}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            {histLoading ? <div className="skeleton h-40 rounded-xl" /> :
             history.length === 0 ? <div className="flex items-center justify-center h-40 text-muted text-sm">Indisponible</div> : (
              <ResponsiveContainer width="100%" height={160}>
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

          {/* Technicals */}
          <div>
            <div className="text-sm font-semibold mb-3" style={{ fontFamily: "DM Sans" }}>Indicateurs techniques</div>
            <div className="flex flex-col gap-4 p-4 rounded-xl border border-subtle" style={{ background: "#12121a" }}>
              <div>
                <div className="text-xs text-muted uppercase tracking-wider mb-2">RSI 14</div>
                <RSIGauge value={rsi} />
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1 border-t border-subtle">
                {[
                  ["Tendance", signals.trend === "bullish" ? "Haussière" : signals.trend === "bearish" ? "Baissière" : "Neutre",
                    signals.trend === "bullish" ? "#22c55e" : signals.trend === "bearish" ? "#ef4444" : "#8888aa"],
                  ["MACD", macdLabel.text, macdLabel.color],
                  ["Golden Cross", signals.golden_cross == null ? "—" : signals.golden_cross ? "Oui" : "Non",
                    signals.golden_cross ? "#22c55e" : "#8888aa"],
                  ["RSI signal", signals.rsi_signal === "overbought" ? "Suracheté" : signals.rsi_signal === "oversold" ? "Survendu" : "Neutre",
                    signals.rsi_signal === "overbought" ? "#ef4444" : signals.rsi_signal === "oversold" ? "#22c55e" : "#8888aa"],
                ].map(([label, text, color]) => (
                  <div key={label} className="flex flex-col gap-1">
                    <span className="text-xs text-muted uppercase tracking-wider">{label}</span>
                    <span className="text-sm font-medium" style={{ color }}>{text}</span>
                  </div>
                ))}
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted uppercase tracking-wider">MA200</span>
                  <MA200Badge above={stock.above_ma200} />
                </div>
              </div>
            </div>
          </div>

          {/* Fundamentals */}
          <div>
            <div className="text-sm font-semibold mb-3" style={{ fontFamily: "DM Sans" }}>Fondamentaux</div>
            {!fund ? (
              <div className="flex flex-col gap-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-4 rounded" />)}</div>
            ) : (
              <div className="rounded-xl border border-subtle overflow-hidden" style={{ background: "#12121a" }}>
                {fundRows.map(([label, value], i) => (
                  <div key={label} className="flex justify-between px-4 py-2.5 text-sm"
                    style={{ borderTop: i > 0 ? "1px solid #2a2a3d" : undefined }}>
                    <span className="text-muted">{label}</span>
                    <span className="font-mono" style={{ color: "#e8e8f0" }}>{value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {fund?.description && (
            <div>
              <div className="text-sm font-semibold mb-2" style={{ fontFamily: "DM Sans" }}>Description</div>
              <p className="text-xs text-muted leading-relaxed line-clamp-5">{fund.description}</p>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes slideInRight {
          from { transform: translateX(100%); opacity: 0; }
          to   { transform: translateX(0);    opacity: 1; }
        }
      `}</style>
    </>,
    document.body
  );
}
