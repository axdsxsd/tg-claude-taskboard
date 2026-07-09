import type { ReactNode } from "react";
import { LayoutDashboard, Settings } from "lucide-react";

export function Sidebar({ active, children }: { active: "board" | "settings"; children?: ReactNode }) {
  return (
    <aside
      style={{
        width: 246,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        background: "#0c0d12",
        borderRight: "1px solid #17181e",
      }}
    >
      <a href="/" className="tb-logo">
        <span className="tb-logo-mark">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="4" width="6" height="16" rx="2" fill="#fff" fillOpacity="0.95" />
            <rect x="11" y="4" width="6" height="10" rx="2" fill="#fff" fillOpacity="0.7" />
            <rect x="11" y="16" width="6" height="4" rx="2" fill="#fff" fillOpacity="0.45" />
          </svg>
        </span>
        <span>
          <span className="tb-logo-word">
            <b>TG</b> Taskboard
          </span>
          <span className="tb-logo-sub" style={{ display: "block" }}>
            задачи из телеги
          </span>
        </span>
      </a>

      <nav style={{ display: "flex", flexDirection: "column", gap: 2, padding: "2px 10px 8px" }}>
        <a href="/" className={`tb-nav${active === "board" ? " active" : ""}`}>
          <LayoutDashboard size={16} /> Задачи
        </a>
        <a href="/settings" className={`tb-nav${active === "settings" ? " active" : ""}`}>
          <Settings size={16} /> Настройки
        </a>
      </nav>

      {children ?? <div style={{ flex: 1 }} />}

      <div
        style={{
          borderTop: "1px solid #17181e",
          padding: "12px 20px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: 12,
          color: "#6f717b",
        }}
      >
        <span style={{ width: 7, height: 7, borderRadius: 999, background: "#22c55e", boxShadow: "0 0 0 3px rgba(34,197,94,0.15)" }} />
        воркер активен
      </div>
    </aside>
  );
}
