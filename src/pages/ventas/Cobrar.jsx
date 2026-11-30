// src/pages/ventas/Cobrar.jsx
// Recibos internos: se generan desde una cotización GANADA (botón en Cotizaciones.jsx)
// o directo aquí con "Nuevo recibo" (servicios o productos sin cotización).
// Aquí se registran abonos, adicionales y descuentos (lo que cambia después) y se descarga el PDF.
// El Total original del recibo no se modifica: adicionales y descuentos van aparte y se comparan con lo abonado.
import React, { useState, useEffect, useMemo, useRef } from "react";
import { useLocation } from "react-router-dom";
import { ArrowLeft, Search, X, FileDown, Plus, Trash2, Check, Eye } from "lucide-react";
import { getRecibos, postRecibo, postAbono, deleteAbono, postLinea, deleteLinea, getCatalogo } from "../../api";
import { exportarRecibo } from "../../utils/exportarRecibo";
import {
  calcRecibo, ESTADO_RECIBO, BANCOS, GRUPO_CAMBIOS, GRUPO_DESCUENTOS, fmt, dmy, hoyLocal,
} from "../../utils/recibos";
import { clave, normalizarTexto } from "../../utils/textos";
import { consultarDocumento } from "../../components/consultarDocument";
import { BuscadorProductos } from "../../components/ProductoSelect";

const FILTROS = [
  ["todos", "Todos"],
  ["pendiente", "Pendientes"],
  ["parcial", "Parciales"],
  ["pagado", "Pagados"],
];

// Grupos que se muestran en sus propias tarjetas (no en la tabla de Detalle)
const EXTRAS = [GRUPO_CAMBIOS, GRUPO_DESCUENTOS];

export default function Cobrar() {
  const location = useLocation();
  const [recibos, setRecibos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [selId, setSelId] = useState(location.state?.abrirId ?? null); // viene de "Generar recibo"
  const [nuevo, setNuevo] = useState(false); // formulario de recibo sin cotización
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [aviso, setAviso] = useState("");
  const [previewId, setPreviewId] = useState(null); // recibo que se está viendo
  const [pdfId, setPdfId] = useState(null); // recibo cuyo PDF se está generando

  const cargar = () => {
    setCargando(true);
    setError("");
    getRecibos()
      .then(setRecibos)
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
  };
  useEffect(cargar, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  const reemplazar = (r) =>
    setRecibos((prev) => (prev.some((x) => x.id === r.id) ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev]));

  const sel = recibos.find((r) => r.id === selId) || null;
  const previewRecibo = recibos.find((r) => r.id === previewId) || null;

  const filas = useMemo(() => {
    const q = clave(busqueda);
    return recibos
      .map((r) => ({ r, c: calcRecibo(r) }))
      .filter(({ r, c }) => {
        if (filtro !== "todos" && c.estado !== filtro) return false;
        if (!q) return true;
        return [r.numero, r.cliente, r.ruc, r.proyecto, r.cotizacionNumero].some((v) => clave(v || "").includes(q));
      });
  }, [recibos, busqueda, filtro]);

  const porCobrar = useMemo(
    () => recibos.reduce((a, r) => a + Math.max(0, calcRecibo(r).restante), 0),
    [recibos]
  );

  // Descarga directa: un clic y baja el PDF
  const descargar = async (r) => {
    setPdfId(r.id);
    try {
      await exportarRecibo(r);
      setAviso("PDF descargado");
    } catch (e) {
      alert("No se pudo generar el PDF: " + e.message);
    } finally {
      setPdfId(null);
    }
  };

  const volver = () => {
    setSelId(null);
    setNuevo(false);
  };

  return (
    <div className="app-root">
      <div className="app">
        <header className="topbar">
          <div className="topbar-left">
            {(sel || nuevo) && (
              <button className="back-btn" onClick={volver} aria-label="Volver a la lista">
                <ArrowLeft size={16} />
                <span className="back-label">Volver a la lista</span>
              </button>
            )}
            <span className="page-title">
              {sel ? `Recibo ${sel.numero}` : nuevo ? "Nuevo recibo" : "Cobrar"}
            </span>
          </div>
          <div className="topbar-right">
            <div className="topbar-actions">
              {sel && (
                <button className="btn btn-primary" onClick={() => descargar(sel)} disabled={pdfId !== null}>
                  <FileDown size={16} /> {pdfId === sel.id ? "Generando…" : "Descargar PDF"}
                </button>
              )}
              {!sel && !nuevo && (
                <button className="btn btn-primary" onClick={() => setNuevo(true)}>
                  <Plus size={16} /> Nuevo recibo
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="main">
          {/* ───────── LISTA ───────── */}
          {!sel && !nuevo && (
            <div id="viewList">
              <div
                className="list-header"
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
              >
                <span className="list-title">Por cobrar: {fmt(porCobrar)}</span>
                <div style={{ position: "relative", flex: "1 1 280px", maxWidth: 460 }}>
                  <Search
                    size={15}
                    style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
                  />
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar por número, cliente, RUC…"
                    style={{ width: "100%", paddingLeft: 32, paddingRight: busqueda ? 30 : 10 }}
                  />
                  {busqueda && (
                    <button
                      onClick={() => setBusqueda("")}
                      aria-label="Limpiar búsqueda"
                      style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "none", border: 0, cursor: "pointer", color: "#64748b" }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", gap: 6, padding: "12px 24px 0", flexWrap: "wrap" }}>
                {FILTROS.map(([k, label]) => (
                  <button
                    key={k}
                    className={`btn btn-toggle-cols ${filtro === k ? "is-active" : ""}`}
                    onClick={() => setFiltro(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {cargando ? (
                <div className="list-empty"><div className="empty-text">Cargando recibos…</div></div>
              ) : error ? (
                <div className="list-empty">
                  <div className="empty-title">No se pudieron cargar</div>
                  <div className="empty-text">{error}</div>
                  <button className="btn" onClick={cargar}>Reintentar</button>
                </div>
              ) : recibos.length === 0 ? (
                <div className="list-empty">
                  <div className="empty-title">Aún no hay recibos</div>
                  <div className="empty-text">
                    Se crean desde Cotizaciones (botón “Generar recibo” en una cotización Ganada) o aquí con “Nuevo recibo”.
                  </div>
                </div>
              ) : filas.length === 0 ? (
                <div className="list-empty">
                  <div className="empty-title">Sin resultados</div>
                  <div className="empty-text">Cambia el filtro o la búsqueda.</div>
                </div>
              ) : (
                <table className="list-table">
                  <thead>
                    <tr>
                      <th>Recibo / Cliente</th>
                      <th>Estado</th>
                      <th>Total</th>
                      <th>Abonado</th>
                      <th>Restante</th>
                      <th>Fecha</th>
                      <th className="th-acciones">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map(({ r, c }) => (
                      <tr key={r.id} onClick={() => setSelId(r.id)}>
                        <td className="cell-main">
                          <div className="client-name">
                            <span style={{ color: "#64748b", fontWeight: 600 }}>{r.numero} · </span>
                            {r.cliente || "Sin cliente"}
                          </div>
                          <div className="project-name">
                            {r.proyecto || "Sin proyecto"}
                            {r.cotizacionNumero ? ` · Cot. ${r.cotizacionNumero}` : ""}
                          </div>
                        </td>
                        <td data-label="Estado">
                          <span className={`status-badge ${ESTADO_RECIBO[c.estado].clase}`}>{ESTADO_RECIBO[c.estado].label}</span>
                        </td>
                        <td data-label="Total" className="cell-strong">{fmt(c.totalFinal)}</td>
                        <td data-label="Abonado" className="cell-strong">{fmt(c.abonado)}</td>
                        <td data-label="Restante" className={`cell-margin ${c.restante > 0 ? "c-danger" : "c-ok"}`}>
                          {fmt(c.restante)}
                        </td>
                        <td data-label="Fecha" className="cell-muted">{dmy(r.fecha)}</td>
                        <td className="cell-actions" onClick={(e) => e.stopPropagation()}>
                          <div className="row-actions">
                            <button
                              className="btn-row"
                              title="Ver cómo quedará el recibo"
                              onClick={() => setPreviewId(r.id)}
                            >
                              <Eye size={14} /> Vista previa
                            </button>
                            <button
                              className="btn-row"
                              title="Descargar este recibo en PDF"
                              onClick={() => descargar(r)}
                              disabled={pdfId !== null}
                            >
                              <FileDown size={14} /> {pdfId === r.id ? "Generando…" : "Descargar PDF"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ───────── NUEVO RECIBO (sin cotización) ───────── */}
          {nuevo && (
            <NuevoRecibo
              onCancelar={() => setNuevo(false)}
              onCreado={(r, msg) => {
                reemplazar(r);
                setNuevo(false);
                setSelId(r.id);
                setAviso(msg || "Recibo creado");
              }}
            />
          )}

          {/* ───────── DETALLE ───────── */}
          {sel && <ReciboDetalle recibo={sel} onChange={reemplazar} onAviso={setAviso} />}
        </div>

        {previewRecibo && (
          <PreviewRecibo
            recibo={previewRecibo}
            onClose={() => setPreviewId(null)}
            onDescargar={descargar}
            generando={pdfId !== null}
          />
        )}

        {aviso && (
          <div
            role="status"
            className="aviso-toast"
            style={{ position: "fixed", bottom: 20, right: 20, zIndex: 10000, background: "#15803d", color: "#fff", padding: "10px 16px", borderRadius: 8, fontSize: 14, boxShadow: "0 4px 14px rgba(0,0,0,.2)" }}
          >
            <Check size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            {aviso}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recibo directo: sin cotización. Se escriben (o se traen del catálogo) los conceptos.
// ---------------------------------------------------------------------------
const nuevaLinea = () => ({ id: Math.random().toString(36).slice(2), nombre: "", qty: "1", precio: "" });
const num = (v) => parseFloat(v) || 0;
const esDecimal = (v) => /^\d*\.?\d*$/.test(v);
const r2 = (n) => Math.round(n * 100) / 100;
const subtotalDe = (it) => r2(num(it.qty) * num(it.precio));
const completa = (it) => Boolean(it.nombre.trim()) && num(it.qty) > 0 && num(it.precio) > 0;
const sinContenido = (it) => !it.nombre.trim() && !num(it.precio);
const incompleta = (it) => !sinContenido(it) && !completa(it);

function NuevoRecibo({ onCreado, onCancelar }) {
  // Cliente
  const [ruc, setRuc] = useState("");
  const [cliente, setCliente] = useState("");
  const [direccion, setDireccion] = useState("");
  const [proyecto, setProyecto] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [errDoc, setErrDoc] = useState("");

  // Conceptos
  const [items, setItems] = useState([nuevaLinea()]);
  const [revisar, setRevisar] = useState(false); // true tras un intento de crear: marca lo que falta
  const [foco, setFoco] = useState(null);
  const listaRef = useRef(null);

  // Catálogo
  const [productos, setProductos] = useState([]);
  const [verCatalogo, setVerCatalogo] = useState(false);
  const catRef = useRef(null);

  // Adelanto (opcional)
  const [conAdelanto, setConAdelanto] = useState(false);
  const [adMonto, setAdMonto] = useState("");
  const [adFecha, setAdFecha] = useState(hoyLocal());
  const [adBanco, setAdBanco] = useState(BANCOS[0]);

  const [err, setErr] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    getCatalogo()
      .then((d) => setProductos(d.productos ?? []))
      .catch(() => {}); // sin catálogo el formulario funciona igual
  }, []);

  // Mueve el cursor a la línea indicada (después de agregarla)
  useEffect(() => {
    if (foco === null) return;
    listaRef.current?.querySelector(`[data-fila="${foco}"] input`)?.focus();
    setFoco(null);
  }, [foco]);

  const grupos = useMemo(() => {
    const g = productos.reduce((acc, p) => {
      (acc[p.marca || "General"] ||= []).push(p);
      return acc;
    }, {});
    return Object.fromEntries(
      Object.entries(g)
        .sort(([a], [b]) => a.localeCompare(b, "es"))
        .map(([m, lista]) => [m, [...lista].sort((x, y) => x.name.localeCompare(y.name, "es", { numeric: true }))])
    );
  }, [productos]);

  const total = r2(items.reduce((a, it) => a + subtotalDe(it), 0));
  const nValidas = items.filter(completa).length;
  const hayIncompletas = items.some(incompleta);
  const ad = conAdelanto ? num(adMonto) : 0;

  // ── Cliente ──
  const buscarDocumento = async () => {
    setErrDoc("");
    setBuscando(true);
    try {
      const d = await consultarDocumento(ruc);
      if (d.cliente) setCliente(normalizarTexto(d.cliente));
      if (d.direccion) setDireccion(normalizarTexto(d.direccion));
    } catch (e) {
      setErrDoc(e.message);
    } finally {
      setBuscando(false);
    }
  };

  // ── Líneas ──
  const cambiar = (i, campo, valor) =>
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, [campo]: valor } : it)));
  const cambiarNum = (i, campo, valor) => esDecimal(valor) && cambiar(i, campo, valor);

  const agregarItem = () => {
    setItems((prev) => [...prev, nuevaLinea()]);
    setFoco(items.length);
  };
  // Si solo queda una línea, se limpia en vez de borrarla
  const quitarItem = (i) =>
    setItems((prev) => (prev.length === 1 ? [nuevaLinea()] : prev.filter((_, j) => j !== i)));

  const agregarDeCatalogo = (pid) => {
    const p = productos.find((x) => x.id === pid);
    if (!p) return;
    const linea = { ...nuevaLinea(), nombre: p.name, precio: String(p.precio ?? "") };
    // Si la última línea está en blanco, se usa esa en vez de dejar un hueco
    setItems((prev) =>
      sinContenido(prev[prev.length - 1]) ? [...prev.slice(0, -1), linea] : [...prev, linea]
    );
  };

  // Enter en el precio: pasa a la siguiente línea, o crea una nueva si esta ya está completa
  const enterEnPrecio = (e, i) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (i < items.length - 1) setFoco(i + 1);
    else if (completa(items[i])) agregarItem();
  };

  // ── Crear ──
  const crear = async () => {
    setRevisar(true);
    const lineas = items
      .filter(completa)
      .map((it) => ({ nombre: it.nombre.trim(), qty: num(it.qty), precio: num(it.precio) }));

    if (!cliente.trim()) return setErr("Escribe el nombre del cliente.");
    if (hayIncompletas) return setErr("Completa o quita las líneas marcadas en rojo.");
    if (!lineas.length) return setErr("Agrega al menos un concepto con cantidad y precio.");
    if (conAdelanto && !(ad > 0)) return setErr("Escribe el monto del adelanto o desmarca la opción.");
    if (ad > total + 0.004) return setErr(`El adelanto no puede pasar del total (${fmt(total)}).`);

    setOcupado(true);
    setErr("");
    let recibo;
    try {
      recibo = await postRecibo({
        cliente: cliente.trim(),
        ruc: ruc.trim(),
        direccion: direccion.trim(),
        proyecto: proyecto.trim(),
        lineas,
      });
    } catch (e) {
      setErr(e.message);
      setOcupado(false);
      return;
    }

    if (ad > 0) {
      try {
        recibo = await postAbono(recibo.id, { fecha: adFecha, monto: ad, banco: adBanco });
      } catch (e) {
        // El recibo ya existe: se abre igual y se avisa que falta registrar el adelanto
        return onCreado(recibo, "Recibo creado, pero el adelanto no se registró: " + e.message);
      }
    }
    onCreado(recibo, ad > 0 ? "Recibo creado con su adelanto" : "Recibo creado");
  };

  return (
    <div id="viewEditor">
      <div className="editor">
        {/* ───────── CLIENTE ───────── */}
        <div className="card">
          <div className="card-title card-title-block">Datos del cliente</div>
          <div className="rc-grid">
            <div className="field rc-c4">
              <label>DNI / RUC</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={11}
                  autoFocus
                  placeholder="8 u 11 dígitos"
                  value={ruc}
                  onChange={(e) => setRuc(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={(e) => e.key === "Enter" && buscarDocumento()}
                />
                <button className="btn" onClick={buscarDocumento} disabled={buscando} title="Buscar y autocompletar el cliente">
                  <Search size={16} /> {buscando ? "..." : "Buscar"}
                </button>
              </div>
              {errDoc && <small style={{ color: "#b91c1c" }}>{errDoc}</small>}
            </div>

            <div className="field rc-c8">
              <label>Cliente</label>
              <input
                type="text"
                className={revisar && !cliente.trim() ? "rc-err" : ""}
                placeholder="Nombre o razón social"
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
              />
            </div>

            <div className="field rc-c7">
              <label>Proyecto / descripción</label>
              <input
                type="text"
                placeholder="Ej: Instalación de cámaras"
                value={proyecto}
                onChange={(e) => setProyecto(e.target.value)}
              />
            </div>

            <div className="field rc-c5">
              <label>Dirección</label>
              <input
                type="text"
                placeholder="Distrito / referencia"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* ───────── CONCEPTOS ───────── */}
        <div className="card">
          <div className="card-header">
            <div className="rc-card-title">
              <span className="card-title">Conceptos</span>
              <span className="rc-count">{nValidas} {nValidas === 1 ? "línea" : "líneas"}</span>
            </div>
            <span className="card-amount">{fmt(total)}</span>
          </div>

          <div className="rc-lines" ref={listaRef}>
            <div className="rc-cols rc-head" aria-hidden="true">
              <span className="rc-n">#</span>
              <span>Concepto</span>
              <span className="num">Cant.</span>
              <span className="num">Precio unit.</span>
              <span className="num">Subtotal</span>
              <span />
            </div>

            {items.map((it, i) => {
              const s = subtotalDe(it);
              return (
                <div
                  key={it.id}
                  data-fila={i}
                  className={`rc-cols rc-row${revisar && incompleta(it) ? " err" : ""}`}
                >
                  <span className="rc-n">{i + 1}</span>
                  <input
                    type="text"
                    className="rc-input rc-nombre"
                    aria-label={`Concepto ${i + 1}`}
                    placeholder="Ej: Cámara IP, instalación…"
                    value={it.nombre}
                    onChange={(e) => cambiar(i, "nombre", e.target.value)}
                  />
                  <input
                    className="rc-input num rc-cant"
                    inputMode="decimal"
                    aria-label={`Cantidad ${i + 1}`}
                    value={it.qty}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => cambiarNum(i, "qty", e.target.value)}
                  />
                  <input
                    className="rc-input num rc-precio"
                    inputMode="decimal"
                    aria-label={`Precio unitario ${i + 1}`}
                    placeholder="0.00"
                    value={it.precio}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => cambiarNum(i, "precio", e.target.value)}
                    onKeyDown={(e) => enterEnPrecio(e, i)}
                  />
                  <span className={`rc-sub${s ? "" : " cero"}`}>{s.toFixed(2)}</span>
                  <button className="del-btn rc-del" onClick={() => quitarItem(i)} aria-label={`Quitar línea ${i + 1}`} title="Quitar línea">
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}

            <div className="rc-cols rc-total">
              <span className="rc-total-label">Total</span>
              <span className="rc-total-val">{fmt(total)}</span>
              <span />
            </div>
          </div>

          <div className="items-footer rc-footer">
            <button className="add-btn" onClick={agregarItem}>
              <Plus size={14} /> Agregar línea
            </button>

            {productos.length > 0 && (
              <>
                <button ref={catRef} className="add-btn secondary" onClick={() => setVerCatalogo((v) => !v)}>
                  <Search size={14} /> Agregar producto del catálogo
                </button>
                {verCatalogo && (
                  <BuscadorProductos
                    anchorEl={catRef.current}
                    grupos={grupos}
                    onElegir={(pid) => { agregarDeCatalogo(pid); setVerCatalogo(false); }}
                    onCustom={() => { agregarItem(); setVerCatalogo(false); }}
                    onCerrar={() => setVerCatalogo(false)}
                  />
                )}
              </>
            )}

            <span className="rc-tip">Tip: Enter en el precio agrega otra línea</span>
          </div>
        </div>
      </div>

      {/* ───────── RESUMEN ───────── */}
      <aside className="summary-panel">
        <div className="summary-title">Resumen del recibo</div>
        <div className="summary-line"><span>Conceptos</span><span>{nValidas}</span></div>
        <div className="summary-line total primary"><span>Total</span><span>{fmt(total)}</span></div>

        <div className="rc-sep" />

        <label className="extra-cost-toggle">
          <input type="checkbox" checked={conAdelanto} onChange={(e) => setConAdelanto(e.target.checked)} />
          Registrar un adelanto ahora
        </label>

        {conAdelanto && (
          <div className="rc-adel">
            <div className="field">
              <label>Monto del adelanto</label>
              <div className="labor-input-wrap" style={{ width: "100%" }}>
                <span>S/</span>
                <input
                  className="labor-input"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={adMonto}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => esDecimal(e.target.value) && setAdMonto(e.target.value)}
                />
              </div>
              <div className="rc-chips">
                <button type="button" className="rc-chip" onClick={() => setAdMonto(String(r2(total * 0.5)))}>50 %</button>
                <button type="button" className="rc-chip" onClick={() => setAdMonto(String(total))}>Total</button>
              </div>
            </div>

            <div className="rc-adel-row">
              <div className="field">
                <label>Fecha</label>
                <input type="date" value={adFecha} onChange={(e) => setAdFecha(e.target.value)} />
              </div>
              <div className="field">
                <label>Banco</label>
                <select className="rc-select" value={adBanco} onChange={(e) => setAdBanco(e.target.value)}>
                  {BANCOS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            </div>

            <div className="summary-line"><span>Restante</span><span>{fmt(Math.max(0, total - ad))}</span></div>
          </div>
        )}

        {err && <div className="alert-box alert-danger rc-alert">{err}</div>}

        <div className="rc-actions">
          <button className="btn btn-primary" onClick={crear} disabled={ocupado}>
            <Check size={16} /> {ocupado ? "Creando…" : "Crear recibo"}
          </button>
          <button className="btn" onClick={onCancelar} disabled={ocupado}>Cancelar</button>
        </div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DETALLE de un recibo: abonos, adicionales y descuentos
// ---------------------------------------------------------------------------
function ReciboDetalle({ recibo, onChange, onAviso }) {
  const c = calcRecibo(recibo);
  const est = ESTADO_RECIBO[c.estado];

  // Abonos
  const [abriendo, setAbriendo] = useState(false);
  const [fecha, setFecha] = useState(hoyLocal());
  const [monto, setMonto] = useState("");
  const [banco, setBanco] = useState(BANCOS[0]);
  const [err, setErr] = useState("");
  const [ocupado, setOcupado] = useState(false);

  // Adicionales (productos o cantidades que se agregan después)
  const [camb, setCamb] = useState(false);
  const [cConcepto, setCConcepto] = useState("");
  const [cCant, setCCant] = useState("1");
  const [cPrecio, setCPrecio] = useState("");
  const [cErr, setCErr] = useState("");
  const [cOcupado, setCOcupado] = useState(false);

  // Descuentos (se registra el motivo y el monto)
  const [desc, setDesc] = useState(false);
  const [dConcepto, setDConcepto] = useState("");
  const [dMonto, setDMonto] = useState("");
  const [dErr, setDErr] = useState("");
  const [dOcupado, setDOcupado] = useState(false);

  // El formulario abre con el restante y la fecha de hoy: lo normal es solo tocar "Guardar abono"
  const abrirForm = () => {
    setFecha(hoyLocal());
    setMonto(String(Math.max(0, c.restante)));
    setErr("");
    setAbriendo(true);
  };

  const guardarAbono = async () => {
    const m = parseFloat(monto);
    if (!fecha) return setErr("Elige la fecha del abono");
    if (!(m > 0)) return setErr("Escribe un monto mayor a 0");
    // if (m > c.restante + 0.004) return setErr(`El abono no puede pasar del restante (${fmt(c.restante)})`);
    setOcupado(true);
    setErr("");
    try {
      onChange(await postAbono(recibo.id, { fecha, monto: m, banco }));
      setAbriendo(false);
      onAviso("Abono registrado");
    } catch (e) {
      setErr(e.message);
    } finally {
      setOcupado(false);
    }
  };

  const quitar = async (a) => {
    if (!window.confirm(`¿Quitar el abono de ${fmt(a.monto)} del ${dmy(a.fecha)}?`)) return;
    try {
      onChange(await deleteAbono(recibo.id, a.id));
      onAviso("Abono quitado");
    } catch (e) {
      alert("No se pudo quitar: " + e.message);
    }
  };

  // ── Adicionales ──
  const abrirCambio = () => {
    setCConcepto("");
    setCCant("1");
    setCPrecio("");
    setCErr("");
    setCamb(true);
  };

  const guardarCambio = async () => {
    const qty = parseFloat(cCant);
    const p = parseFloat(cPrecio);
    if (!cConcepto.trim()) return setCErr("Escribe el concepto");
    if (!(qty > 0)) return setCErr("La cantidad debe ser mayor a 0");
    if (!(p > 0)) return setCErr("Escribe un costo unitario mayor a 0");
    setCOcupado(true);
    setCErr("");
    try {
      onChange(await postLinea(recibo.id, { nombre: cConcepto, qty, precio: p }));
      setCamb(false);
      onAviso("Adicional agregado");
    } catch (e) {
      setCErr(e.message);
    } finally {
      setCOcupado(false);
    }
  };

  // ── Descuentos ──
  const abrirDescuento = () => {
    setDConcepto("");
    setDMonto("");
    setDErr("");
    setDesc(true);
  };

  const guardarDescuento = async () => {
    const m = parseFloat(dMonto);
    if (!dConcepto.trim()) return setDErr("Escribe el motivo del descuento");
    if (!(m > 0)) return setDErr("Escribe un monto mayor a 0");
    setDOcupado(true);
    setDErr("");
    try {
      onChange(await postLinea(recibo.id, { tipo: "descuento", nombre: dConcepto, qty: 1, precio: m }));
      setDesc(false);
      onAviso("Descuento agregado");
    } catch (e) {
      setDErr(e.message);
    } finally {
      setDOcupado(false);
    }
  };

  // Quita un adicional o un descuento
  const quitarLinea = async (l) => {
    if (!window.confirm(`¿Quitar "${l.nombre}" (${fmt(l.subtotal)})?`)) return;
    try {
      onChange(await deleteLinea(recibo.id, l.cid));
      onAviso("Quitado");
    } catch (e) {
      alert("No se pudo quitar: " + e.message);
    }
  };

  // Lo agregado después (se muestra aparte)
  const cambios = (recibo.lineas || []).filter((l) => l.grupo === GRUPO_CAMBIOS);
  const descuentos = (recibo.lineas || []).filter((l) => l.grupo === GRUPO_DESCUENTOS);

  // Filas de la tabla de conceptos: solo lo original (con encabezado de grupo cuando cambia)
  let grupoActual = null;
  const filas = [];
  (recibo.lineas || [])
    .filter((l) => !EXTRAS.includes(l.grupo))
    .forEach((l, i) => {
      if (l.grupo && l.grupo !== grupoActual) {
        filas.push(
          <tr key={`g${i}`}>
            <td colSpan={4} style={{ fontWeight: 700 }}>{l.grupo}</td>
          </tr>
        );
        grupoActual = l.grupo;
      }
      if (!l.grupo) grupoActual = null;
      const b = !l.grupo ? { fontWeight: 700 } : undefined;
      filas.push(
        <tr key={i}>
          <td style={b}>{l.nombre}</td>
          <td style={{ textAlign: "right", ...b }}>{l.qty}</td>
          <td style={{ textAlign: "right", ...b }}>{l.precio.toFixed(2)}</td>
          <td style={{ textAlign: "right", ...b }}>{l.subtotal.toFixed(2)}</td>
        </tr>
      );
    });

  return (
    <div id="viewEditor">
      <div className="editor">
        <div className="card">
          <div className="card-title card-title-block">Datos del cliente</div>
          <div className="field-row">
            <div className="field"><label>Cliente</label><input type="text" readOnly value={recibo.cliente} /></div>
            <div className="field"><label>DNI / RUC</label><input type="text" readOnly value={recibo.ruc} /></div>
            <div className="field"><label>Cotización</label><input type="text" readOnly value={recibo.cotizacionNumero} /></div>
          </div>
          <div className="field-row">
            <div className="field"><label>Atención</label><input type="text" readOnly value={recibo.atencion} /></div>
            <div className="field"><label>Dirección</label><input type="text" readOnly value={recibo.direccion} /></div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">Detalle</span>
            <span className="card-amount">{fmt(recibo.total)}</span>
          </div>
          <div className="items-scroll">
            <table className="items-table" style={{ minWidth: 480 }}>
              <thead>
                <tr>
                  <th>CONCEPTO</th>
                  <th style={{ textAlign: "right" }}>CANT</th>
                  <th style={{ textAlign: "right" }}>COSTO</th>
                  <th style={{ textAlign: "right" }}>SUBTOTAL</th>
                </tr>
              </thead>
              <tbody>{filas}</tbody>
            </table>
          </div>
        </div>

        {/* ───────── ADICIONALES ───────── */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Adicionales</span>
            <span className="card-amount">{fmt(c.cambios)}</span>
          </div>

          {cambios.length === 0 && !camb && <div className="items-empty">Sin adicionales.</div>}

          {cambios.length > 0 && (
            <div className="items-scroll">
              <table className="items-table" style={{ minWidth: 480 }}>
                <thead>
                  <tr>
                    <th>CONCEPTO</th>
                    <th style={{ textAlign: "right" }}>CANT</th>
                    <th style={{ textAlign: "right" }}>COSTO</th>
                    <th style={{ textAlign: "right" }}>SUBTOTAL</th>
                    <th className="col-actions"></th>
                  </tr>
                </thead>
                <tbody>
                  {cambios.map((l) => (
                    <tr key={l.cid}>
                      <td>{l.nombre}</td>
                      <td style={{ textAlign: "right" }}>{l.qty}</td>
                      <td style={{ textAlign: "right" }}>{l.precio.toFixed(2)}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{l.subtotal.toFixed(2)}</td>
                      <td className="col-actions">
                        <button className="del-btn" onClick={() => quitarLinea(l)} aria-label="Quitar adicional">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {camb && (
            <div style={{ marginTop: 12 }}>
              <div className="field-row">
                <div className="field" style={{ flex: 3 }}>
                  <label>Concepto</label>
                  <input
                    type="text"
                    value={cConcepto}
                    onChange={(e) => setCConcepto(e.target.value)}
                    placeholder="Ej: Canaleta 10x20, cable UTP…"
                  />
                </div>
                <div className="field">
                  <label>Cant</label>
                  <input type="number" min="0" step="0.01" value={cCant} onChange={(e) => setCCant(e.target.value)} />
                </div>
                <div className="field">
                  <label>Costo unitario</label>
                  <div className="labor-input-wrap" style={{ width: "100%" }}>
                    <span>S/</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="labor-input"
                      value={cPrecio}
                      onChange={(e) => setCPrecio(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              {cErr && <small style={{ color: "#b91c1c", display: "block", marginTop: 6 }}>{cErr}</small>}
              <div className="items-footer">
                <button className="btn btn-primary" onClick={guardarCambio} disabled={cOcupado}>
                  <Check size={16} /> {cOcupado ? "Guardando…" : "Guardar adicional"}
                </button>
                <button className="btn" onClick={() => setCamb(false)} disabled={cOcupado}>Cancelar</button>
              </div>
            </div>
          )}

          {!camb && (
            <div className="items-footer">
              <button className="add-btn" onClick={abrirCambio}>
                <Plus size={14} /> Agregar adicional
              </button>
            </div>
          )}
        </div>

        {/* ───────── DESCUENTOS ───────── */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Descuentos</span>
            <span className="card-amount">{fmt(c.descuentos)}</span>
          </div>

          {descuentos.length === 0 && !desc && <div className="items-empty">Sin descuentos.</div>}

          {descuentos.length > 0 && (
            <div className="items-scroll">
              <table className="items-table" style={{ minWidth: 420 }}>
                <thead>
                  <tr>
                    <th>MOTIVO</th>
                    <th style={{ textAlign: "right" }}>MONTO</th>
                    <th className="col-actions"></th>
                  </tr>
                </thead>
                <tbody>
                  {descuentos.map((l) => (
                    <tr key={l.cid}>
                      <td>{l.nombre}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{l.subtotal.toFixed(2)}</td>
                      <td className="col-actions">
                        <button className="del-btn" onClick={() => quitarLinea(l)} aria-label="Quitar descuento">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {desc && (
            <div style={{ marginTop: 12 }}>
              <div className="field-row">
                <div className="field" style={{ flex: 3 }}>
                  <label>Motivo</label>
                  <input
                    type="text"
                    value={dConcepto}
                    onChange={(e) => setDConcepto(e.target.value)}
                    placeholder="Ej: Descuento acordado, accesorios no usados…"
                  />
                </div>
                <div className="field">
                  <label>Monto</label>
                  <div className="labor-input-wrap" style={{ width: "100%" }}>
                    <span>S/</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="labor-input"
                      value={dMonto}
                      onChange={(e) => setDMonto(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              {dErr && <small style={{ color: "#b91c1c", display: "block", marginTop: 6 }}>{dErr}</small>}
              <div className="items-footer">
                <button className="btn btn-primary" onClick={guardarDescuento} disabled={dOcupado}>
                  <Check size={16} /> {dOcupado ? "Guardando…" : "Guardar descuento"}
                </button>
                <button className="btn" onClick={() => setDesc(false)} disabled={dOcupado}>Cancelar</button>
              </div>
            </div>
          )}

          {!desc && (
            <div className="items-footer">
              <button className="add-btn" onClick={abrirDescuento}>
                <Plus size={14} /> Agregar descuento
              </button>
            </div>
          )}
        </div>

        {/* ───────── ABONOS ───────── */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Abonos</span>
            <span className="card-amount">{fmt(c.abonado)}</span>
          </div>

          {(recibo.abonos || []).length === 0 && !abriendo && (
            <div className="items-empty">Todavía no hay abonos.</div>
          )}

          {(recibo.abonos || []).length > 0 && (
            <div className="items-scroll">
              <table className="items-table" style={{ minWidth: 420 }}>
                <thead>
                  <tr>
                    <th>ABONO</th>
                    <th>FECHA</th>
                    <th>BANCO</th>
                    <th style={{ textAlign: "right" }}>MONTO</th>
                    <th className="col-actions"></th>
                  </tr>
                </thead>
                <tbody>
                  {recibo.abonos.map((a, i) => (
                    <tr key={a.id}>
                      <td>Abono {i + 1}</td>
                      <td>{dmy(a.fecha)}</td>
                      <td>{a.banco}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{fmt(a.monto)}</td>
                      <td className="col-actions">
                        <button className="del-btn" onClick={() => quitar(a)} aria-label="Quitar abono">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {abriendo && (
            <div style={{ marginTop: 12 }}>
              <div className="field-row">
                <div className="field">
                  <label>Fecha</label>
                  <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
                </div>
                <div className="field">
                  <label>Monto</label>
                  <div className="labor-input-wrap" style={{ width: "100%" }}>
                    <span>S/</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="labor-input"
                      value={monto}
                      onChange={(e) => setMonto(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label>Banco</label>
                  <select value={banco} onChange={(e) => setBanco(e.target.value)}>
                    {BANCOS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              </div>
              {err && <small style={{ color: "#b91c1c", display: "block", marginTop: 6 }}>{err}</small>}
              <div className="items-footer">
                <button className="btn btn-primary" onClick={guardarAbono} disabled={ocupado}>
                  <Check size={16} /> {ocupado ? "Guardando…" : "Guardar abono"}
                </button>
                <button className="btn" onClick={() => setAbriendo(false)} disabled={ocupado}>Cancelar</button>
              </div>
            </div>
          )}

          {!abriendo && c.restante > 0 && (
            <div className="items-footer">
              <button className="add-btn" onClick={abrirForm}>
                <Plus size={14} /> Agregar abono
              </button>
            </div>
          )}
        </div>
      </div>

      <aside className="summary-panel">
        <div className="summary-title">Resumen del recibo</div>
        <div className="summary-line">
          <span>Estado</span>
          <span className={`status-badge ${est.clase}`}>{est.label}</span>
        </div>
        <div className="summary-line"><span>Total</span><span>{fmt(recibo.total)}</span></div>
        {c.cambios !== 0 && (
          <div className="summary-line"><span>Adicionales</span><span>{fmt(c.cambios)}</span></div>
        )}
        {c.descuentos !== 0 && (
          <div className="summary-line"><span>Descuentos</span><span>{fmt(c.descuentos)}</span></div>
        )}
        <div className="summary-line"><span>Abonado</span><span>{fmt(c.abonado)}</span></div>
        <div className="summary-line total primary"><span>Restante</span><span>{fmt(c.restante)}</span></div>
        {c.estado === "pagado" && (
          <div className="alert-box alert-success"><Check size={16} /> Recibo pagado por completo.</div>
        )}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// VISTA PREVIA: el recibo tal como se lee, sin editar nada
// ---------------------------------------------------------------------------
function TablaVista({ titulo, lineas, restar = false }) {
  if (!lineas.length) return null;
  let g = null;
  const filas = [];
  lineas.forEach((l, i) => {
    if (l.grupo && l.grupo !== g && !EXTRAS.includes(l.grupo)) {
      filas.push(<tr key={`g${i}`}><td colSpan={4} style={{ fontWeight: 700 }}>{l.grupo}</td></tr>);
    }
    g = l.grupo || null;
    filas.push(
      <tr key={i}>
        <td>{l.nombre}</td>
        <td style={{ textAlign: "right" }}>{l.qty}</td>
        <td style={{ textAlign: "right" }}>{l.precio.toFixed(2)}</td>
        <td style={{ textAlign: "right", fontWeight: 600 }}>{restar ? "-" : ""}{l.subtotal.toFixed(2)}</td>
      </tr>
    );
  });
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="block-label">{titulo}</div>
      <div className="items-scroll">
        <table className="items-table" style={{ minWidth: 420 }}>
          <thead>
            <tr>
              <th>CONCEPTO</th>
              <th style={{ textAlign: "right" }}>CANT</th>
              <th style={{ textAlign: "right" }}>COSTO</th>
              <th style={{ textAlign: "right" }}>SUBTOTAL</th>
            </tr>
          </thead>
          <tbody>{filas}</tbody>
        </table>
      </div>
    </div>
  );
}

function PreviewRecibo({ recibo, onClose, onDescargar, generando }) {
  const c = calcRecibo(recibo);
  const est = ESTADO_RECIBO[c.estado];
  const lineas = recibo.lineas || [];
  const originales = lineas.filter((l) => !EXTRAS.includes(l.grupo));
  const cambios = lineas.filter((l) => l.grupo === GRUPO_CAMBIOS);
  const descuentos = lineas.filter((l) => l.grupo === GRUPO_DESCUENTOS);
  const abonos = recibo.abonos || [];

  return (
    <div className="kp-overlay" onClick={onClose}>
      <div className="kp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="kp-header">
          <span className="kp-title">Recibo {recibo.numero}</span>
          <button className="kp-close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}>
          <div style={{ fontSize: 13, lineHeight: 1.7, marginBottom: 16 }}>
            <div><b>{recibo.cliente || "Sin cliente"}</b>{recibo.ruc ? ` · ${recibo.ruc}` : ""}</div>
            {recibo.direccion && <div>{recibo.direccion}</div>}
            {recibo.proyecto && <div>{recibo.proyecto}</div>}
            <div style={{ color: "#64748b" }}>
              {dmy(recibo.fecha)}{recibo.cotizacionNumero ? ` · Cotización ${recibo.cotizacionNumero}` : ""}
            </div>
          </div>

          <TablaVista titulo="Detalle" lineas={originales} />
          <TablaVista titulo="Adicionales" lineas={cambios} />
          <TablaVista titulo="Descuentos" lineas={descuentos} restar />

          {abonos.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div className="block-label">Abonos</div>
              <div className="items-scroll">
                <table className="items-table" style={{ minWidth: 420 }}>
                  <thead>
                    <tr><th>FECHA</th><th>BANCO</th><th style={{ textAlign: "right" }}>MONTO</th></tr>
                  </thead>
                  <tbody>
                    {abonos.map((a) => (
                      <tr key={a.id}>
                        <td>{dmy(a.fecha)}</td>
                        <td>{a.banco}</td>
                        <td style={{ textAlign: "right", fontWeight: 600 }}>{fmt(a.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="kp-resumen">
            <div><span>Estado</span><span className={`status-badge ${est.clase}`}>{est.label}</span></div>
            <div><span>Total</span><strong>{fmt(c.totalFinal)}</strong></div>
            <div><span>Abonado</span><strong>{fmt(c.abonado)}</strong></div>
            <div><span>Restante</span><strong className={c.restante > 0 ? "kp-danger" : "kp-ok"}>{fmt(c.restante)}</strong></div>
          </div>
        </div>

        <div className="kp-actions" style={{ padding: "12px 16px", borderTop: "1px solid #e2e8f0" }}>
          <button className="kp-btn kp-btn-primary" onClick={() => onDescargar(recibo)} disabled={generando}>
            {generando ? "Generando…" : "Descargar PDF"}
          </button>
          <button className="kp-btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}