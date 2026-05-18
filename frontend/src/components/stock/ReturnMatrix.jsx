import React, { useState, useEffect } from "react";
import { getReturnMatrix } from "../../api/client.js";

/* ── Couleur interpolée selon CAGR ──────────────────────────────────────── */
function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
const lerp = (a, b, t) => Math.round(a + (b - a) * t);
function mix(c1, c2, t) {
  const [r1, g1, b1] = hexToRgb(c1);
  const [r2, g2, b2] = hexToRgb(c2);
  return `rgb(${lerp(r1, r2, t)},${lerp(g1, g2, t)},${lerp(b1, b2, t)})`;
}
function cagrToColor(cagr) {
  if (cagr <= -10) return "#7f0000";
  if (cagr <   0)  return mix("#ff4444", "#ffdd00", (cagr + 10) / 10);
  if (cagr <  10)  return mix("#ffdd00", "#88cc44", cagr / 10);
  return "#1a6600";
}

/* ── Tooltip positionné ──────────────────────────────────────────────────── */
function Tooltip({ cell, pos }) {
  if (!cell) return null;
  const { annee_achat, annee_fin, duree, cagr, perf_totale } = cell;
  return (
    <div style={{
      position: "fixed", left: pos.x + 12, top: pos.y + 12, zIndex: 99999,
      background: "#1a1a26", border: "1px solid #3a3a52", borderRadius: 8,
      padding: "8px 12px", fontSize: 12, color: "#e8e8f0",
      pointerEvents: "none", boxShadow: "0 4px 16px rgba(0,0,0,0.5)", whiteSpace: "nowrap",
    }}>
      <div style={{ fontWeight: 600, marginBottom: 4, color: "#4f7fff" }}>
        Acheté en {annee_achat}, vendu en {annee_fin}
      </div>
      <div style={{ color: "#8888aa" }}>Durée : {duree} an{duree > 1 ? "s" : ""}</div>
      <div style={{ color: cagr >= 0 ? "#22c55e" : "#ef4444", fontWeight: 600 }}>
        CAGR : {cagr >= 0 ? "+" : ""}{cagr.toFixed(1)}% / an
      </div>
      <div style={{ color: perf_totale >= 0 ? "#22c55e" : "#ef4444" }}>
        Perf. totale : {perf_totale >= 0 ? "+" : ""}{perf_totale.toFixed(1)}%
      </div>
    </div>
  );
}

/* ── Composant principal ─────────────────────────────────────────────────── */
export default function ReturnMatrix({ ticker }) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [tooltip, setTooltip] = useState(null);
  const [pos,     setPos]     = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!ticker) return;
    setData(null); setLoading(true);
    getReturnMatrix(ticker)
      .then(setData)
      .catch(() => setData({ error: "fetch_error" }))
      .finally(() => setLoading(false));
  }, [ticker]);

  const TITLE = "Matrice de rendement annualisé (CAGR)";
  const SUB   = "Chaque cellule = CAGR pour une année d'achat et une durée de détention";
  const titleStyle = { fontSize: 11, fontWeight: 700, color: "#8888aa", textTransform: "uppercase", letterSpacing: "0.08em" };
  const subStyle   = { fontSize: 11, color: "#8888aa", marginTop: 2 };

  if (loading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={titleStyle}>{TITLE}</div>
        <div style={{ height: 200, background: "#1e293b", borderRadius: 8, animation: "pulse 1.5s ease-in-out infinite" }} />
      </div>
    );
  }

  if (!data || data.error) {
    const msg = data?.error === "insufficient_history"
      ? "Historique insuffisant pour afficher la matrice (moins de 3 ans)"
      : "Données historiques non disponibles — ce titre n'est pas référencé par notre fournisseur";
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={titleStyle}>{TITLE}</div>
        <p style={{ fontSize: 12, color: "#8888aa", fontStyle: "italic", margin: 0 }}>{msg}</p>
      </div>
    );
  }

  const { cells, annees_achat, max_duree } = data;

  // Lookup : annee_achat → duree → cell
  const lookup = {};
  for (const c of cells) {
    if (!lookup[c.annee_achat]) lookup[c.annee_achat] = {};
    lookup[c.annee_achat][c.duree] = c;
  }
  const durees = Array.from({ length: max_duree }, (_, i) => i + 1);

  // CSS Grid : 1ère colonne fixe (label durée) + N colonnes équivalentes (1fr) pour les années
  const LABEL_W = 32;
  const gridStyle = {
    display: "grid",
    gridTemplateColumns: `${LABEL_W}px repeat(${annees_achat.length}, minmax(0, 1fr))`,
    columnGap: 2,
    rowGap: 2,
    width: "100%",
  };

  return (
    <div onMouseLeave={() => setTooltip(null)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Titre + sous-titre */}
      <div>
        <div style={titleStyle}>{TITLE}</div>
        <div style={subStyle}>{SUB}</div>
      </div>

      {/* Matrice — un seul grid pour aligner parfaitement headers et cellules */}
      <div style={gridStyle}>
        {/* Header row */}
        <div /> {/* coin vide en haut à gauche */}
        {annees_achat.map((a) => (
          <div key={`h-${a}`} style={{
            height: 44,
            position: "relative",
            overflow: "visible",
          }}>
            <span style={{
              position: "absolute",
              left: "50%",
              bottom: 2,
              transform: "translateX(-50%) rotate(-0deg)",
              transformOrigin: "50% 100%",
              whiteSpace: "nowrap",
              fontSize: 15,
              color: "#8888aa",
              fontFamily: "monospace",
              lineHeight: 1,
            }}>{a}</span>
          </div>
        ))}

        {/* Body rows */}
        {durees.map((duree) => (
          <React.Fragment key={`r-${duree}`}>
            {/* Label durée */}
            <div style={{
              fontSize: 10, color: "#8888aa", textAlign: "right", paddingRight: 6,
              display: "flex", alignItems: "center", justifyContent: "flex-end",
              fontFamily: "monospace",
            }}>
              {duree}a
            </div>
            {/* Cellules */}
            {annees_achat.map((annee_achat) => {
              const cell = lookup[annee_achat]?.[duree];
              const isEmpty = !cell;
              return (
                <div key={`c-${annee_achat}-${duree}`}
                  style={{
                    aspectRatio: "1 / 1",
                    background: isEmpty ? "#1e1e2e" : cagrToColor(cell.cagr),
                    borderRadius: 3,
                    cursor: isEmpty ? "default" : "crosshair",
                    opacity: isEmpty ? 0.2 : 1,
                    minWidth: 0,
                  }}
                  onMouseEnter={(e) => {
                    if (!isEmpty) {
                      setTooltip(cell);
                      setPos({ x: e.clientX, y: e.clientY });
                    }
                  }}
                  onMouseMove={(e) => {
                    if (!isEmpty) setPos({ x: e.clientX, y: e.clientY });
                  }}
                  onMouseLeave={() => setTooltip(null)}
                />
              );
            })}
          </React.Fragment>
        ))}
      </div>

      {/* Légende */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4, maxWidth: 360 }}>
        <div style={{
          height: 8, borderRadius: 4,
          background: "linear-gradient(to right, #7f0000, #ff4444, #ffdd00, #88cc44, #1a6600)",
        }} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#8888aa", fontFamily: "monospace" }}>
          <span>≤ -10%</span><span>0%</span><span>≥ +10%</span>
        </div>
      </div>

      <Tooltip cell={tooltip} pos={pos} />
    </div>
  );
}
