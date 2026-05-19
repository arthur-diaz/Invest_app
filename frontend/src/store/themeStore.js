import { create } from "zustand";

export const useThemeStore = create((set, get) => ({
  theme: "dark",
  toggleTheme: () => {
    const next = get().theme === "dark" ? "light" : "dark";
    set({ theme: next });
    document.documentElement.classList.toggle("dark",  next === "dark");
    document.documentElement.classList.toggle("light", next === "light");
  },

  sidebarOpen: true,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  loadingCount: 0,
  setLoading: (on) => set((s) => ({ loadingCount: s.loadingCount + (on ? 1 : -1) })),
}));
