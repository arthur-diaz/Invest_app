import React from "react";

function Skeleton() {
  return <div className="skeleton h-8 w-32 mt-1" />;
}

export default function KPICard({ label, value, sub, subColor, loading, icon: Icon }) {
  return (
    <div className="card flex flex-col gap-1 min-h-[100px]">
      <div className="flex items-center gap-2 text-xs text-muted uppercase tracking-widest font-medium">
        {Icon && <Icon size={14} />}
        {label}
      </div>
      {loading ? (
        <Skeleton />
      ) : (
        <>
          <div
            className="text-2xl font-semibold font-mono mt-1 leading-none"
            style={{ color: "#e8e8f0", fontFamily: "JetBrains Mono" }}
          >
            {value ?? "—"}
          </div>
          {sub && (
            <div
              className="text-sm font-mono mt-0.5"
              style={{ color: subColor || "#8888aa" }}
            >
              {sub}
            </div>
          )}
        </>
      )}
    </div>
  );
}
