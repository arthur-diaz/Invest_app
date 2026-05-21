import { useEffect, useState } from 'react';
import { getNews } from '../../api/market.js';
import { formatDate } from '../../utils/formatters.js';
import { SkeletonTable } from '../ui/Skeleton.jsx';

export default function NewsSection({ ticker, companyName, limit = 30 }) {
  const [news,    setNews]    = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);
  const [filter,  setFilter]  = useState('all');

  useEffect(() => {
    if (!ticker) return;
    setLoading(true);
    setError(null);
    getNews(ticker, companyName, limit)
      .then(res => setNews(res.data.news || []))
      .catch(() => setError("Impossible de charger les news."))
      .finally(() => setLoading(false));
  }, [ticker, companyName, limit]);

  const filtered = news.filter(item => {
    if (filter === 'direct') return item.relevance === 'direct';
    if (filter === 'fr')     return item.lang === 'fr';
    if (filter === 'en')     return item.lang === 'en';
    return true;
  });

  const sentimentCounts = {
    positive: news.filter(n => n.sentiment === 'positive').length,
    negative: news.filter(n => n.sentiment === 'negative').length,
    neutral:  news.filter(n => n.sentiment === 'neutral').length,
  };

  if (loading) return <SkeletonTable rows={6} />;
  if (error)   return <p className="text-red-400 text-sm p-4">{error}</p>;

  return (
    <div className="space-y-4">

      {/* Barre de sentiment globale */}
      {news.length > 0 && (
        <div className="p-3 rounded-lg bg-surface border border-border">
          <p className="text-xs text-secondary mb-2">
            Sentiment global — {news.length} articles
          </p>
          <div className="flex gap-2 items-center">
            <div className="flex-1 h-2 rounded-full overflow-hidden flex">
              <div className="bg-green-400 transition-all"
                style={{ width: `${(sentimentCounts.positive / news.length) * 100}%` }} />
              <div className="bg-gray-500 transition-all"
                style={{ width: `${(sentimentCounts.neutral / news.length) * 100}%` }} />
              <div className="bg-red-400 transition-all"
                style={{ width: `${(sentimentCounts.negative / news.length) * 100}%` }} />
            </div>
            <div className="flex gap-3 text-xs shrink-0">
              <span className="text-green-400">▲ {sentimentCounts.positive}</span>
              <span className="text-secondary">— {sentimentCounts.neutral}</span>
              <span className="text-red-400">▼ {sentimentCounts.negative}</span>
            </div>
          </div>
        </div>
      )}

      {/* Filtres */}
      <div className="flex gap-2 flex-wrap">
        {[
          { id: 'all',    label: `Toutes (${news.length})` },
          { id: 'direct', label: `Liées au titre (${news.filter(n => n.relevance === 'direct').length})` },
          { id: 'fr',     label: '🇫🇷 FR' },
          { id: 'en',     label: '🇬🇧 EN' },
        ].map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              filter === f.id
                ? 'bg-accent text-white'
                : 'bg-surface text-secondary border border-border hover:border-accent/50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Liste */}
      {filtered.length === 0 ? (
        <p className="text-secondary text-sm py-4 text-center">Aucune news pour ce filtre.</p>
      ) : (
        <div className="space-y-2">
          {filtered.map((item, idx) => <NewsCard key={idx} item={item} />)}
        </div>
      )}
    </div>
  );
}

function NewsCard({ item }) {
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex gap-3 p-3 rounded-lg border border-border transition-all duration-150 group ${
        item.sentiment === 'positive' ? 'hover:bg-green-500/5'
        : item.sentiment === 'negative' ? 'hover:bg-red-500/5'
        : 'hover:bg-surface'
      }`}
    >
      {/* Indicateur sentiment */}
      <div className={`w-1 rounded-full flex-shrink-0 self-stretch ${
        item.sentiment === 'positive' ? 'bg-green-400'
        : item.sentiment === 'negative' ? 'bg-red-400'
        : 'bg-gray-600'
      }`} />

      {/* Thumbnail */}
      {item.thumbnail && (
        <img
          src={item.thumbnail}
          alt=""
          className="w-14 h-14 object-cover rounded flex-shrink-0"
          onError={e => { e.target.style.display = 'none'; }}
        />
      )}

      {/* Contenu */}
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-medium text-primary leading-snug group-hover:text-accent transition-colors line-clamp-2">
          {item.title}
        </h4>
        {item.summary && (
          <p className="text-xs text-secondary mt-1 line-clamp-2">{item.summary}</p>
        )}
        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          <span className="text-xs font-medium text-secondary">
            {item.lang === 'fr' ? '🇫🇷' : '🇬🇧'} {item.source}
          </span>
          <span className="text-xs text-border">·</span>
          <span className="text-xs text-secondary">{formatDate(item.published_at)}</span>
          {item.relevance === 'direct' && (
            <>
              <span className="text-xs text-border">·</span>
              <span className="text-xs text-accent font-medium">● Lié au titre</span>
            </>
          )}
        </div>
      </div>
    </a>
  );
}
