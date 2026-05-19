// Re-exports domaine (nouveau code)
export { useThemeStore }     from './themeStore.js';
export { usePortfolioStore } from './portfolioStore.js';
export { useScreenerStore }  from './screenerStore.js';

import { create } from "zustand";
import {
  getPositions,
  getPortfolioValue,
  getWatchlist,
  getWatchlistGroups,
  getMarketOverview,
  screenStocks,
  screenEtfs,
} from "../api/client.js";

// useAppStore conservé pour la compatibilité avec les pages existantes
export const useAppStore = create((set, get) => ({
  // Sidebar
  sidebarOpen: true,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  // Theme
  theme: "dark",
  toggleTheme: () => {
    const next = get().theme === "dark" ? "light" : "dark";
    set({ theme: next });
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.classList.toggle("light", next === "light");
  },

  // Global loading bar
  loadingCount: 0,
  setLoading: (on) =>
    set((s) => ({ loadingCount: s.loadingCount + (on ? 1 : -1) })),

  // Portfolio
  positions: [],
  portfolioValue: null,
  portfolioLoading: false,
  refreshPortfolio: async () => {
    set({ portfolioLoading: true });
    try {
      const [positions, value] = await Promise.all([
        getPositions(),
        getPortfolioValue(),
      ]);
      set({ positions, portfolioValue: value });
    } catch (e) {
      console.error("refreshPortfolio:", e);
    } finally {
      set({ portfolioLoading: false });
    }
  },

  // Watchlist (legacy flat — dashboard quick view)
  watchlist: [],
  watchlistLoading: false,
  refreshWatchlist: async () => {
    set({ watchlistLoading: true });
    try {
      const items = await getWatchlist();
      set({ watchlist: items });
    } finally {
      set({ watchlistLoading: false });
    }
  },

  // Watchlist groups
  watchlistGroups: [],
  watchlistGroupsLoading: false,
  refreshWatchlistGroups: async () => {
    set({ watchlistGroupsLoading: true });
    try {
      const groups = await getWatchlistGroups();
      set({ watchlistGroups: groups });
    } catch (e) {
      console.error("refreshWatchlistGroups:", e);
    } finally {
      set({ watchlistGroupsLoading: false });
    }
  },

  // Market overview
  marketOverview: null,
  marketLoading: false,
  lastUpdated: null,
  refreshMarket: async () => {
    set({ marketLoading: true });
    try {
      const data = await getMarketOverview();
      set({ marketOverview: data, lastUpdated: new Date() });
    } catch (e) {
      console.error("refreshMarket:", e);
    } finally {
      set({ marketLoading: false });
    }
  },

  // Screener
  screenerFilters: {},
  screenerResults: [],
  screenerCount: 0,
  screenerLoading: false,
  setScreenerFilters: (filters) => set({ screenerFilters: filters }),
  clearScreenerResults: () => set({ screenerResults: [], screenerCount: 0 }),
  runScreener: async (filters) => {
    const f = filters || get().screenerFilters;
    set({ screenerLoading: true, screenerFilters: f });
    try {
      const data = await screenStocks(f);
      set({ screenerResults: data.results || [], screenerCount: data.count || 0 });
    } catch (e) {
      console.error("runScreener:", e);
      set({ screenerResults: [], screenerCount: 0 });
    } finally {
      set({ screenerLoading: false });
    }
  },
  runEtfScreener: async (filters) => {
    set({ screenerLoading: true });
    try {
      const data = await screenEtfs(filters || {});
      set({ screenerResults: data.results || [], screenerCount: data.count || 0 });
    } catch (e) {
      console.error("runEtfScreener:", e);
      set({ screenerResults: [], screenerCount: 0 });
    } finally {
      set({ screenerLoading: false });
    }
  },
}));
