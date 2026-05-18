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
import EtfDetailDrawer  from "../components/stock/EtfDetailDrawer.jsx";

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
        className="p-1 rounded border border-subtle transition-colors"
        style={{ color: "#8888aa" }}
        title="Ajouter à une watchlist"
      >
        <Star size={12} />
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

function MiniSparkline({ ticker, compact }) {
  const [data, setData] = useState([]);
  useEffect(() => {
    // On utilise le ticker tel quel — dans la sparkline le ticker vient de
    // row.original.yf_ticker (déjà résolu côté backend)
    getHistory(ticker, "1mo", "1d")
      .then((d) => setData((d.data || []).map((r) => ({ v: r.Close })).filter((r) => r.v != null)))
      .catch(() => {});
  }, [ticker]);
  const w = compact ? 44 : 64;
  const h = compact ? 22 : 32;
  if (!data.length) return <div className="skeleton" style={{ width: w, height: h }} />;
  const color = (data.at(-1)?.v ?? 0) >= (data[0]?.v ?? 0) ? "#22c55e" : "#ef4444";
  return (
    <ResponsiveContainer width={w} height={h}>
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
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition-all"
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
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition-all"
        style={{ borderColor: selected.length ? "#4f7fff55" : "#2a2a3d",
          background: selected.length ? "rgba(79,127,255,0.1)" : "#12121a",
          color: selected.length ? "#4f7fff" : "#e8e8f0", minWidth: 120 }}>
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
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-subtle text-xs transition-colors"
        style={{ color: visible.length ? "#4f7fff" : "#8888aa",
          borderColor: visible.length ? "#4f7fff55" : undefined }}>
        <SlidersHorizontal size={12} />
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
function StockFilterBar({ filters, onChange, onApply, onReset, count, loading, leadingSlot, bottomToolbar }) {
  const inp = "w-full px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center";
  const inpStyle = { background: "#0a0a0f", color: "#e8e8f0" };
  const inpHalf = "w-full min-w-0 px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center";

  return (
    <div className="card p-3">
      {/* Ligne 1 : dropdowns + actions */}
      <div className="flex flex-wrap items-center gap-2">
        {leadingSlot}
        {leadingSlot && <div className="h-5 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />}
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

        <div className="h-5 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />

        <label className="flex items-center gap-1 cursor-pointer select-none text-xs px-2.5 py-1.5 rounded-lg border transition-all"
          style={{ borderColor: filters.pea_eligible ? "#22c55e55" : "#2a2a3d",
            background: filters.pea_eligible ? "rgba(34,197,94,0.1)" : "transparent",
            color: filters.pea_eligible ? "#22c55e" : "#8888aa" }}>
          <input type="checkbox" checked={!!filters.pea_eligible}
            onChange={(e) => onChange({ ...filters, pea_eligible: e.target.checked || undefined })}
            className="w-3 h-3" />
          PEA
        </label>

        <label className="flex items-center gap-1 cursor-pointer select-none text-xs px-2.5 py-1.5 rounded-lg border transition-all"
          style={{ borderColor: filters.above_ma200 ? "#4f7fff55" : "#2a2a3d",
            background: filters.above_ma200 ? "rgba(79,127,255,0.1)" : "transparent",
            color: filters.above_ma200 ? "#4f7fff" : "#8888aa" }}>
          <input type="checkbox" checked={!!filters.above_ma200}
            onChange={(e) => onChange({ ...filters, above_ma200: e.target.checked || undefined })}
            className="w-3 h-3" />
          ↑ MA200
        </label>

        <div className="flex-1" />
        {count > 0 && <span className="text-[11px] text-muted font-mono">{count} résultat{count > 1 ? "s" : ""}</span>}
        <button onClick={onReset} title="Réinitialiser" className="p-1.5 rounded-lg border border-subtle text-muted hover:text-dark-text transition-colors">
          <X size={12} />
        </button>
        <button onClick={onApply} disabled={loading}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
          style={{ background: "#4f7fff", color: "#fff" }}>
          {loading ? "…" : "Appliquer"}
        </button>
      </div>

      {/* Ligne 2 : toggles + sliders en grille (toujours visibles) */}
      <div className="grid mt-2 pt-2 border-t border-subtle gap-x-4 gap-y-2"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
        {/* Cap min */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Cap. min (Md€)</span>
          <input type="number" min="0" step="0.1" placeholder="ex: 1"
            value={filters._capMinDisplay ?? ""}
            onChange={(e) => { const n = e.target.value; onChange({ ...filters, _capMinDisplay: n, market_cap_min: n ? Number(n) * 1e9 : undefined }); }}
            className={inp} style={inpStyle} />
        </div>
        {/* Cap max */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Cap. max (Md€)</span>
          <input type="number" min="0" step="0.1" placeholder="ex: 500"
            value={filters._capMaxDisplay ?? ""}
            onChange={(e) => { const n = e.target.value; onChange({ ...filters, _capMaxDisplay: n, market_cap_max: n ? Number(n) * 1e9 : undefined }); }}
            className={inp} style={inpStyle} />
        </div>
        {/* P/E max */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">P/E max</span>
          <input type="number" min="0" step="1" placeholder="ex: 25"
            value={filters.pe_max ?? ""}
            onChange={(e) => onChange({ ...filters, pe_max: e.target.value ? Number(e.target.value) : undefined })}
            className={inp} style={inpStyle} />
        </div>
        {/* Div Yield min */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Div. Yield ≥ (%)</span>
          <input type="number" min="0" step="0.5" placeholder="ex: 3"
            value={filters.dividend_yield_min ?? ""}
            onChange={(e) => onChange({ ...filters, dividend_yield_min: e.target.value ? Number(e.target.value) : undefined })}
            className={inp} style={inpStyle} />
        </div>
        {/* RSI range */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">RSI (min — max)</span>
          <div className="flex items-center gap-1">
            <input type="number" min="0" max="100" placeholder="Min"
              value={filters.rsi_min ?? ""}
              onChange={(e) => onChange({ ...filters, rsi_min: e.target.value ? Number(e.target.value) : undefined })}
              className={inpHalf} style={inpStyle} />
            <span className="text-muted text-xs flex-shrink-0">—</span>
            <input type="number" min="0" max="100" placeholder="Max"
              value={filters.rsi_max ?? ""}
              onChange={(e) => onChange({ ...filters, rsi_max: e.target.value ? Number(e.target.value) : undefined })}
              className={inpHalf} style={inpStyle} />
          </div>
        </div>
        {/* Signal TradingView */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Signal technique</span>
          <select value={filters.recommend_filter || ""}
            onChange={(e) => onChange({ ...filters, recommend_filter: e.target.value || undefined })}
            className="w-full px-2 py-1.5 rounded border border-subtle text-xs"
            style={{ background: "#0a0a0f", color: filters.recommend_filter ? "#4f7fff" : "#e8e8f0", borderColor: filters.recommend_filter ? "#4f7fff55" : undefined }}>
            <option value="">Tous</option>
            <option value="BUY_PLUS">Achat +</option>
            <option value="STRONG_BUY">Fort achat</option>
          </select>
        </div>
      </div>

      {filters.pea_eligible && (
        <div className="mt-2 text-[11px] text-muted italic">⚠ Heuristique PEA — vérifiez auprès de votre courtier.</div>
      )}
      {bottomToolbar}
    </div>
  );
}


/* -- EtfFilterBar -- */
const ETF_REGIONS = [
  "Asia-Pacific",
  "Developed markets",
  "Emerging markets",
  "Europe",
  "Frontier markets",
  "Global",
  "Global Ex-U.S.",
  "Latin America",
  "Middle East & Africa",
  "North America",
];

function Toggle3({ value, onChange, labels }) {
  // labels = [labelTous, labelOui, labelNon], value = null | true | false
  const opts = [[null, labels[0]], [true, labels[1]], [false, labels[2]]];
  return (
    <div className="flex w-full rounded-lg border border-subtle overflow-hidden">
      {opts.map(([v, lbl]) => (
        <button key={String(v)} onClick={() => onChange(v)}
          className="flex-1 min-w-0 px-2 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap"
          style={{ background: value === v ? "#4f7fff" : "#12121a", color: value === v ? "#fff" : "#8888aa" }}>
          {lbl}
        </button>
      ))}
    </div>
  );
}

function EtfFilterBar({ filters, onChange, taxonomy, onApply, onReset, count, loading, leadingSlot, bottomToolbar }) {
  const assetClasses = Object.keys(taxonomy).sort();

  // Focus disponibles selon les asset classes sélectionnées
  const availableFocuses = useMemo(() => {
    const acs = filters.asset_classes || [];
    const src = acs.length ? acs.map((ac) => taxonomy[ac] || {}) : Object.values(taxonomy);
    return [...new Set(src.flatMap((ac) => Object.values(ac).flatMap((cat) => Object.keys(cat))))].sort();
  }, [filters.asset_classes, taxonomy]);

  // Niches disponibles selon les focuses sélectionnés
  const availableNiches = useMemo(() => {
    const acs  = filters.asset_classes || [];
    const focs = filters.focuses       || [];
    const src  = acs.length
      ? acs.flatMap((ac) => Object.values(taxonomy[ac] || {}))
      : Object.values(taxonomy).flatMap((ac) => Object.values(ac));
    const all = src.flatMap((cat) =>
      focs.length ? focs.flatMap((f) => cat[f] || []) : Object.values(cat).flat()
    );
    return [...new Set(all)].sort();
  }, [filters.asset_classes, filters.focuses, taxonomy]);

  const inp = "w-full px-2 py-1.5 rounded border border-subtle text-xs font-mono text-center";
  const inpStyle = { background: "#0a0a0f", color: "#e8e8f0" };

  return (
    <div className="card p-3">
      {/* Ligne 1 : dropdowns + actions */}
      <div className="flex flex-wrap items-center gap-2">
        {leadingSlot}
        {leadingSlot && <div className="h-5 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />}
        <CountryDropdown selected={filters.countries || []}
          onChange={(val) => onChange({ ...filters, countries: val })} />
        <div className="h-5 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />
        <MultiSelectDropdown selected={filters.asset_classes || []}
          onChange={(val) => onChange({ ...filters, asset_classes: val.length ? val : undefined, focuses: undefined, niches: undefined })}
          options={assetClasses} placeholder="Asset Class" minWidth={150} />
        <MultiSelectDropdown selected={filters.focuses || []}
          onChange={(val) => onChange({ ...filters, focuses: val.length ? val : undefined, niches: undefined })}
          options={availableFocuses} placeholder="Focus" minWidth={140} />
        <MultiSelectDropdown selected={filters.niches || []}
          onChange={(val) => onChange({ ...filters, niches: val.length ? val : undefined })}
          options={availableNiches} placeholder="Niche" minWidth={140} />
        <MultiSelectDropdown selected={filters.regions || []}
          onChange={(val) => onChange({ ...filters, regions: val.length ? val : undefined })}
          options={ETF_REGIONS} placeholder="Région" minWidth={140} />

        <div className="h-5 w-px flex-shrink-0" style={{ background: "#2a2a3d" }} />

        <label className="flex items-center gap-1 cursor-pointer select-none text-xs px-2.5 py-1.5 rounded-lg border transition-all"
          style={{ borderColor: filters.pea_eligible ? "#22c55e55" : "#2a2a3d",
            background: filters.pea_eligible ? "rgba(34,197,94,0.1)" : "transparent",
            color: filters.pea_eligible ? "#22c55e" : "#8888aa" }}>
          <input type="checkbox" checked={!!filters.pea_eligible}
            onChange={(e) => onChange({ ...filters, pea_eligible: e.target.checked || undefined })}
            className="w-3 h-3" />
          PEA
        </label>

        <label className="flex items-center gap-1 cursor-pointer select-none text-xs px-2.5 py-1.5 rounded-lg border transition-all"
          style={{ borderColor: filters.above_ma200 ? "#4f7fff55" : "#2a2a3d",
            background: filters.above_ma200 ? "rgba(79,127,255,0.1)" : "transparent",
            color: filters.above_ma200 ? "#4f7fff" : "#8888aa" }}>
          <input type="checkbox" checked={!!filters.above_ma200}
            onChange={(e) => onChange({ ...filters, above_ma200: e.target.checked || undefined })}
            className="w-3 h-3" />
          ↑ MA200
        </label>

        <div className="flex-1" />
        {count > 0 && <span className="text-[11px] text-muted font-mono">{count} résultat{count > 1 ? "s" : ""}</span>}
        <button onClick={onReset} title="Réinitialiser" className="p-1.5 rounded-lg border border-subtle text-muted hover:text-dark-text transition-colors">
          <X size={12} />
        </button>
        <button onClick={onApply} disabled={loading}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
          style={{ background: "#4f7fff", color: "#fff" }}>
          {loading ? "…" : "Appliquer"}
        </button>
      </div>

      {/* Ligne 2 : toggles + sliders */}
      <div className="grid mt-2 pt-2 border-t border-subtle gap-x-4 gap-y-2"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
        {/* Actif/Passif */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Gestion</span>
          <Toggle3 value={filters.actively_managed ?? null}
            onChange={(v) => onChange({ ...filters, actively_managed: v ?? undefined })}
            labels={["Tous", "Actif", "Passif"]} />
        </div>
        {/* Couverture FX */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Couverture FX</span>
          <Toggle3 value={filters.currency_hedged ?? null}
            onChange={(v) => onChange({ ...filters, currency_hedged: v ?? undefined })}
            labels={["Tous", "Oui", "Non"]} />
        </div>
        {/* Levier */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Levier</span>
          <div className="flex w-full rounded-lg border border-subtle overflow-hidden">
            {[["", "Tous"], ["with", "Avec"], ["without", "Sans"]].map(([v, lbl]) => (
              <button key={v} onClick={() => onChange({ ...filters, leverage_filter: v || undefined })}
                className="flex-1 min-w-0 px-2 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap"
                style={{ background: (filters.leverage_filter || "") === v ? "#4f7fff" : "#12121a", color: (filters.leverage_filter || "") === v ? "#fff" : "#8888aa" }}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
        {/* AUM min */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">AUM min ($)</span>
          <input type="number" min="0" step="1e6" placeholder="ex: 100M"
            value={filters.aum_min ?? ""}
            onChange={(e) => onChange({ ...filters, aum_min: e.target.value ? Number(e.target.value) : undefined })}
            className={inp} style={inpStyle} />
        </div>
        {/* Expense ratio max */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Frais max (%)</span>
          <input type="number" min="0" step="0.01" placeholder="ex: 0.5"
            value={filters.expense_ratio_max ?? ""}
            onChange={(e) => onChange({ ...filters, expense_ratio_max: e.target.value ? Number(e.target.value) : undefined })}
            className={inp} style={inpStyle} />
        </div>
        {/* Dividend yield min */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Div. Yield ≥ (%)</span>
          <input type="number" min="0" step="0.5" placeholder="ex: 2"
            value={filters.dividend_yield_min ?? ""}
            onChange={(e) => onChange({ ...filters, dividend_yield_min: e.target.value ? Number(e.target.value) : undefined })}
            className={inp} style={inpStyle} />
        </div>
        {/* Signal technique */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-muted">Signal technique</span>
          <select value={filters.recommend_filter || ""}
            onChange={(e) => onChange({ ...filters, recommend_filter: e.target.value || undefined })}
            className="w-full px-2 py-1.5 rounded border border-subtle text-xs"
            style={{ background: "#0a0a0f", color: filters.recommend_filter ? "#4f7fff" : "#e8e8f0", borderColor: filters.recommend_filter ? "#4f7fff55" : undefined }}>
            <option value="">Tous</option>
            <option value="BUY_PLUS">Achat +</option>
            <option value="STRONG_BUY">Fort achat</option>
          </select>
        </div>
      </div>
      {/* (remove the old advanced/RSI section) */}
      {false && (
        <div className="flex flex-wrap items-end gap-3 mt-2 pt-2 border-t border-subtle">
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
      {bottomToolbar}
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
  const [selectedEtf,   setSelectedEtf]   = useState(null);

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
    // pea_eligible / above_ma200 — checkbox booléen, envoyé seulement si coché
    if (!stockFilters.pea_eligible) delete params.pea_eligible;
    if (!stockFilters.above_ma200)  delete params.above_ma200;
    // recommend_filter (signal TradingView) passé tel quel
    runScreener(params);
  };

  const handleEtfApply = () => {
    const p = {};
    if (etfFilters.countries?.length === 1)  p.country = etfFilters.countries[0];
    if (etfFilters.asset_classes?.length)    p.asset_class = etfFilters.asset_classes.join(",");
    if (etfFilters.focuses?.length)          p.focus = etfFilters.focuses.join(",");
    if (etfFilters.niches?.length)           p.niche = etfFilters.niches.join(",");
    if (etfFilters.regions?.length)          p.holdings_region = etfFilters.regions.join(",");
    if (etfFilters.actively_managed != null) p.actively_managed = etfFilters.actively_managed ? 1 : 0;
    if (etfFilters.currency_hedged != null)  p.currency_hedged_flag = etfFilters.currency_hedged ? 1 : 0;
    if (etfFilters.leverage_filter)          p.leverage_filter = etfFilters.leverage_filter;
    if (etfFilters.aum_min != null)          p.aum_min = etfFilters.aum_min;
    if (etfFilters.expense_ratio_max != null) p.expense_ratio_max = etfFilters.expense_ratio_max;
    if (etfFilters.dividend_yield_min != null) p.dividend_yield_min = etfFilters.dividend_yield_min;
    if (etfFilters.recommend_filter)         p.recommend_filter = etfFilters.recommend_filter;
    if (etfFilters.pea_eligible)             p.pea_eligible = 1;
    if (etfFilters.above_ma200)              p.above_ma200 = 1;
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
    if (v == null) return <span className="font-mono text-muted text-xs">—</span>;
    const n = Number(v);
    return (
      <span className="font-mono font-medium text-xs" style={{ color: n >= 0 ? "#22c55e" : "#ef4444" }}>
        {n >= 0 ? "+" : ""}{n.toFixed(1)}%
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

  const fmtRecommend = (v) => {
    if (v == null) return <span className="text-muted text-xs">—</span>;
    const n = Number(v);
    const [label, color] = n >= 0.5 ? ["F. Achat", "#22c55e"]
      : n >= 0.1 ? ["Achat", "#86efac"]
      : n > -0.1 ? ["Neutre", "#8888aa"]
      : n > -0.5 ? ["Vente", "#fca5a5"]
      : ["F. Vente", "#ef4444"];
    return <span className="text-[11px] font-semibold whitespace-nowrap" style={{ color }}>{label}</span>;
  };

  const stockColumns = useMemo(() => {
    const fixed = [
      { accessorKey: "ticker", header: "Ticker", cell: ({ getValue }) => <span className="font-mono font-semibold text-accent text-xs">{getValue()}</span> },
      { accessorKey: "name",   header: "Nom",    cell: ({ getValue }) => <span className="truncate max-w-[110px] block text-xs" style={{ color: "#e8e8f0" }} title={getValue() || ""}>{getValue() || "—"}</span> },
      { accessorKey: "sector", header: "Secteur", cell: ({ getValue }) => <span className="text-[11px] truncate max-w-[90px] block" title={getValue() || ""}>{getValue() || "—"}</span> },
      { accessorKey: "price",        header: "Prix",         cell: ({ getValue }) => <span className="font-mono text-xs">{fmtPrice(getValue())}</span> },
      { accessorKey: "change_pct",   header: "Var.",         cell: ({ getValue }) => fmtPerfCol(getValue()) },
      { accessorKey: "market_cap",   header: "Cap.",         cell: ({ getValue }) => <span className="font-mono text-xs">{fmtBig(getValue())}</span> },
      { accessorKey: "pe_ratio",     header: "P/E",          cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() != null ? Number(getValue()).toFixed(1) : "—"}</span> },
      { accessorKey: "rev_growth_yoy", header: "Rev. YoY",   cell: ({ getValue }) => fmtPerfCol(getValue()) },
      { accessorKey: "net_margin",   header: "Marge",        cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono text-xs">{v != null ? `${Number(v).toFixed(1)}%` : "—"}</span>; } },
      { accessorKey: "roe",          header: "ROE",          cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono text-xs">{v != null ? `${Number(v).toFixed(1)}%` : "—"}</span>; } },
      { accessorKey: "dividend_yield", header: "Div.",       cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono text-xs">{v != null ? `${Number(v).toFixed(2)}%` : "—"}</span>; } },
      {
        id: "upside",
        header: "Upside%",
        cell: ({ row }) => {
          const { price_target, price } = row.original;
          if (price_target == null || price == null || price === 0) return <span className="font-mono text-xs" style={{ color: "#8888aa" }}>—</span>;
          const u = (price_target - price) / price * 100;
          return <span className="font-mono text-xs" style={{ color: u >= 0 ? "#22c55e" : "#ef4444" }}>{u >= 0 ? "+" : ""}{u.toFixed(1)}%</span>;
        },
      },
      { accessorKey: "recommend_all", header: "Tech.",      cell: ({ getValue }) => fmtRecommend(getValue()) },
      { accessorKey: "rec_mark",     header: "Analystes",   cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() != null ? Number(getValue()).toFixed(1) : "—"}</span> },
    ];
    const optional = visibleOptCols.map((k) => OPT_COL_DEFS[k]).filter(Boolean);
    const tail = [
      { id: "actions", header: "", enableSorting: false, cell: ({ row }) => <div onClick={(e) => e.stopPropagation()}><WatchlistButton ticker={row.original.ticker} name={row.original.name} /></div> },
    ];
    return [...fixed, ...optional, ...tail];
  }, [visibleOptCols]);

  const etfColumns = useMemo(() => {
    const fmtPerf = (v) => v == null
      ? <span className="font-mono text-xs" style={{ color: "#8888aa" }}>—</span>
      : <span className="font-mono text-xs" style={{ color: v >= 0 ? "#22c55e" : "#ef4444" }}>{v >= 0 ? "+" : ""}{Number(v).toFixed(2)}%</span>;
    return [
      { accessorKey: "ticker",     header: "Ticker",        cell: ({ getValue }) => <span className="font-mono font-semibold text-accent text-xs">{getValue()}</span> },
      { accessorKey: "name",       header: "Nom",           cell: ({ getValue }) => <span className="truncate max-w-[160px] block text-xs" style={{ color: "#e8e8f0" }} title={getValue() || ""}>{getValue() || "—"}</span> },
      { accessorKey: "price",      header: "Prix",          cell: ({ getValue }) => <span className="font-mono text-xs">{fmtPrice(getValue())}</span> },
      { accessorKey: "change_pct", header: "Var.%",         cell: ({ getValue }) => fmtPerf(getValue()) },
      { accessorKey: "aum",        header: "AUM",           cell: ({ getValue }) => <span className="font-mono text-xs">{fmtBig(getValue())}</span> },
      { accessorKey: "expense_ratio", header: "Frais",      cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono text-xs">{v != null ? `${Number(v).toFixed(2)}%` : "—"}</span>; } },
      { accessorKey: "dividend_yield", header: "Div.",      cell: ({ getValue }) => { const v = getValue(); return <span className="font-mono text-xs">{v != null ? `${Number(v).toFixed(2)}%` : "—"}</span>; } },
      { accessorKey: "perf_1m",    header: "Perf.1M",       cell: ({ getValue }) => fmtPerf(getValue()) },
      { accessorKey: "perf_1y",    header: "Perf.1Y",       cell: ({ getValue }) => fmtPerf(getValue()) },
      { accessorKey: "rel_volume", header: "Vol.rel.",      cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() != null ? Number(getValue()).toFixed(2) : "—"}</span> },
      { accessorKey: "recommend_all", header: "Tech.",      cell: ({ getValue }) => fmtRecommend(getValue()) },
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

  /* Segmented toggle Actions / ETF — rendu dans le header du filtre */
  const toggleEl = (
    <div className="flex rounded-md border border-subtle overflow-hidden flex-shrink-0">
      {[["stock", "Actions"], ["etf", "ETF"]].map(([type, lbl]) => (
        <button key={type}
          onClick={() => { setAssetType(type); clearScreenerResults(); }}
          className="px-3 py-1.5 text-xs font-semibold transition-all"
          style={{ background: assetType === type ? "#4f7fff" : "#12121a",
            color: assetType === type ? "#fff" : "#8888aa" }}>
          {lbl}
        </button>
      ))}
    </div>
  );

  /* Toolbar : recherche + colonnes + export — rendu en bas du même card */
  const toolbarEl = (
    <div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-subtle">
      <div className="relative flex-1 max-w-xs min-w-[180px]">
        <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
        <input type="text" placeholder="Rechercher ticker ou nom…"
          className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-subtle text-xs"
          style={{ background: "#12121a", color: "#e8e8f0" }}
          onChange={(e) => debouncedSearch(e.target.value)} />
      </div>
      {assetType === "stock" && (
        <ColumnToggle optCols={OPT_COL_LIST} visible={visibleOptCols} onToggle={toggleOptCol} />
      )}
      <button onClick={exportCSV}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-subtle text-xs text-muted hover:text-dark-text transition-colors">
        <Download size={13} /> Export CSV
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Header unifié : toggle + filtres + avancé + recherche/colonnes/export */}
      {assetType === "stock" ? (
        <StockFilterBar filters={stockFilters} onChange={setStockFilters} onApply={handleApply} onReset={handleReset} count={screenerCount} loading={screenerLoading} leadingSlot={toggleEl} bottomToolbar={toolbarEl} />
      ) : (
        <EtfFilterBar filters={etfFilters} onChange={setEtfFilters} taxonomy={etfTaxonomy} onApply={handleApply} onReset={handleReset} count={screenerCount} loading={screenerLoading} leadingSlot={toggleEl} bottomToolbar={toolbarEl} />
      )}

      {/* Table — pleine largeur */}
      <div className="flex flex-col gap-3 min-w-0">

        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} style={{ borderBottom: "1px solid #2a2a3d", background: "#0d0d15" }}>
                    {hg.headers.map((h) => (
                      <th key={h.id}
                        className="px-2 py-2 text-left text-[10px] text-muted uppercase tracking-wider font-medium whitespace-nowrap"
                        onClick={h.column.getToggleSortingHandler()}
                        style={{ cursor: h.column.getCanSort() ? "pointer" : "default" }}>
                        <div className="flex items-center gap-0.5">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {h.column.getCanSort() && (
                            h.column.getIsSorted() === "asc"  ? <ChevronUp size={10} /> :
                            h.column.getIsSorted() === "desc" ? <ChevronDown size={10} /> :
                            <ChevronsUpDown size={10} className="opacity-40" />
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
                      {columns.map((_, j) => <td key={j} className="px-2 py-2"><div className="skeleton h-3 w-16" /></td>)}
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
                    const isEtf = assetType === "etf";
                    return (
                    <tr key={row.id}
                      onClick={() => {
                        if (isEtf) setSelectedEtf({ ...orig, display_ticker: orig.ticker });
                        else       setSelectedStock({ ...orig, ticker: resolvedTicker, display_ticker: orig.ticker });
                      }}
                      className="hover:bg-white/5 transition-colors cursor-pointer"
                      style={{
                        borderBottom: "1px solid #2a2a3d",
                        background: (isEtf ? selectedEtf?.ticker : selectedStock?.display_ticker) === orig.ticker
                          ? "rgba(79,127,255,0.06)" : undefined,
                      }}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-2 py-1.5 whitespace-nowrap">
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
      {selectedEtf && (
        <EtfDetailDrawer etf={selectedEtf} onClose={() => setSelectedEtf(null)} />
      )}
    </div>
  );
}
