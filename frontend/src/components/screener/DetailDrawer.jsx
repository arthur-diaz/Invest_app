/**
 * DetailDrawer — fusionné StockDetailDrawer + EtfDetailDrawer.
 * Props :
 *   asset       : objet stock ou ETF
 *   asset_type  : "stock" | "etf"
 *   onClose     : () => void
 *   extraActions: ReactNode optionnel
 */
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from "recharts";
import { X, Plus, Check, Star, AlertCircle, TrendingUp, TrendingDown } from "lucide-react";
import {
  getHistory, createTransaction,
  getPiotroski, getAnalystData, getTAAnalysis,
  getEtfTicker, getWatchlistGroups, addItemToGroup, createWatchlistGroup,
} from "../../api/client.js";
import ReturnMatrix  from "./ReturnMatrix.jsx";
import NewsSection   from "../stock/NewsSection.jsx";

/* ── Périodes ────────────────────────────────────────────────────────────────── */
const PERIODS = [
  { label: "1S",  period: "5d",  interval: "1d" },
  { label: "1M",  period: "1mo", interval: "1d" },
  { label: "3M",  period: "3mo", interval: "1d" },
  { label: "6M",  period: "6mo", interval: "1d" },
  { label: "1A",  period: "1y",  interval: "1d" },
  { label: "5A",  period: "5y",  interval: "1wk" },
  { label: "Max", period: "max", interval: "1wk" },
];

const COUNTRY_YF_SUFFIX = {
  "France": ".PA", "Germany": ".DE", "United Kingdom": ".L",
  "Netherlands": ".AS", "Belgium": ".BR", "Portugal": ".LS",
  "Spain": ".MC", "Italy": ".MI", "Switzerland": ".SW",
  "Japan": ".T", "Canada": ".TO", "Australia": ".AX",
  "Hong Kong": ".HK", "Sweden": ".ST", "Norway": ".OL",
  "Denmark": ".CO", "Finland": ".HE", "Austria": ".VI",
  "Singapore": ".SI", "United States": "", "South Korea": ".KS",
};

function resolveApiTicker(asset) {
  if (!asset) return null;
  if (asset.yf_ticker) return asset.yf_ticker;
  if (asset.country && asset.country in COUNTRY_YF_SUFFIX)
    return asset.ticker + COUNTRY_YF_SUFFIX[asset.country];
  return asset.ticker;
}

/* ── Tokens visuels ──────────────────────────────────────────────────────────── */
const C = {
  pos: "#22c55e", neg: "#ef4444", warn: "#f97316", neutral: "#8888aa", accent: "#4f7fff",
  card: "#12121a", cardSub: "#0d0d15", border: "#2a2a3d", borderSub: "#1e1e2e",
  text: "#e8e8f0", textMuted: "#8888aa",
};
const upColor = (v) => v == null ? C.textMuted : v >= 0 ? C.pos : C.neg;
const bool    = (v) => v === true ? "Oui" : v === false ? "Non" : "—";

/* ── Formatters ──────────────────────────────────────────────────────────────── */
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

/* ── Briques UI partagées ────────────────────────────────────────────────────── */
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

function BadgeUI({ children, color, title }) {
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

function TaBadge({ rec }) {
  if (!rec) return null;
  const color = rec.includes("STRONG_BUY") ? C.pos : rec.includes("BUY") ? "#86efac"
    : rec.includes("STRONG_SELL") ? C.neg : rec.includes("SELL") ? "#fca5a5" : C.textMuted;
  const label = rec === "STRONG_BUY" ? "Fort achat" : rec === "BUY" ? "Achat"
    : rec === "STRONG_SELL" ? "Forte vente" : rec === "SELL" ? "Vente" : rec === "NEUTRAL" ? "Neutre" : rec;
  return <BadgeUI color={color}>{label}</BadgeUI>;
}

/* ── Watchlist popover ───────────────────────────────────────────────────────── */
function WatchlistButton({ ticker, name }) {
  const [open, setOpen]         = useState(false);
  const [groups, setGroups]     = useState([]);
  const [newName, setNewName]   = useState("");
  const [added, setAdded]       = useState({});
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
          <div style={{ padding: "8px 12px", fontSize: 11, color: C.textMuted, borderBottom: `1px solid ${C.border}` }}>Ajouter à une watchlist</div>
          <div style={{ padding: 4, maxHeight: 200, overflowY: "auto" }}>
            {groups.length === 0
              ? <div style={{ padding: "12px", fontSize: 12, color: C.textMuted, textAlign: "center" }}>Aucune watchlist existante</div>
              : groups.map((g) => {
                  const st = added[g.id];
                  return (
                    <button key={g.id} onClick={() => handleAdd(g.id)} disabled={st === "ok" || st === "exists"}
                      style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", fontSize: 13, color: C.text, background: "transparent", border: "none", cursor: "pointer", opacity: st === "exists" ? 0.6 : 1 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}><Star size={11} color={C.accent} /> {g.name}</span>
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

/* ── Quick add (uniquement pour les actions) ─────────────────────────────────── */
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
  if (done) return <div style={{ color: C.pos, display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}><Check size={16} /> Position ajoutée !</div>;
  return (
    <div style={{ background: "#1a1a26", border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>Ajouter au portefeuille</div>
      {err && <div style={{ fontSize: 12, color: C.neg }}>{err}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        {[["Quantité", qty, setQty, "10"], ["Prix d'achat", price, setPrice, ""]].map(([lbl, val, setter, ph]) => (
          <div key={lbl} style={{ flex: 1 }}>
            <label style={{ fontSize: 11, color: C.textMuted, display: "block", marginBottom: 4 }}>{lbl}</label>
            <input type="number" min="0" step="any" value={val} onChange={(e) => setter(e.target.value)} placeholder={ph}
              style={{ width: "100%", padding: "6px 10px", background: "#12121a", border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontFamily: "monospace", fontSize: 13, boxSizing: "border-box" }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={submit} disabled={loading} style={{ flex: 1, padding: 8, borderRadius: 8, background: C.accent, color: "#fff", fontWeight: 600, fontSize: 14, border: "none", cursor: "pointer" }}>
          {loading ? "Ajout…" : "Confirmer"}
        </button>
        <button onClick={onClose} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.textMuted, cursor: "pointer" }}>Annuler</button>
      </div>
    </div>
  );
}

/* ── Analyst bloc (uniquement actions) ───────────────────────────────────────── */
function AnalystBloc({ data, loading, currentPrice }) {
  if (loading) return <Skel h={120} />;
  const rec   = data?.recommendations;
  const total = rec ? Object.values(rec).reduce((a, b) => a + b, 0) : 0;
  const { target_mean, target_low, target_high, n_analysts } = data || {};
  if (!total && target_low == null)
    return <p style={{ fontSize: 13, color: C.textMuted, fontStyle: "italic", margin: 0 }}>Données analystes non disponibles</p>;

  const bars = [
    { key: "strongBuy",  label: "Achat fort", color: "#16a34a" },
    { key: "buy",        label: "Achat",       color: C.pos },
    { key: "hold",       label: "Neutre",      color: C.textMuted },
    { key: "sell",       label: "Vente",       color: C.neg },
    { key: "strongSell", label: "Vente f.",    color: "#b91c1c" },
  ];
  const maxCount = total > 0 ? Math.max(...bars.map(({ key }) => rec?.[key] || 0), 1) : 1;
  const pricePct = target_low != null && target_high != null && currentPrice != null && target_high > target_low
    ? Math.min(Math.max((currentPrice - target_low) / (target_high - target_low), 0), 1) : null;
  const meanPct  = target_low != null && target_high != null && target_mean != null && target_high > target_low
    ? Math.min(Math.max((target_mean - target_low) / (target_high - target_low), 0), 1) : null;
  const potential = target_mean != null && currentPrice != null ? (target_mean - currentPrice) / currentPrice * 100 : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {n_analysts != null && <div style={{ fontSize: 12, color: C.textMuted }}>{n_analysts} analyste{n_analysts > 1 ? "s" : ""}</div>}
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
                <span style={{ fontSize: 10, color: C.textMuted, textAlign: "center", lineHeight: 1.2 }}>{label}</span>
              </div>
            );
          })}
        </div>
      )}
      {target_low != null && target_high != null && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 12, color: C.textMuted, fontWeight: 500 }}>Objectif de cours</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span style={{ color: C.textMuted }}>{fmtP(target_low)}</span>
            <span style={{ fontFamily: "monospace", fontWeight: 600 }}>{fmtP(target_mean)} <span style={{ color: C.textMuted, fontWeight: 400 }}>(moyen)</span></span>
            <span style={{ color: C.textMuted }}>{fmtP(target_high)}</span>
          </div>
          <div style={{ position: "relative", height: 8, borderRadius: 4, background: C.border }}>
            {meanPct  != null && <div style={{ position: "absolute", top: "50%", left: `${meanPct * 100}%`, transform: "translate(-50%,-50%)", width: 4, height: 20, background: C.accent, borderRadius: 2 }} />}
            {pricePct != null && <div style={{ position: "absolute", top: "50%", left: `${pricePct * 100}%`, transform: "translate(-50%,-50%)", width: 12, height: 12, background: C.text, border: `2px solid ${C.textMuted}`, borderRadius: "50%" }} />}
          </div>
          {potential != null && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
              <span style={{ color: C.textMuted }}>Prix actuel : {fmtP(currentPrice)}</span>
              <span style={{ fontFamily: "monospace", fontWeight: 600, color: potential >= 0 ? C.pos : C.neg }}>
                → {potential >= 0 ? "+" : ""}{potential.toFixed(1)}% potentiel
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Concentration (uniquement ETF) ─────────────────────────────────────────── */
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

/* ── TA section partagée ─────────────────────────────────────────────────────── */
function TASection({ taData, taLoading, compact = false }) {
  const taSummary = taData?.summary || {};
  const taMa      = taData?.moving_averages || {};
  const taOsc     = taData?.oscillators || {};
  const taInds    = taData?.indicators || {};
  const taRec     = taSummary.RECOMMENDATION || null;
  const taColor   = (rec) => rec?.includes("STRONG_BUY") ? C.pos : rec?.includes("BUY") ? "#86efac"
    : rec?.includes("STRONG_SELL") ? C.neg : rec?.includes("SELL") ? "#fca5a5" : C.textMuted;

  if (taLoading) return <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{[0,1,2].map(i => <Skel key={i} h={20} />)}</div>;
  if (taData?.error) return <p style={{ fontSize: 13, color: C.textMuted, fontStyle: "italic", margin: 0 }}>{taData.error}</p>;

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "10px 16px", borderRadius: 10, background: C.cardSub, border: `1px solid ${C.border}` }}>
        <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: compact ? 16 : 18, color: taColor(taRec) }}>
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
      {!compact && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            {[["RSI 14", fmtN(taInds["RSI"], 1)], ["MACD", fmtN(taInds["MACD.macd"], 2)], ["Signal MACD", fmtN(taInds["MACD.signal"], 2)]].map(([lbl, val]) => (
              <KpiTile key={lbl} label={lbl} value={val} />
            ))}
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>Moyennes mobiles</span>
              <span style={{ fontSize: 11, fontFamily: "monospace", color: taColor(taMa.RECOMMENDATION) }}>
                {taMa.RECOMMENDATION} — <span style={{ color: C.pos }}>{taMa.BUY ?? 0}</span> / <span style={{ color: C.neg }}>{taMa.SELL ?? 0}</span> / {taMa.NEUTRAL ?? 0}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {Object.entries(taMa.COMPUTE || {}).map(([name, data]) => {
                if (!data || typeof data !== "object") return null;
                const rec = data.RECOMMENDATION || "—";
                return (
                  <div key={name} style={{ display: "flex", justifyContent: "space-between", padding: "4px 8px", borderRadius: 6, background: C.cardSub, fontSize: 12 }}>
                    <span style={{ color: C.textMuted }}>{name}</span>
                    <div style={{ display: "flex", gap: 16 }}>
                      <span style={{ fontFamily: "monospace", color: C.text }}>{fmtN(data.VALUE, 2)}</span>
                      <span style={{ fontWeight: 600, color: taColor(rec), width: 56, textAlign: "right" }}>{rec}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>Oscillateurs</span>
              <span style={{ fontSize: 11, fontFamily: "monospace", color: taColor(taOsc.RECOMMENDATION) }}>
                {taOsc.RECOMMENDATION} — <span style={{ color: C.pos }}>{taOsc.BUY ?? 0}</span> / <span style={{ color: C.neg }}>{taOsc.SELL ?? 0}</span> / {taOsc.NEUTRAL ?? 0}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {Object.entries(taOsc.COMPUTE || {}).map(([name, data]) => {
                if (!data || typeof data !== "object") return null;
                const rec = data.RECOMMENDATION || "—";
                return (
                  <div key={name} style={{ display: "flex", justifyContent: "space-between", padding: "4px 8px", borderRadius: 6, background: C.cardSub, fontSize: 12 }}>
                    <span style={{ color: C.textMuted }}>{name}</span>
                    <div style={{ display: "flex", gap: 16 }}>
                      <span style={{ fontFamily: "monospace", color: C.text }}>{fmtN(data.VALUE, 2)}</span>
                      <span style={{ fontWeight: 600, color: taColor(rec), width: 56, textAlign: "right" }}>{rec}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
      {compact && (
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
      )}
    </>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   DRAWER PRINCIPAL
══════════════════════════════════════════════════════════════════════════════ */
export default function DetailDrawer({ asset, asset_type = "stock", onClose, extraActions }) {
  const isEtf   = asset_type === "etf";
  const isStock = !isEtf;
  const navigate = useNavigate();

  const [period,         setPeriod]     = useState(PERIODS[4]);
  const [history,        setHistory]    = useState([]);
  const [histLoading,    setHL]         = useState(false);
  const [taData,         setTaData]     = useState(null);
  const [taLoading,      setTaL]        = useState(true);
  const [analystData,    setAnalyst]    = useState(null);
  const [anaLoading,     setAnaL]       = useState(true);
  const [pioData,        setPioData]    = useState(null);
  const [showAdd,        setShowAdd]    = useState(false);
  // ETF only
  const [resolvedTicker, setResolved]   = useState(undefined);
  const [tickerLoading,  setTickerLoad] = useState(isEtf);

  const apiTicker  = isStock ? resolveApiTicker(asset) : resolvedTicker;
  const baseTicker = isEtf ? (asset?.display_ticker || asset?.ticker || "").replace(/-ETF[A-Z0-9]*$/i, "") : null;

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  // Résolution ticker ETF
  useEffect(() => {
    if (!isEtf || !baseTicker) return;
    setResolved(undefined); setTickerLoad(true);
    getEtfTicker(baseTicker)
      .then((d) => setResolved(d.yf_ticker || null))
      .catch(() => setResolved(null))
      .finally(() => setTickerLoad(false));
  }, [baseTicker, isEtf]);

  // Historique cours
  useEffect(() => {
    if (!asset) return;
    const ticker = isStock ? resolveApiTicker(asset) : resolvedTicker;
    if (!ticker) return;
    setHL(true);
    getHistory(ticker, period.period, period.interval)
      .then((d) => setHistory((d.data || []).map((r) => ({ date: String(r.Date || "").slice(0, 10), close: r.Close != null ? Number(r.Close) : null })).filter((r) => r.close != null)))
      .catch(() => setHistory([]))
      .finally(() => setHL(false));
  }, [asset, resolvedTicker, period, isStock]);

  // Données TA + analystes + piotroski
  useEffect(() => {
    if (!asset) return;
    setTaData(null); setTaL(true);
    const rawTicker = asset.display_ticker || asset.ticker || apiTicker;
    getTAAnalysis(rawTicker, asset.exchange || "", asset.country || "")
      .then(setTaData).catch(() => {}).finally(() => setTaL(false));
    if (isStock) {
      const ticker = resolveApiTicker(asset);
      setAnalyst(null); setAnaL(true);
      setPioData(null);
      getAnalystData(ticker).then(setAnalyst).catch(() => {}).finally(() => setAnaL(false));
      getPiotroski(ticker).then(setPioData).catch(() => {});
    }
  }, [asset?.ticker, isStock]);

  if (!asset) return null;

  const s          = asset;
  const lastClose  = history.at(-1)?.close;
  const firstClose = history[0]?.close;
  const chartPnl   = firstClose && lastClose ? ((lastClose - firstClose) / firstClose) * 100 : null;
  const chartColor = chartPnl == null || chartPnl >= 0 ? C.pos : C.neg;
  const upside = s.price_target != null && s.price != null && s.price > 0
    ? (s.price_target - s.price) / s.price * 100 : null;
  const taRec  = taData?.summary?.RECOMMENDATION || null;

  const ChartSection = () => {
    if (isEtf && tickerLoading) return <Section title="Cours"><div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>Résolution du ticker…</div><Skel h={150} /></Section>;
    if (isEtf && resolvedTicker === null) return <Section title="Cours"><p style={{ margin: 0, fontSize: 13, color: C.textMuted }}>Données historiques non disponibles pour <span style={{ fontFamily: "monospace", color: C.text }}>{baseTicker}</span>.</p></Section>;
    return (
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
        {histLoading ? <Skel h={180} /> :
          history.length === 0
            ? <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center", color: C.textMuted, fontSize: 13 }}>Cours indisponible</div>
            : (
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={history} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                  <XAxis dataKey="date" hide />
                  <YAxis domain={["auto", "auto"]} tick={{ fill: C.textMuted, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtP} />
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
    );
  };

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
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontFamily: "monospace", fontSize: 24, fontWeight: 800, color: C.accent, letterSpacing: "0.02em" }}>{s.display_ticker || s.ticker}</span>
                {isStock  && s.sector     && <span style={{ fontSize: 11, color: C.textMuted, border: `1px solid ${C.border}`, borderRadius: 6, padding: "2px 8px" }}>{s.sector}</span>}
                {isEtf    && s.asset_class && <span style={{ fontSize: 11, color: C.textMuted, border: `1px solid ${C.border}`, borderRadius: 6, padding: "2px 8px" }}>{s.asset_class}</span>}
                {s.country && <span style={{ fontSize: 11, color: C.textMuted }}>· {s.country}</span>}
              </div>
              <div style={{ fontSize: 14, color: C.text, marginTop: 4, maxWidth: 560, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name || "—"}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 10, flexWrap: "wrap" }}>
                <span style={{ fontFamily: "monospace", fontSize: 32, fontWeight: 800, color: C.text, lineHeight: 1 }}>{fmtP(s.price)}</span>
                {s.change_pct != null && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "monospace", fontSize: 16, fontWeight: 600, color: s.change_pct >= 0 ? C.pos : C.neg }}>
                    {s.change_pct >= 0 ? <TrendingUp size={16}/> : <TrendingDown size={16}/>}
                    {fmtPct(s.change_pct)}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
                {s.pea_eligible === true && <BadgeUI color={C.pos} title={s.pea_reason || ""}>PEA éligible</BadgeUI>}
                {s.above_ma200 === true  && <BadgeUI color={C.pos}>↑ Au-dessus MA200</BadgeUI>}
                {s.above_ma200 === false && <BadgeUI color={C.neg}>↓ Sous MA200</BadgeUI>}
                <TaBadge rec={taRec} />
                {isStock && s.rsi != null && (
                  <BadgeUI color={s.rsi > 70 ? C.neg : s.rsi < 30 ? C.pos : C.accent}>
                    RSI {Number(s.rsi).toFixed(0)} · {s.rsi > 70 ? "Suracheté" : s.rsi < 30 ? "Survendu" : "Neutre"}
                  </BadgeUI>
                )}
                {isEtf && s.actively_managed === true  && <BadgeUI color={C.warn}>Gestion active</BadgeUI>}
                {isEtf && s.actively_managed === false && <BadgeUI color={C.accent}>Gestion passive</BadgeUI>}
                {isEtf && s.currency_hedged_flag === true && <BadgeUI color={C.accent}>Couvert FX</BadgeUI>}
                {isEtf && s.leverage_ratio != null && s.leverage_ratio !== 1 && <BadgeUI color={C.warn}>Levier ×{s.leverage_ratio}</BadgeUI>}
                {upside != null && <BadgeUI color={upside >= 0 ? C.pos : C.neg}>Upside {upside >= 0 ? "+" : ""}{upside.toFixed(1)}%</BadgeUI>}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {isStock && (
                <button onClick={() => setShowAdd((v) => !v)}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, background: C.accent, color: "#fff", border: "none", cursor: "pointer" }}>
                  <Plus size={15} /> Portefeuille
                </button>
              )}
              <WatchlistButton ticker={s.ticker} name={s.name} />
              {isStock && (
                <button
                  onClick={() => { onClose(); navigate(`/stock/${resolveApiTicker(asset) || s.ticker}`); }}
                  style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: `1px solid ${C.border}`, background: "transparent", color: C.textMuted, cursor: "pointer", whiteSpace: "nowrap" }}
                >
                  Page complète →
                </button>
              )}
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
          {isStock && showAdd && <QuickAddForm ticker={s.ticker} name={s.name} currentPrice={s.price} onClose={() => setShowAdd(false)} />}

          {/* KPIs */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 8 }}>
            {isStock && <>
              <KpiTile label="Cap."       value={fmtBig(s.market_cap)} />
              <KpiTile label="P/E TTM"    value={fmtN(s.pe_ratio, 1)} />
              <KpiTile label="ROE"        value={s.roe != null ? `${Number(s.roe).toFixed(1)}%` : "—"} color={s.roe != null && s.roe > 15 ? C.pos : null} />
              <KpiTile label="Marge nette" value={s.net_margin != null ? `${Number(s.net_margin).toFixed(1)}%` : "—"} />
              <KpiTile label="Rev. YoY"   value={s.rev_growth_yoy != null ? fmtPct(s.rev_growth_yoy) : "—"} color={upColor(s.rev_growth_yoy)} />
              <KpiTile label="Div. yield" value={s.dividend_yield != null ? `${Number(s.dividend_yield).toFixed(2)}%` : "—"} />
            </>}
            {isEtf && <>
              <KpiTile label="AUM"        value={fmtBig(s.aum)} />
              <KpiTile label="Frais (TER)" value={s.expense_ratio != null ? `${fmtN(s.expense_ratio)}%` : "—"}
                color={s.expense_ratio != null ? (s.expense_ratio < 0.2 ? C.pos : s.expense_ratio > 0.5 ? C.warn : C.text) : C.text} />
              <KpiTile label="Div. yield" value={s.dividend_yield != null ? `${fmtN(s.dividend_yield)}%` : "—"} />
              <KpiTile label="NAV"        value={fmtP(s.nav)} sublabel={s.nav_premium != null ? `${Number(s.nav_premium).toFixed(2)}% prime` : null} />
              <KpiTile label="Perf. 1A"   value={s.nav_tr_1y != null ? fmtPct(s.nav_tr_1y) : "—"} color={upColor(s.nav_tr_1y)} />
              <KpiTile label="Nb. titres" value={s.holdings_count != null ? Number(s.holdings_count).toLocaleString("fr-FR") : "—"} />
            </>}
          </div>

          {/* Cours */}
          <ChartSection />

          {/* Matrice de rendement */}
          {(isStock || (!tickerLoading && resolvedTicker)) && (
            <Section><ReturnMatrix ticker={isStock ? resolveApiTicker(asset) : resolvedTicker} /></Section>
          )}

          {/* ── Sections spécifiques STOCK ── */}
          {isStock && (
            <>
              <Section title="Analystes" sub="Recommandations & objectif de cours">
                <AnalystBloc data={analystData} loading={anaLoading} currentPrice={s.price} />
              </Section>

              <Section title="Valorisation">
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 24, rowGap: 0 }}>
                  <Row label="P/E TTM"        value={fmtN(s.pe_ratio)} />
                  <Row label="P/B"            value={fmtN(s.pb_ratio)} />
                  <Row label="P/S"            value={fmtN(s.ps_ratio)} />
                  <Row label="PEG"            value={fmtN(s.peg_ratio)} />
                  <Row label="EV/EBITDA"      value={fmtN(s.ev_ebitda)} />
                  <Row label="Objectif cours" value={s.price_target != null ? fmtP(s.price_target) : null} />
                  <Row label="Potentiel" valueColor={upside != null ? (upside >= 0 ? C.pos : C.neg) : null}
                    value={upside != null ? `${upside >= 0 ? "+" : ""}${upside.toFixed(1)}%` : null} />
                  <Row label="Piotroski F" valueColor={s.piotroski != null ? (s.piotroski >= 7 ? C.pos : s.piotroski >= 4 ? C.warn : C.neg) : null}
                    value={s.piotroski != null ? fmtN(s.piotroski, 0) : null} />
                  <Row label="Altman Z" valueColor={s.altman_z != null ? (s.altman_z >= 3 ? C.pos : s.altman_z >= 1.8 ? C.warn : C.neg) : null}
                    value={s.altman_z != null ? fmtN(s.altman_z) : null} />
                </div>
              </Section>

              <Section title="Rentabilité & croissance">
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 24, rowGap: 0 }}>
                  <Row label="Marge brute"          value={s.gross_margin != null ? `${fmtN(s.gross_margin)}%` : null} />
                  <Row label="Marge opérationnelle" value={s.operating_margin != null ? `${fmtN(s.operating_margin)}%` : null} />
                  <Row label="Marge nette"          value={s.net_margin != null ? `${fmtN(s.net_margin)}%` : null} />
                  <Row label="ROE"                  value={s.roe != null ? `${fmtN(s.roe)}%` : null} />
                  <Row label="ROA"                  value={s.roa != null ? `${fmtN(s.roa)}%` : null} />
                  <Row label="ROIC"                 value={s.roic != null ? `${fmtN(s.roic)}%` : null} />
                  <Row label="Rev. YoY TTM" valueColor={upColor(s.rev_growth_yoy)} value={s.rev_growth_yoy != null ? `${fmtN(s.rev_growth_yoy)}%` : null} />
                  <Row label="EPS YoY TTM" valueColor={upColor(s.eps_growth_yoy)} value={s.eps_growth_yoy != null ? `${fmtN(s.eps_growth_yoy)}%` : null} />
                  <Row label="FCF TTM"              value={fmtBig(s.free_cash_flow)} />
                </div>
              </Section>

              <Section title="Analyse technique" sub="Source TradingView">
                <TASection taData={taData} taLoading={taLoading} compact={false} />
              </Section>

              <Section title="Actualités" sub="yfinance · Google News FR/EN · Bloomberg">
                <NewsSection
                  ticker={resolveApiTicker(asset) || s.ticker}
                  companyName={s.name}
                  limit={30}
                />
              </Section>
            </>
          )}

          {/* ── Sections spécifiques ETF ── */}
          {isEtf && (
            <>
              <Section title="Identité">
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 24, rowGap: 0 }}>
                  <Row label="Asset Class"   value={s.asset_class} />
                  <Row label="Focus"         value={s.focus} />
                  <Row label="Niche"         value={s.niche} />
                  <Row label="Région"        value={s.holdings_region} />
                  <Row label="Gestion"       value={s.actively_managed === true ? "Active" : s.actively_managed === false ? "Passive" : "—"} />
                  <Row label="Couverture FX" value={bool(s.currency_hedged_flag)} />
                  <Row label="Levier"        value={s.leverage_ratio != null ? `×${fmtN(s.leverage_ratio)}` : "—"} />
                  <Row label="Nb. titres"    value={s.holdings_count != null ? Number(s.holdings_count).toLocaleString("fr-FR") : "—"} />
                </div>
              </Section>

              <Section title="Performance (NAV)" sub="Total Return — dividendes réinvestis">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
                  {[["1M", s.nav_tr_1m], ["3M", s.nav_tr_3m], ["6M", s.nav_tr_6m], ["1A", s.nav_tr_1y], ["3A", s.nav_tr_3y], ["5A", s.nav_tr_5y]].map(([lbl, v]) => (
                    <KpiTile key={lbl} label={lbl} value={v != null ? fmtPct(v) : "—"} color={upColor(v)} />
                  ))}
                </div>
              </Section>

              <Section title="Concentration du portefeuille" sub="Poids cumulé des principaux titres">
                <ConcentrationBars top10={s.weight_top_10} top25={s.weight_top_25} top50={s.weight_top_50} />
              </Section>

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

              <Section title="Flux & sentiment">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[["Flux 1M", s.fund_flows_1m], ["Flux 3M", s.fund_flows_3m], ["Flux 1A", s.fund_flows_1y]].map(([lbl, v]) => (
                    <KpiTile key={lbl} label={lbl} value={v != null ? `${v >= 0 ? "+" : "−"}${fmtBig(Math.abs(v))}` : "—"} color={upColor(v)} />
                  ))}
                </div>
                <div style={{ paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                  <TASection taData={taData} taLoading={taLoading} compact={true} />
                </div>
              </Section>
            </>
          )}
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
