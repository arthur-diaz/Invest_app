import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from "recharts";
import { X, Star, Check, AlertCircle, TrendingUp, TrendingDown } from "lucide-react";
import {
  getTAAnalysis, getHistory, getEtfTicker,
  getWatchlistGroups, addItemToGroup, createWatchlistGroup,
} from "../../api/client.js";
import ReturnMatrix from "./ReturnMatrix.jsx";

const PERIODS = [
  { label: "1S",  period: "5d",  interval: "1d" },
  { label: "1M",  period: "1mo", interval: "1d" },
  { label: "3M",  period: "3mo", interval: "1d" },
  { label: "6M",  period: "6mo", interval: "1d" },
  { label: "1A",  period: "1y",  interval: "1d" },
  { label: "5A",  period: "5y",  interval: "1wk" },
  { label: "Max", period: "max", interval: "1wk" },
];

/* ── Formatters ──────────────────────────────────────────────────────────── */
const fmtP   = (v) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtBig = (v) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9)  return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6)  return `${(v / 1e6).toFixed(0)}M`;
  return Number(v).toFixed(0);
};
const fmtN   = (v, d = 2) => v == null ? "—" : Number(v).toFixed(d);
const fmtPct = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;

/* ── Shared visual tokens (same as StockDrawer) ─────────────────────────── */
const C = {
  pos: "#22c55e", neg: "#ef4444", warn: "#f97316", neutral: "#8888aa", accent: "#4f7fff",
  card: "#12121a", cardSub: "#0d0d15", border: "#2a2a3d", borderSub: "#1e1e2e",
  text: "#e8e8f0", textMuted: "#8888aa",
};
const upColor = (v) => v == null ? C.textMuted : v >= 0 ? C.pos : C.neg;
const bool = (v) => v === true ? "Oui" : v === false ? "Non" : "—";

function Section({ title, action, children, sub }) {
  return (
    <div style={{ borderRadius: 12, border: `1px solid ${C.border}`, background: C.card, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      {(title || action) && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {title && <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>{title}</div>}
            {sub && <div style={{ fontSize: 11, color: C.textMuted }}>{sub}</div>}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

function Row({ label, value, valueColor }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "5px 0", fontSize: 13, borderTop: `1px solid ${C.borderSub}` }}>
      <span style={{ color: C.textMuted }}>{label}</span>
      <span style={{ fontFamily: "monospace", color: valueColor || C.text }}>{value ?? "—"}</span>
    </div>
  );
}

function KpiTile({ label, value, sublabel, color }) {
  return (
    <div style={{ padding: "10px 12px", borderRadius: 10, background: C.cardSub, border: `1px solid ${C.border}`, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ fontSize: 10, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
      <div style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 15, color: color || C.text }}>{value ?? "—"}</div>
      {sublabel && <div style={{ fontSize: 10, color: C.textMuted }}>{sublabel}</div>}
    </div>
  );
}

function Badge({ children, color, title }) {
  return (
    <span title={title} style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      fontSize: 11, padding: "3px 10px", borderRadius: 999,
      fontFamily: "monospace", fontWeight: 600, lineHeight: 1.5,
      background: `${color}1a`, color, border: `1px solid ${color}44`,
    }}>{children}</span>
  );
}

function Skel({ h = 20 }) {
  return <div style={{ height: h, borderRadius: 6, background: "#1e293b", animation: "pulse 1.5s ease-in-out infinite" }} />;
}

/* ── Watchlist popover ──────────────────────────────────────────────────── */
function WatchlistButton({ ticker, name }) {
  const [open, setOpen]       = useState(false);
  const [groups, setGroups]   = useState([]);
  const [newName, setNewName] = useState("");
  const [added, setAdded]     = useState({});
  const [creating, setCreating] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  useEffect(() => {
    if (open) getWatchlistGroups().then(setGroups).catch(() => setGroups([]));
  }, [open]);

  const handleAdd = async (groupId) => {
    try {
      await addItemToGroup(groupId, { ticker, name: name || ticker });
      setAdded((s) => ({ ...s, [groupId]: "ok" }));
    } catch (e) {
      setAdded((s) => ({ ...s, [groupId]: e?.response?.status === 409 ? "exists" : "err" }));
    }
  };
  const handleCreate = async () => {
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      const g = await createWatchlistGroup(newName.trim());
      await addItemToGroup(g.id, { ticker, name: name || ticker });
      setGroups((prev) => [...prev, { ...g, count: 1 }]);
      setAdded((s) => ({ ...s, [g.id]: "ok" }));
      setNewName("");
    } catch (e) { console.error(e); }
    finally { setCreating(false); }
  };

  return (
    <div style={{ position: "relative" }} ref={ref}>
      <button onClick={() => setOpen((v) => !v)} title="Ajouter à une watchlist"
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 8, borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.textMuted, cursor: "pointer" }}>
        <Star size={14} />
      </button>
      {open && (
        <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", right: 0, top: 36, zIndex: 50, width: 240, background: "#1a1a26", border: `1px solid ${C.border}`, borderRadius: 12, boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
          <div style={{ padding: "8px 12px", fontSize: 11, color: C.textMuted, borderBottom: `1px solid ${C.border}` }}>
            Ajouter à une watchlist
          </div>
          <div style={{ padding: 4, maxHeight: 200, overflowY: "auto" }}>
            {groups.length === 0
              ? <div style={{ padding: "12px", fontSize: 12, color: C.textMuted, textAlign: "center" }}>Aucune watchlist existante</div>
              : groups.map((g) => {
                  const st = added[g.id];
                  return (
                    <button key={g.id} onClick={() => handleAdd(g.id)} disabled={st === "ok" || st === "exists"}
                      style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", fontSize: 13, color: C.text, background: "transparent", border: "none", cursor: "pointer", opacity: st === "exists" ? 0.6 : 1 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Star size={11} color={C.accent} /> <span>{g.name}</span>
                      </span>
                      {st === "ok"     && <Check size={12} color={C.pos} />}
                      {st === "exists" && <span style={{ fontSize: 10, color: C.warn }}>Déjà présent</span>}
                      {st === "err"    && <AlertCircle size={12} color={C.neg} />}
                    </button>
                  );
                })}
          </div>
          <div style={{ padding: "8px", borderTop: `1px solid ${C.border}`, display: "flex", gap: 6 }}>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleCreate()}
              placeholder="Nouvelle watchlist…"
              style={{ flex: 1, padding: "5px 8px", fontSize: 12, background: "#12121a", color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, outline: "none" }} />
            <button onClick={handleCreate} disabled={!newName.trim() || creating}
              style={{ padding: "5px 10px", borderRadius: 8, background: C.accent, color: "#fff", fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer", opacity: !newName.trim() ? 0.4 : 1 }}>+</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── TA recommendation badge ─────────────────────────────────────────────── */
function TaBadge({ rec }) {
  if (!rec) return null;
  const color = rec.includes("STRONG_BUY") ? C.pos : rec.includes("BUY") ? "#86efac"
    : rec.includes("STRONG_SELL") ? C.neg : rec.includes("SELL") ? "#fca5a5" : C.textMuted;
  const label = rec === "STRONG_BUY" ? "Fort achat" : rec === "BUY" ? "Achat"
    : rec === "STRONG_SELL" ? "Forte vente" : rec === "SELL" ? "Vente" : rec === "NEUTRAL" ? "Neutre" : rec;
  return <Badge color={color}>{label}</Badge>;
}

function Recommend({ v }) {
  if (v == null) return <span style={{ color: C.textMuted }}>—</span>;
  const n = Number(v);
  const [label, color] = n >= 0.5 ? ["Fort achat", C.pos]
    : n >= 0.1 ? ["Achat", "#86efac"]
    : n > -0.1 ? ["Neutre", C.textMuted]
    : n > -0.5 ? ["Vente", "#fca5a5"]
    : ["Fort vente", C.neg];
  return <span style={{ fontWeight: 600, color }}>{label}</span>;
}

/* ── Concentration bar (top-10/25/50 weights) ─────────────────────────────── */
function ConcentrationBars({ top10, top25, top50 }) {
  if (top10 == null && top25 == null && top50 == null)
    return <p style={{ fontSize: 13, color: C.textMuted, fontStyle: "italic", margin: 0 }}>Composition détaillée non disponible</p>;
  const items = [
    { label: "Top 10", v: top10, color: C.accent },
    { label: "Top 25", v: top25, color: "#8b9eff" },
    { label: "Top 50", v: top50, color: "#bcc7ff" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {items.map(({ label, v, color }) => v != null && (
        <div key={label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 12, color: C.textMuted, width: 60, flexShrink: 0 }}>{label}</span>
          <div style={{ flex: 1, position: "relative", height: 10, borderRadius: 5, background: C.border }}>
            <div style={{ position: "absolute", inset: "0 auto 0 0", width: `${Math.min(Math.max(v, 0), 100)}%`, borderRadius: 5, background: color }} />
          </div>
          <span style={{ fontFamily: "monospace", fontSize: 12, color: C.text, width: 56, textAlign: "right" }}>{fmtN(v, 1)}%</span>
        </div>
      ))}
      <div style={{ fontSize: 11, color: C.textMuted, fontStyle: "italic", marginTop: 4 }}>
        Plus la part des premiers titres est élevée, plus l'ETF est concentré.
      </div>
    </div>
  );
}

/* ── Main drawer ─────────────────────────────────────────────────────────── */
export default function EtfDetailDrawer({ etf, onClose, extraActions }) {
  const [period,         setPeriod]      = useState(PERIODS[4]);
  const [history,        setHistory]     = useState([]);
  const [histLoad,       setHL]          = useState(false);
  const [taData,         setTaData]      = useState(null);
  const [taLoading,      setTaL]         = useState(true);
  const [resolvedTicker, setResolved]    = useState(undefined);
  const [tickerLoading,  setTickerLoad]  = useState(true);

  const baseTicker = (etf?.display_ticker || etf?.ticker || "").replace(/-ETF[A-Z0-9]*$/i, "");

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  useEffect(() => {
    if (!baseTicker) return;
    setResolved(undefined); setTickerLoad(true);
    getEtfTicker(baseTicker)
      .then((d) => setResolved(d.yf_ticker || null))
      .catch(() => setResolved(null))
      .finally(() => setTickerLoad(false));
  }, [baseTicker]);

  useEffect(() => {
    if (!resolvedTicker) return;
    setHL(true);
    getHistory(resolvedTicker, period.period, period.interval)
      .then((d) => setHistory((d.data || [])
        .map((r) => ({ date: String(r.Date || "").slice(0, 10), close: r.Close != null ? Number(r.Close) : null }))
        .filter((r) => r.close != null)))
      .catch(() => setHistory([]))
      .finally(() => setHL(false));
  }, [resolvedTicker, period]);

  useEffect(() => {
    if (!etf) return;
    setTaData(null); setTaL(true);
    getTAAnalysis(etf.display_ticker || etf.ticker, etf.exchange || "", etf.country || "")
      .then(setTaData).catch(() => {}).finally(() => setTaL(false));
  }, [etf?.ticker]);

  if (!etf) return null;

  const s = etf;
  const lastClose  = history.at(-1)?.close;
  const firstClose = history[0]?.close;
  const chartPnl   = firstClose && lastClose ? ((lastClose - firstClose) / firstClose) * 100 : null;
  const chartColor = chartPnl == null || chartPnl >= 0 ? C.pos : C.neg;
  const upside = s.price_target != null && s.price != null && s.price > 0
    ? (s.price_target - s.price) / s.price * 100 : null;

  const taSummary = taData?.summary || {};
  const taMa      = taData?.moving_averages || {};
  const taOsc     = taData?.oscillators || {};
  const taRec     = taSummary.RECOMMENDATION || null;
  const taColor   = (rec) => rec?.includes("STRONG_BUY") ? C.pos : rec?.includes("BUY") ? "#86efac"
    : rec?.includes("STRONG_SELL") ? C.neg : rec?.includes("SELL") ? "#fca5a5" : C.textMuted;

  return createPortal(
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(0,0,0,0.55)" }} />
      <div style={{
          position: "fixed", top: 0, right: 0, height: "100vh", zIndex: 9999,
          width: "76vw", display: "flex", flexDirection: "column", overflow: "hidden",
          background: "#0d0d15", borderLeft: `1px solid ${C.border}`,
          boxShadow: "-8px 0 48px rgba(0,0,0,0.6)", animation: "slideInRight 0.22s ease",
        }}>

        {/* ── Header ── */}
        <div style={{ padding: "20px 28px 16px", borderBottom: `1px solid ${C.border}`, flexShrink: 0, background: "linear-gradient(180deg, #14141e 0%, #0d0d15 100%)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
            {/* Left: identity + price */}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontFamily: "monospace", fontSize: 24, fontWeight: 800, color: C.accent, letterSpacing: "0.02em" }}>{s.display_ticker || s.ticker}</span>
                {s.asset_class && <span style={{ fontSize: 11, color: C.textMuted, border: `1px solid ${C.border}`, borderRadius: 6, padding: "2px 8px" }}>{s.asset_class}</span>}
                {s.country && <span style={{ fontSize: 11, color: C.textMuted }}>· {s.country}</span>}
              </div>
              <div style={{ fontSize: 14, color: C.text, marginTop: 4, maxWidth: 560, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {s.name || "—"}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 10, flexWrap: "wrap" }}>
                <span style={{ fontFamily: "monospace", fontSize: 32, fontWeight: 800, color: C.text, lineHeight: 1 }}>{fmtP(s.price)}</span>
                {s.change_pct != null && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "monospace", fontSize: 16, fontWeight: 600, color: s.change_pct >= 0 ? C.pos : C.neg }}>
                    {s.change_pct >= 0 ? <TrendingUp size={16}/> : <TrendingDown size={16}/>}
                    {fmtPct(s.change_pct)}
                  </span>
                )}
              </div>
              {/* Badges */}
              <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
                {s.pea_eligible === true && <Badge color={C.pos}>PEA éligible</Badge>}
                {s.above_ma200 === true  && <Badge color={C.pos}>↑ Au-dessus MA200</Badge>}
                {s.above_ma200 === false && <Badge color={C.neg}>↓ Sous MA200</Badge>}
                <TaBadge rec={taRec} />
                {s.actively_managed === true && <Badge color={C.warn}>Gestion active</Badge>}
                {s.actively_managed === false && <Badge color={C.accent}>Gestion passive</Badge>}
                {s.currency_hedged_flag === true && <Badge color={C.accent}>Couvert FX</Badge>}
                {s.leverage_ratio != null && s.leverage_ratio !== 1 && <Badge color={C.warn}>Levier ×{s.leverage_ratio}</Badge>}
                {upside != null && (
                  <Badge color={upside >= 0 ? C.pos : C.neg}>
                    Upside {upside >= 0 ? "+" : ""}{upside.toFixed(1)}%
                  </Badge>
                )}
              </div>
            </div>

            {/* Right: actions */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <WatchlistButton ticker={s.ticker} name={s.name} />
              {extraActions}
              <button onClick={onClose} title="Fermer (Esc)"
                style={{ padding: 8, borderRadius: 8, color: C.textMuted, background: "transparent", border: `1px solid ${C.border}`, cursor: "pointer", display: "inline-flex" }}>
                <X size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* ── Body ── */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px 32px", display: "flex", flexDirection: "column", gap: 14 }}>

          {/* KPIs rapides */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 8 }}>
            <KpiTile label="AUM" value={fmtBig(s.aum)} />
            <KpiTile label="Frais (TER)" value={s.expense_ratio != null ? `${fmtN(s.expense_ratio)}%` : "—"}
              color={s.expense_ratio != null ? (s.expense_ratio < 0.2 ? C.pos : s.expense_ratio > 0.5 ? C.warn : C.text) : C.text} />
            <KpiTile label="Div. yield" value={s.dividend_yield != null ? `${fmtN(s.dividend_yield)}%` : "—"} />
            <KpiTile label="NAV" value={fmtP(s.nav)} sublabel={s.nav_premium != null ? `${Number(s.nav_premium).toFixed(2)}% prime` : null} />
            <KpiTile label="Perf. 1A" value={s.nav_tr_1y != null ? fmtPct(s.nav_tr_1y) : "—"}
              color={upColor(s.nav_tr_1y)} />
            <KpiTile label="Nb. titres" value={s.holdings_count != null ? Number(s.holdings_count).toLocaleString("fr-FR") : "—"} />
          </div>

          {/* Cours + matrice (conditionnels si ticker résolu) */}
          {tickerLoading ? (
            <Section title="Cours">
              <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>Résolution du ticker en cours…</div>
              <Skel h={150} />
            </Section>
          ) : resolvedTicker === null ? (
            <Section title="Cours">
              <p style={{ margin: 0, fontSize: 13, color: C.textMuted }}>
                Données historiques non disponibles — le ticker <span style={{ fontFamily: "monospace", color: C.text }}>{baseTicker}</span> n'est pas référencé par notre fournisseur.
              </p>
            </Section>
          ) : (
            <>
              <Section title="Cours" sub={chartPnl != null ? `${fmtPct(chartPnl)} sur la période` : null}
                action={
                  <div style={{ display: "flex", gap: 3 }}>
                    {PERIODS.map((p) => (
                      <button key={p.label} onClick={() => setPeriod(p)}
                        style={{ padding: "3px 10px", borderRadius: 6, fontSize: 11, fontFamily: "monospace", fontWeight: 600, border: "none", cursor: "pointer",
                          background: period.label === p.label ? C.accent : "transparent",
                          color: period.label === p.label ? "#fff" : C.textMuted }}>{p.label}</button>
                    ))}
                  </div>
                }>
                {histLoad ? <Skel h={180} /> :
                  history.length === 0 ? <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center", color: C.textMuted, fontSize: 13 }}>Cours indisponible</div> : (
                    <ResponsiveContainer width="100%" height={180}>
                      <LineChart data={history} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                        <XAxis dataKey="date" hide />
                        <YAxis domain={["auto", "auto"]} tick={{ fill: C.textMuted, fontSize: 10 }} axisLine={false} tickLine={false}
                          tickFormatter={(v) => v == null ? "" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} />
                        <RechartsTooltip content={({ active, payload, label }) => active && payload?.length
                          ? <div style={{ background: "#1a1a26", border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px" }}>
                              <div style={{ fontSize: 11, color: C.textMuted }}>{label}</div>
                              <div style={{ fontFamily: "monospace", fontWeight: 600 }}>{fmtP(payload[0]?.value)}</div>
                            </div>
                          : null} />
                        <Line type="monotone" dataKey="close" stroke={chartColor} dot={false} strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
              </Section>

              <Section><ReturnMatrix ticker={resolvedTicker} /></Section>
            </>
          )}

          {/* Identité */}
          <Section title="Identité">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 24, rowGap: 0 }}>
              <Row label="Asset Class"    value={s.asset_class} />
              <Row label="Focus"          value={s.focus} />
              <Row label="Niche"          value={s.niche} />
              <Row label="Région"         value={s.holdings_region} />
              <Row label="Gestion"        value={s.actively_managed === true ? "Active" : s.actively_managed === false ? "Passive" : "—"} />
              <Row label="Couverture FX"  value={bool(s.currency_hedged_flag)} />
              <Row label="Levier"         value={s.leverage_ratio != null ? `×${fmtN(s.leverage_ratio)}` : "—"} />
              <Row label="Nb. titres"     value={s.holdings_count != null ? Number(s.holdings_count).toLocaleString("fr-FR") : "—"} />
            </div>
          </Section>

          {/* Performance NAV */}
          <Section title="Performance (NAV)" sub="Total Return — rendement net dividendes réinvestis">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
              {[["1M", s.nav_tr_1m], ["3M", s.nav_tr_3m], ["6M", s.nav_tr_6m], ["1A", s.nav_tr_1y], ["3A", s.nav_tr_3y], ["5A", s.nav_tr_5y]].map(([lbl, v]) => (
                <KpiTile key={lbl} label={lbl} value={v != null ? fmtPct(v) : "—"} color={upColor(v)} />
              ))}
            </div>
          </Section>

          {/* Concentration */}
          <Section title="Concentration du portefeuille" sub="Poids cumulé des principaux titres">
            <ConcentrationBars top10={s.weight_top_10} top25={s.weight_top_25} top50={s.weight_top_50} />
          </Section>

          {/* Composition & coûts */}
          <Section title="Composition & coûts">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 24, rowGap: 0 }}>
              <Row label="AUM"           value={fmtBig(s.aum)} />
              <Row label="Frais (TER)"   value={s.expense_ratio != null ? `${fmtN(s.expense_ratio)}%` : null}
                valueColor={s.expense_ratio != null ? (s.expense_ratio < 0.2 ? C.pos : s.expense_ratio > 0.5 ? C.warn : null) : null} />
              <Row label="Dividende"     value={s.dividend_yield != null ? `${fmtN(s.dividend_yield)}%` : null} />
              <Row label="Vol. relative" value={s.rel_volume != null ? fmtN(s.rel_volume) : null} />
              <Row label="NAV"           value={fmtP(s.nav)} />
              <Row label="Prime / décote" value={s.nav_premium != null ? `${Number(s.nav_premium).toFixed(2)}%` : null}
                valueColor={s.nav_premium != null ? (Math.abs(s.nav_premium) > 1 ? C.warn : null) : null} />
            </div>
          </Section>

          {/* Flux & sentiment */}
          <Section title="Flux & sentiment">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              {[["Flux 1M", s.fund_flows_1m], ["Flux 3M", s.fund_flows_3m], ["Flux 1A", s.fund_flows_1y]].map(([lbl, v]) => (
                <KpiTile key={lbl} label={lbl}
                  value={v != null ? `${v >= 0 ? "+" : "−"}${fmtBig(Math.abs(v))}` : "—"}
                  color={upColor(v)} />
              ))}
            </div>
            <div style={{ paddingTop: 10, borderTop: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 12, fontSize: 13 }}>
              <span style={{ color: C.textMuted }}>Signal TV (Recommend.All) :</span>
              <Recommend v={s.recommend_all} />
            </div>

            {taLoading ? (
              <Skel h={80} />
            ) : taData?.error ? (
              <p style={{ fontSize: 12, color: C.textMuted, fontStyle: "italic", margin: 0 }}>Analyse TA indisponible</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "10px 16px", borderRadius: 10, background: C.cardSub, border: `1px solid ${C.border}` }}>
                  <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 16, color: taColor(taRec) }}>
                    {taRec === "STRONG_BUY" ? "Fort achat" : taRec === "BUY" ? "Achat"
                      : taRec === "STRONG_SELL" ? "Forte vente" : taRec === "SELL" ? "Vente"
                      : taRec === "NEUTRAL" ? "Neutre" : taRec || "—"}
                  </span>
                  <div style={{ display: "flex", gap: 16, fontSize: 12, color: C.textMuted, fontFamily: "monospace" }}>
                    <span style={{ color: C.pos }}>● {taSummary.BUY ?? 0} achat</span>
                    <span style={{ color: C.neg }}>● {taSummary.SELL ?? 0} vente</span>
                    <span>● {taSummary.NEUTRAL ?? 0} neutre</span>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {[["Moyennes mobiles", taMa], ["Oscillateurs", taOsc]].map(([lbl, d]) => (
                    <div key={lbl} style={{ padding: "10px 12px", borderRadius: 10, background: C.cardSub, border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 4 }}>{lbl}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 13, color: taColor(d.RECOMMENDATION) }}>{d.RECOMMENDATION || "—"}</span>
                        <span style={{ fontSize: 11, color: C.textMuted, fontFamily: "monospace" }}>
                          <span style={{ color: C.pos }}>{d.BUY ?? 0}</span> / <span style={{ color: C.neg }}>{d.SELL ?? 0}</span> / {d.NEUTRAL ?? 0}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Section>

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
