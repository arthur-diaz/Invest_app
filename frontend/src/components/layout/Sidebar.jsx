import React from "react";
import { NavLink } from "react-router-dom";
import { LayoutDashboard, Search, Briefcase, Star, Globe, ChevronLeft, ChevronRight, TrendingUp } from "lucide-react";
import { useAppStore } from "../../store/index.js";

const links = [
  { to: "/",        label: "Dashboard",  icon: LayoutDashboard },
  { to: "/macro",   label: "Macro",      icon: Globe },
  { to: "/screener",label: "Screener",   icon: Search },
  { to: "/portfolio",label: "Portfolio", icon: Briefcase },
  { to: "/watchlist",label: "Watchlists",icon: Star },
];

export default function Sidebar() {
  const { sidebarOpen, toggleSidebar } = useAppStore();

  return (
    <aside
      className="fixed top-0 left-0 h-screen flex flex-col z-40"
      style={{
        width: sidebarOpen ? 240 : 56,
        backgroundColor: "#0d0d15",
        borderRight: "1px solid #2a2a3d",
        transition: "width 0.25s ease",
        overflow: "hidden",
      }}
    >
      {/* Logo */}
      <div
        className="flex items-center border-b border-subtle flex-shrink-0"
        style={{
          padding: sidebarOpen ? "20px 24px" : "20px 0",
          justifyContent: sidebarOpen ? "flex-start" : "center",
          gap: 8,
          minHeight: 64,
        }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: "linear-gradient(135deg, #4f7fff 0%, #22c55e 100%)" }}
        >
          <TrendingUp size={17} color="#fff" strokeWidth={2.5} />
        </div>
        {sidebarOpen && (
          <span
            className="text-lg font-semibold tracking-tight whitespace-nowrap"
            style={{ fontFamily: "DM Sans", color: "#e8e8f0" }}
          >
            Invest app
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex flex-col gap-1 py-4 flex-1" style={{ padding: sidebarOpen ? "16px 12px" : "16px 6px" }}>
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            title={!sidebarOpen ? label : undefined}
            className={({ isActive }) =>
              [
                "flex items-center rounded-lg text-sm font-medium transition-all",
                sidebarOpen ? "gap-3 px-3 py-2.5" : "justify-center py-2.5",
                isActive
                  ? "bg-accent/15 text-accent"
                  : "text-muted hover:text-dark-text hover:bg-white/5",
              ].join(" ")
            }
          >
            <Icon size={18} className="flex-shrink-0" />
            {sidebarOpen && <span className="whitespace-nowrap">{label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Toggle button */}
      <div className="border-t border-subtle flex-shrink-0" style={{ padding: sidebarOpen ? "12px 12px" : "12px 6px" }}>
        <button
          onClick={toggleSidebar}
          title={sidebarOpen ? "Réduire la sidebar" : "Agrandir la sidebar"}
          className="w-full flex items-center rounded-lg py-2 text-muted hover:text-dark-text hover:bg-white/5 transition-all"
          style={{ justifyContent: sidebarOpen ? "flex-end" : "center", paddingRight: sidebarOpen ? 12 : 0, paddingLeft: sidebarOpen ? 12 : 0 }}
        >
          {sidebarOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          {sidebarOpen && <span className="text-xs ml-2 whitespace-nowrap">Réduire</span>}
        </button>
      </div>
    </aside>
  );
}
