import React, { useEffect, useMemo, useState } from "react";
import { TrendingUp, CalendarDays, Trophy, Layers, FileX, FileDown, Eye } from "lucide-react";
import { getCotizaciones, getCatalogo } from "../../api";
import { calcularResumen } from "./Cotizaciones";
import { analizar, hoyLima, inicioMesLima, inicioAnioLima, mesAnteriorLima } from "../../utils/analisisComercial";
import { construirReporte, nombreArchivoReporte } from "../../utils/reporteComercial";
import { PreviewModal } from "../../components/ModalesCotizacion";
import { exportarPDF } from "../../utils/exportarPDF";

const fmt = (n) => "S/ " + (n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const ND = "N/D";

// Por debajo de este margen (%) se marca en rojo
const MARGEN_BAJO = 20;

const ETIQUETAS = {
  borrador: "Borrador",
  revision: "En revisión",
  aprobada: "Aprobada",
  enviada: "Enviada",
  ganada: "Ganada",
  anulada: "Anulada",
};

const fechaLima = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Lima" })
    : ND;

// "YYYY-MM-DD" -> "01 dic 2026" (sin desfase de zona horaria)
const diaLargo = (d) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};

function Kpi({ titulo, valor, nota }) {
  return (
    <div className="an-kpi">
      <div className="an-kpi-label">{titulo}</div>
      <div className="an-kpi-value">{valor}</div>
      {nota && <div className="an-kpi-note">{nota}</div>}
    </div>
  );
}

export default function AnalisisComercial() {
  const [quotes, setQuotes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [desde, setDesde] = useState(inicioMesLima); // mes actual por defecto
  const [hasta, setHasta] = useState(hoyLima);
  const [catalog, setCatalog] = useState({ equipos: [], accesorios: [] });
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    getCotizaciones()
      .then(setQuotes)
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
  }, []);

  useEffect(() => {
    getCatalogo()
      .then((d) => {
        const productos = d.productos ?? [];
        setCatalog({
          equipos: productos.filter((p) => p.tipo === "equipo"),
          accesorios: productos.filter((p) => p.tipo === "accesorio"),
        });
      })
      .catch((e) => console.error("No se pudo cargar el catálogo:", e));
  }, []);

  const rangoInvalido = !!desde && !!hasta && desde > hasta;
  const presets = [
    { id: "mes", label: "Mes actual", r: { desde: inicioMesLima(), hasta: hoyLima() } },
    { id: "ant", label: "Mes anterior", r: mesAnteriorLima() },
    { id: "anio", label: "Este año", r: { desde: inicioAnioLima(), hasta: hoyLima() } },
    { id: "todo", label: "Todo el historial", r: { desde: "", hasta: "" } },
  ];
  const aplicar = (r) => { setDesde(r.desde); setHasta(r.hasta); };

  const { ganadas, pipeline, kpis } = useMemo(
    () => analizar(quotes, calcularResumen, rangoInvalido ? { desde: "", hasta: "" } : { desde, hasta }),
    [quotes, desde, hasta, rangoInvalido]
  );

  const abrir = (id) => setPreview(quotes.find((q) => q.id === id) || null);

  const pct = (v) => (v == null ? ND : v.toFixed(1) + "%");
  const hayAprox = ganadas.some((g) => g.aprox);

  // Exporta a Excel la tabla de ganadas que se ve en pantalla (mismo rango Desde/Hasta)
  const descargarExcel = () => {
    const bytes = construirReporte({ desde, hasta, ganadas });
    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivoReporte(desde, hasta);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (cargando) return <div className="page"><div className="empty"><p>Cargando…</p></div></div>;
  if (error) return <div className="page"><div className="sg-error">No se pudo cargar: {error}</div></div>;

  const filasPipe = Object.entries(pipeline);
  const totalPipe = filasPipe.reduce(
    (a, [, d]) => ({ cantidad: a.cantidad + d.cantidad, venta: a.venta + d.venta }),
    { cantidad: 0, venta: 0 }
  );

  return (
    <div className="page">
      {/* Cabecera */}
      <div className="header">
        <div className="brand">
          <div className="brand-icon"><TrendingUp /></div>
          <div>
            <h1>Análisis comercial</h1>
            <p>Ventas ganadas, utilidad y estado de las cotizaciones</p>
          </div>
        </div>
      </div>

      {/* Periodo */}
      <div className="an-filtro">
        <div className="an-filtro-row">
          <span className="an-filtro-ttl"><CalendarDays size={15} /> Periodo</span>
          <div className="an-fechas">
            <label className="an-field">
              <span>Desde</span>
              <input type="date" className="an-date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label className="an-field">
              <span>Hasta</span>
              <input type="date" className="an-date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
            </label>
          </div>
          <div className="an-chips">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`an-chip ${desde === p.r.desde && hasta === p.r.hasta ? "on" : ""}`}
                onClick={() => aplicar(p.r)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        {rangoInvalido && <div className="an-filtro-err">La fecha «Desde» no puede ser posterior a «Hasta».</div>}
      </div>

      {/* Indicadores */}
      <div className="an-kpis">
        <Kpi titulo="Cotizaciones ganadas" valor={kpis.cantidad} />
        <Kpi titulo="Venta total" valor={fmt(kpis.venta)} nota="Con IGV si se agregó" />
        <Kpi titulo="Utilidad" valor={fmt(kpis.utilidad)} nota="Venta menos costos" />
        <Kpi titulo="Margen" valor={pct(kpis.margenPct)} nota="Utilidad sobre subtotal" />
        <Kpi titulo="Venta promedio" valor={kpis.ticket == null ? ND : fmt(kpis.ticket)} nota="Por cotización ganada" />
      </div>

      {/* Cotizaciones ganadas */}
      <section className="an-card">
        <div className="an-head">
          <div className="an-head-ttl"><Trophy size={16} /> Cotizaciones ganadas</div>
          <span className="an-count">{ganadas.length}</span>
          <button
            type="button"
            className="an-btn-excel"
            onClick={descargarExcel}
            disabled={rangoInvalido || ganadas.length === 0}
            title={ganadas.length === 0 ? "No hay cotizaciones para exportar" : "Exportar esta tabla a Excel"}
          >
            <FileDown size={15} /> Exportar a Excel
          </button>
        </div>

        {ganadas.length === 0 ? (
          <div className="an-vacio">
            <FileX size={28} />
            <b>Sin cotizaciones ganadas</b>
            <span>No hay cotizaciones ganadas en este rango de fechas.</span>
          </div>
        ) : (
          <>
            <div className="an-scroll">
              <table className="an-table an-ganadas">
                <thead>
                  <tr>
                    <th>N.º / Cliente</th>
                    <th>Cierre</th>
                    <th className="r">Venta</th>
                    <th className="r">Utilidad</th>
                    <th className="r">Margen</th>
                    <th className="an-th-ver"><span className="sr-only">Ver</span></th>
                  </tr>
                </thead>
                <tbody>
                  {ganadas.map((g) => {
                    const bajo = g.margenPct != null && g.margenPct < MARGEN_BAJO;
                    return (
                      <tr
                        key={g.id}
                        className="an-row"
                        tabIndex={0}
                        title="Ver cotización"
                        onClick={() => abrir(g.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            abrir(g.id);
                          }
                        }}
                      >
                        <td className="an-c-main">
                          <div className="an-cli">
                            {g.numero && <span className="an-num">{g.numero} · </span>}
                            {g.cliente || "Sin cliente"}
                          </div>
                          <div className="an-proy">{g.proyecto || "Sin proyecto"}</div>
                        </td>
                        <td data-label="Cierre">
                          {fechaLima(g.cierre)}
                          {g.aprox && <span className="an-aprox">aprox.</span>}
                        </td>
                        <td className="r an-fuerte" data-label="Venta">{fmt(g.venta)}</td>
                        <td className={`r an-fuerte ${g.utilidad < 0 ? "neg" : ""}`} data-label="Utilidad">{fmt(g.utilidad)}</td>
                        <td className={`r ${bajo ? "neg" : ""}`} data-label="Margen">{pct(g.margenPct)}</td>
                        <td className="an-c-ver">
                          <span className="an-ver"><Eye size={15} /> Ver Cotización</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>Total</td>
                    <td className="r" data-label="Venta">{fmt(kpis.venta)}</td>
                    <td className="r" data-label="Utilidad">{fmt(kpis.utilidad)}</td>
                    <td className="r" data-label="Margen">{pct(kpis.margenPct)}</td>
                    <td className="an-c-ver" />
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="an-nota">
              Margen en rojo: menor a {MARGEN_BAJO}%.
              {hayAprox && " «aprox.»: se muestra la fecha de creación porque la cotización no tiene fecha de cierre registrada."}
            </div>
          </>
        )}
      </section>

      {/* Estado de las cotizaciones creadas */}
      <section className="an-card">
        <div className="an-head">
          <div className="an-head-ttl"><Layers size={16} /> Cotizaciones creadas por estado</div>
        </div>
        <div className="an-scroll">
          <table className="an-table an-estados">
            <thead>
              <tr>
                <th>Estado</th>
                <th className="r">Cantidad</th>
                <th className="r">Venta total</th>
              </tr>
            </thead>
            <tbody>
              {filasPipe.map(([estado, d]) => (
                <tr key={estado} className={`an-st-${estado}${d.cantidad === 0 ? " an-cero" : ""}`}>
                  <td><span className="an-dot" />{ETIQUETAS[estado] || estado}</td>
                  <td className="r">{d.cantidad}</td>
                  <td className="r">{fmt(d.venta)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="r">{totalPipe.cantidad}</td>
                <td className="r">{fmt(totalPipe.venta)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="an-nota">
          Se cuentan por fecha de creación, por eso las «Ganada» pueden diferir de la tabla anterior.
          Tasa de cierre: {ND} (aún no existe el estado «Perdida»).
        </div>
      </section>

      {preview && (
        <PreviewModal
          quote={preview}
          summary={calcularResumen(preview)}
          catalog={catalog}
          onClose={() => setPreview(null)}
          onExport={(q) => exportarPDF(q, calcularResumen(q), catalog)}
        />
      )}
    </div>
  );
}