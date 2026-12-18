import { useMemo, useState } from "react";
import { X, Search } from "lucide-react";
import { urlImagenProducto } from "../utils/exportarPDF";
import { clave } from "../utils/textos";

export default function GaleriaImagenes({ open, onClose, catalog, quote, seleccion, onChange }) {
  const [q, setQ] = useState("");

  // Todos los productos del catálogo que tienen imagen
  const productos = useMemo(
    () =>
      [...(catalog.equipos || []), ...(catalog.accesorios || [])]
        .filter((p) => p.imagen)
        .map((p) => ({ ...p, key: `${p.tipo}:${p.id}` })),
    [catalog]
  );

  // Los que ya están en la cotización salen primero
  const enCot = useMemo(() => {
    const s = new Set();
    (quote.items?.equipos || []).forEach((i) => i.pid && s.add(`equipo:${i.pid}`));
    (quote.items?.accesorios || []).forEach((i) => i.pid && s.add(`accesorio:${i.pid}`));
    return s;
  }, [quote.items]);

  const lista = useMemo(() => {
    const t = clave(q);
    return productos
      .filter((p) => !t || clave(p.name).includes(t) || clave(p.marca || "").includes(t))
      .sort((a, b) => {
        const d = Number(enCot.has(b.key)) - Number(enCot.has(a.key));
        return d || a.name.localeCompare(b.name, "es", { numeric: true });
      });
  }, [productos, q, enCot]);

  if (!open) return null;

  const validas = seleccion.filter((k) => productos.some((p) => p.key === k));
  const toggle = (k) =>
    onChange(seleccion.includes(k) ? seleccion.filter((x) => x !== k) : [...seleccion, k]);

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(15,23,42,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", borderRadius: 12, width: "min(980px, 100%)", maxHeight: "90vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 50px rgba(0,0,0,.3)" }}
      >
        {/* Cabecera */}
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Imágenes para el PDF</div>
          <div style={{ position: "relative", flex: "1 1 220px" }}>
            <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar imagen por producto o marca…"
              style={{ width: "100%", paddingLeft: 32 }}
              autoFocus
            />
          </div>
          <button className="btn" onClick={onClose} aria-label="Cerrar"><X size={16} /></button>
        </div>

        {/* Galería */}
        <div style={{ padding: 16, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
          {lista.length === 0 && (
            <div style={{ gridColumn: "1 / -1", textAlign: "center", color: "#64748b", padding: 24 }}>
              {productos.length === 0
                ? "Aún no hay imágenes. Súbelas en el catálogo, dentro de cada producto."
                : "Sin resultados."}
            </div>
          )}
          {lista.map((p) => {
            const orden = seleccion.indexOf(p.key) + 1;
            const activo = orden > 0;
            return (
              <button
                key={p.key}
                onClick={() => toggle(p.key)}
                style={{
                  position: "relative", textAlign: "left", cursor: "pointer", padding: 6, borderRadius: 10,
                  background: activo ? "#eef2ff" : "#fff",
                  border: activo ? "2px solid #4f46e5" : "2px solid #e2e8f0",
                  fontFamily: "inherit",
                }}
              >
                <img
                  src={urlImagenProducto(p.imagen)}
                  alt={p.name}
                  loading="lazy"
                  style={{ width: "100%", height: 170, objectFit: "contain", background: "#f8fafc", borderRadius: 6, display: "block" }}
                />
                {activo && (
                  <span style={{ position: "absolute", top: 10, left: 10, background: "#4f46e5", color: "#fff", borderRadius: 999, minWidth: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700 }}>
                    {orden}
                  </span>
                )}
                <div style={{ fontSize: 12, fontWeight: 600, marginTop: 6, lineHeight: 1.25, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                  {p.name}
                </div>
                {enCot.has(p.key) && (
                  <div style={{ fontSize: 10, color: "#4f46e5", fontWeight: 700, marginTop: 2 }}>EN ESTA COTIZACIÓN</div>
                )}
              </button>
            );
          })}
        </div>

        {/* Pie */}
        <div style={{ padding: "12px 18px", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "#475569" }}>
            {validas.length} seleccionada(s) · saldrán al final del PDF en este orden
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            {seleccion.length > 0 && <button className="btn" onClick={() => onChange([])}>Quitar todas</button>}
            <button className="btn btn-primary" onClick={onClose}>Listo</button>
          </span>
        </div>
      </div>
    </div>
  );
}