import client from './client';

export const getOverview       = () => client.get('/api/market/overview').then(r => r.data);
export const getQuote          = (ticker) => client.get(`/api/market/quote/${ticker}`).then(r => r.data);
export const getHistory        = (ticker, period = '1y', interval = '1d') =>
  client.get(`/api/market/history/${ticker}`, { params: { period, interval } }).then(r => r.data);
export const getFundamentals   = (ticker) => client.get(`/api/market/fundamentals/${ticker}`).then(r => r.data);
export const getTechnical      = (ticker, period = '1y') =>
  client.get(`/api/market/technical/${ticker}`, { params: { period } }).then(r => r.data);
export const searchTicker      = (q) => client.get('/api/market/search', { params: { q } }).then(r => r.data);
export const getEtfInfo        = (ticker) => client.get(`/api/market/etf/${ticker}`).then(r => r.data);
export const getSectorMedians  = (sector, market) =>
  client.get('/api/market/sector-medians', { params: { sector, market } }).then(r => r.data);
export const getPiotroski      = (ticker) => client.get(`/api/market/piotroski/${ticker}`).then(r => r.data);
export const getAnalystData    = (ticker) => client.get(`/api/market/analyst/${ticker}`).then(r => r.data);
export const getTAAnalysis     = (ticker, exchange = '', country = '') =>
  client.get(`/api/market/ta/${ticker}`, { params: { exchange, country } }).then(r => r.data);
export const getReturnMatrix   = (ticker) => client.get(`/api/market/return-matrix/${ticker}`).then(r => r.data);
export const getEtfTicker      = (ticker) => client.get(`/api/market/etf-ticker/${ticker}`).then(r => r.data);
export const getSectorPerformance = () => client.get('/api/market/sector-performance').then(r => r.data);
export const getUpcomingEvents = (tickers) =>
  client.get('/api/market/events', { params: { tickers } }).then(r => r.data);

export const getNews = (ticker, companyName = null, limit = 30) =>
  client.get(`/api/market/news/${ticker}`, {
    params: {
      ...(companyName && { company_name: companyName }),
      limit,
    },
  });
