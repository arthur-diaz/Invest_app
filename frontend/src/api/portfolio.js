import client from './client';

export const getPortfolios       = () => client.get('/api/portfolios').then(r => r.data);
export const createPortfolio     = (data) => client.post('/api/portfolios', data).then(r => r.data);
export const updatePortfolio     = (id, data) => client.put(`/api/portfolios/${id}`, data).then(r => r.data);
export const setDefaultPortfolio = (id) => client.patch(`/api/portfolios/${id}/set-default`).then(r => r.data);
export const deletePortfolio     = (id, migrateTo) =>
  client.delete(`/api/portfolios/${id}`, { params: migrateTo ? { migrate_to: migrateTo } : {} }).then(r => r.data);
export const getPortfolioSummary = (id) => client.get(`/api/portfolios/${id}/summary`).then(r => r.data);
export const getPortfolioHistory = (id, period = '1y') =>
  client.get(`/api/portfolios/${id}/history`, { params: { period } }).then(r => r.data);

export const getPositions   = (includeClosed = false, portfolioId = null) =>
  client.get('/api/portfolio/positions', {
    params: { include_closed: includeClosed, ...(portfolioId ? { portfolio_id: portfolioId } : {}) }
  }).then(r => r.data);
export const getPosition    = (ticker) => client.get(`/api/portfolio/positions/${ticker}`).then(r => r.data);
export const patchPosition  = (ticker, data) => client.patch(`/api/portfolio/positions/${ticker}`, data).then(r => r.data);
export const deletePosition = (ticker) =>
  client.delete(`/api/portfolio/positions/${ticker}`, { params: { confirm: true } }).then(r => r.data);
export const getPortfolioValue       = (portfolioId = null) =>
  client.get('/api/portfolio/value', { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then(r => r.data);
export const getPortfolioPerformance = (portfolioId = null) =>
  client.get('/api/portfolio/performance', { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then(r => r.data);
export const getPortfolioAllocation  = (portfolioId = null) =>
  client.get('/api/portfolio/allocation', { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then(r => r.data);
export const getPortfolioRisk        = (portfolioId = null) =>
  client.get('/api/portfolio/risk', { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then(r => r.data);

export const createTransaction = (data) => client.post('/api/portfolio/transactions', data).then(r => r.data);
export const getTransactions   = (ticker) =>
  client.get('/api/portfolio/transactions', { params: { ticker } }).then(r => r.data);
export const deleteTransaction = (txId) => client.delete(`/api/portfolio/transactions/${txId}`).then(r => r.data);
