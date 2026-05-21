import React, { useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Sidebar from "./components/layout/Sidebar.jsx";
import TopBar from "./components/layout/TopBar.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Screener from "./pages/Screener.jsx";
import Portfolio from "./pages/Portfolio.jsx";
import Watchlist    from "./pages/Watchlist.jsx";
import StockDetail  from "./pages/StockDetail.jsx";
import Macro        from "./pages/Macro.jsx";
import { useAppStore } from "./store/index.js";

function MobileWarning() {
  return (
    <div className="flex items-center justify-center h-screen text-center px-6">
      <div>
        <div className="text-4xl mb-4">💻</div>
        <h2 className="text-xl font-semibold mb-2">Optimisé pour desktop</h2>
        <p className="text-muted text-sm">
          Cette application nécessite un écran de 1280px ou plus.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const { theme, sidebarOpen } = useAppStore();
  const sidebarW = sidebarOpen ? 240 : 56;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme]);

  return (
    <BrowserRouter>
      {/* Mobile warning */}
      <div className="block md:hidden">
        <MobileWarning />
      </div>

      {/* Desktop layout */}
      <div className="hidden md:flex min-h-screen">
        <Sidebar />
        <div
          className="flex-1 flex flex-col min-h-screen"
          style={{ marginLeft: sidebarW, transition: "margin-left 0.25s ease" }}
        >
          <TopBar />
          <main
            className="flex-1 pt-14 overflow-auto"
            style={{ backgroundColor: "#0a0a0f" }}
          >
            <div className="p-6">
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/macro" element={<Macro />} />
                <Route path="/screener" element={<Screener />} />
                <Route path="/portfolio" element={<Portfolio />} />
                <Route path="/watchlist"       element={<Watchlist />} />
                <Route path="/stock/:ticker"  element={<StockDetail />} />
              </Routes>
            </div>
          </main>
        </div>
      </div>
    </BrowserRouter>
  );
}
