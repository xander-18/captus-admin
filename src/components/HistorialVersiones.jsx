import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, RotateCcw, FileDown, GitCompare, FileText, ExternalLink } from "lucide-react";
import { getVersiones } from "../api";
import { compararCotizaciones } from "../utils/compararCotizaciones";
import { previsualizarPDF } from "../utils/exportarPDF";

const fmt = (n) => "S/ " + (n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const NOMBRE_CAMPO = { qty: "Cantidad", costo: "Costo", precio: "Precio" };
const quien = (v) => v.usuario_nombre || `usuario #${v.usuario_id}`;

// "Hoy, 4:32 p. m." · "Ayer, 10:15 a. m." · "12 dic, 3:00 p. m."
const cuando = (t) => {
  const d = new Date(t);
  const ahora = new Date();
  const ayer = new Date(ahora);
  ayer.setDate(ahora.getDate() - 1);
  const hora = d.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === ahora.toDateString()) return `Hoy, ${hora}`;
  if (d.toDateString() === ayer.toDateString()) return `Ayer, ${hora}`;
  return `${d.toLocaleDateString("es-PE", { day: "numeric", month: "short" }).replace(".", "")}, ${hora}`;
};

const COLORES_ESTADO = {
  borrador: ["#f1f5f9", "#475569"], revision: ["#fef3c7", "#92400e"], aprobada: ["#dcfce7", "#166534"],
  enviada: ["#dbeafe", "#1e40af"], ganada: ["#bbf7d0", "#14532d"], anulada: ["#fee2e2", "#991b1b"],
};

// Convierte el diff en chips cortos + lista detallada, en lenguaje simple
function describir(diff, estados) {
  const items = [...diff.equipos, ...diff.accesorios];
  const nuevos = items.filter((f) => f.tipo === "nuevo");
  const quitados = items.filter((f) => f.tipo === "quitado");
  const cambiados = items.filter((f) => f.tipo === "cambio");
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

  const chips = [];
  if (nuevos.length) chips.push({ k: "ok", t: `＋ ${plural(nuevos.length, "producto agregado", "productos agregados")}` });
  if (quitados.length) chips.push({ k: "bad", t: `− ${plural(quitados.length, "producto quitado", "productos quitados")}` });
  if (cambiados.length) chips.push({ k: "warn", t: `✎ ${plural(cambiados.length, "producto modificado", "productos modificados")}` });
  if (diff.campos.length) chips.push({ k: "warn", t: `✎ ${plural(diff.campos.length, "dato cambiado", "datos cambiados")}` });

  const vt = diff.resumen.find((r) => r.label === "Venta total");
  const d = vt ? vt.despues - vt.antes : 0;
  if (Math.abs(d) >= 0.005) chips.push({ k: d > 0 ? "up" : "down", t: `El total ${d > 0 ? "subió" : "bajó"} ${fmt(Math.abs(d))}` });

  const detalle = [];
  diff.campos.forEach((c) => {
    const f = (x) => (c.label === "Estado" ? estados[x] || x : x);
    detalle.push(`${c.label}: ${f(c.antes)} → ${f(c.despues)}`);
  });
  items.forEach((f) => {
    if (f.tipo === "nuevo") detalle.push(`＋ ${f.nombre} (${f.it.qty} × ${fmt(f.it.precio)})`);
    else if (f.tipo === "quitado") detalle.push(`− ${f.nombre} (${f.it.qty} × ${fmt(f.it.precio)})`);
    else
      detalle.push(
        `✎ ${f.nombre}: ` +
          f.cambios
            .map((c) => `${NOMBRE_CAMPO[c.campo]} ${c.campo === "qty" ? c.antes : fmt(c.antes)} → ${c.campo === "qty" ? c.despues : fmt(c.despues)}`)
            .join(" · ")
      );
  });
  diff.resumen.forEach((r) => {
    if (Math.abs(r.antes - r.despues) < 0.005) return;
    if (["Equipos (venta)", "Accesorios / materiales (venta)"].includes(r.label)) return; // ya se ven por producto
    const v = (n) => (r.pct ? n.toFixed(1) + "%" : fmt(n));
    detalle.push(`${r.label}: ${v(r.antes)} → ${v(r.despues)}`);
  });
  return { chips, detalle };
}

export default function HistorialVersiones({
  open, onClose, quoteId, catalog, calcular, estados, onRestaurar, onPdf,
}) {
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [modo, setModo] = useState("ver");      // "ver" | "comparar"
  const [sel, setSel] = useState(null);         // versión mostrada (DESPUÉS en comparar)
  const [compA, setCompA] = useState(null);     // versión de la izquierda en comparar (ANTES)
  const [urls, setUrls] = useState({});         // version -> blob URL del PDF
  const [fallos, setFallos] = useState({});
  const cache = useRef({});
  const pendientes = useRef(new Set());
  const abierto = useRef(false);

  const liberar = () => {
    Object.values(cache.current).forEach((u) => URL.revokeObjectURL(u));
    cache.current = {};
    pendientes.current.clear();
    setUrls({});
    setFallos({});
  };

  // Cargar todas las versiones al abrir
  useEffect(() => {
    abierto.current = open;
    if (!open) return;
    let vivo = true;
    setCargando(true);
    setError("");
    setModo("ver");
    getVersiones(quoteId)
      .then((rows) => {
        if (!vivo) return;
        setLista(rows);
        setSel(rows[0]?.version ?? null);
        setCompA(rows[1]?.version ?? rows[0]?.version ?? null);
      })
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => { vivo = false; abierto.current = false; liberar(); };
  }, [open, quoteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const vs = useMemo(
    () =>
      lista.map((r) => {
        const q = { ...r.datos, id: quoteId, numero: r.numero, version: r.version };
        return { ...r, q, total: calcular(q).ventaTotal };
      }),
    [lista, quoteId, calcular]
  );
  const idx = (n) => vs.findIndex((v) => v.version === n);

  // Genera el PDF de una versión (una sola vez; queda en caché mientras el modal esté abierto)
  const pedir = useCallback(
    async (v) => {
      if (!v || cache.current[v.version] || pendientes.current.has(v.version)) return;
      pendientes.current.add(v.version);
      try {
        const url = await previsualizarPDF(v.q, calcular(v.q), catalog);
        if (!abierto.current) { URL.revokeObjectURL(url); return; }
        cache.current[v.version] = url;
        setUrls({ ...cache.current });
      } catch (e) {
        setFallos((f) => ({ ...f, [v.version]: e.message }));
      } finally {
        pendientes.current.delete(v.version);
      }
    },
    [catalog, calcular]
  );

  // Genera lo que se está viendo y adelanta la versión anterior (para que navegar sea rápido)
  useEffect(() => {
    if (!open || !vs.length || sel == null) return;
    pedir(vs[idx(sel)]);
    if (modo === "comparar" && compA != null) pedir(vs[idx(compA)]);
    pedir(vs[idx(sel) + 1]);
  }, [open, vs, sel, compA, modo, pedir]); // eslint-disable-line react-hooks/exhaustive-deps

  const elegir = (n) => {
    setSel(n);
    if (modo === "comparar") setCompA((vs[idx(n) + 1] ?? vs[idx(n)])?.version);
  };

  // Teclado: ↑ más nueva · ↓ más antigua · Esc cierra
  useEffect(() => {
    if (!open) return;
    const h = (e) => {
      if (e.key === "Escape") return onClose();
      if (/^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const i = idx(sel) + (e.key === "ArrowDown" ? 1 : -1);
        if (vs[i]) elegir(vs[i].version);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }); // sin deps: siempre con el estado fresco

  const B = vs[idx(sel)];
  const A = modo === "comparar" ? vs[idx(compA)] : vs[idx(sel) + 1];
  const diff = A && B && A.version !== B.version ? compararCotizaciones(A.q, B.q, catalog, calcular) : null;
  const cambios = diff ? describir(diff, estados) : null;

  // "Actual" = el último guardado · "Original" = el primero
  const marca = (v) => {
    const i = idx(v.version);
    if (i === 0) return "Actual";
    if (i === vs.length - 1) return "Original";
    return null;
  };

  const restaurar = (v) => {
    if (window.confirm(
      `¿Quieres volver a la versión de ${cuando(v.creado_en)}?\n\n` +
      `Se abrirá en el editor, pero todavía NO se guarda. Si pulsas Guardar, se crea un guardado nuevo. ` +
      `No se borra nada de este historial.`
    )) onRestaurar(v.q);
  };

  const etiquetaVersion = (v) => {
    const m = marca(v);
    return `${m ? m + " · " : ""}${cuando(v.creado_en)} · ${estados[v.status] || v.status || ""} · ${quien(v)}`;
  };

  const cabecera = (v, rotulo, claseRotulo, onSel) => {
    const esActual = idx(v.version) === 0;
    return (
      <div className="hv-phead">
        <div className="hv-ptit">
          {rotulo && <span className={`hv-lab ${claseRotulo}`}>{rotulo}</span>}
          {modo === "comparar" ? (
            <select className="hv-select" value={v.version} onChange={(e) => onSel(Number(e.target.value))}>
              {vs.map((x) => <option key={x.version} value={x.version}>{etiquetaVersion(x)}</option>)}
            </select>
          ) : (
            <span>
              <b>{cuando(v.creado_en)}</b> · {estados[v.status] || v.status} · {quien(v)}
              {marca(v) && <span className={`hv-actual ${marca(v) === "Original" ? "orig" : ""}`} style={{ marginLeft: 8 }}>{marca(v)}</span>}
            </span>
          )}
        </div>
        <div className="hv-acts">
          <button className="btn" onClick={() => restaurar(v)} disabled={esActual}
                  title={esActual ? "Esta ya es la versión actual" : "Abrir esta versión en el editor"}>
            <RotateCcw size={14} /> Usar esta versión
          </button>
          <button className="btn" onClick={() => onPdf(v.q)}><FileDown size={14} /> Descargar PDF</button>
          {urls[v.version] && (
            <a className="hv-open" href={urls[v.version]} target="_blank" rel="noreferrer" title="Abrir en una pestaña nueva">
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>
    );
  };

  // OJO: es una función (no un componente) para que el iframe no se reinicie en cada render
  const panel = (v, rotulo, claseRotulo, onSel) => {
    if (!v) return null;
    const url = urls[v.version];
    return (
      <div className="hv-pane" key={rotulo || "u"}>
        {cabecera(v, rotulo, claseRotulo, onSel)}
        <div className="hv-framewrap">
          {url ? (
            <iframe key={url} className="hv-frame" title={`Cotización del ${cuando(v.creado_en)}`}
                    src={`${url}#toolbar=0&navpanes=0&view=FitH`} />
          ) : fallos[v.version] ? (
            <div className="hv-center">No se pudo mostrar el PDF.<br /><small>{fallos[v.version]}</small></div>
          ) : (
            <div className="hv-center"><span className="hv-spin" /> Preparando la cotización…</div>
          )}
        </div>
      </div>
    );
  };

  if (!open) return null;

  return (
    <div className="hv-overlay" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <style>{CSS}</style>
      <div className="hv-modal">
        <div className="hv-head">
          <div className="hv-title">
            Historial de cambios · <span>{vs[0]?.numero || "Cotización"}</span>
            <small>{vs.length} {vs.length === 1 ? "guardado" : "guardados"}</small>
          </div>
          <div className="hv-modos">
            <button className={modo === "ver" ? "on" : ""} onClick={() => setModo("ver")}>
              <FileText size={14} /> Ver
            </button>
            <button className={modo === "comparar" ? "on" : ""} disabled={vs.length < 2}
                    onClick={() => { setModo("comparar"); setCompA((vs[idx(sel) + 1] ?? vs[idx(sel)])?.version); }}>
              <GitCompare size={14} /> Comparar dos
            </button>
          </div>
          <button className="btn" onClick={onClose} aria-label="Cerrar"><X size={16} /></button>
        </div>

        {error && <div className="alert-box alert-warning" style={{ margin: 12 }}>{error}</div>}
        {cargando && <div className="hv-center" style={{ flex: 1 }}><span className="hv-spin" /> Cargando historial…</div>}
        {!cargando && !error && vs.length === 0 && (
          <div className="hv-center" style={{ flex: 1 }}>Esta cotización todavía no tiene guardados en el historial.</div>
        )}

        {vs.length > 0 && (
          <div className="hv-body">
            {/* LÍNEA DE TIEMPO */}
            <div className="hv-side">
              {vs.map((v, i) => {
                const prev = vs[i + 1];
                const d = prev ? v.total - prev.total : null;
                const cambioEstado = prev && prev.status !== v.status
                  ? `Pasó de ${estados[prev.status] || prev.status} a ${estados[v.status] || v.status}` : null;
                const [bg, fg] = COLORES_ESTADO[v.status] || COLORES_ESTADO.borrador;
                const m = marca(v);
                const clases = ["hv-card", v.version === sel ? "on" : "", modo === "comparar" && v.version === compA ? "isA" : ""].join(" ");
                return (
                  <button key={v.version} className={clases} onClick={() => elegir(v.version)}>
                    <div className="hv-ctop">
                      <b>{cuando(v.creado_en)}</b>
                      <span className="hv-badge" style={{ background: bg, color: fg }}>{estados[v.status] || v.status}</span>
                    </div>
                    <div className="hv-tags">
                      {m && <span className={`hv-actual ${m === "Original" ? "orig" : ""}`}>{m}</span>}
                      {modo === "comparar" && v.version === compA && <span className="hv-ab">ANTES</span>}
                      {modo === "comparar" && v.version === sel && <span className="hv-ab b">DESPUÉS</span>}
                    </div>
                    <div className="hv-ctotal">
                      {fmt(v.total)}
                      {d == null ? <em className="hv-d">Así empezó</em>
                        : Math.abs(d) < 0.005 ? <em className="hv-d">Sin cambio de precio</em>
                        : <em className={`hv-d ${d > 0 ? "up" : "down"}`}>{d > 0 ? "▲ Subió " : "▼ Bajó "}{fmt(Math.abs(d))}</em>}
                    </div>
                    {cambioEstado && <div className="hv-estado">{cambioEstado}</div>}
                    <div className="hv-cmeta">Guardó: {quien(v)}</div>
                  </button>
                );
              })}
            </div>

            {/* VISOR */}
            <div className="hv-main">
              <div className="hv-cambios">
                {!A ? (
                  <span className="hv-muted">Así se guardó la cotización por primera vez.</span>
                ) : !diff ? (
                  <span className="hv-muted">Estás comparando un guardado consigo mismo.</span>
                ) : (
                  <>
                    <span className="hv-muted">
                      {modo === "comparar"
                        ? "Lo que cambió de ANTES a DESPUÉS:"
                        : `Lo que cambió desde el guardado anterior (${cuando(A.creado_en)}):`}
                    </span>
                    {cambios.chips.length === 0
                      ? <span className="hv-chip">Sin cambios visibles</span>
                      : cambios.chips.map((c, i) => <span key={i} className={`hv-chip ${c.k}`}>{c.t}</span>)}
                    {cambios.detalle.length > 0 && (
                      <details className="hv-det">
                        <summary>Ver todos los cambios ({cambios.detalle.length})</summary>
                        <ul>{cambios.detalle.map((t, i) => <li key={i}>{t}</li>)}</ul>
                      </details>
                    )}
                  </>
                )}
              </div>

              <div className={`hv-panes ${modo === "comparar" ? "dos" : ""}`}>
                {modo === "comparar" ? (
                  <>
                    {panel(A, "Antes", "a", setCompA)}
                    {panel(B, "Después", "b", setSel)}
                  </>
                ) : (
                  panel(B, null, "", null)
                )}
              </div>
              <div className="hv-hint">
                {modo === "comparar"
                  ? "Haz clic en un guardado de la izquierda para compararlo con el anterior · Esc para cerrar"
                  : "Haz clic en un guardado de la izquierda, o usa ↑ ↓ · Esc para cerrar"}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const CSS = `
.hv-overlay{position:fixed;inset:0;z-index:9000;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:12px}
.hv-modal{background:#fff;border-radius:14px;width:min(1360px,100%);height:min(94vh,940px);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.3)}
.hv-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}
.hv-title{font-weight:800;font-size:16px;display:flex;align-items:baseline;gap:8px}
.hv-title span{color:#4f46e5}.hv-title small{color:#64748b;font-weight:600;font-size:12px}
.hv-modos{display:flex;background:#f1f5f9;border-radius:999px;padding:3px;gap:2px}
.hv-modos button{display:inline-flex;align-items:center;gap:6px;border:0;background:none;padding:6px 14px;border-radius:999px;font:inherit;font-size:13px;font-weight:700;color:#475569;cursor:pointer}
.hv-modos button.on{background:#fff;color:#4f46e5;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.hv-modos button:disabled{opacity:.4;cursor:not-allowed}
.hv-body{flex:1;min-height:0;display:grid;grid-template-columns:290px 1fr}
.hv-side{overflow-y:auto;padding:10px;background:#f8fafc;border-right:1px solid #e2e8f0;display:flex;flex-direction:column;gap:8px}
.hv-card{text-align:left;font:inherit;background:#fff;border:1.5px solid #e2e8f0;border-radius:10px;padding:10px 12px;cursor:pointer;transition:.12s;flex-shrink:0}
.hv-card:hover{border-color:#a5b4fc;transform:translateX(2px)}
.hv-card.on{border-color:#4f46e5;box-shadow:0 0 0 3px rgba(79,70,229,.15)}
.hv-card.isA{border-style:dashed;border-color:#f59e0b}
.hv-ctop{display:flex;align-items:center;gap:6px;font-size:14px}
.hv-badge{margin-left:auto;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;padding:2px 8px;border-radius:999px;white-space:nowrap}
.hv-tags{display:flex;gap:4px;margin-top:4px;flex-wrap:wrap;empty-cells:hide}
.hv-tags:empty{display:none}
.hv-actual{font-size:10px;font-weight:800;background:#4f46e5;color:#fff;padding:2px 8px;border-radius:999px;display:inline-block}
.hv-actual.orig{background:#64748b}
.hv-ab{font-size:10px;font-weight:800;background:#f59e0b;color:#fff;padding:2px 7px;border-radius:999px}
.hv-ab.b{background:#4f46e5}
.hv-ctotal{margin-top:6px;font-weight:800;font-size:15px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.hv-d{font-style:normal;font-size:11px;font-weight:700;color:#64748b}
.hv-d.up{color:#15803d}.hv-d.down{color:#b91c1c}
.hv-estado{margin-top:4px;font-size:12px;font-weight:700;color:#92400e;background:#fef3c7;border-radius:6px;padding:3px 8px;display:inline-block}
.hv-cmeta{margin-top:4px;font-size:11px;color:#64748b}
.hv-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.hv-cambios{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px}
.hv-muted{color:#64748b;font-weight:600}
.hv-chip{font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:#f1f5f9;color:#475569}
.hv-chip.ok{background:#dcfce7;color:#166534}.hv-chip.bad{background:#fee2e2;color:#991b1b}
.hv-chip.warn{background:#fef3c7;color:#92400e}.hv-chip.up{background:#dbeafe;color:#1e40af}.hv-chip.down{background:#fce7f3;color:#9d174d}
.hv-det{flex-basis:100%;font-size:13px}
.hv-det summary{cursor:pointer;color:#4f46e5;font-weight:700}
.hv-det ul{margin:6px 0 0;padding-left:18px;max-height:130px;overflow-y:auto;color:#334155}
.hv-panes{flex:1;min-height:0;display:grid;grid-template-columns:1fr;gap:8px;padding:8px;background:#e2e8f0}
.hv-panes.dos{grid-template-columns:1fr 1fr}
.hv-pane{background:#fff;border-radius:8px;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.hv-phead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-bottom:1px solid #e2e8f0;flex-wrap:wrap;font-size:13px}
.hv-ptit{display:flex;align-items:center;gap:8px;min-width:0;flex:1 1 200px}
.hv-lab{font-size:11px;font-weight:800;text-transform:uppercase;white-space:nowrap;padding:3px 10px;border-radius:999px;color:#fff;background:#4f46e5}
.hv-lab.a{background:#f59e0b}
.hv-lab.b{background:#4f46e5}

/* SELECT con estilo propio */
.hv-select{
  -webkit-appearance:none;-moz-appearance:none;appearance:none;
  flex:1;min-width:0;max-width:100%;
  font:inherit;font-size:13px;font-weight:600;color:#1e293b;
  background-color:#f8fafc;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:right 10px center;
  border:1.5px solid #cbd5e1;border-radius:10px;
  padding:7px 32px 7px 12px;cursor:pointer;
  text-overflow:ellipsis;white-space:nowrap;overflow:hidden;
  transition:border-color .12s, box-shadow .12s, background-color .12s;
}
.hv-select:hover{border-color:#818cf8;background-color:#fff}
.hv-select:focus{outline:none;border-color:#4f46e5;box-shadow:0 0 0 3px rgba(79,70,229,.18);background-color:#fff}
.hv-select option{font-weight:500;color:#1e293b}

.hv-acts{display:flex;align-items:center;gap:6px}
.hv-open{display:inline-flex;color:#64748b;padding:6px}
.hv-framewrap{flex:1;min-height:0;position:relative;background:#525659}
.hv-frame{position:absolute;inset:0;width:100%;height:100%;border:0}
.hv-center{display:flex;align-items:center;justify-content:center;gap:10px;height:100%;color:#e2e8f0;text-align:center;padding:16px}
.hv-modal > .hv-center{color:#64748b}
.hv-spin{width:20px;height:20px;border-radius:50%;border:3px solid rgba(148,163,184,.4);border-top-color:#4f46e5;animation:hvgirar .8s linear infinite;display:inline-block}
@keyframes hvgirar{to{transform:rotate(360deg)}}
.hv-hint{font-size:11px;color:#94a3b8;text-align:center;padding:4px;border-top:1px solid #e2e8f0}
@media (max-width:860px){
  .hv-body{grid-template-columns:1fr;grid-template-rows:auto 1fr}
  .hv-side{flex-direction:row;overflow-x:auto;overflow-y:hidden;border-right:0;border-bottom:1px solid #e2e8f0}
  .hv-card{min-width:210px}
  .hv-panes.dos{grid-template-columns:1fr;grid-template-rows:1fr 1fr}
  .hv-hint{display:none}
}
`;