export const formatPrice = (value, currency = 'EUR', decimals = 2) => {
  if (value == null) return '—';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
};

export const formatPct = (value, showSign = true) => {
  if (value == null) return '—';
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
};

export const formatMarketCap = (value) => {
  if (value == null) return '—';
  if (value >= 1e12) return `${(value / 1e12).toFixed(1)}T`;
  if (value >= 1e9)  return `${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6)  return `${(value / 1e6).toFixed(0)}M`;
  return value.toString();
};

export const formatDate = (date, locale = 'fr-FR') => {
  if (!date) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: '2-digit', year: 'numeric'
  }).format(new Date(date));
};

export const getPnlColor = (value) =>
  value == null ? 'text-secondary'
  : value >= 0  ? 'text-green-400'
  :               'text-red-400';

export const getPnlBg = (value) =>
  value == null ? ''
  : value >= 0  ? 'bg-green-500/10'
  :               'bg-red-500/10';
