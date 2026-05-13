import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Sun, Moon } from "lucide-react";
import { useAppStore } from "../../store/index.js";

const SIDEBAR_OPEN_W = 240;
const SIDEBAR_CLOSED_W = 56;

const PAGE_TITLES = {
  "/": "Dashboard",
  "/screener": "Screener",
  "/portfolio": "Portfolio",
};

export default function TopBar() {
  const location = useLocation();
  const title = PAGE_TITLES[location.pathname] || "InvestIQ";
  const { theme, toggleTheme, loadingCount, sidebarOpen } = useAppStore();
  const sidebarW = sidebarOpen ? SIDEBAR_OPEN_W : SIDEBAR_CLOSED_W;
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const timeStr = now.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const dateStr = now.toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <header
      className="fixed top-0 right-0 h-14 flex items-center justify-between px-6 z-30"
      style={{
        left: sidebarW,
        backgroundColor: "#0a0a0f",
        borderBottom: "1px solid #2a2a3d",
        transition: "left 0.25s ease",
      }}
    >
      {/* Loading bar */}
      {loadingCount > 0 && (
        <div
          className="absolute top-0 left-0 right-0 h-0.5 overflow-hidden"
          style={{ background: "#2a2a3d" }}
        >
          <div
            className="h-full animate-pulse"
            style={{
              background: "#4f7fff",
              width: "40%",
              animation: "loading-bar 1.5s infinite ease-in-out",
            }}
          />
        </div>
      )}

      <h1
        className="text-lg font-semibold"
        style={{ fontFamily: "DM Sans", color: "#e8e8f0" }}
      >
        {title}
      </h1>

      <div className="flex items-center gap-6">
        <div className="text-right hidden sm:block">
          <div className="text-xs text-muted font-mono">{dateStr}</div>
          <div className="text-sm font-mono" style={{ color: "#e8e8f0" }}>
            {timeStr}
          </div>
        </div>

        <button
          onClick={toggleTheme}
          className="p-2 rounded-lg transition-colors hover:bg-white/5"
          title="Toggle theme"
        >
          {theme === "dark" ? (
            <Sun size={18} className="text-muted hover:text-dark-text" />
          ) : (
            <Moon size={18} className="text-muted hover:text-dark-text" />
          )}
        </button>
      </div>
    </header>
  );
}
