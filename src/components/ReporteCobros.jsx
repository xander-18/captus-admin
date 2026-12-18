// src/pages/ventas/ReporteCobros.jsx
// Reporte de cobranza. Dos pestañas:
//   1) "Por cobrar": todos los recibos con saldo, los más antiguos primero.
//   2) "Cobros": abonos que entraron en un período.
// El Excel es exactamente lo que se ve en pantalla (una hoja, con filtros y total).
//
// Filtros (patrón actual en Stripe / Visa / ServiceTitan):
//   · Una sola barra: búsqueda + filtros como "chips".
//   · Cada chip abre un popover; muestra su valor y se vuelve azul cuando está activo.
//   · Fecha: atajos con su rango visible + rango personalizado. Los atajos se aplican al hacer clic.
//   · "Limpiar filtros" solo aparece cuando hay algo filtrado.
//
// Requiere:  npm i exceljs
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, Download, Eye, FileSpreadsheet, Landmark, Search, X } from "lucide-react";
import { calcRecibo, BANCOS, fmt, dmy } from "../utils/recibos";
// ⚠ Ajusta esta ruta al nombre real de tu archivo del PDF (el que exporta exportarRecibo / previsualizarRecibo)
import { exportarRecibo, previsualizarRecibo } from "../utils/exportarRecibo";
import { clave } from "../utils/textos";

// ───────── utilidades ─────────
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dia = (v) => String(v || "").slice(0, 10);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const MONEY = '"S/ "#,##0.00';

const aDate = (f) => {
  if (!f) return null;
  const [y, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const diasDesde = (f) => {
  if (!f) return 0;
  const [y, m, d] = f.split("-").map(Number);
  const h = new Date();
  return Math.max(0, Math.round((Date.UTC(h.getFullYear(), h.getMonth(), h.getDate()) - Date.UTC(y, m - 1, d)) / 864e5));
};

// ───────── períodos ─────────
const PERIODOS = [
  ["mes", "Este mes"],
  ["mes_ant", "Mes anterior"],
  ["30d", "Últimos 30 días"],
  ["anio", "Este año"],
  ["todo", "Todo"],
];
const NOMBRE_PERIODO = Object.fromEntries(PERIODOS);

// Al entrar a cada pestaña el período vuelve a su valor lógico
const periodoBase = (vista) => (vista === "cobrar" ? "todo" : "mes");

function rangoDe(k, d1, d2) {
  const h = new Date();
  const y = h.getFullYear();
  const m = h.getMonth();
  if (k === "mes") return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  if (k === "mes_ant") return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
  if (k === "30d") return [iso(new Date(y, m, h.getDate() - 29)), iso(h)];
  if (k === "anio") return [`${y}-01-01`, `${y}-12-31`];
  if (k === "rango") return [d1 || "", d2 || ""];
  return ["", ""];
}

// "1 dic – 15 dic" · "28 nov 2025 – 3 ene 2026" · "Desde 1 dic"
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const corto = (f, conAnio) => {
  const [y, m, d] = f.split("-").map(Number);
  return `${d} ${MESES[m - 1]}${conAnio ? ` ${y}` : ""}`;
};
function textoRango(a, b) {
  const hoy = new Date().getFullYear();
  if (!a && !b) return "Todo";
  if (a && b) {
    if (a === b) return corto(a, +a.slice(0, 4) !== hoy);
    const ya = +a.slice(0, 4);
    const yb = +b.slice(0, 4);
    const conAnio = ya !== hoy || yb !== hoy;
    return `${corto(a, conAnio && ya !== yb)} – ${corto(b, conAnio)}`;
  }
  return a ? `Desde ${corto(a, +a.slice(0, 4) !== hoy)}` : `Hasta ${corto(b, +b.slice(0, 4) !== hoy)}`;
}

// ───────── Excel (una sola hoja = lo que se ve) ─────────
// cols: [{ h, k, w, fmt?, suma? }]
async function exportarExcel(nombre, cols, filas) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Captus";
  const ws = wb.addWorksheet(nombre);
  ws.columns = cols.map((c) => ({ header: c.h, key: c.k, width: c.w, style: c.fmt ? { numFmt: c.fmt } : {} }));
  filas.forEach((f) => ws.addRow(f));

  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
  h.height = 20;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  ws.views = [{ state: "frozen", ySplit: 1 }];

  if (filas.length) {
    const tot = ws.addRow({});
    tot.font = { bold: true };
    tot.getCell(1).value = "TOTAL";
    cols.forEach((c, i) => {
      if (!c.suma) return;
      const L = ws.getColumn(i + 1).letter;
      const valor = r2(filas.reduce((a, f) => a + (Number(f[c.k]) || 0), 0));
      // SUBTOTAL: si filtran en Excel, el total se ajusta solo
      tot.getCell(i + 1).value = { formula: `SUBTOTAL(109,${L}2:${L}${filas.length + 1})`, result: valor };
      tot.getCell(i + 1).numFmt = c.fmt;
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${nombre}_${iso(new Date())}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// ───────── piezas de la barra de filtros ─────────

// Cierra el popover al hacer clic fuera o con Escape
function useCerrarFuera(abierto, cerrar) {
  const ref = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e) => ref.current && !ref.current.contains(e.target) && cerrar();
    const tecla = (e) => e.key === "Escape" && cerrar();
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto, cerrar]);
  return ref;
}

// Chip de filtro: "Fecha  Este mes ▾" + popover. Si está activo se pinta de color y muestra una X para quitarlo.
function FiltroChip({ icono, etiqueta, valor, activo, onLimpiar, ancho = 300, children }) {
  const [abierto, setAbierto] = useState(false);
  const cerrar = useCallback(() => setAbierto(false), []);
  const ref = useCerrarFuera(abierto, cerrar);

  return (
    <div className="rf-wrap" ref={ref}>
      <div className={`rf-chip ${activo ? "is-on" : ""} ${abierto ? "is-open" : ""}`}>
        <button type="button" className="rf-chip-main" aria-haspopup="dialog" aria-expanded={abierto} onClick={() => setAbierto((o) => !o)}>
          {icono}
          <span className="rf-chip-l">{etiqueta}</span>
          <span className="rf-chip-v">{valor}</span>
          <ChevronDown size={14} className="rf-chev" />
        </button>
        {activo && onLimpiar && (
          <button type="button" className="rf-chip-x" aria-label={`Quitar filtro de ${etiqueta.toLowerCase()}`} title="Quitar filtro" onClick={onLimpiar}>
            <X size={14} />
          </button>
        )}
      </div>
      {abierto && (
        <div className="rf-pop" role="dialog" aria-label={etiqueta} style={{ width: ancho }}>
          {children(cerrar)}
        </div>
      )}
    </div>
  );
}

function Opcion({ sel, label, hint, onClick }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={sel} className={`rf-op ${sel ? "is-sel" : ""}`} onClick={onClick}>
      <span className="rf-op-ck">{sel && <Check size={14} />}</span>
      <span className="rf-op-t">{label}</span>
      {hint ? <span className="rf-op-h">{hint}</span> : null}
    </button>
  );
}

// ───────── componente ─────────
export default function ReporteCobros({ recibos, onAbrir }) {
  const [vista, setVista] = useState("cobrar"); // cobrar | cobros
  const [busqueda, setBusqueda] = useState("");
  const [periodo, setPeriodo] = useState("todo");
  const [d1, setD1] = useState("");
  const [d2, setD2] = useState("");
  const [banco, setBanco] = useState("todos");
  const [generando, setGenerando] = useState(false);
  const [err, setErr] = useState("");

  // Al cambiar de pestaña, el período vuelve a su valor lógico:
  // Por cobrar → Todo (ver toda la deuda) | Cobros → Este mes
  const cambiarVista = (v) => {
    setVista(v);
    setPeriodo(periodoBase(v));
  };

  // ── estado de los filtros (para pintar los chips y el "Limpiar filtros")
  const periodoActivo = periodo !== periodoBase(vista);
  const bancoActivo = banco !== "todos";
  const hayFiltros = periodoActivo || bancoActivo || !!busqueda;
  const limpiarTodo = () => {
    setPeriodo(periodoBase(vista));
    setD1("");
    setD2("");
    setBanco("todos");
    setBusqueda("");
  };

  // Vista previa del PDF del recibo (el ojito)
  const [pdf, setPdf] = useState(null); // { url, r }
  const [cargandoPdf, setCargandoPdf] = useState(null); // id del recibo que se está generando

  const verPdf = async (e, r) => {
    e.stopPropagation(); // que no abra el recibo al hacer clic en el ojo
    setCargandoPdf(r.id);
    setErr("");
    try {
      const url = await previsualizarRecibo(r);
      setPdf({ url, r });
    } catch (ex) {
      setErr("No se pudo generar la vista previa: " + ex.message);
    } finally {
      setCargandoPdf(null);
    }
  };
  const cerrarPdf = () => {
    if (pdf) URL.revokeObjectURL(pdf.url);
    setPdf(null);
  };
  useEffect(() => {
    if (!pdf) return;
    const f = (e) => e.key === "Escape" && cerrarPdf();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf]);

  const ojo = (r) => (
    <td className="r" style={{ width: 44 }}>
      <button
        type="button"
        className="btn"
        title="Vista previa del PDF"
        aria-label="Vista previa del PDF"
        disabled={cargandoPdf === r.id}
        onClick={(e) => verPdf(e, r)}
        style={{ padding: "4px 6px", lineHeight: 0 }}
      >
        <Eye size={16} />
      </button>
    </td>
  );

  // La lista se desplaza dentro de su tarjeta (cabecera y total quedan fijos)
  const SCROLL = { maxHeight: "max(280px, calc(100vh - 340px))", overflow: "auto" };

  const q = clave(busqueda);
  const coincide = (r) =>
    !q || [r.numero, r.cliente, r.ruc, r.proyecto, r.cotizacionNumero].some((v) => clave(v || "").includes(q));

  const base = useMemo(() => recibos.map((r) => ({ r, c: calcRecibo(r) })), [recibos]);

  const [desde, hasta] = rangoDe(periodo, d1, d2);

  // ── 1) POR COBRAR: recibos con saldo, más antiguo primero.
  //    Período = fecha del recibo. Banco = recibos que tengan algún abono en ese banco.
  const filasCobrar = useMemo(
    () =>
      base
        .map(({ r, c }) => ({ r, c, fecha: dia(r.fecha), dias: diasDesde(dia(r.fecha)) }))
        .filter(
          ({ r, c, fecha }) =>
            c.restante > 0.004 &&
            coincide(r) &&
            (!desde || fecha >= desde) &&
            (!hasta || fecha <= hasta) &&
            (banco === "todos" || (r.abonos || []).some((a) => a.banco === banco))
        )
        .sort((a, b) => b.dias - a.dias || b.c.restante - a.c.restante),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, q, desde, hasta, banco]
  );
  const totalSaldo = r2(filasCobrar.reduce((a, x) => a + x.c.restante, 0));

  // ── 2) COBROS: abonos del período
  const filasCobros = useMemo(
    () =>
      base
        .filter(({ r }) => coincide(r))
        .flatMap(({ r }) =>
          (r.abonos || []).map((a, i) => ({ r, nro: i + 1, fecha: dia(a.fecha), banco: a.banco || "", monto: Number(a.monto) || 0 }))
        )
        .filter((a) => (!desde || a.fecha >= desde) && (!hasta || a.fecha <= hasta) && (banco === "todos" || a.banco === banco))
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, q, desde, hasta, banco]
  );
  const totalCobros = r2(filasCobros.reduce((a, x) => a + x.monto, 0));

  const vacio = vista === "cobrar" ? filasCobrar.length === 0 : filasCobros.length === 0;

  const descargar = async () => {
    setGenerando(true);
    setErr("");
    try {
      if (vista === "cobrar") {
        await exportarExcel(
          "Por_cobrar",
          [
            { h: "Recibo", k: "numero", w: 12 },
            { h: "Fecha", k: "fecha", w: 12, fmt: "dd/mm/yyyy" },
            { h: "Cliente", k: "cliente", w: 34 },
            { h: "DNI / RUC", k: "ruc", w: 14 },
            { h: "Proyecto", k: "proyecto", w: 34 },
            { h: "Total", k: "total", w: 14, fmt: MONEY, suma: true },
            { h: "Abonado", k: "abonado", w: 14, fmt: MONEY, suma: true },
            { h: "Saldo", k: "saldo", w: 14, fmt: MONEY, suma: true },
            { h: "Días", k: "dias", w: 8, fmt: "0" },
          ],
          filasCobrar.map(({ r, c, fecha, dias }) => ({
            numero: r.numero,
            fecha: aDate(fecha),
            cliente: r.cliente || "",
            ruc: r.ruc || "",
            proyecto: r.proyecto || "",
            total: c.totalFinal,
            abonado: c.abonado,
            saldo: Math.max(0, c.restante),
            dias,
          }))
        );
      } else {
        await exportarExcel(
          "Cobros",
          [
            { h: "Fecha", k: "fecha", w: 12, fmt: "dd/mm/yyyy" },
            { h: "Recibo", k: "numero", w: 12 },
            { h: "Cliente", k: "cliente", w: 34 },
            { h: "DNI / RUC", k: "ruc", w: 14 },
            { h: "Proyecto", k: "proyecto", w: 34 },
            { h: "Banco", k: "banco", w: 16 },
            { h: "Monto", k: "monto", w: 14, fmt: MONEY, suma: true },
          ],
          filasCobros.map((a) => ({
            fecha: aDate(a.fecha),
            numero: a.r.numero,
            cliente: a.r.cliente || "",
            ruc: a.r.ruc || "",
            proyecto: a.r.proyecto || "",
            banco: a.banco,
            monto: a.monto,
          }))
        );
      }
    } catch (e) {
      setErr("No se pudo generar el Excel: " + e.message);
    } finally {
      setGenerando(false);
    }
  };

  // Texto que muestra el chip de fecha
  const valorPeriodo = periodo === "rango" ? (d1 || d2 ? textoRango(d1, d2) : "Personalizado") : NOMBRE_PERIODO[periodo];

  return (
    <div className="rp">
      {/* ───────── BARRA ───────── */}
      <section className="rp-card">
        <div className="rf-top">
          <div className="rf-tabs" role="tablist" aria-label="Reporte">
            <button
              type="button"
              role="tab"
              aria-selected={vista === "cobrar"}
              title="Recibos con saldo, del más antiguo al más reciente"
              className={`rf-tab ${vista === "cobrar" ? "is-active" : ""}`}
              onClick={() => cambiarVista("cobrar")}
            >
              Por cobrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={vista === "cobros"}
              title="Pagos que entraron en el período"
              className={`rf-tab ${vista === "cobros" ? "is-active" : ""}`}
              onClick={() => cambiarVista("cobros")}
            >
              Cobros
            </button>
          </div>
          <button className="btn btn-primary" onClick={descargar} disabled={generando || vacio}>
            <FileSpreadsheet size={16} /> {generando ? "Generando…" : "Descargar Excel"}
          </button>
        </div>

        <div className="rf-toolbar">
          <div className="rf-search">
            <Search size={15} className="rf-search-ico" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar recibo, cliente, RUC o proyecto"
              aria-label="Buscar"
            />
            {busqueda && (
              <button type="button" className="rf-search-x" aria-label="Borrar búsqueda" onClick={() => setBusqueda("")}>
                <X size={14} />
              </button>
            )}
          </div>

          {/* FECHA */}
          <FiltroChip
            icono={<CalendarDays size={15} className="rf-ico" />}
            etiqueta="Fecha"
            valor={valorPeriodo}
            activo={periodoActivo}
            onLimpiar={() => {
              setPeriodo(periodoBase(vista));
              setD1("");
              setD2("");
            }}
            ancho={300}
          >
            {(cerrar) => (
              <>
                <div role="menu">
                  {PERIODOS.map(([k, label]) => {
                    const [a, b] = rangoDe(k);
                    return (
                      <Opcion
                        key={k}
                        sel={periodo === k}
                        label={label}
                        hint={k === "todo" ? "" : textoRango(a, b)}
                        onClick={() => {
                          setPeriodo(k);
                          cerrar();
                        }}
                      />
                    );
                  })}
                  <Opcion
                    sel={periodo === "rango"}
                    label="Personalizado"
                    hint={periodo === "rango" && (d1 || d2) ? textoRango(d1, d2) : ""}
                    onClick={() => {
                      if (!d1 && !d2) {
                        const [a, b] = rangoDe("mes");
                        setD1(a);
                        setD2(b);
                      }
                      setPeriodo("rango");
                    }}
                  />
                </div>
                <div className="rf-custom">
                  <div>
                    <label htmlFor="rf-d1">Desde</label>
                    <input
                      id="rf-d1"
                      type="date"
                      value={d1}
                      max={d2 || undefined}
                      onChange={(e) => {
                        setD1(e.target.value);
                        setPeriodo("rango");
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="rf-d2">Hasta</label>
                    <input
                      id="rf-d2"
                      type="date"
                      value={d2}
                      min={d1 || undefined}
                      onChange={(e) => {
                        setD2(e.target.value);
                        setPeriodo("rango");
                      }}
                    />
                  </div>
                </div>
                <p className="rf-note">
                  {vista === "cobrar" ? "Se filtra por la fecha del recibo." : "Se filtra por la fecha del pago."}
                </p>
              </>
            )}
          </FiltroChip>

          {/* BANCO */}
          <FiltroChip
            icono={<Landmark size={15} className="rf-ico" />}
            etiqueta="Banco"
            valor={bancoActivo ? banco : "Todos"}
            activo={bancoActivo}
            onLimpiar={() => setBanco("todos")}
            ancho={240}
          >
            {(cerrar) => (
              <>
                <div role="menu">
                  <Opcion
                    sel={banco === "todos"}
                    label="Todos"
                    onClick={() => {
                      setBanco("todos");
                      cerrar();
                    }}
                  />
                  {BANCOS.map((b) => (
                    <Opcion
                      key={b}
                      sel={banco === b}
                      label={b}
                      onClick={() => {
                        setBanco(b);
                        cerrar();
                      }}
                    />
                  ))}
                </div>
                {vista === "cobrar" && <p className="rf-note">Recibos con algún abono en el banco elegido.</p>}
              </>
            )}
          </FiltroChip>

          {hayFiltros && (
            <button type="button" className="rf-clear" onClick={limpiarTodo}>
              Limpiar filtros
            </button>
          )}
        </div>
        {err && <div className="rd-error">{err}</div>}
      </section>

      {/* ───────── CIFRAS (solo 2) ───────── */}
      <div className="rp-kpis">
        {vista === "cobrar" ? (
          <>
            <div className="rp-kpi"><span>Total por cobrar</span><strong className={totalSaldo > 0 ? "mal" : "ok"}>{fmt(totalSaldo)}</strong></div>
            <div className="rp-kpi"><span>Recibos con saldo</span><strong>{filasCobrar.length}</strong></div>
          </>
        ) : (
          <>
            <div className="rp-kpi"><span>Total cobrado</span><strong className="ok">{fmt(totalCobros)}</strong></div>
            <div className="rp-kpi"><span>Abonos</span><strong>{filasCobros.length}</strong></div>
          </>
        )}
      </div>

      {/* ───────── LISTA ───────── */}
      <section className="rp-card">
        {vacio ? (
          <div className="rp-vacio">
            {hayFiltros
              ? "Ningún resultado con estos filtros. Prueba quitar alguno."
              : vista === "cobrar"
                ? "No hay recibos con saldo pendiente."
                : "No hay cobros en este período."}
          </div>
        ) : vista === "cobrar" ? (
          <div className="rp-scroll" style={SCROLL}>
            <table className="rp-table">
              <thead>
                <tr>
                  <th>Recibo</th><th>Fecha</th><th>Cliente</th>
                  <th className="r">Total</th><th className="r">Abonado</th><th className="r">Saldo</th><th className="r">Días</th><th />
                </tr>
              </thead>
              <tbody>
                {filasCobrar.map(({ r, c, fecha, dias }) => (
                  <tr key={r.id} onClick={() => onAbrir?.(r.id)} className="rp-click" title="Abrir recibo">
                    <td className="rp-num">{r.numero}</td>
                    <td>{dmy(fecha)}</td>
                    <td>
                      <div className="rp-cli">{r.cliente || "Sin cliente"}</div>
                      <div className="rp-sub">{r.proyecto || "Sin proyecto"}</div>
                    </td>
                    <td className="r">{fmt(c.totalFinal)}</td>
                    <td className="r">{fmt(c.abonado)}</td>
                    <td className="r mal">{fmt(c.restante)}</td>
                    <td className="r">{dias}</td>
                    {ojo(r)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>Total ({filasCobrar.length})</td>
                  <td className="r">{fmt(totalSaldo)}</td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="rp-scroll" style={SCROLL}>
            <table className="rp-table">
              <thead>
                <tr><th>Fecha</th><th>Recibo</th><th>Cliente</th><th>Banco</th><th className="r">Monto</th><th /></tr>
              </thead>
              <tbody>
                {filasCobros.map((a, i) => (
                  <tr key={`${a.r.id}-${a.nro}-${i}`} onClick={() => onAbrir?.(a.r.id)} className="rp-click" title="Abrir recibo">
                    <td>{dmy(a.fecha)}</td>
                    <td className="rp-num">{a.r.numero}</td>
                    <td>
                      <div className="rp-cli">{a.r.cliente || "Sin cliente"}</div>
                      <div className="rp-sub">{a.r.proyecto || "Sin proyecto"}</div>
                    </td>
                    <td>{a.banco || "—"}</td>
                    <td className="r">{fmt(a.monto)}</td>
                    {ojo(a.r)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td colSpan={4}>Total ({filasCobros.length})</td><td className="r">{fmt(totalCobros)}</td><td /></tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <style>{`
        /* cabecera y total fijos mientras se desplaza la lista */
        .rp-scroll thead th { position: sticky; top: 0; z-index: 2; background: #f6f8fb; }
        .rp-scroll tfoot td { position: sticky; bottom: 0; z-index: 2; background: #fff; border-top: 1px solid #e3e8ee; font-weight: 600; }

        /* ── barra de filtros ── */
        .rp .rf-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
        .rp .rf-tabs { display: inline-flex; gap: 2px; padding: 3px; background: #eef1f6; border-radius: 10px; }
        .rp .rf-tab { border: 0; background: transparent; padding: 6px 16px; border-radius: 8px; font: inherit; font-size: 13px; font-weight: 500; color: #5b6676; cursor: pointer; }
        .rp .rf-tab:hover { color: #1f2937; }
        .rp .rf-tab.is-active { background: #fff; color: #111827; font-weight: 600; box-shadow: 0 1px 2px rgba(16,24,40,.14); }

        .rp .rf-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px; }

        .rp .rf-search { position: relative; flex: 1 1 260px; min-width: 220px; max-width: 420px; }
        .rp .rf-search-ico { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: #8b94a3; pointer-events: none; }
        .rp .rf-search input { width: 100%; height: 36px; box-sizing: border-box; padding: 0 32px 0 34px; border: 1px solid #d9dee7; border-radius: 8px; background: #fff; font: inherit; font-size: 13px; }
        .rp .rf-search input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 3px rgba(79,70,229,.14); }
        .rp .rf-search-x { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); display: inline-flex; padding: 4px; border: 0; border-radius: 6px; background: transparent; color: #6b7587; cursor: pointer; }
        .rp .rf-search-x:hover { background: #eef1f6; }

        .rp .rf-wrap { position: relative; }
        .rp .rf-chip { display: inline-flex; align-items: center; height: 36px; border: 1px solid #d9dee7; border-radius: 8px; background: #fff; transition: border-color .12s, background .12s; }
        .rp .rf-chip:hover { border-color: #b7bfcc; }
        .rp .rf-chip.is-open { border-color: #4f46e5; box-shadow: 0 0 0 3px rgba(79,70,229,.14); }
        .rp .rf-chip.is-on { background: #eef0ff; border-color: #c3c7f7; }
        .rp .rf-chip-main { display: inline-flex; align-items: center; gap: 7px; height: 100%; padding: 0 10px; border: 0; background: transparent; border-radius: 8px; font: inherit; font-size: 13px; color: #111827; cursor: pointer; }
        .rp .rf-ico, .rp .rf-chev { color: #8b94a3; flex: none; }
        .rp .rf-chip-l { color: #6b7587; }
        .rp .rf-chip-v { font-weight: 600; white-space: nowrap; }
        .rp .rf-chip.is-on .rf-ico, .rp .rf-chip.is-on .rf-chev, .rp .rf-chip.is-on .rf-chip-l { color: #4338ca; }
        .rp .rf-chip-x { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 100%; border: 0; border-left: 1px solid #c3c7f7; border-radius: 0 8px 8px 0; background: transparent; color: #4338ca; cursor: pointer; }
        .rp .rf-chip-x:hover { background: #e0e3ff; }

        .rp .rf-pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 40; max-width: calc(100vw - 32px); padding: 6px; background: #fff; border: 1px solid #e3e8ee; border-radius: 12px; box-shadow: 0 12px 32px rgba(16,24,40,.16), 0 2px 6px rgba(16,24,40,.06); }
        .rp .rf-op { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border: 0; border-radius: 8px; background: transparent; font: inherit; font-size: 13px; color: #111827; text-align: left; cursor: pointer; }
        .rp .rf-op:hover { background: #f3f5f9; }
        .rp .rf-op.is-sel { font-weight: 600; }
        .rp .rf-op-ck { display: inline-flex; width: 16px; color: #4f46e5; }
        .rp .rf-op-t { flex: 1; }
        .rp .rf-op-h { color: #8b94a3; font-size: 12px; font-weight: 400; }

        .rp .rf-custom { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 4px 10px 8px 34px; }
        .rp .rf-custom label { display: block; margin-bottom: 3px; font-size: 12px; color: #6b7587; }
        .rp .rf-custom input[type="date"] { width: 100%; height: 34px; box-sizing: border-box; padding: 0 8px; border: 1px solid #d9dee7; border-radius: 8px; background: #fff; font: inherit; font-size: 13px; }
        .rp .rf-custom input[type="date"]:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 3px rgba(79,70,229,.14); }
        .rp .rf-note { margin: 0; padding: 6px 10px 4px; border-top: 1px solid #eef1f6; font-size: 12px; color: #8b94a3; }

        .rp .rf-clear { height: 36px; padding: 0 6px; border: 0; background: transparent; font: inherit; font-size: 13px; font-weight: 500; color: #4338ca; cursor: pointer; }
        .rp .rf-clear:hover { text-decoration: underline; }

        .rp .rf-tab:focus-visible, .rp .rf-chip-main:focus-visible, .rp .rf-chip-x:focus-visible,
        .rp .rf-op:focus-visible, .rp .rf-clear:focus-visible, .rp .rf-search-x:focus-visible { outline: 2px solid #4f46e5; outline-offset: 1px; }

        @media (max-width: 640px) {
          .rp .rf-search { max-width: none; flex-basis: 100%; }
        }
      `}</style>

      {/* ───────── VISTA PREVIA DEL PDF ───────── */}
      {pdf && (
        <div
          onClick={cerrarPdf}
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 12, width: "min(900px, 100%)", height: "92vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", borderBottom: "1px solid #e5e7eb" }}>
              <strong>Recibo {pdf.r.numero}</strong>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-primary" onClick={() => exportarRecibo(pdf.r)}>
                  <Download size={15} /> Descargar PDF
                </button>
                <button className="btn" onClick={cerrarPdf} aria-label="Cerrar"><X size={16} /></button>
              </div>
            </div>
            <iframe title={`Recibo ${pdf.r.numero}`} src={pdf.url} style={{ flex: 1, border: 0, width: "100%" }} />
          </div>
        </div>
      )}
    </div>
  );
}