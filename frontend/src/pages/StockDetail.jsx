import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getQuote, getFundamentals, getTechnical } from '../api/market.js';
import NewsSection from '../components/stock/NewsSection.jsx';
import PageWrapper from '../components/layout/PageWrapper.jsx';
import { SkeletonCard } from '../components/ui/Skeleton.jsx';
import { formatPrice, formatPct, formatMarketCap, getPnlColor } from '../utils/formatters.js';

const TABS = [
  { id: 'overview',     label: 'Vue générale'  },
  { id: 'fundamentals', label: 'Fondamentaux'  },
  { id: 'technical',    label: 'Technique'     },
  { id: 'news',         label: '📰 News'       },
];

function KPICard({ label, value, colored }) {
  return (
    <div className="p-4 rounded-lg bg-surface border border-border">
      <p className="text-xs text-secondary mb-1">{label}</p>
      <p className={`text-lg font-mono font-semibold ${
        colored !== undefined ? getPnlColor(colored) : 'text-primary'
      }`}>
        {value}
      </p>
    </div>
  );
}

export default function StockDetail() {
  const { ticker } = useParams();
  const navigate   = useNavigate();

  const [activeTab,     setActiveTab]     = useState('overview');
  const [quote,         setQuote]         = useState(null);
  const [fundamentals,  setFundamentals]  = useState(null);
  const [technical,     setTechnical]     = useState(null);
  const [loading,       setLoading]       = useState(true);

  useEffect(() => {
    if (!ticker) return;
    setLoading(true);
    Promise.all([
      getQuote(ticker),
      getFundamentals(ticker),
      getTechnical(ticker),
    ])
      .then(([q, f, t]) => {
        setQuote(q);
        setFundamentals(f);
        setTechnical(t);
      })
      .finally(() => setLoading(false));
  }, [ticker]);

  // Dernier point pour les indicateurs techniques
  const lastBar = technical?.data?.at(-1) ?? {};
  const companyName = quote?.name;

  return (
    <PageWrapper>
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <button
            onClick={() => navigate(-1)}
            className="text-xs text-secondary hover:text-primary mb-2 flex items-center gap-1 transition-colors"
          >
            ← Retour
          </button>
          <div className="flex items-center gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl font-semibold text-primary font-mono">{ticker}</h1>
              {companyName && <p className="text-secondary text-sm">{companyName}</p>}
            </div>
            {quote && (
              <div>
                <span className="text-2xl font-mono font-bold text-primary">
                  {formatPrice(quote.price, quote.currency)}
                </span>
                <span className={`ml-2 text-sm font-mono ${getPnlColor(quote.change_pct)}`}>
                  {formatPct(quote.change_pct)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 border-b border-border mb-6">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === tab.id
                ? 'border-accent text-accent'
                : 'border-transparent text-secondary hover:text-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Contenu */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {loading
            ? Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)
            : quote && <>
                <KPICard label="Prix"        value={formatPrice(quote.price, quote.currency)} />
                <KPICard label="Variation J" value={formatPct(quote.change_pct)} colored={quote.change_pct} />
                <KPICard label="Volume"      value={formatMarketCap(quote.volume)} />
                <KPICard label="Market Cap"  value={formatMarketCap(quote.market_cap)} />
                <KPICard label="52S Haut"    value={formatPrice(quote.week_52_high, quote.currency)} />
                <KPICard label="52S Bas"     value={formatPrice(quote.week_52_low,  quote.currency)} />
                <KPICard label="P/E"         value={quote.pe_ratio?.toFixed(1) ?? '—'} />
                <KPICard label="Div. Yield"  value={quote.dividend_yield ? formatPct(quote.dividend_yield * 100) : '—'} />
              </>
          }
        </div>
      )}

      {activeTab === 'fundamentals' && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {loading
            ? Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
            : fundamentals && <>
                <KPICard label="Secteur"    value={fundamentals.sector   ?? '—'} />
                <KPICard label="Industrie"  value={fundamentals.industry ?? '—'} />
                <KPICard label="Pays"       value={fundamentals.country  ?? '—'} />
                <KPICard label="ROE"        value={fundamentals.roe  != null ? formatPct(fundamentals.roe  * 100) : '—'} colored={fundamentals.roe} />
                <KPICard label="ROA"        value={fundamentals.roa  != null ? formatPct(fundamentals.roa  * 100) : '—'} colored={fundamentals.roa} />
                <KPICard label="Beta"       value={fundamentals.beta?.toFixed(2) ?? '—'} />
              </>
          }
        </div>
      )}

      {activeTab === 'technical' && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
            : technical && <>
                <KPICard label="RSI 14"   value={lastBar.RSI_14  != null ? Number(lastBar.RSI_14).toFixed(1)  : '—'} />
                <KPICard label="SMA 50"   value={lastBar.SMA_50  != null ? Number(lastBar.SMA_50).toFixed(2)  : '—'} />
                <KPICard label="SMA 200"  value={lastBar.SMA_200 != null ? Number(lastBar.SMA_200).toFixed(2) : '—'} />
                <KPICard label="Tendance" value={technical.signals?.trend ?? '—'} />
              </>
          }
        </div>
      )}

      {activeTab === 'news' && (
        <NewsSection ticker={ticker} companyName={companyName} limit={30} />
      )}
    </PageWrapper>
  );
}
