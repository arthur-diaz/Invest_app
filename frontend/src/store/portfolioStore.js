import { create } from "zustand";
import {
  getPositions,
  getPortfolioValue,
  getWatchlist,
  getWatchlistGroups,
  getMarketOverview,
} from "../api/client.js";

export const usePortfolioStore = create((set) => ({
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

  // Watchlist (legacy flat)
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
}));
