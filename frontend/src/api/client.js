import axios from "axios";
import { useAppStore } from "../store/index.js";

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  config.headers["X-Request-Time"] = new Date().toISOString();
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const msg = error?.response?.data?.detail || error.message || "Network error";
    console.error("[API Error]", error?.config?.url, msg);
    return Promise.reject(error);
  }
);

// Market
export const getMarketOverview = () => api.get("/api/market/overview").then((r) => r.data);
export const getQuote = (ticker) => api.get(`/api/market/quote/${ticker}`).then((r) => r.data);
export const getHistory = (ticker, period = "1y", interval = "1d") =>
  api.get(`/api/market/history/${ticker}`, { params: { period, interval } }).then((r) => r.data);
export const getFundamentals = (ticker) =>
  api.get(`/api/market/fundamentals/${ticker}`).then((r) => r.data);
export const getTechnical = (ticker, period = "1y") =>
  api.get(`/api/market/technical/${ticker}`, { params: { period } }).then((r) => r.data);
export const searchTicker = (q) =>
  api.get("/api/market/search", { params: { q } }).then((r) => r.data);
export const getEtfInfo = (ticker) =>
  api.get(`/api/market/etf/${ticker}`).then((r) => r.data);

// Screener
export const getSectorMedians = (sector, market) =>
  api.get("/api/market/sector-medians", { params: { sector, market } }).then((r) => r.data);
export const getPiotroski = (ticker) =>
  api.get(`/api/market/piotroski/${ticker}`).then((r) => r.data);
export const getAnalystData = (ticker) =>
  api.get(`/api/market/analyst/${ticker}`).then((r) => r.data);
export const getTAAnalysis = (ticker, exchange = "", country = "") =>
  api.get(`/api/market/ta/${ticker}`, { params: { exchange, country } }).then((r) => r.data);
export const getReturnMatrix = (ticker) =>
  api.get(`/api/market/return-matrix/${ticker}`).then((r) => r.data);
export const getEtfTicker = (ticker) =>
  api.get(`/api/market/etf-ticker/${ticker}`).then((r) => r.data);

export const screenStocks = (filters) =>
  api.get("/api/screener", { params: filters }).then((r) => r.data);
export const screenEtfs = (filters) =>
  api.get("/api/screener/etf", { params: filters }).then((r) => r.data);
export const getEtfTaxonomy = () =>
  api.get("/api/screener/etf-taxonomy").then((r) => r.data);

// Multi-portfolios
export const getPortfolios = () =>
  api.get("/api/portfolios").then((r) => r.data);
export const createPortfolio = (data) =>
  api.post("/api/portfolios", data).then((r) => r.data);
export const updatePortfolio = (id, data) =>
  api.put(`/api/portfolios/${id}`, data).then((r) => r.data);
export const setDefaultPortfolio = (id) =>
  api.patch(`/api/portfolios/${id}/set-default`).then((r) => r.data);
export const deletePortfolio = (id, migrateTo) =>
  api.delete(`/api/portfolios/${id}`, { params: migrateTo ? { migrate_to: migrateTo } : {} }).then((r) => r.data);
export const getPortfolioSummary = (id) =>
  api.get(`/api/portfolios/${id}/summary`).then((r) => r.data);
export const getPortfolioHistory = (id, period = "1y") =>
  api.get(`/api/portfolios/${id}/history`, { params: { period } }).then((r) => r.data);

// Portfolio — positions (lecture seule, calculées depuis les transactions)
export const getPositions = (includeClosed = false, portfolioId = null) =>
  api.get("/api/portfolio/positions", { params: { include_closed: includeClosed, ...(portfolioId ? { portfolio_id: portfolioId } : {}) } }).then((r) => r.data);
export const getPosition = (ticker) =>
  api.get(`/api/portfolio/positions/${ticker}`).then((r) => r.data);
export const patchPosition = (ticker, data) =>
  api.patch(`/api/portfolio/positions/${ticker}`, data).then((r) => r.data);
export const deletePosition = (ticker) =>
  api.delete(`/api/portfolio/positions/${ticker}`, { params: { confirm: true } }).then((r) => r.data);
export const getPortfolioValue = (portfolioId = null) =>
  api.get("/api/portfolio/value", { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then((r) => r.data);
export const getPortfolioPerformance = (portfolioId = null) =>
  api.get("/api/portfolio/performance", { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then((r) => r.data);
export const getPortfolioAllocation = (portfolioId = null) =>
  api.get("/api/portfolio/allocation", { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then((r) => r.data);
export const getPortfolioRisk = (portfolioId = null) =>
  api.get("/api/portfolio/risk", { params: portfolioId ? { portfolio_id: portfolioId } : {} }).then((r) => r.data);

// Portfolio — transactions
export const createTransaction = (data) =>
  api.post("/api/portfolio/transactions", data).then((r) => r.data);
export const getTransactions = (ticker) =>
  api.get("/api/portfolio/transactions", { params: { ticker } }).then((r) => r.data);
export const deleteTransaction = (txId) =>
  api.delete(`/api/portfolio/transactions/${txId}`).then((r) => r.data);
export const getWatchlist = () =>
  api.get("/api/portfolio/watchlist").then((r) => r.data);
export const addToWatchlist = (data) =>
  api.post("/api/portfolio/watchlist", data).then((r) => r.data);
export const removeFromWatchlist = (id) =>
  api.delete(`/api/portfolio/watchlist/${id}`).then((r) => r.data);

// Watchlist groups
export const getWatchlistGroups = () =>
  api.get("/api/portfolio/watchlist/groups").then((r) => r.data);
export const createWatchlistGroup = (name) =>
  api.post("/api/portfolio/watchlist/groups", { name }).then((r) => r.data);
export const deleteWatchlistGroup = (id) =>
  api.delete(`/api/portfolio/watchlist/groups/${id}`).then((r) => r.data);
export const getGroupItems = (groupId) =>
  api.get(`/api/portfolio/watchlist/groups/${groupId}/items`).then((r) => r.data);
export const addItemToGroup = (groupId, data) =>
  api.post(`/api/portfolio/watchlist/groups/${groupId}/items`, data).then((r) => r.data);
export const removeItemFromGroup = (groupId, itemId) =>
  api.delete(`/api/portfolio/watchlist/groups/${groupId}/items/${itemId}`).then((r) => r.data);

export const checkHealth = () => api.get("/api/health").then((r) => r.data);
export const getSectorPerformance = () => api.get("/api/market/sector-performance").then((r) => r.data);
export const getPeaList = () => api.get("/api/pea/list").then((r) => r.data);
export const checkPeaTicker = (ticker, country, assetType) =>
  api.get(`/api/pea/check/${ticker}`, { params: { country, asset_type: assetType } }).then((r) => r.data);
export const addToPeaList = (data) => api.post("/api/pea/list", data).then((r) => r.data);
export const getUpcomingEvents = (tickers) =>
  api.get("/api/market/events", { params: { tickers } }).then((r) => r.data);

export default api;
