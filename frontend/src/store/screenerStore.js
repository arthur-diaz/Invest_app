import { create } from "zustand";
import { screenStocks, screenEtfs } from "../api/client.js";

export const useScreenerStore = create((set, get) => ({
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
