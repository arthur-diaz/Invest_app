import React, { useState, useEffect, useCallback } from "react";
import { Plus, Trash2, Search, X, Star, TrendingUp, TrendingDown, RefreshCw } from "lucide-react";
import {
  getWatchlistGroups, createWatchlistGroup, deleteWatchlistGroup,
  getGroupItems, addItemToGroup, removeItemFromGroup, searchTicker,
} from "../api/client.js";
import DetailDrawer from "../components/screener/DetailDrawer.jsx";

/* ── Formatters ──────────────────────────────────────────────────────────── */
const fmtP   = (v) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtBig = (v) => {
  if (v == null) return "—";
  if (Math.abs(v) >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (Math.abs(v) >= 1e9)  return `${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6)  return `${(v / 1e6).toFixed(0)}M`;
  return String(v);
};

/* ── Add ticker modal ────────────────────────────────────────────────────── */
function AddTickerModal({ groupId, groupName, onClose, onAdded }) {
  const [query, setQuery]   = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding]   = useState(null);
  const [err, setErr]         = useState("");

  useEffect(() => {
    if (query.length < 2) { setResults([]); return; }
    const t = setTimeout(() => {
      searchTicker(query).then(setResults).catch(() => setResults([]));
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const handleAdd = async (ticker, name) => {
    setAdding(ticker); setErr("");
    try {
      await addItemToGroup(groupId, { ticker, name });
      onAdded();
      setQuery(""); setResults([]);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Erreur");
    } finally { setAdding(null); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }}>
      <div className="card w-full max-w-md relative" style={{ background: "#12121a" }}>
        <button onClick={onClose} className="absolute top-4 right-4 text-muted hover:text-dark-text">
          <X size={18} />
        </button>
        <h2 className="text-base font-semibold mb-4" style={{ fontFamily: "DM Sans" }}>
          Ajouter un titre — <span className="text-accent">{groupName}</span>
        </h2>
        {err && <div className="text-xs mb-3 p-2 rounded-lg" style={{ background: "rgba(239,68,68,0.1)", color: "#ef4444" }}>{err}</div>}

        <div className="relative mb-3">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            autoFocus type="text" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher ticker ou nom…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-subtle text-sm"
            style={{ background: "#1a1a26", color: "#e8e8f0" }}
          />
        </div>

        <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">
          {results.length === 0 && query.length >= 2 && (
            <div className="text-muted text-sm py-4 text-center">Aucun résultat</div>
          )}
          {results.map((r) => (
            <button key={r.ticker}
              onClick={() => handleAdd(r.ticker, r.name)}
              disabled={adding === r.ticker}
              className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-white/5 transition-colors text-left w-full"
              style={{ border: "1px solid transparent" }}>
              <div>
                <div className="font-mono text-sm font-semibold text-accent">{r.ticker}</div>
                <div className="text-xs text-muted truncate max-w-[300px]">{r.name}</div>
              </div>
              <Plus size={15} className="text-muted flex-shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Summary cards ───────────────────────────────────────────────────────── */
function GroupSummary({ items }) {
  const withChange = items.filter((i) => i.change_pct != null);
  const positive   = withChange.filter((i) => i.change_pct >= 0).length;
  const negative   = withChange.filter((i) => i.change_pct < 0).length;
  const avgChange  = withChange.length
    ? withChange.reduce((s, i) => s + i.change_pct, 0) / withChange.length
    : null;
  const best  = withChange.length ? withChange.reduce((a, b) => b.change_pct > a.change_pct ? b : a) : null;
  const worst = withChange.length ? withChange.reduce((a, b) => b.change_pct < a.change_pct ? b : a) : null;

  return (
    <div className="grid grid-cols-4 gap-3">
      {[
        ["Titres", String(items.length), null],
        ["Var. moy.", avgChange != null ? fmtPct(avgChange) : "—", avgChange],
        ["Meilleur", best ? `${best.ticker} ${fmtPct(best.change_pct)}` : "—", best?.change_pct],
        ["Pire",     worst ? `${worst.ticker} ${fmtPct(worst.change_pct)}` : "—", worst?.change_pct],
      ].map(([label, value, pct]) => (
        <div key={label} className="card py-3">
          <div className="text-xs text-muted uppercase tracking-wider mb-1">{label}</div>
          <div className="font-mono text-base font-semibold"
            style={{ color: pct == null ? "#e8e8f0" : pct >= 0 ? "#22c55e" : "#ef4444" }}>
            {value}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Main page ───────────────────────────────────────────────────────────── */
export default function Watchlist() {
  const [groups, setGroups]         = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [items, setItems]           = useState([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [showAddModal, setShowAddModal]   = useState(false);
  const [selectedStock, setSelectedStock] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null); // group id to confirm

  const loadGroups = useCallback(async () => {
    const data = await getWatchlistGroups().catch(() => []);
    setGroups(data);
    if (data.length > 0 && !selectedId) setSelectedId(data[0].id);
  }, [selectedId]);

  const loadItems = useCallback(async (id) => {
    if (!id) return;
    setLoadingItems(true);
    const data = await getGroupItems(id).catch(() => []);
    setItems(data);
    setLoadingItems(false);
  }, []);

  useEffect(() => { loadGroups(); }, []);
  useEffect(() => { if (selectedId) loadItems(selectedId); else setItems([]); }, [selectedId]);

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);
    try {
      const g = await createWatchlistGroup(newGroupName.trim());
      setNewGroupName("");
      await loadGroups();
      setSelectedId(g.id);
    } catch (e) {
      alert(e?.response?.data?.detail || "Erreur");
    } finally { setCreatingGroup(false); }
  };

  const handleDeleteGroup = async (id) => {
    await deleteWatchlistGroup(id).catch(() => {});
    if (selectedId === id) setSelectedId(null);
    await loadGroups();
    setConfirmDelete(null);
  };

  const handleRemoveItem = async (itemId) => {
    await removeItemFromGroup(selectedId, itemId).catch(() => {});
    loadItems(selectedId);
    loadGroups();
  };

  const selectedGroup = groups.find((g) => g.id === selectedId);

  return (
    <div className="flex gap-5 h-[calc(100vh-120px)]">

      {/* ── Left: groups list ── */}
      <div className="w-64 flex-shrink-0 flex flex-col gap-3">
        {/* Create new group */}
        <div className="card p-3 flex flex-col gap-2">
          <div className="text-xs text-muted uppercase tracking-wider">Nouvelle watchlist</div>
          <input
            type="text" value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreateGroup()}
            placeholder="ex: Tech, CAC 40…"
            className="w-full px-3 py-1.5 rounded-lg border border-subtle text-sm"
            style={{ background: "#1a1a26", color: "#e8e8f0" }}
          />
          <button onClick={handleCreateGroup} disabled={creatingGroup || !newGroupName.trim()}
            className="w-full py-1.5 rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-40"
            style={{ background: "#4f7fff", color: "#fff" }}>
            <Plus size={14} /> Créer
          </button>
        </div>

        {/* Group list */}
        <div className="card p-2 flex flex-col gap-1 flex-1 overflow-y-auto">
          {groups.length === 0 ? (
            <div className="text-muted text-xs py-4 text-center">Aucune watchlist.<br />Créez-en une ci-dessus.</div>
          ) : (
            groups.map((g) => (
              <div key={g.id}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-all group ${
                  selectedId === g.id ? "bg-accent/15 border border-accent/30" : "hover:bg-white/5 border border-transparent"
                }`}
                onClick={() => setSelectedId(g.id)}>
                <div className="flex items-center gap-2 min-w-0">
                  <Star size={13} style={{ color: selectedId === g.id ? "#4f7fff" : "#8888aa", flexShrink: 0 }} />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: selectedId === g.id ? "#4f7fff" : "#e8e8f0" }}>
                      {g.name}
                    </div>
                    <div className="text-xs text-muted">{g.count} titre{g.count !== 1 ? "s" : ""}</div>
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); setConfirmDelete(g.id); }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-muted hover:text-negative transition-all">
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ── Right: items ── */}
      <div className="flex-1 flex flex-col gap-4 min-w-0">
        {!selectedGroup ? (
          <div className="flex items-center justify-center h-full text-muted flex-col gap-3">
            <Star size={32} className="opacity-30" />
            <span className="text-sm">Sélectionnez ou créez une watchlist</span>
          </div>
        ) : (
          <>
            {/* Group header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold" style={{ fontFamily: "DM Sans" }}>{selectedGroup.name}</h2>
                <span className="text-xs text-muted">{items.length} titre{items.length !== 1 ? "s" : ""}</span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => loadItems(selectedId)}
                  className="p-2 rounded-lg border border-subtle text-muted hover:text-dark-text transition-colors">
                  <RefreshCw size={15} />
                </button>
                <button onClick={() => setShowAddModal(true)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium"
                  style={{ background: "#4f7fff", color: "#fff" }}>
                  <Plus size={15} /> Ajouter un titre
                </button>
              </div>
            </div>

            {/* Summary */}
            {items.length > 0 && <GroupSummary items={items} />}

            {/* Table */}
            <div className="card p-0 overflow-hidden flex-1">
              <div className="overflow-auto h-full">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ background: "#0d0d15", borderBottom: "1px solid #2a2a3d" }}>
                      {["Ticker", "Nom", "Prix", "Var. J", "Market Cap", "P/E", "Div.", "52S haut", "52S bas", ""].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs text-muted uppercase tracking-wider whitespace-nowrap font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loadingItems ? (
                      Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i} style={{ borderBottom: "1px solid #2a2a3d" }}>
                          {Array.from({ length: 9 }).map((_, j) => (
                            <td key={j} className="px-4 py-3"><div className="skeleton h-4 w-20" /></td>
                          ))}
                          <td />
                        </tr>
                      ))
                    ) : items.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="text-center py-12 text-muted">
                          Aucun titre dans cette watchlist. Cliquez sur "Ajouter un titre".
                        </td>
                      </tr>
                    ) : (
                      items.map((item) => (
                        <tr key={item.id}
                          onClick={() => setSelectedStock(item)}
                          className="hover:bg-white/5 transition-colors cursor-pointer"
                          style={{ borderBottom: "1px solid #2a2a3d",
                            background: selectedStock?.id === item.id ? "rgba(79,127,255,0.06)" : undefined }}>
                          <td className="px-4 py-3">
                            <span className="font-mono font-semibold text-accent">{item.ticker}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-sm truncate max-w-[140px] block">{item.name || "—"}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-mono">{fmtP(item.price)}</span>
                            {item.currency && item.currency !== "USD" && (
                              <span className="text-xs text-muted ml-1">{item.currency}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-mono" style={{ color: item.change_pct == null ? "#8888aa" : item.change_pct >= 0 ? "#22c55e" : "#ef4444" }}>
                              {fmtPct(item.change_pct)}
                            </span>
                          </td>
                          <td className="px-4 py-3"><span className="font-mono">{fmtBig(item.market_cap)}</span></td>
                          <td className="px-4 py-3"><span className="font-mono">{item.pe_ratio != null ? Number(item.pe_ratio).toFixed(1) : "—"}</span></td>
                          <td className="px-4 py-3">
                            <span className="font-mono">
                              {item.dividend_yield != null ? `${(item.dividend_yield * 100).toFixed(2)}%` : "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3"><span className="font-mono">{fmtP(item.week_52_high)}</span></td>
                          <td className="px-4 py-3"><span className="font-mono">{fmtP(item.week_52_low)}</span></td>
                          <td className="px-4 py-3">
                            <button
                              onClick={(e) => { e.stopPropagation(); handleRemoveItem(item.id); }}
                              className="p-1.5 rounded border border-subtle text-muted hover:text-negative hover:border-negative transition-colors">
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Modals ── */}
      {showAddModal && selectedGroup && (
        <AddTickerModal
          groupId={selectedId}
          groupName={selectedGroup.name}
          onClose={() => setShowAddModal(false)}
          onAdded={() => { loadItems(selectedId); loadGroups(); setShowAddModal(false); }}
        />
      )}

      {confirmDelete != null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }}>
          <div className="card w-80" style={{ background: "#12121a" }}>
            <div className="text-base font-semibold mb-2" style={{ fontFamily: "DM Sans" }}>Supprimer la watchlist ?</div>
            <p className="text-sm text-muted mb-5">
              Cette action supprimera la watchlist et tous ses titres. Irréversible.
            </p>
            <div className="flex gap-3">
              <button onClick={() => handleDeleteGroup(confirmDelete)}
                className="flex-1 py-2 rounded-lg text-sm font-semibold" style={{ background: "#ef4444", color: "#fff" }}>
                Supprimer
              </button>
              <button onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2 rounded-lg border border-subtle text-sm text-muted">
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedStock && (
        <DetailDrawer
          asset={selectedStock}
          asset_type="stock"
          onClose={() => setSelectedStock(null)}
          extraActions={
            <button
              onClick={(e) => { e.stopPropagation(); handleRemoveItem(selectedStock.id); setSelectedStock(null); }}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border border-subtle text-muted hover:text-negative hover:border-negative transition-colors">
              <Trash2 size={14} /> Retirer
            </button>
          }
        />
      )}
    </div>
  );
}
