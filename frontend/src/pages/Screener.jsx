import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  getFilteredRowModel,
  flexRender,
} from "@tanstack/react-table";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine,
} from "recharts";
import {
  Search, ChevronUp, ChevronDown, ChevronsUpDown,
  Plus, Check, AlertCircle, Download, X, Star,
  TrendingUp, TrendingDown, Minus, SlidersHorizontal,
} from "lucide-react";
import { useAppStore } from "../store/index.js";
import {
  getHistory, getFundamentals, getTechnical, createTransaction,
  getWatchlistGroups, addItemToGroup, createWatchlistGroup,
  getEtfTaxonomy,
} from "../api/client.js";
import { debounce } from "../utils/debounce.js";
import StockDetailDrawer from "../components/stock/StockDetailDrawer.jsx";

/* ─── Formatters ─────────────────────────────────────────────────────────── */
const fmtPrice = (v) => v == null ? "—" : Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct   = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`;
const fmtBig   = (v) => {
  if (v == null) return "—";
  if (Math.abs(v) >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (Math.abs(v) >= 1e9)  return `${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6)  return `${(v / 1e6).toFixed(0)}M`;
  return String(v);
};
const fmtNum   = (v, dec = 2) => v == null ? "—" : Number(v).toFixed(dec);

/* ─── Constants ──────────────────────────────────────────────────────────── */
const COUNTRIES = [
  { code: "United States",   flag: "🇺🇸" },
  { code: "United Kingdom",  flag: "🇬🇧" },
  { code: "Germany",         flag: "🇩🇪" },
  { code: "France",          flag: "🇫🇷" },
  { code: "Japan",           flag: "🇯🇵" },
  { code: "Canada",          flag: "🇨🇦" },
  { code: "India",           flag: "🇮🇳" },
  { code: "Hong Kong",       flag: "🇭🇰" },
  { code: "Argentina",       flag: "🇦🇷" },
  { code: "Australia",       flag: "🇦🇺" },
  { code: "Austria",         flag: "🇦🇹" },
  { code: "Bahrain",         flag: "🇧🇭" },
  { code: "Bangladesh",      flag: "🇧🇩" },
  { code: "Belgium",         flag: "🇧🇪" },
  { code: "Brazil",          flag: "🇧🇷" },
  { code: "Bulgaria",        flag: "🇧🇬" },
  { code: "Chile",           flag: "🇨🇱" },
  { code: "Colombia",        flag: "🇨🇴" },
  { code: "Croatia",         flag: "🇭🇷" },
  { code: "Cyprus",          flag: "🇨🇾" },
  { code: "Czech Republic",  flag: "🇨🇿" },
  { code: "Denmark",         flag: "🇩🇰" },
  { code: "Egypt",           flag: "🇪🇬" },
  { code: "Estonia",         flag: "🇪🇪" },
  { code: "Finland",         flag: "🇫🇮" },
  { code: "Greece",          flag: "🇬🇷" },
  { code: "Hungary",         flag: "🇭🇺" },
  { code: "Iceland",         flag: "🇮🇸" },
  { code: "Indonesia",       flag: "🇮🇩" },
  { code: "Ireland",         flag: "🇮🇪" },
  { code: "Israel",          flag: "🇮🇱" },
  { code: "Italy",           flag: "🇮🇹" },
  { code: "Kenya",           flag: "🇰🇪" },
  { code: "Kuwait",          flag: "🇰🇼" },
  { code: "Latvia",          flag: "🇱🇻" },
  { code: "Lithuania",       flag: "🇱🇹" },
  { code: "Luxembourg",      flag: "🇱🇺" },
  { code: "Mainland China",  flag: "🇨🇳" },
  { code: "Malaysia",        flag: "🇲🇾" },
  { code: "Mexico",          flag: "🇲🇽" },
  { code: "Morocco",         flag: "🇲🇦" },
  { code: "Netherlands",     flag: "🇳🇱" },
  { code: "New Zealand",     flag: "🇳🇿" },
  { code: "Nigeria",         flag: "🇳🇬" },
  { code: "Norway",          flag: "🇳🇴" },
  { code: "Pakistan",        flag: "🇵🇰" },
  { code: "Peru",            flag: "🇵🇪" },
  { code: "Philippines",     flag: "🇵🇭" },
  { code: "Poland",          flag: "🇵🇱" },
  { code: "Portugal",        flag: "🇵🇹" },
  { code: "Qatar",           flag: "🇶🇦" },
  { code: "Romania",         flag: "🇷🇴" },
  { code: "Russia",          flag: "🇷🇺" },
  { code: "Saudi Arabia",    flag: "🇸🇦" },
  { code: "Serbia",          flag: "🇷🇸" },
  { code: "Singapore",       flag: "🇸🇬" },
  { code: "Slovakia",        flag: "🇸🇰" },
  { code: "Slovenia",        flag: "🇸🇮" },
  { code: "South Africa",    flag: "🇿🇦" },
  { code: "South Korea",     flag: "🇰🇷" },
  { code: "Spain",           flag: "🇪🇸" },
  { code: "Sri Lanka",       flag: "🇱🇰" },
  { code: "Sweden",          flag: "🇸🇪" },
  { code: "Switzerland",     flag: "🇨🇭" },
  { code: "Taiwan",          flag: "🇹🇼" },
  { code: "Thailand",        flag: "🇹🇭" },
  { code: "Tunisia",         flag: "🇹🇳" },
  { code: "Turkey",          flag: "🇹🇷" },
  { code: "UAE",             flag: "🇦🇪" },
  { code: "Venezuela",       flag: "🇻🇪" },
  { code: "Vietnam",         flag: "🇻🇳" },
];
// Noms exacts retournés par TradingView
const SECTORS = [
  "Commercial Services",
  "Communications",
  "Consumer Durables",
  "Consumer Non-Durables",
  "Consumer Services",
  "Distribution Services",
  "Electronic Technology",
  "Energy Minerals",
  "Finance",
  "Government",
  "Health Services",
  "Health Technology",
  "Industrial Services",
  "Miscellaneous",
  "Non-Energy Minerals",
  "Process Industries",
  "Producer Manufacturing",
  "Retail Trade",
  "Technology Services",
  "Transportation",
  "Utilities",
];
const INDUSTRIES_BY_SECTOR = {
  "Commercial Services": [
    "Advertising/Marketing Services",
    "Commercial Printing/Forms",
    "Financial Publishing/Services",
    "Miscellaneous Commercial Services",
    "Personnel Services",
    "Services to the Health Industry",
  ],
  "Communications": [
    "Cable/Satellite TV",
    "Major Telecommunications",
    "Media Conglomerates",
    "Specialty Telecommunications",
    "Telecommunications Equipment",
    "Wireless Telecommunications",
  ],
  "Consumer Durables": [
    "Apparel/Footwear",
    "Auto Parts: OEM",
    "Automotive Aftermarket",
    "Electronics/Appliances",
    "Home Furnishings",
    "Motor Vehicles",
    "Recreational Products",
  ],
  "Consumer Non-Durables": [
    "Beverages: Alcoholic",
    "Beverages: Non-Alcoholic",
    "Food: Major Diversified",
    "Food: Meat/Fish/Dairy",
    "Food: Specialty/Candy",
    "Household/Personal Care",
    "Tobacco",
  ],
  "Consumer Services": [
    "Casinos/Gaming",
    "Hotels/Resorts/Cruise Lines",
    "Movies/Entertainment",
    "Other Consumer Services",
    "Other Consumer Specialties",
    "Restaurants",
  ],
  "Distribution Services": [
    "Catalog/Specialty Distribution",
    "Electronics Distributors",
    "Food Distributors",
    "Medical Distributors",
    "Wholesale Distributors",
  ],
  "Electronic Technology": [
    "Computer Communications",
    "Computer Peripherals",
    "Computer Processing Hardware",
    "Electronic Components",
    "Electronic Equipment/Instruments",
    "Electronic Production Equipment",
    "Semiconductors",
    "Telecommunications Equipment",
  ],
  "Energy Minerals": [
    "Coal",
    "Contract Drilling",
    "Integrated Oil",
    "Oil & Gas Pipelines",
    "Oil & Gas Production",
    "Oil Refining/Marketing",
    "Oilfield Services/Equipment",
  ],
  "Finance": [
    "Finance/Rental/Leasing",
    "Financial Conglomerates",
    "Insurance Brokers/Services",
    "Investment Banks/Brokers",
    "Investment Managers",
    "Investment Trusts/Mutual Funds",
    "Life/Health Insurance",
    "Major Banks",
    "Multi-Line Insurance",
    "Property/Casualty Insurance",
    "Real Estate Investment Trusts",
    "Regional Banks",
    "Savings Banks",
    "Specialty Insurance",
  ],
  "Government": [
    "General Government",
  ],
  "Health Services": [
    "Hospital/Nursing Management",
    "Managed Health Care",
    "Medical/Nursing Services",
    "Services to the Health Industry",
  ],
  "Health Technology": [
    "Biotechnology",
    "Medical Specialties",
    "Pharmaceuticals: Generic",
    "Pharmaceuticals: Major",
    "Pharmaceuticals: Other",
  ],
  "Industrial Services": [
    "Engineering & Construction",
    "Environmental Services",
    "Industrial Conglomerates",
    "Miscellaneous Manufacturing",
  ],
  "Miscellaneous": [
    "Consumer Sundries",
    "Miscellaneous",
  ],
  "Non-Energy Minerals": [
    "Aluminum",
    "Construction Materials",
    "Forest Products",
    "Other Metals/Minerals",
    "Precious Metals",
    "Steel",
  ],
  "Process Industries": [
    "Agricultural Commodities/Milling",
    "Chemicals: Agricultural",
    "Chemicals: Major Diversified",
    "Chemicals: Specialty",
    "Containers/Packaging",
    "Pulp & Paper",
  ],
  "Producer Manufacturing": [
    "Aerospace & Defense",
    "Building Products",
    "Electrical Products",
    "Industrial Machinery",
    "Industrial Specialties",
    "Metal Fabrication",
    "Office Equipment/Supplies",
    "Tools & Hardware",
    "Trucks/Construction/Farm Machinery",
  ],
  "Retail Trade": [
    "Apparel/Footwear Retail",
    "Department Stores",
    "Discount Stores",
    "Drugstore Chains",
    "Electronics/Appliance Stores",
    "Food Retail",
    "Home Improvement Chains",
    "Internet Retail",
    "Specialty Stores",
  ],
  "Technology Services": [
    "Data Processing Services",
    "Information Technology Services",
    "Internet Software/Services",
    "Packaged Software",
  ],
  "Transportation": [
    "Air Freight/Couriers",
    "Airlines",
    "Marine Shipping",
    "Other Transportation",
    "Railroads",
    "Trucking",
  ],
  "Utilities": [
    "Alternative Power Generation",
    "Electric Utilities",
    "Gas Distributors",
    "Water Utilities",
  ],
};
/* Fallback côté client quand yf_ticker absent (cache ancien sans ce champ) */
const COUNTRY_YF_SUFFIX = {
  "France": ".PA", "Germany": ".DE", "United Kingdom": ".L",
  "Netherlands": ".AS", "Belgium": ".BR", "Portugal": ".LS",
  "Spain": ".MC", "Italy": ".MI", "Switzerland": ".SW",
  "Japan": ".T", "Canada": ".TO", "Australia": ".AX",
  "Hong Kong": ".HK", "Sweden": ".ST", "Norway": ".OL",
  "Denmark": ".CO", "Finland": ".HE", "Austria": ".VI",
  "Singapore": ".SI", "United States": "",
};

const PERIODS = [
  { label: "1S", period: "5d",  interval: "1d" },
  { label: "1M", period: "1mo", interval: "1d" },
  { label: "3M", period: "3mo", interval: "1d" },
  { label: "6M", period: "6mo", interval: "1d" },
  { label: "1A", period: "1y",  interval: "1d" },
  { label: "5A", period: "5y",  interval: "1wk" },
];

/* ─── Badge PEA ──────────────────────────────────────────────────────────── */
function PEABadge({ eligible, confidence, reason }) {
  let label, bg, color;
  if (eligible === true && confidence === "high") {
    label = "PEA ✓"; bg = "rgba(34,197,94,0.15)"; color = "#22c55e";
  } else if (eligible === true && confidence === "medium") {
    label = "PEA ?"; bg = "rgba(245,158,11,0.15)"; color = "#f59e0b";
  } else if (eligible === false) {
    label = "—"; bg = "rgba(136,136,170,0.08)"; color = "#8888aa";
  } else {
    label = "?"; bg = "rgba(136,136,170,0.08)"; color = "#8888aa";
  }
  const amfUrl = "https://www.amf-france.org/fr/espace-epargnants/investir-les-bons-reflexes/comprendre-les-placements/plan-depargne-en-actions-pea";
  return (
    <span
      title={reason ? `${reason}\n\nⓘ Vérifiez auprès de votre courtier.` : ""}
      className="text-xs px-2 py-0.5 rounded-full font-mono font-medium cursor-help whitespace-nowrap"
      style={{ background: bg, color }}
    >
      {label}
    </span>
  );
}

/* ─── Small shared components ────────────────────────────────────────────── */
function MA200Badge({ above }) {
  if (above === null || above === undefined)
    return <span className="text-muted font-mono text-xs">—</span>;
  return (
    <span className="text-xs px-2 py-0.5 rounded-full font-mono font-medium whitespace-nowrap"
      style={{ background: above ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)", color: above ? "#22c55e" : "#ef4444" }}>
      {above ? "↑ MA200" : "↓ MA200"}
    </span>
  );
}

function RSIBadge({ value }) {
  if (value == null) return <span className="text-muted font-mono">—</span>;
  const v = Number(value);
  const color = v > 70 ? "#ef4444" : v < 30 ? "#22c55e" : "#8888aa";
  const bg    = v > 70 ? "rgba(239,68,68,0.15)" : v < 30 ? "rgba(34,197,94,0.15)" : "rgba(136,136,170,0.15)";
  return (
    <span className="font-mono text-xs px-2 py-0.5 rounded-full" style={{ color, background: bg }}>
      {v.toFixed(0)}
    </span>
  );
}

function WatchlistButton({ ticker, name }) {
  const [open, setOpen]       = useState(false);
  const [groups, setGroups]   = useState([]);
  const [newName, setNewName] = useState("");
  const [added, setAdded]     = useState({}); // groupId → 'ok'|'exists'|'err'
  const [creating, setCreating] = useState(false);
  const ref = useRef(null);

  // Fermer au clic extérieur
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  // Charger les groupes à l'ouverture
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
    } catch (e) {
      console.error(e);
    } finally { setCreating(false); }
  };

  return (
    <div className="relative" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="p-1.5 rounded border border-subtle transition-colors"
        style={{ color: "#8888aa" }}
        title="Ajouter à une watchlist"
      >
        <Star size={14} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-8 z-50 rounded-xl border border-subtle shadow-2xl"
          style={{ width: 220, background: "#1a1a26", minWidth: 180 }}
        >
          <div className="px-3 py-2 text-xs text-muted border-b border-subtle">
            Ajouter à une watchlist
          </div>

          <div className="py-1 max-h-48 overflow-y-auto">
            {groups.length === 0 ? (
              <div className="px-3 py-3 text-xs text-muted text-center">
                Aucune watchlist existante
              </div>
            ) : (
              groups.map((g) => {
                const st = added[g.id];
                return (
                  <button
                    key={g.id}
                    onClick={() => handleAdd(g.id)}
                    disabled={st === "ok" || st === "exists"}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-white/5 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Star size={12} style={{ color: "#4f7fff", flexShrink: 0 }} />
                      <span className="truncate">{g.name}</span>
                    </div>
                    {st === "ok"     && <Check size={13} style={{ color: "#22c55e", flexShrink: 0 }} />}
                    {st === "exists" && <span className="text-xs" style={{ color: "#f59e0b" }}>Déjà présent</span>}
                    {st === "err"    && <AlertCircle size={13} style={{ color: "#ef4444", flexShrink: 0 }} />}
                  </button>
                );
              })
            )}
          </div>

          {/* Créer nouvelle watchlist */}
          <div className="px-2 py-2 border-t border-subtle">
            <div className="flex gap-1.5">
              <input
                autoFocus
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                placeholder="Nouvelle watchlist…"
                className="flex-1 px-2 py-1 rounded-lg text-xs border border-subtle"
                style={{ background: "#12121a", color: "#e8e8f0" }}
              />
              <button
                onClick={handleCreate}
                disabled={!newName.trim() || creating}
                className="px-2 py-1 rounded-lg text-xs font-medium disabled:opacity-40"
                style={{ background: "#4f7fff", color: "#fff" }}
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniSparkline({ ticker }) {
  const [data, setData] = useState([]);
  useEffect(() => {
    // On utilise le ticker tel quel — dans la sparkline le ticker vient de
    // row.original.yf_ticker (déjà résolu côté backend)
    getHistory(ticker, "1mo", "1d")
      .then((d) => setData((d.data || []).map((r) => ({ v: r.Close })).filter((r) => r.v != null)))
      .catch(() => {});
  }, [ticker]);
  if (!data.length) return <div className="w-16 h-8 skeleton" />;
  const color = (data.at(-1)?.v ?? 0) >= (data[0]?.v ?? 0) ? "#22c55e" : "#ef4444";
  return (
    <ResponsiveContainer width={64} height={32}>
      <LineChart data={data}><Line type="monotone" dataKey="v" stroke={color} dot={false} strokeWidth={1.5} /></LineChart>
    </ResponsiveContainer>
  );
}

/* ─── RSI Gauge ──────────────────────────────────────────────────────────── */
function RSIGauge({ value }) {
  if (value == null) return <span className="text-muted text-sm">—</span>;
  const v = Number(value);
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
      <div className="h-2 rounded-full" style={{ background: "#2a2a3d", position: "relative" }}>
        {/* zones */}
        <div className="absolute inset-y-0 rounded-full" style={{ left: 0, width: "30%", background: "rgba(34,197,94,0.15)" }} />
        <div className="absolute inset-y-0 rounded-full" style={{ left: "70%", right: 0, background: "rgba(239,68,68,0.15)" }} />
        {/* needle */}
        <div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white"
          style={{ left: `calc(${pct}% - 6px)`, background: color, transition: "left 0.4s ease" }} />
      </div>
    </div>
  );
}

/* ─── Quick add to portfolio mini-form ───────────────────────────────────── */
function QuickAddForm({ ticker, name, currentPrice, onClose }) {
  const [qty, setQty]     = useState("");
  const [price, setPrice] = useState(currentPrice ? String(currentPrice.toFixed(2)) : "");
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
    <div className="flex items-center gap-2 text-positive text-sm py-2">
      <Check size={16} /> Position ajoutée au portefeuille !
    </div>
  );

  return (
    <div className="flex flex-col gap-3 p-4 rounded-xl border border-subtle" style={{ background: "#1a1a26" }}>
      <div className="text-sm font-semibold">Ajouter au portefeuille</div>
      {err && <div className="text-xs text-negative">{err}</div>}
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="text-xs text-muted block mb-1">Quantité</label>
          <input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-subtle text-sm font-mono"
            style={{ background: "#12121a", color: "#e8e8f0" }} placeholder="ex: 10" />
        </div>
        <div className="flex-1">
          <label className="text-xs text-muted block mb-1">Prix d'achat</label>
          <input type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-subtle text-sm font-mono"
            style={{ background: "#12121a", color: "#e8e8f0" }} />
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={submit} disabled={loading}
          className="flex-1 py-2 rounded-lg text-sm font-semibold"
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

/* ─── Chart tooltip ──────────────────────────────────────────────────────── */
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const v = payload[0]?.value;
  return (
    <div className="custom-tooltip">
      <div className="text-xs text-muted mb-0.5">{label}</div>
      <div className="font-mono font-semibold">{fmtPrice(v)}</div>
    </div>
  );
}

/* -- hook : ferme le panel au clic extérieur et focus l'input à l'ouverture -- */
function useDropdown() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    // requestAnimationFrame garantit le focus APRÈS que le DOM est peint
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => { document.removeEventListener("mousedown", h); cancelAnimationFrame(id); };
  }, [open]);

  return { open, setOpen, containerRef, inputRef };
}

/* -- MultiSelectDropdown -- */
function MultiSelectDropdown({ selected, onChange, options, placeholder, minWidth = 160 }) {
  const { open, setOpen, containerRef, inputRef } = useDropdown();
  const [search, setSearch] = useState("");

  useEffect(() => { if (!open) setSearch(""); }, [open]);

  const label = selected.length === 0 ? placeholder
    : selected.length === 1 ? selected[0]
    : `${selected.length} sélectionnés`;

  const filtered = search.trim()
    ? options.filter((o) => o.toLowerCase().includes(search.toLowerCase()))
    : options;

  return (
    <div className="relative" ref={containerRef}>
      <button onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-all"
        style={{ borderColor: selected.length ? "#4f7fff55" : "#2a2a3d",
          background: selected.length ? "rgba(79,127,255,0.1)" : "#12121a",
          color: selected.length ? "#4f7fff" : "#e8e8f0", minWidth }}>
        <span className="flex-1 text-left truncate text-sm">{label}</span>
        <ChevronDown size={13} className="text-muted flex-shrink-0" />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 rounded-xl border border-subtle flex flex-col"
          style={{ background: "#1a1a26", width: Math.max(minWidth, 240),
            maxHeight: 340, boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
          <div className="p-2 border-b border-subtle flex-shrink-0">
            <input
              ref={inputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Rechercher…"
              autoComplete="off"
              className="w-full px-2 py-1.5 rounded-lg text-xs border border-subtle"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }}
            />
          </div>
          <div className="p-1 overflow-y-auto flex-1">
            {!search && (
              <button onClick={() => { onChange([]); setOpen(false); }}
                className="w-full text-left px-3 py-2 text-xs text-muted hover:bg-white/5 rounded-lg">
                {placeholder}
              </button>
            )}
            {filtered.length === 0 && (
              <div className="px-3 py-2 text-xs text-muted">Aucun résultat</div>
            )}
            {filtered.map((opt) => {
              const active = selected.includes(opt);
              return (
                <button key={opt}
                  onClick={() => onChange(active ? selected.filter((s) => s !== opt) : [...selected, opt])}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-sm hover:bg-white/5 rounded-lg"
                  style={{ color: active ? "#4f7fff" : "#e8e8f0" }}>
                  <span className="text-left">{opt}</span>
                  {active && <Check size={13} className="flex-shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* -- CountryDropdown -- */
function CountryDropdown({ selected, onChange }) {
  const { open, setOpen, containerRef, inputRef } = useDropdown();
  const [search, setSearch] = useState("");

  useEffect(() => { if (!open) setSearch(""); }, [open]);

  const label = selected.length === 0 ? "Tous les pays"
    : selected.length === 1 ? selected[0]
    : `${selected.length} pays`;

  const filtered = search.trim()
    ? COUNTRIES.filter(({ code }) => code.toLowerCase().includes(search.toLowerCase()))
    : COUNTRIES;

  return (
    <div className="relative" ref={containerRef}>
      <button onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-all"
        style={{ borderColor: selected.length ? "#4f7fff55" : "#2a2a3d",
          background: selected.length ? "rgba(79,127,255,0.1)" : "#12121a",
          color: selected.length ? "#4f7fff" : "#e8e8f0", minWidth: 140 }}>
        <span className="flex-1 text-left truncate text-sm">{label}</span>
        <ChevronDown size={13} className="text-muted flex-shrink-0" />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 rounded-xl border border-subtle flex flex-col"
          style={{ background: "#1a1a26", width: 220, maxHeight: 320,
            boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
          <div className="p-2 border-b border-subtle flex-shrink-0">
            <input
              ref={inputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Rechercher…"
              autoComplete="off"
              className="w-full px-2 py-1.5 rounded-lg text-xs border border-subtle"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }}
            />
          </div>
          <div className="p-1 overflow-y-auto flex-1">
            {!search && (
              <button onClick={() => { onChange([]); setOpen(false); }}
                className="w-full text-left px-3 py-2 text-xs text-muted hover:bg-white/5 rounded-lg">
                Tous les pays
              </button>
            )}
            {filtered.length === 0 && (
              <div className="px-3 py-2 text-xs text-muted">Aucun résultat</div>
            )}
            {filtered.map(({ code, flag }) => {
              const active = selected.includes(code);
              return (
                <button key={code}
                  onClick={() => onChange(active ? selected.filter((c) => c !== code) : [...selected, code])}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-sm hover:bg-white/5 rounded-lg"
                  style={{ color: active ? "#4f7fff" : "#e8e8f0" }}>
                  <span>{flag} {code}</span>
                  {active && <Check size={13} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* -- ColumnToggle -- */
function ColumnToggle({ optCols, visible, onToggle }) {
  const { open, setOpen, containerRef } = useDropdown();
  return (
    <div className="relative" ref={containerRef}>
      <button onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-subtle text-sm transition-colors"
        style={{ color: visible.length ? "#4f7fff" : "#8888aa",
          borderColor: visible.length ? "#4f7fff55" : undefined }}>
        <SlidersHorizontal size={14} />
        Colonnes {visible.length ? `(+${visible.length})` : ""}
      </button>
      {open && (
        <div className="absolute top-full right-0 mt-1 z-50 rounded-xl border border-subtle p-1"
          style={{ background: "#1a1a26", minWidth: 160, boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
          {optCols.map(({ key, label }) => (
            <label key={key}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg hover:bg-white/5 cursor-pointer select-none text-sm"
              style={{ color: visible.includes(key) ? "#4f7fff" : "#e8e8f0" }}>
              <input type="checkbox" checked={visible.includes(key)} onChange={() => onToggle(key)} className="w-3.5 h-3.5" />
              {label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/* -- StockFilterBar -- */
function StockFilterBar({ filters, onChange, onApply, onReset, count, loading }) {
  const [advanced, setAdvanced] = useState(false);
  const hasAdvanced = !!(filters.market_cap_min || filters.market_cap_max || filters.pe_max
    || filters.dividend_yield_min || filters.rsi_min || filters.rsi_max);

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CountryDropdown selected={filters.countries || []}
          onChange={(val) => onChange({ ...filters, countries: val })} />

        <MultiSelectDropdown
          selected={filters.sectors || []}
          onChange={(val) => {
            const newInds = (filters.industries || []).filter((ind) =>
              val.length === 0 || val.some((s) => (INDUSTRIES_BY_SECTOR[s] || []).includes(ind))
            );
            onChange({ ...filters, sectors: val.length ? val : undefined, industries: newInds.length ? newInds : undefined });
          }}
          options={SECTORS}
          placeholder="Tous secteurs"
          minWidth={160}
        />

        {(() => {
          const activeSectors = filters.sectors || [];
          const availableIndustries = activeSectors.length === 0
            ? Object.values(INDUSTRIES_BY_SECTOR).flat().sort()
            : [...new Set(activeSectors.flatMap((s) => INDUSTRIES_BY_SECTOR[s] || []))].sort();
          return (
            <MultiSelectDropdown
              selected={filters.industries || []}
              onChange={(val) => onChange({ ...filters, industries: val.length ? val : undefined })}
              options={availableIndustries}
              placeholder="Toutes industries"
              minWidth={180}
            />
          );
        })()}

        <div className="h-6 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />

        <label className="flex items-center gap-1.5 cursor-pointer select-none text-sm px-3 py-2 rounded-lg border transition-all"
          style={{ borderColor: filters.pea_eligible ? "#22c55e55" : "#2a2a3d",
            background: filters.pea_eligible ? "rgba(34,197,94,0.1)" : "transparent",
            color: filters.pea_eligible ? "#22c55e" : "#8888aa" }}>
          <input type="checkbox" checked={!!filters.pea_eligible}
            onChange={(e) => onChange({ ...filters, pea_eligible: e.target.checked || undefined })}
            className="w-3.5 h-3.5" />
          PEA
        </label>

        <label className="flex items-center gap-1.5 cursor-pointer select-none text-sm px-3 py-2 rounded-lg border transition-all"
          style={{ borderColor: filters.above_ma200 ? "#4f7fff55" : "#2a2a3d",
            background: filters.above_ma200 ? "rgba(79,127,255,0.1)" : "transparent",
            color: filters.above_ma200 ? "#4f7fff" : "#8888aa" }}>
          <input type="checkbox" checked={!!filters.above_ma200}
            onChange={(e) => onChange({ ...filters, above_ma200: e.target.checked || undefined })}
            className="w-3.5 h-3.5" />
          ↑ MA200
        </label>

        <button onClick={() => setAdvanced((v) => !v)}
          className="flex items-center gap-1 px-3 py-2 rounded-lg border text-xs transition-all"
          style={{ borderColor: (advanced || hasAdvanced) ? "#4f7fff55" : "#2a2a3d",
            color: (advanced || hasAdvanced) ? "#4f7fff" : "#8888aa" }}>
          Avancé {hasAdvanced ? "●" : ""}
          <ChevronDown size={12} style={{ transform: advanced ? "rotate(180deg)" : undefined, transition: "transform 0.2s" }} />
        </button>

        <div className="flex-1" />
        {count > 0 && <span className="text-xs text-muted font-mono">{count} résultat{count > 1 ? "s" : ""}</span>}
        <button onClick={onReset} title="Réinitialiser" className="p-2 rounded-lg border border-subtle text-muted hover:text-dark-text transition-colors">
          <X size={14} />
        </button>
        <button onClick={onApply} disabled={loading}
          className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
          style={{ background: "#4f7fff", color: "#fff" }}>
          {loading ? "…" : "Appliquer"}
        </button>
      </div>

      {advanced && (
        <div className="flex flex-wrap items-end gap-4 mt-3 pt-3 border-t border-subtle">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted whitespace-nowrap">Cap. (Md€)</span>
            <input type="number" min="0" step="0.1" placeholder="Min"
              value={filters._capMinDisplay ?? ""}
              onChange={(e) => { const n = e.target.value; onChange({ ...filters, _capMinDisplay: n, market_cap_min: n ? Number(n) * 1e9 : undefined }); }}
              className="w-20 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
            <span className="text-muted text-xs">—</span>
            <input type="number" min="0" step="0.1" placeholder="Max"
              value={filters._capMaxDisplay ?? ""}
              onChange={(e) => { const n = e.target.value; onChange({ ...filters, _capMaxDisplay: n, market_cap_max: n ? Number(n) * 1e9 : undefined }); }}
              className="w-20 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">P/E ≤</span>
            <input type="number" min="0" step="1" placeholder="25"
              value={filters.pe_max ?? ""}
              onChange={(e) => onChange({ ...filters, pe_max: e.target.value ? Number(e.target.value) : undefined })}
              className="w-20 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">Div. ≥</span>
            <input type="number" min="0" step="0.5" placeholder="3"
              value={filters.dividend_yield_min ?? ""}
              onChange={(e) => onChange({ ...filters, dividend_yield_min: e.target.value ? Number(e.target.value) : undefined })}
              className="w-16 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
            <span className="text-muted text-xs">%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">RSI</span>
            <input type="number" min="0" max="100" placeholder="Min"
              value={filters.rsi_min ?? ""}
              onChange={(e) => onChange({ ...filters, rsi_min: e.target.value ? Number(e.target.value) : undefined })}
              className="w-16 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
            <span className="text-muted text-xs">—</span>
            <input type="number" min="0" max="100" placeholder="Max"
              value={filters.rsi_max ?? ""}
              onChange={(e) => onChange({ ...filters, rsi_max: e.target.value ? Number(e.target.value) : undefined })}
              className="w-16 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
          </div>
          {filters.pea_eligible && (
            <span className="text-xs text-muted italic">⚠ Heuristique PEA — vérifiez auprès de votre courtier.</span>
          )}
        </div>
      )}
    </div>
  );
}


/* -- EtfFilterBar -- */
function EtfFilterBar({ filters, onChange, taxonomy, onApply, onReset, count, loading }) {
  const [advanced, setAdvanced] = useState(false);
  const hasAdvanced = !!(filters.rsi_min || filters.rsi_max);

  const assetClasses = Object.keys(taxonomy).sort();

  const availableCategories = useMemo(() => {
    const acs = filters.asset_classes || [];
    const src = acs.length ? acs.map((ac) => taxonomy[ac] || {}) : Object.values(taxonomy);
    return [...new Set(src.flatMap((ac) => Object.keys(ac)))].sort();
  }, [filters.asset_classes, taxonomy]);

  const availableFocuses = useMemo(() => {
    const acs  = filters.asset_classes  || [];
    const cats = filters.categories     || [];
    const src  = acs.length
      ? acs.flatMap((ac) => cats.length
          ? cats.map((cat) => taxonomy[ac]?.[cat] || {})
          : Object.values(taxonomy[ac] || {}))
      : Object.values(taxonomy).flatMap((ac) => cats.length
          ? cats.map((cat) => ac[cat] || {})
          : Object.values(ac));
    return [...new Set(src.flatMap((c) => Object.keys(c)))].sort();
  }, [filters.asset_classes, filters.categories, taxonomy]);

  const availableNiches = useMemo(() => {
    const acs  = filters.asset_classes  || [];
    const cats = filters.categories     || [];
    const focs = filters.focuses        || [];
    const src  = acs.length
      ? acs.flatMap((ac) => cats.length
          ? cats.flatMap((cat) => focs.length
              ? focs.map((foc) => taxonomy[ac]?.[cat]?.[foc] || [])
              : Object.values(taxonomy[ac]?.[cat] || {}))
          : Object.values(taxonomy[ac] || {}).flatMap((cat) => focs.length
              ? focs.map((foc) => cat[foc] || [])
              : Object.values(cat)))
      : Object.values(taxonomy).flatMap((ac) => Object.values(ac).flatMap((cat) =>
          focs.length ? focs.map((foc) => cat[foc] || []) : Object.values(cat)));
    return [...new Set(src.flat())].sort();
  }, [filters.asset_classes, filters.categories, filters.focuses, taxonomy]);

  const filterChildren = (children, available) =>
    (children || []).filter((v) => available.includes(v));

  const onAssetClassChange = (val) => {
    const newCats  = filterChildren(filters.categories, val.length === 0
      ? availableCategories
      : [...new Set(val.flatMap((ac) => Object.keys(taxonomy[ac] || {})))]);
    onChange({ ...filters, asset_classes: val.length ? val : undefined,
      categories: newCats.length ? newCats : undefined,
      focuses: undefined, niches: undefined });
  };

  const onCategoryChange = (val) => {
    onChange({ ...filters, categories: val.length ? val : undefined,
      focuses: undefined, niches: undefined });
  };

  const onFocusChange = (val) => {
    onChange({ ...filters, focuses: val.length ? val : undefined, niches: undefined });
  };

  const FilterCheckbox = ({ field, label, color = "#4f7fff" }) => (
    <label className="flex items-center gap-1.5 cursor-pointer select-none text-sm px-3 py-2 rounded-lg border transition-all"
      style={{ borderColor: filters[field] ? `${color}55` : "#2a2a3d",
        background: filters[field] ? `${color}1a` : "transparent",
        color: filters[field] ? color : "#8888aa" }}>
      <input type="checkbox" checked={!!filters[field]}
        onChange={(e) => onChange({ ...filters, [field]: e.target.checked || undefined })}
        className="w-3.5 h-3.5" />
      {label}
    </label>
  );

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CountryDropdown selected={filters.countries || []}
          onChange={(val) => onChange({ ...filters, countries: val })} />

        <div className="h-6 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />

        <MultiSelectDropdown selected={filters.asset_classes || []} onChange={onAssetClassChange}
          options={assetClasses} placeholder="Asset Class" minWidth={150} />
        <MultiSelectDropdown selected={filters.categories || []} onChange={onCategoryChange}
          options={availableCategories} placeholder="Catégorie" minWidth={150} />
        <MultiSelectDropdown selected={filters.focuses || []} onChange={onFocusChange}
          options={availableFocuses} placeholder="Focus" minWidth={140} />
        <MultiSelectDropdown selected={filters.niches || []}
          onChange={(val) => onChange({ ...filters, niches: val.length ? val : undefined })}
          options={availableNiches} placeholder="Niche" minWidth={140} />

        <div className="h-6 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />

        <FilterCheckbox field="pea_eligible" label="PEA" color="#22c55e" />
        <FilterCheckbox field="above_ma200" label="↑ MA200" />

        <button onClick={() => setAdvanced((v) => !v)}
          className="flex items-center gap-1 px-3 py-2 rounded-lg border text-xs transition-all"
          style={{ borderColor: (advanced || hasAdvanced) ? "#4f7fff55" : "#2a2a3d",
            color: (advanced || hasAdvanced) ? "#4f7fff" : "#8888aa" }}>
          Avancé {hasAdvanced ? "●" : ""}
          <ChevronDown size={12} style={{ transform: advanced ? "rotate(180deg)" : undefined, transition: "transform 0.2s" }} />
        </button>

        <div className="flex-1" />
        {count > 0 && <span className="text-xs text-muted font-mono">{count} résultat{count > 1 ? "s" : ""}</span>}
        <button onClick={onReset} title="Réinitialiser" className="p-2 rounded-lg border border-subtle text-muted hover:text-dark-text transition-colors">
          <X size={14} />
        </button>
        <button onClick={onApply} disabled={loading}
          className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
          style={{ background: "#4f7fff", color: "#fff" }}>
          {loading ? "…" : "Appliquer"}
        </button>
      </div>

      {advanced && (
        <div className="flex flex-wrap items-end gap-4 mt-3 pt-3 border-t border-subtle">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">RSI</span>
            <input type="number" min="0" max="100" placeholder="Min"
              value={filters.rsi_min ?? ""}
              onChange={(e) => onChange({ ...filters, rsi_min: e.target.value ? Number(e.target.value) : undefined })}
              className="w-16 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
            <span className="text-muted text-xs">—</span>
            <input type="number" min="0" max="100" placeholder="Max"
              value={filters.rsi_max ?? ""}
              onChange={(e) => onChange({ ...filters, rsi_max: e.target.value ? Number(e.target.value) : undefined })}
              className="w-16 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center"
              style={{ background: "#0a0a0f", color: "#e8e8f0" }} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Main Screener page ─────────────────────────────────────────────────── */
export default function Screener() {
  const { screenerResults, screenerCount, screenerLoading, runScreener, runEtfScreener, clearScreenerResults } = useAppStore();
  const [assetType, setAssetType]       = useState("stock");
  const [stockFilters, setStockFilters] = useState({});
  const [etfFilters, setEtfFilters]     = useState({});
  const [etfTaxonomy, setEtfTaxonomy]   = useState({});
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting]           = useState([]);
  const [selectedStock, setSelectedStock] = useState(null);

  useEffect(() => {
    getEtfTaxonomy().then(setEtfTaxonomy).catch(() => {});
  }, []);

  const debouncedSearch = useCallback(debounce((val) => setGlobalFilter(val), 300), []);

  const handleStockApply = () => {
    const params = { ...stockFilters };
    if (stockFilters.countries?.length === 1) params.country = stockFilters.countries[0];
    delete params.countries;
    if (stockFilters.sectors?.length) params.sector = stockFilters.sectors.join(",");
    delete params.sectors;
    if (stockFilters.industries?.length) params.industry = stockFilters.industries.join(",");
    delete params.industries;
    delete params._capMinDisplay;
    delete params._capMaxDisplay;
    runScreener(params);
  };

  const handleEtfApply = () => {
    const p = {};
    if (etfFilters.countries?.length === 1) p.country = etfFilters.countries[0];
    if (etfFilters.asset_classes?.length)   p.asset_class = etfFilters.asset_classes.join(",");
    if (etfFilters.categories?.length)      p.category = etfFilters.categories.join(",");
    if (etfFilters.focuses?.length)         p.focus = etfFilters.focuses.join(",");
    if (etfFilters.niches?.length)          p.niche = etfFilters.niches.join(",");
    if (etfFilters.rsi_min != null) p.rsi_min = etfFilters.rsi_min;
    if (etfFilters.rsi_max != null) p.rsi_max = etfFilters.rsi_max;
    if (etfFilters.above_ma200) p.above_ma200 = etfFilters.above_ma200;
    if (etfFilters.pea_eligible) p.pea_eligible = etfFilters.pea_eligible;
    runEtfScreener(p);
  };

  const handleApply = assetType === "stock" ? handleStockApply : handleEtfApply;
  const handleReset = () => {
    if (assetType === "stock") { setStockFilters({}); runScreener({}); }
    else { setEtfFilters({}); runEtfScreener({}); }
  };

  const [visibleOptCols, setVisibleOptCols] = useState(() => {
    try { return JSON.parse(localStorage.getItem("screener_visible_cols") || "[]"); }
    catch { return []; }
  });
  const toggleOptCol = (key) => setVisibleOptCols((prev) => {
    const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
    localStorage.setItem("screener_visible_cols", JSON.stringify(next));
    return next;
  });

  const fmtPerfCol = (v) => {
    if (v == null) return <span className="font-mono text-muted">—</span>;
    const n = Number(v);
    return (
      <span className="font-mono font-medium" style={{ color: n >= 0 ? "#22c55e" : "#ef4444" }}>
        {n >= 0 ? "↗" : "↘"} {Math.abs(n).toFixed(2)}%
      </span>
    );
  };

  const OPT_COL_DEFS = {
    perf_w:   { accessorKey: "perf_w",   header: "Perf. 1S", cell: ({ getValue }) => fmtPerfCol(getValue()) },
    perf_3m:  { accessorKey: "perf_3m",  header: "Perf. 3M", cell: ({ getValue }) => fmtPerfCol(getValue()) },
    perf_6m:  { accessorKey: "perf_6m",  header: "Perf. 6M", cell: ({ getValue }) => fmtPerfCol(getValue()) },
    perf_5y:  { accessorKey: "perf_5y",  header: "Perf. 5A", cell: ({ getValue }) => fmtPerfCol(getValue()) },
    pb_ratio: { accessorKey: "pb_ratio", header: "P/B",       cell: ({ getValue }) => <span className="font-mono">{getValue() != null ? Number(getValue()).toFixed(1) : "—"}</span> },
    beta:     { accessorKey: "beta",     header: "Beta",      cell: ({ getValue }) => <span className="font-mono">{getValue() != null ? Number(getValue()).toFixed(2) : "—"}</span> },
    volume:   { accessorKey: "volume",   header: "Volume",    cell: ({ getValue }) => <span className="font-mono">{fmtBig(getValue())}</span> },
  };
  const OPT_COL_LIST = [
    { key: "perf_w",   label: "Perf. 1S" },
    { key: "perf_3m",  label: "Perf. 3M" },
    { key: "perf_6m",  label: "Perf. 6M" },
    { key: "perf_5y",  label: "Perf. 5A" },
    { key: "pb_ratio", label: "P/B" },
    { key: "beta",     label: "Beta" },
    { key: "volume",   label: "Volume" },
  ];

  const stockColumns = useMemo(() => {
    const fixed = [
      { accessorKey: "ticker", header: "Ticker", cell: ({ getValue }) => <span className="font-mono font-semibold text-accent">{getValue()}</span> },
      { accessorKey: "name",   header: "Nom",    cell: ({ getValue }) => <span className="truncate max-w-[160px] block text-sm" style={{ color: "#e8e8f0" }}>{getValue() || "—"}</span> },
      { accessorKey: "country", header: "Pays",  cell: ({ getValue }) => <span className="text-sm">{getValue() || "—"}</span> },
      { id: "pea", header: "PEA", enableSorting: false, cell: ({ row }) => <PEABadge eligible={row.original.pea_eligible} confidence={row.original.pea_confidence} reason={row.original.pea_reason} /> },
      { accessorKey: "sector",   header: "Secteur",   cell: ({ getValue }) => <span className="text-sm truncate max-w-[120px] block">{getValue() || "—"}</span> },
      { accessorKey: "industry", header: "Industrie", cell: ({ getValue }) => <span className="text-sm truncate max-w-[140px] block">{getValue() || "—"}</span> },
      { accessorKey: "price",      header: "Prix",    cell: ({ getValue }) => <span className="font-mono">{fmtPrice(getValue())}</span> },
      { accessorKey: "change_pct", header: "Var. J",  cell: ({ getValue }) => fmtPerfCol(getValue()) },
      { accessorKey: "perf_1m",    header: "Perf. 1M", cell: ({ getValue }) => fmtPerfCol(getValue()) },
      { accessorKey: "perf_1y",    header: "Perf. 1A", cell: ({ getValue }) => fmtPerfCol(getValue()) },
      { accessorKey: "market_cap", header: "Mkt Cap",  cell: ({ getValue }) => <span className="font-mono">{fmtBig(getValue())}</span> },
      { accessorKey: "pe_ratio",   header: "P/E",      cell: ({ getValue }) => <span className="font-mono">{getValue() != null ? Number(getValue()).toFixed(1) : "—"}</span> },
      { accessorKey: "dividend_yield", header: "Div.", cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono">{v != null ? `${Number(v).toFixed(2)}%` : "—"}</span>; } },
      { accessorKey: "rsi",        header: "RSI",  cell: ({ getValue }) => <RSIBadge value={getValue()} /> },
      { accessorKey: "above_ma200", header: "MA200", cell: ({ getValue }) => <MA200Badge above={getValue()} /> },
    ];
    const optional = visibleOptCols.map((k) => OPT_COL_DEFS[k]).filter(Boolean);
    const tail = [
      { id: "sparkline", header: "Cours", enableSorting: false, cell: ({ row }) => {
        const s = row.original;
        const t = s.yf_ticker || (s.country && COUNTRY_YF_SUFFIX[s.country] ? s.ticker + COUNTRY_YF_SUFFIX[s.country] : s.ticker);
        return <MiniSparkline ticker={t} />;
      }},
      { id: "actions", header: "", enableSorting: false, cell: ({ row }) => <div onClick={(e) => e.stopPropagation()}><WatchlistButton ticker={row.original.ticker} name={row.original.name} /></div> },
    ];
    return [...fixed, ...optional, ...tail];
  }, [visibleOptCols]);

  const etfColumns = useMemo(() => {
    const fmtPerfCell = (v) => v == null ? "—"
      : <span className="font-mono" style={{ color: v >= 0 ? "#22c55e" : "#ef4444" }}>{v >= 0 ? "+" : ""}{Number(v).toFixed(2)}%</span>;
    return [
      { accessorKey: "ticker", header: "Ticker", cell: ({ getValue }) => <span className="font-mono font-semibold text-accent">{getValue()}</span> },
      { accessorKey: "name",   header: "Nom",    cell: ({ getValue }) => <span className="truncate max-w-[180px] block text-sm" style={{ color: "#e8e8f0" }}>{getValue() || "—"}</span> },
      { accessorKey: "country", header: "Domicile", cell: ({ getValue }) => <span className="text-sm">{getValue() || "—"}</span> },
      { accessorKey: "market",  header: "Marché",   cell: ({ getValue }) => <span className="text-sm">{getValue() || "—"}</span> },
      { accessorKey: "asset_class", header: "Asset Class", cell: ({ getValue }) => <span className="text-xs truncate max-w-[120px] block">{getValue() || "—"}</span> },
      { accessorKey: "category",    header: "Catégorie", cell: ({ getValue }) => <span className="text-xs truncate max-w-[140px] block">{getValue() || "—"}</span> },
      { accessorKey: "focus",       header: "Focus",     cell: ({ getValue }) => <span className="text-xs truncate max-w-[120px] block">{getValue() || "—"}</span> },
      { accessorKey: "niche",       header: "Niche",     cell: ({ getValue }) => <span className="text-xs truncate max-w-[120px] block">{getValue() || "—"}</span> },
      { accessorKey: "price",        header: "Prix",   cell: ({ getValue }) => <span className="font-mono">{fmtPrice(getValue())}</span> },
      { accessorKey: "change_pct",   header: "Var. J", cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono" style={{ color: v == null ? "#8888aa" : v >= 0 ? "#22c55e" : "#ef4444" }}>{fmtPct(v)}</span>; } },
      { accessorKey: "rsi",        header: "RSI",  cell: ({ getValue }) => <RSIBadge value={getValue()} /> },
      { accessorKey: "above_ma200", header: "MA200", cell: ({ getValue }) => <MA200Badge above={getValue()} /> },
      {
        id: "pea", header: "PEA", enableSorting: false,
        cell: ({ row }) => <PEABadge eligible={row.original.pea_eligible} confidence={row.original.pea_confidence} reason={row.original.pea_reason} />,
      },
      {
        id: "etf-actions", header: "", enableSorting: false,
        cell: ({ row }) => <div onClick={(e) => e.stopPropagation()}><WatchlistButton ticker={row.original.ticker} name={row.original.name} /></div>,
      },
    ];
  }, []);

  const columns = assetType === "stock" ? stockColumns : etfColumns;

  const table = useReactTable({
    data: screenerResults,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  const exportCSV = () => {
    const headers = ["ticker", "name", "country", "sector", "price", "change_pct", "market_cap", "pe_ratio", "dividend_yield", "rsi", "above_ma200"];
    const rows = screenerResults.map((r) => headers.map((h) => r[h] ?? "").join(","));
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "screener.csv" });
    a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Toggle Actions / ETF */}
      <div className="flex rounded-lg border border-subtle overflow-hidden self-start">
        {[["stock", "Actions"], ["etf", "ETF"]].map(([type, lbl]) => (
          <button key={type}
            onClick={() => { setAssetType(type); clearScreenerResults(); }}
            className="px-5 py-2 text-sm font-semibold transition-all"
            style={{ background: assetType === type ? "#4f7fff" : "#12121a",
              color: assetType === type ? "#fff" : "#8888aa" }}>
            {lbl}
          </button>
        ))}
      </div>

      {/* Filter bar conditionnel */}
      {assetType === "stock" ? (
        <StockFilterBar filters={stockFilters} onChange={setStockFilters} onApply={handleApply} onReset={handleReset} count={screenerCount} loading={screenerLoading} />
      ) : (
        <EtfFilterBar filters={etfFilters} onChange={setEtfFilters} taxonomy={etfTaxonomy} onApply={handleApply} onReset={handleReset} count={screenerCount} loading={screenerLoading} />
      )}

      {/* Table — pleine largeur */}
      <div className="flex flex-col gap-4 min-w-0">
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input type="text" placeholder="Rechercher ticker ou nom…"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-subtle text-sm"
              style={{ background: "#12121a", color: "#e8e8f0" }}
              onChange={(e) => debouncedSearch(e.target.value)} />
          </div>
          {assetType === "stock" && (
            <ColumnToggle optCols={OPT_COL_LIST} visible={visibleOptCols} onToggle={toggleOptCol} />
          )}
          <button onClick={exportCSV}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-subtle text-sm text-muted hover:text-dark-text transition-colors">
            <Download size={15} /> Export CSV
          </button>
        </div>

        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} style={{ borderBottom: "1px solid #2a2a3d", background: "#0d0d15" }}>
                    {hg.headers.map((h) => (
                      <th key={h.id}
                        className="px-4 py-3 text-left text-xs text-muted uppercase tracking-wider font-medium whitespace-nowrap"
                        onClick={h.column.getToggleSortingHandler()}
                        style={{ cursor: h.column.getCanSort() ? "pointer" : "default" }}>
                        <div className="flex items-center gap-1">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {h.column.getCanSort() && (
                            h.column.getIsSorted() === "asc"  ? <ChevronUp size={12} /> :
                            h.column.getIsSorted() === "desc" ? <ChevronDown size={12} /> :
                            <ChevronsUpDown size={12} className="opacity-40" />
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {screenerLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} style={{ borderBottom: "1px solid #2a2a3d" }}>
                      {columns.map((_, j) => <td key={j} className="px-4 py-3"><div className="skeleton h-4 w-20" /></td>)}
                    </tr>
                  ))
                ) : table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="text-center py-12 text-muted">
                      {screenerResults.length === 0 ? "Appliquez des filtres pour rechercher des instruments" : "Aucun résultat"}
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => {
                    const orig = row.original;
                    // Résoudre le ticker yfinance ici pour garantir que le drawer utilise le bon
                    const yfSuffix = COUNTRY_YF_SUFFIX[orig.country] ?? "";
                    const resolvedTicker = orig.yf_ticker || (orig.ticker + yfSuffix);
                    return (
                    <tr key={row.id}
                      onClick={() => setSelectedStock({ ...orig, ticker: resolvedTicker, display_ticker: orig.ticker })}
                      className="hover:bg-white/5 transition-colors cursor-pointer"
                      style={{
                        borderBottom: "1px solid #2a2a3d",
                        background: selectedStock?.display_ticker === orig.ticker ? "rgba(79,127,255,0.06)" : undefined,
                      }}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-2.5 whitespace-nowrap">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-subtle text-sm text-muted">
            <div>Page {table.getState().pagination.pageIndex + 1} / {table.getPageCount() || 1}</div>
            <div className="flex items-center gap-2">
              <select value={table.getState().pagination.pageSize}
                onChange={(e) => table.setPageSize(Number(e.target.value))}
                className="border border-subtle rounded px-2 py-1 text-xs"
                style={{ background: "#1a1a26", color: "#e8e8f0" }}>
                {[25, 50, 100].map((n) => <option key={n} value={n}>{n}/page</option>)}
              </select>
              <button onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} className="px-2 py-1 rounded border border-subtle disabled:opacity-30">←</button>
              <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} className="px-2 py-1 rounded border border-subtle disabled:opacity-30">→</button>
            </div>
          </div>
        </div>
      </div>

      {/* Detail drawer */}
      {selectedStock && (
        <StockDetailDrawer stock={selectedStock} onClose={() => setSelectedStock(null)} />
      )}
    </div>
  );
}
