import React, { useEffect, useState, useMemo, memo, useCallback } from "react";
import {
  useReactTable, getCoreRowModel, getSortedRowModel, flexRender,
} from "@tanstack/react-table";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";
import {
  Plus, Trash2, TrendingUp, Shield, DollarSign, Activity, X,
  Eye, AlertCircle, ChevronDown, Check,
} from "lucide-react";
import { useAppStore } from "../store/index.js";
import {
  createTransaction, deleteTransaction, deletePosition,
  getPortfolioPerformance, getPortfolioAllocation, getPortfolioRisk, getPortfolioValue,
  searchTicker, getPosition, getTransactions,
  getPortfolios, createPortfolio, deletePortfolio, setDefaultPortfolio,
} from "../api/client.js";
import KPICard from "../components/ui/KPICard.jsx";
import SensitivityTable from "../components/charts/SensitivityTable.jsx";
import PortfolioHistoryChart from "../components/charts/PortfolioHistoryChart.jsx";

/* ── Formatters ─────────────────────────────────────────────────────────────*/
const fmtEur  = (v) => v == null ? "—"
  : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(v);
const fmtPct  = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtNum  = (v, d = 4) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: d });

const PORTFOLIO_COLORS = ["#4f7fff","#22c55e","#f59e0b","#a855f7","#ef4444","#06b6d4","#ec4899","#84cc16"];
const RISK_PROFILES = [
  { value: "conservative", label: "Conservateur", benchmark: "^FCHI", desc: "Faible risque, rendement modéré" },
  { value: "balanced",     label: "Équilibré",    benchmark: "IWDA.AS", desc: "Risque modéré, MSCI World" },
  { value: "aggressive",   label: "Agressif",     benchmark: "^IXIC",   desc: "Fort risque, Nasdaq" },
  { value: "custom",       label: "Personnalisé", benchmark: "^GSPC",   desc: "Benchmark libre" },
];
const DONUT_COLORS = ["#4f7fff","#22c55e","#f59e0b","#ef4444","#a855f7","#06b6d4","#ec4899","#84cc16"];

/* ── Calcul preview PMP ─────────────────────────────────────────────────────*/
function previewPMP(existingQty, existingPMP, newQty, newPrice, newFees) {
  const existingCost = (existingQty || 0) * (existingPMP || 0);
  const newCost = (newQty || 0) * (newPrice || 0) + (newFees || 0);
  const totalQty = (existingQty || 0) + (newQty || 0);
  return totalQty > 0 ? (existingCost + newCost) / totalQty : 0;
}

/* ── Donut chart ─────────────────────────────────────────────────────────── */
function DonutChart({ data, title }) {
  const [hovered, setHovered] = useState(null);
  const items = Object.entries(data || {})
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8); // max 8 entrées

  if (!items.length) return <div className="text-muted text-sm py-8 text-center">Aucune donnée</div>;

  const hoveredItem = hovered != null ? items[hovered] : null;

  return (
    <div>
      <div className="text-sm font-semibold mb-3" style={{ fontFamily: "DM Sans" }}>{title}</div>
      <div className="flex items-center gap-4">
        {/* Donut */}
        <div className="flex-shrink-0" style={{ width: 180, height: 180 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={items} cx="50%" cy="50%"
                innerRadius={54} outerRadius={80}
                dataKey="value" nameKey="name"
                paddingAngle={2}
                onMouseEnter={(_, i) => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                {items.map((_, i) => (
                  <Cell key={i}
                    fill={DONUT_COLORS[i % DONUT_COLORS.length]}
                    opacity={hovered == null || hovered === i ? 1 : 0.4}
                    stroke="none"
                  />
                ))}
              </Pie>
              <Tooltip
                content={() => null}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Légende personnalisée */}
        <div className="flex-1 flex flex-col gap-1.5 min-w-0">
          {items.map((item, i) => (
            <div key={item.name}
              className="flex items-center gap-2 cursor-default"
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              style={{ opacity: hovered == null || hovered === i ? 1 : 0.45, transition: "opacity 0.15s" }}
            >
              <div className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs truncate" style={{ color: "#e8e8f0", maxWidth: "75%" }}>
                    {item.name}
                  </span>
                  <span className="text-xs font-mono flex-shrink-0" style={{ color: DONUT_COLORS[i % DONUT_COLORS.length] }}>
                    {item.value.toFixed(1)}%
                  </span>
                </div>
                <div className="h-0.5 rounded-full mt-0.5" style={{ background: "#2a2a3d" }}>
                  <div className="h-full rounded-full transition-all"
                    style={{ width: `${item.value}%`, background: DONUT_COLORS[i % DONUT_COLORS.length], opacity: 0.8 }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Modal création de portefeuille ─────────────────────────────────────── */
function CreatePortfolioModal({ onClose, onCreated }) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [color, setColor] = useState(PORTFOLIO_COLORS[0]);
  const [risk, setRisk] = useState("balanced");
  const [benchmark, setBenchmark] = useState("IWDA.AS");
  const [isDefault, setIsDefault] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const selectedRisk = RISK_PROFILES.find((r) => r.value === risk);
  useEffect(() => {
    if (risk !== "custom") setBenchmark(RISK_PROFILES.find((r) => r.value === risk)?.benchmark || "^GSPC");
  }, [risk]);

  const submit = async () => {
    if (!name.trim()) { setErr("Le nom est requis"); return; }
    setLoading(true); setErr("");
    try {
      await createPortfolio({ name: name.trim(), description: desc, color, risk_profile: risk, benchmark, is_default: isDefault });
      onCreated();
    } catch (e) {
      setErr(e?.response?.data?.detail || "Erreur");
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.7)" }}>
      <div className="card w-full max-w-md relative" style={{ background: "#12121a" }}>
        <button onClick={onClose} className="absolute top-4 right-4 text-muted hover:text-dark-text"><X size={18} /></button>
        <h2 className="text-lg font-semibold mb-5" style={{ fontFamily: "DM Sans" }}>Nouveau portefeuille</h2>
        {err && <div className="text-sm mb-4 p-3 rounded-lg text-negative" style={{ background: "rgba(239,68,68,0.1)" }}>{err}</div>}

        <div className="flex flex-col gap-4">
          <div>
            <label className="text-xs text-muted block mb-1">Nom *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="ex: Croissance, Sécurisé…"
              className="w-full px-3 py-2 rounded-lg border border-subtle text-sm"
              style={{ background: "#1a1a26", color: "#e8e8f0" }} />
          </div>
          <div>
            <label className="text-xs text-muted block mb-1">Description</label>
            <input type="text" value={desc} onChange={(e) => setDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-subtle text-sm"
              style={{ background: "#1a1a26", color: "#e8e8f0" }} />
          </div>

          {/* Color picker */}
          <div>
            <label className="text-xs text-muted block mb-2">Couleur</label>
            <div className="flex gap-2">
              {PORTFOLIO_COLORS.map((c) => (
                <button key={c} onClick={() => setColor(c)}
                  className="w-7 h-7 rounded-full transition-all border-2"
                  style={{ background: c, borderColor: color === c ? "#fff" : "transparent", transform: color === c ? "scale(1.2)" : "scale(1)" }} />
              ))}
            </div>
          </div>

          {/* Risk profile */}
          <div>
            <label className="text-xs text-muted block mb-2">Profil de risque</label>
            <div className="grid grid-cols-2 gap-2">
              {RISK_PROFILES.map((r) => (
                <button key={r.value} onClick={() => setRisk(r.value)}
                  className="text-left px-3 py-2 rounded-lg border text-xs transition-all"
                  style={{
                    borderColor: risk === r.value ? color : "#2a2a3d",
                    background: risk === r.value ? color + "22" : "transparent",
                    color: risk === r.value ? color : "#8888aa",
                  }}>
                  <div className="font-semibold">{r.label}</div>
                  <div className="opacity-70">{r.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Benchmark */}
          <div>
            <label className="text-xs text-muted block mb-1">Benchmark</label>
            <input type="text" value={benchmark} onChange={(e) => setBenchmark(e.target.value)}
              disabled={risk !== "custom"}
              className="w-full px-3 py-2 rounded-lg border border-subtle text-sm font-mono disabled:opacity-50"
              style={{ background: "#1a1a26", color: "#e8e8f0" }} />
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="w-4 h-4 accent-accent" />
            <span className="text-sm text-muted">Définir comme portefeuille par défaut</span>
          </label>

          <div className="flex gap-3">
            <button onClick={submit} disabled={loading}
              className="flex-1 py-2.5 rounded-lg text-sm font-semibold"
              style={{ background: color, color: "#fff" }}>
              {loading ? "Création…" : "Créer"}
            </button>
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-subtle text-sm text-muted">Annuler</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Mini portfolio cards ────────────────────────────────────────────────── */
function PortfolioMiniCards({ portfolios, selectedId, onSelect }) {
  const total = portfolios.reduce((s, p) => s + (p.market_value || 0), 0);
  const totalPnl = portfolios.reduce((s, p) => s + (p.total_pnl || 0), 0);
  const totalCost = portfolios.reduce((s, p) => s + ((p.market_value || 0) - (p.total_pnl || 0)), 0);
  const totalPct = totalCost > 0 ? totalPnl / totalCost * 100 : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3 flex-wrap">
        {portfolios.map((p) => (
          <button key={p.id} onClick={() => onSelect(p.id)}
            className="flex-shrink-0 text-left px-4 py-3 rounded-xl border transition-all"
            style={{
              borderColor: selectedId === p.id ? p.color : "#2a2a3d",
              background: selectedId === p.id ? p.color + "15" : "#12121a",
              minWidth: 160,
            }}>
            <div className="flex items-center gap-2 mb-1.5">
              <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: p.color }} />
              <span className="text-sm font-medium truncate">{p.name}</span>
            </div>
            <div className="font-mono text-lg font-semibold" style={{ color: "#e8e8f0" }}>{fmtEur(p.market_value)}</div>
            <div className="font-mono text-xs mt-0.5" style={{ color: (p.total_pnl_pct || 0) >= 0 ? "#22c55e" : "#ef4444" }}>
              {fmtPct(p.total_pnl_pct)} {(p.total_pnl_pct || 0) >= 0 ? "↑" : "↓"}
            </div>
            <div className="text-xs text-muted mt-0.5">{p.positions_count} position{p.positions_count !== 1 ? "s" : ""}</div>
          </button>
        ))}
      </div>
      {portfolios.length > 1 && (
        <div className="text-sm text-muted">
          Total consolidé : <span className="font-mono text-dark-text">{fmtEur(total)}</span>
          {" "}(<span className="font-mono" style={{ color: totalPct >= 0 ? "#22c55e" : "#ef4444" }}>{fmtPct(totalPct)}</span>)
        </div>
      )}
    </div>
  );
}

/* ── Transaction modal ──────────────────────────────────────────────────── */
function TransactionModal({ portfolioId, portfolios, onClose, onSaved }) {
  const [ticker, setTicker]   = useState("");
  const [type, setType]       = useState("buy");
  const [qty, setQty]         = useState("");
  const [price, setPrice]     = useState("");
  const [fees, setFees]       = useState("0");
  const [txDate, setTxDate]   = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes]     = useState("");
  const [currency, setCurrency]   = useState("EUR");
  const [assetType, setAssetType] = useState("stock");
  const [selectedPf, setSelectedPf] = useState(portfolioId);
  const [suggestions, setSugg]    = useState([]);
  const [existing, setExisting]   = useState(null);
  const [loading, setLoading]     = useState(false);
  const [err, setErr]             = useState("");

  const handleTickerChange = async (val) => {
    setTicker(val); setExisting(null);
    if (val.length >= 2) {
      const res = await searchTicker(val).catch(() => []);
      setSugg(res);
    } else setSugg([]);
  };

  const selectSuggestion = async (t) => {
    setTicker(t.ticker); setSugg([]);
    try {
      const pos = await getPosition(t.ticker);
      if (pos && pos.portfolio_id === selectedPf) setExisting(pos);
    } catch { setExisting(null); }
  };

  const preview = useMemo(() => {
    if (type !== "buy" || !existing) return null;
    return {
      newQty: (existing.quantity || 0) + (Number(qty) || 0),
      newPMP: previewPMP(existing.quantity, existing.avg_buy_price, Number(qty) || 0, Number(price) || 0, Number(fees) || 0),
    };
  }, [existing, type, qty, price, fees]);

  const submit = async () => {
    if (!ticker) { setErr("Ticker requis"); return; }
    if (type !== "dividend" && !qty) { setErr("Quantité requise"); return; }
    if (type !== "split" && type !== "dividend" && !price) { setErr("Prix requis"); return; }
    setLoading(true); setErr("");
    try {
      await createTransaction({ ticker, type, quantity: Number(qty) || 0, price: Number(price) || 0,
        fees: Number(fees) || 0, date: txDate, notes: notes || undefined,
        currency, asset_type: assetType, portfolio_id: selectedPf });
      onSaved();
    } catch (e) { setErr(e?.response?.data?.detail || "Erreur"); }
    finally { setLoading(false); }
  };

  const TX_TYPES = [
    { value: "buy", label: "Achat" }, { value: "sell", label: "Vente" },
    { value: "dividend", label: "Dividende" }, { value: "split", label: "Split" },
  ];
  const activePf = portfolios.find((p) => p.id === selectedPf);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.7)" }}>
      <div className="card w-full max-w-lg relative" style={{ background: "#12121a", maxHeight: "90vh", overflowY: "auto" }}>
        <button onClick={onClose} className="absolute top-4 right-4 text-muted hover:text-dark-text"><X size={18} /></button>
        <h2 className="text-lg font-semibold mb-5" style={{ fontFamily: "DM Sans" }}>Nouvelle transaction</h2>
        {err && <div className="flex items-center gap-2 text-sm mb-4 p-3 rounded-lg text-negative" style={{ background: "rgba(239,68,68,0.1)" }}><AlertCircle size={15} /> {err}</div>}

        <div className="flex flex-col gap-4">
          {/* Portfolio selector */}
          {portfolios.length > 1 && (
            <div>
              <label className="text-xs text-muted block mb-1">Portefeuille</label>
              <div className="flex gap-2 flex-wrap">
                {portfolios.map((p) => (
                  <button key={p.id} onClick={() => setSelectedPf(p.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all"
                    style={{ borderColor: selectedPf === p.id ? p.color : "#2a2a3d", background: selectedPf === p.id ? p.color + "22" : "transparent", color: selectedPf === p.id ? p.color : "#8888aa" }}>
                    <div className="w-2 h-2 rounded-full" style={{ background: p.color }} />{p.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Ticker */}
          <div className="relative">
            <label className="text-xs text-muted block mb-1">Ticker *</label>
            <input type="text" value={ticker} onChange={(e) => handleTickerChange(e.target.value)}
              placeholder="ex: AAPL, MC.PA, IWDA.AS"
              className="w-full px-3 py-2 rounded-lg border border-subtle text-sm font-mono"
              style={{ background: "#1a1a26", color: "#e8e8f0" }} />
            {suggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 z-10 mt-1 rounded-lg border border-subtle overflow-hidden" style={{ background: "#1a1a26" }}>
                {suggestions.map((s) => (
                  <button key={s.ticker} onClick={() => selectSuggestion(s)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-white/5 flex items-center gap-2">
                    <span className="font-mono text-accent">{s.ticker}</span>
                    <span className="text-muted truncate">{s.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {existing && (
            <div className="p-3 rounded-lg border text-sm" style={{ background: "rgba(79,127,255,0.08)", borderColor: "#4f7fff55" }}>
              <div className="font-semibold text-accent mb-1">{existing.name}</div>
              <div className="text-muted">
                Vous détenez déjà <span className="font-mono text-dark-text">{existing.quantity}</span> parts à <span className="font-mono text-dark-text">{fmtNum(existing.avg_buy_price)}</span>.
                {type === "buy" && " Cette transaction sera ajoutée à votre position existante."}
              </div>
              {preview && (
                <div className="mt-2 pt-2 border-t border-accent/20 flex gap-4 text-xs font-mono">
                  <span>Nouvelle qtité : <strong className="text-dark-text">{preview.newQty.toFixed(4)}</strong></span>
                  <span>Nouveau PMP : <strong className="text-accent">{fmtNum(preview.newPMP)}</strong></span>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="text-xs text-muted block mb-1">Type *</label>
            <div className="grid grid-cols-4 gap-1.5">
              {TX_TYPES.map((t) => (
                <button key={t.value} onClick={() => setType(t.value)}
                  className="py-1.5 rounded-lg text-xs font-medium border transition-all"
                  style={{ background: type === t.value ? (activePf?.color || "#4f7fff") : "transparent",
                    color: type === t.value ? "#fff" : "#8888aa",
                    borderColor: type === t.value ? (activePf?.color || "#4f7fff") : "#2a2a3d" }}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {type !== "dividend" && (
              <div>
                <label className="text-xs text-muted block mb-1">{type === "split" ? "Ratio" : "Quantité *"}</label>
                <input type="number" step="any" min="0" value={qty} onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-subtle text-sm font-mono"
                  style={{ background: "#1a1a26", color: "#e8e8f0" }} />
              </div>
            )}
            {type !== "split" && (
              <div>
                <label className="text-xs text-muted block mb-1">{type === "dividend" ? "Montant €" : "Prix *"}</label>
                <input type="number" step="any" min="0" value={price} onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-subtle text-sm font-mono"
                  style={{ background: "#1a1a26", color: "#e8e8f0" }} />
              </div>
            )}
            {(type === "buy" || type === "sell") && (
              <div>
                <label className="text-xs text-muted block mb-1">Frais</label>
                <input type="number" step="any" min="0" value={fees} onChange={(e) => setFees(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-subtle text-sm font-mono"
                  style={{ background: "#1a1a26", color: "#e8e8f0" }} />
              </div>
            )}
            <div>
              <label className="text-xs text-muted block mb-1">Date *</label>
              <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-subtle text-sm"
                style={{ background: "#1a1a26", color: "#e8e8f0" }} />
            </div>
            {!existing && (
              <>
                <div>
                  <label className="text-xs text-muted block mb-1">Devise</label>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-subtle text-sm"
                    style={{ background: "#1a1a26", color: "#e8e8f0" }}>
                    {["EUR","USD","GBP","CHF","JPY"].map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted block mb-1">Type</label>
                  <select value={assetType} onChange={(e) => setAssetType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-subtle text-sm"
                    style={{ background: "#1a1a26", color: "#e8e8f0" }}>
                    <option value="stock">Action</option>
                    <option value="etf">ETF</option>
                  </select>
                </div>
              </>
            )}
          </div>

          <div>
            <label className="text-xs text-muted block mb-1">Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-subtle text-sm resize-none"
              style={{ background: "#1a1a26", color: "#e8e8f0" }} />
          </div>

          <div className="flex gap-3">
            <button onClick={submit} disabled={loading}
              className="flex-1 py-2.5 rounded-lg text-sm font-semibold"
              style={{ background: activePf?.color || "#4f7fff", color: "#fff" }}>
              {loading ? "Enregistrement…" : "Enregistrer"}
            </button>
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-subtle text-sm text-muted">Annuler</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Transaction history drawer ──────────────────────────────────────────── */
function TransactionHistory({ ticker, portfolioId, onClose, onDeleted }) {
  const [txs, setTxs]   = useState([]);
  const [loading, setL] = useState(true);

  useEffect(() => {
    getTransactions(ticker).then((all) => setTxs(all.filter((t) => !portfolioId || t.portfolio_id === portfolioId)))
      .catch(() => setTxs([])).finally(() => setL(false));
  }, [ticker, portfolioId]);

  const handleDelete = async (id) => {
    await deleteTransaction(id).catch(() => {});
    const updated = await getTransactions(ticker).catch(() => []);
    setTxs(updated.filter((t) => !portfolioId || t.portfolio_id === portfolioId));
    onDeleted();
  };

  const TYPE_COLORS = { buy: "#22c55e", sell: "#ef4444", dividend: "#4f7fff", split: "#f59e0b" };
  const TYPE_LABELS = { buy: "Achat", sell: "Vente", dividend: "Dividende", split: "Split" };

  return (
    <>
      <div className="fixed inset-0 z-40" style={{ background: "rgba(0,0,0,0.4)" }} onClick={onClose} />
      <div className="fixed top-0 right-0 h-screen z-50 flex flex-col"
        style={{ width: 460, background: "#0d0d15", borderLeft: "1px solid #2a2a3d",
          boxShadow: "-8px 0 40px rgba(0,0,0,0.5)", animation: "slideInRight 0.22s ease" }}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-subtle">
          <div>
            <div className="font-mono font-bold text-accent text-lg">{ticker}</div>
            <div className="text-xs text-muted">Historique des transactions</div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-muted hover:text-dark-text hover:bg-white/5"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? <div className="flex flex-col gap-2">{Array.from({length:3}).map((_,i) => <div key={i} className="skeleton h-16 rounded-xl" />)}</div>
          : txs.length === 0 ? <div className="text-muted text-sm py-8 text-center">Aucune transaction</div>
          : (
            <div className="flex flex-col gap-2">
              {txs.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between p-3 rounded-xl border border-subtle" style={{ background: "#12121a" }}>
                  <div className="flex items-center gap-3">
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium"
                      style={{ background: (TYPE_COLORS[tx.type] || "#8888aa") + "22", color: TYPE_COLORS[tx.type] || "#8888aa" }}>
                      {TYPE_LABELS[tx.type] || tx.type}
                    </span>
                    <div>
                      <div className="font-mono text-sm">
                        {tx.type !== "split" ? `${tx.quantity > 0 ? tx.quantity : ""} × ${tx.price > 0 ? fmtNum(tx.price) : ""}` : `Ratio ×${tx.quantity}`}
                        {tx.fees > 0 && <span className="text-muted text-xs ml-1">(frais: {fmtNum(tx.fees)})</span>}
                      </div>
                      <div className="text-xs text-muted">{tx.date ? String(tx.date).slice(0, 10) : "—"}{tx.notes && ` — ${tx.notes}`}</div>
                    </div>
                  </div>
                  <button onClick={() => handleDelete(tx.id)}
                    className="p-1.5 rounded border border-subtle text-muted hover:text-negative hover:border-negative transition-colors">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <style>{`@keyframes slideInRight { from { transform:translateX(100%); opacity:0; } to { transform:translateX(0); opacity:1; } }`}</style>
      </div>
    </>
  );
}

/* ── Main Portfolio page ─────────────────────────────────────────────────── */
export default function Portfolio() {
  const { positions, portfolioValue, portfolioLoading, refreshPortfolio } = useAppStore();
  const [portfolios, setPortfolios]     = useState([]);
  const [selectedPfId, setSelectedPfId] = useState(null); // null = vue consolidée
  const [showModal, setModal]           = useState(false);
  const [showCreatePf, setCreatePf]     = useState(false);
  const [histTicker, setHistTicker]     = useState(null);
  const [tab, setTab]                   = useState("performance");
  const [perf, setPerf]                 = useState(null);
  const [alloc, setAlloc]               = useState(null);
  const [risk, setRisk]                 = useState(null);
  const [sorting, setSorting]           = useState([]);

  const loadPortfolios = useCallback(async () => {
    const data = await getPortfolios().catch(() => []);
    setPortfolios(data);
    if (!selectedPfId && data.length > 0) {
      const def = data.find((p) => p.is_default) || data[0];
      setSelectedPfId(def.id);
    }
  }, [selectedPfId]);

  useEffect(() => { loadPortfolios(); }, []);
  useEffect(() => { refreshPortfolio(); }, [selectedPfId]);
  useEffect(() => {
    if (!positions.length) return;
    const p = selectedPfId;
    getPortfolioPerformance(p).then(setPerf).catch(() => {});
    getPortfolioAllocation(p).then(setAlloc).catch(() => {});
    getPortfolioRisk(p).then(setRisk).catch(() => {});
  }, [positions.length, selectedPfId]);

  const byPos = portfolioValue?.by_position || [];
  const activePf = portfolios.find((p) => p.id === selectedPfId);

  const handleDeletePos = useCallback(async (ticker) => {
    if (!confirm(`Supprimer la position ${ticker} et toutes ses transactions ?`)) return;
    try { await deletePosition(ticker); }
    catch (e) { alert(e?.response?.data?.detail || e.message); return; }
    refreshPortfolio();
  }, [refreshPortfolio]);

  const columns = useMemo(() => [
    {
      accessorKey: "ticker",
      header: "Ticker",
      cell: ({ row }) => (
        <div>
          <div className="font-mono font-semibold text-accent">{row.original.ticker}</div>
          <div className="text-xs text-muted truncate max-w-[120px]">{row.original.name}</div>
        </div>
      ),
    },
    { accessorKey: "asset_type", header: "Type",
      cell: ({ getValue }) => (
        <span className="text-xs px-2 py-0.5 rounded-full font-medium"
          style={{ background: getValue() === "etf" ? "rgba(79,127,255,0.15)" : "rgba(34,197,94,0.15)",
            color: getValue() === "etf" ? "#4f7fff" : "#22c55e" }}>
          {getValue()?.toUpperCase()}
        </span>
      ),
    },
    { accessorKey: "quantity", header: "Qté", cell: ({ getValue }) => <span className="font-mono">{getValue() != null ? Number(getValue()).toFixed(4) : "—"}</span> },
    { accessorKey: "avg_buy_price", header: "PMP", cell: ({ getValue }) => <span className="font-mono">{fmtNum(getValue())}</span> },
    { accessorKey: "current_price", header: "Prix actuel", cell: ({ getValue }) => <span className="font-mono">{fmtNum(getValue())}</span> },
    { accessorKey: "market_value", header: "Valorisation", cell: ({ getValue }) => <span className="font-mono">{fmtEur(getValue())}</span> },
    { accessorKey: "unrealized_pnl", header: "P&L latent",
      cell: ({ getValue }) => <span className="font-mono" style={{ color: (getValue() || 0) >= 0 ? "#22c55e" : "#ef4444" }}>{fmtEur(getValue())}</span>,
    },
    { accessorKey: "unrealized_pnl_pct", header: "%",
      cell: ({ getValue }) => {
        const v = getValue();
        return (
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm" style={{ color: (v || 0) >= 0 ? "#22c55e" : "#ef4444" }}>{fmtPct(v)}</span>
            <div className="w-12 h-1.5 rounded-full" style={{ background: "#2a2a3d" }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(Math.abs(v || 0), 100)}%`, background: (v || 0) >= 0 ? "#22c55e" : "#ef4444" }} />
            </div>
          </div>
        );
      },
    },
    { accessorKey: "realized_pnl", header: "P&L réalisé",
      cell: ({ getValue }) => <span className="font-mono text-sm" style={{ color: (getValue() || 0) >= 0 ? "#22c55e" : "#ef4444" }}>{fmtEur(getValue())}</span>,
    },
    { accessorKey: "total_fees", header: "Frais", cell: ({ getValue }) => <span className="font-mono text-muted text-sm">{fmtEur(getValue())}</span> },
    { accessorKey: "weight", header: "Poids", cell: ({ getValue }) => <span className="font-mono">{getValue() != null ? `${getValue()}%` : "—"}</span> },
    { id: "actions", header: "", enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button onClick={() => setHistTicker(row.original.ticker)}
            className="p-1.5 rounded border border-subtle text-muted hover:text-accent hover:border-accent transition-colors" title="Historique">
            <Eye size={13} />
          </button>
          <button onClick={() => handleDeletePos(row.original.ticker)}
            className="p-1.5 rounded border border-subtle text-muted hover:text-negative hover:border-negative transition-colors" title="Supprimer">
            <Trash2 size={13} />
          </button>
        </div>
      ),
    },
  ], [handleDeletePos]);

  const table = useReactTable({ data: byPos, columns, state: { sorting },
    onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });

  return (
    <div className="flex flex-col gap-5">

      {/* ── Portfolio selector tabs ── */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Vue consolidée */}
        <button onClick={() => setSelectedPfId(null)}
          className="px-3 py-1.5 rounded-lg text-sm font-medium border transition-all"
          style={{ borderColor: selectedPfId == null ? "#4f7fff" : "#2a2a3d",
            background: selectedPfId == null ? "rgba(79,127,255,0.15)" : "transparent",
            color: selectedPfId == null ? "#4f7fff" : "#8888aa" }}>
          Vue consolidée
        </button>
        {portfolios.map((p) => (
          <button key={p.id} onClick={() => setSelectedPfId(p.id)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-all"
            style={{ borderColor: selectedPfId === p.id ? p.color : "#2a2a3d",
              background: selectedPfId === p.id ? p.color + "22" : "transparent",
              color: selectedPfId === p.id ? p.color : "#8888aa" }}>
            <div className="w-2.5 h-2.5 rounded-full" style={{ background: p.color }} />
            {p.name}
          </button>
        ))}
        <button onClick={() => setCreatePf(true)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm border border-dashed border-subtle text-muted hover:text-dark-text hover:border-accent transition-all">
          <Plus size={14} /> Nouveau
        </button>
      </div>

      {/* ── Mini portfolio cards (vue consolidée) ── */}
      {selectedPfId == null && portfolios.length > 0 && (
        <PortfolioMiniCards portfolios={portfolios} selectedId={null} onSelect={setSelectedPfId} />
      )}

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-4 gap-4">
        <KPICard label="Valeur totale" value={fmtEur(portfolioValue?.current_value)} loading={portfolioLoading} icon={DollarSign} />
        <KPICard label="P&L latent" value={fmtEur(portfolioValue?.total_pnl)}
          sub={fmtPct(portfolioValue?.total_pnl_pct)}
          subColor={(portfolioValue?.total_pnl || 0) >= 0 ? "#22c55e" : "#ef4444"}
          loading={portfolioLoading} icon={Activity} />
        <KPICard label="Rendement 1A" value={perf?.portfolio_return_1y != null ? fmtPct(perf.portfolio_return_1y) : "—"}
          subColor={(perf?.portfolio_return_1y || 0) >= 0 ? "#22c55e" : "#ef4444"} loading={portfolioLoading} icon={TrendingUp} />
        <KPICard label="Sharpe Ratio" value={perf?.sharpe_ratio != null ? Number(perf.sharpe_ratio).toFixed(2) : "—"} loading={portfolioLoading} icon={Shield} />
      </div>

      {/* ── History chart (only for a specific portfolio) ── */}
      {selectedPfId && (
        <PortfolioHistoryChart portfolioId={selectedPfId} color={activePf?.color || "#4f7fff"} />
      )}

      {/* ── Positions table ── */}
      <div className="card p-0 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-subtle">
          <span className="font-semibold text-sm" style={{ fontFamily: "DM Sans" }}>
            Positions ({byPos.length})
            {activePf && <span className="ml-2 text-xs px-2 py-0.5 rounded-full" style={{ background: activePf.color + "22", color: activePf.color }}>{activePf.name}</span>}
          </span>
          <button onClick={() => setModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium"
            style={{ background: activePf?.color || "#4f7fff", color: "#fff" }}>
            <Plus size={15} /> Nouvelle transaction
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} style={{ borderBottom: "1px solid #2a2a3d", background: "#0d0d15" }}>
                  {hg.headers.map((h) => (
                    <th key={h.id}
                      className="px-4 py-3 text-left text-xs text-muted uppercase tracking-wider whitespace-nowrap"
                      onClick={h.column.getToggleSortingHandler()} style={{ cursor: h.column.getCanSort() ? "pointer" : "default" }}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {portfolioLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid #2a2a3d" }}>
                    {columns.map((_, j) => <td key={j} className="px-4 py-3"><div className="skeleton h-4 w-20" /></td>)}
                  </tr>
                ))
              ) : table.getRowModel().rows.length === 0 ? (
                <tr><td colSpan={columns.length} className="text-center py-12 text-muted text-sm">
                  Aucune position. Cliquez sur "Nouvelle transaction".
                </td></tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="hover:bg-white/5 transition-colors" style={{ borderBottom: "1px solid #2a2a3d" }}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3 whitespace-nowrap">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
            {byPos.length > 0 && (
              <tfoot>
                <tr style={{ borderTop: `2px solid ${activePf?.color || "#4f7fff"}`, background: "#0d0d15" }}>
                  <td className="px-4 py-3 font-bold text-sm" colSpan={5}>Total</td>
                  <td className="px-4 py-3 font-bold font-mono">{fmtEur(portfolioValue?.current_value)}</td>
                  <td className="px-4 py-3 font-bold font-mono" style={{ color: (portfolioValue?.total_pnl || 0) >= 0 ? "#22c55e" : "#ef4444" }}>{fmtEur(portfolioValue?.total_pnl)}</td>
                  <td className="px-4 py-3 font-bold font-mono" style={{ color: (portfolioValue?.total_pnl_pct || 0) >= 0 ? "#22c55e" : "#ef4444" }}>{fmtPct(portfolioValue?.total_pnl_pct)}</td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* ── Allocation charts ── */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card"><DonutChart data={alloc?.by_sector} title="Secteurs" /></div>
        <div className="card"><DonutChart data={alloc?.by_country} title="Géographie" /></div>
        <div className="card">
          <div className="text-sm font-semibold mb-3" style={{ fontFamily: "DM Sans" }}>Devises</div>
          {alloc?.by_currency ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={Object.entries(alloc.by_currency).map(([n, v]) => ({ name: n, value: v }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3d" />
                <XAxis dataKey="name" tick={{ fill: "#8888aa", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => `${v}%`} tick={{ fill: "#8888aa", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => [`${v.toFixed(1)}%`, ""]}
                  contentStyle={{ background: "#1a1a26", border: "1px solid #2a2a3d", color: "#e8e8f0" }} />
                <Bar dataKey="value" fill={activePf?.color || "#4f7fff"} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="text-muted text-sm py-8 text-center">Aucune donnée</div>}
        </div>
      </div>

      {/* ── Onglets analyse ── */}
      <div className="card">
        <div className="flex gap-1 mb-6 border-b border-subtle pb-1">
          {[["performance","Performance"],["risk","Risque"],["dividends","Dividendes"]].map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${tab === key ? "border-b-2" : "text-muted hover:text-dark-text"}`}
              style={{ color: tab === key ? (activePf?.color || "#4f7fff") : undefined, borderColor: activePf?.color || "#4f7fff" }}>
              {label}
            </button>
          ))}
        </div>

        {tab === "performance" && (
          <div>
            <div className="grid grid-cols-4 gap-4 mb-6">
              {[["1M", perf?.portfolio_return_1m],["3M", perf?.portfolio_return_3m],["6M", perf?.portfolio_return_6m],["1A", perf?.portfolio_return_1y]].map(([label, val]) => (
                <div key={label} className="bg-elevated rounded-lg p-3 border border-subtle text-center">
                  <div className="text-xs text-muted mb-1">{label}</div>
                  <div className="font-mono text-lg" style={{ color: val == null ? "#8888aa" : val >= 0 ? "#22c55e" : "#ef4444" }}>{val != null ? fmtPct(val) : "—"}</div>
                </div>
              ))}
            </div>
            <div className="text-sm text-muted">
              Alpha: <span className="font-mono text-dark-text">{perf?.alpha != null ? fmtPct(perf.alpha * 100) : "—"}</span>
              {" · "}Beta: <span className="font-mono text-dark-text">{perf?.beta != null ? Number(perf.beta).toFixed(2) : "—"}</span>
              {" · "}Max DD: <span className="font-mono text-negative">{perf?.max_drawdown != null ? fmtPct(perf.max_drawdown) : "—"}</span>
              {" · "}Vol.: <span className="font-mono text-dark-text">{perf?.volatility_annualized != null ? `${perf.volatility_annualized}%` : "—"}</span>
            </div>
          </div>
        )}

        {tab === "risk" && (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-4 gap-4">
              {[
                ["Beta", risk?.portfolio_beta != null ? Number(risk.portfolio_beta).toFixed(2) : "—", null],
                ["Volatilité ann.", risk?.portfolio_volatility != null ? `${risk.portfolio_volatility}%` : "—", null],
                ["Max Drawdown", perf?.max_drawdown != null ? fmtPct(perf.max_drawdown) : "—", "#ef4444"],
                ["VaR 95% (1J)", risk?.var_95 != null ? `${risk.var_95}%` : "—", "#ef4444"],
              ].map(([label, val, color]) => (
                <div key={label} className="bg-elevated rounded-lg p-3 border border-subtle text-center">
                  <div className="text-xs text-muted mb-1">{label}</div>
                  <div className="font-mono text-lg" style={{ color: color || "#e8e8f0" }}>{val}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="text-sm font-semibold mb-4" style={{ fontFamily: "DM Sans" }}>Table de sensibilité</div>
              <SensitivityTable positions={byPos} portfolioValue={portfolioValue} />
            </div>
          </div>
        )}

        {tab === "dividends" && (
          <div className="text-muted text-sm py-4 text-center">
            Les dividendes sont enregistrés via une transaction de type "Dividende".
          </div>
        )}
      </div>

      {/* ── Modals ── */}
      {showModal && (
        <TransactionModal portfolioId={selectedPfId} portfolios={portfolios}
          onClose={() => setModal(false)} onSaved={() => { setModal(false); refreshPortfolio(); }} />
      )}
      {histTicker && (
        <TransactionHistory ticker={histTicker} portfolioId={selectedPfId}
          onClose={() => setHistTicker(null)} onDeleted={refreshPortfolio} />
      )}
      {showCreatePf && (
        <CreatePortfolioModal onClose={() => setCreatePf(false)} onCreated={() => { setCreatePf(false); loadPortfolios(); }} />
      )}
    </div>
  );
}
