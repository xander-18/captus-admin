// Análisis comercial. Usa calcularResumen() tal como está. Hora de Lima.
// - Ganadas (ventas): por fecha de cierre (q.fechas.ganada, la pone el servidor).
//   Las ganadas antiguas no la tienen: se usa su fecha de creación y se marcan aprox (~). No se inventa nada.
// - Cotizaciones por estado (pipeline): por fecha de creación (q.fecha).

const TZ = "America/Lima";
const ORDEN_ESTADOS = ["borrador", "revision", "aprobada", "enviada", "ganada", "anulada"];

// "YYYY-MM-DD" en hora de Lima, o null si la fecha no sirve.
export const diaLima = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d) ? null : d.toLocaleDateString("en-CA", { timeZone: TZ });
};

export const hoyLima = () => diaLima(new Date().toISOString());
export const inicioMesLima = () => hoyLima().slice(0, 8) + "01";
export const inicioAnioLima = () => hoyLima().slice(0, 4) + "-01-01";

// Primer y último día del mes anterior
export function mesAnteriorLima() {
  const [y, m] = hoyLima().split("-").map(Number);
  const dia = (d) => d.toISOString().slice(0, 10);
  return { desde: dia(new Date(Date.UTC(y, m - 2, 1))), hasta: dia(new Date(Date.UTC(y, m - 1, 0))) };
}

// Fecha de cierre de una ganada
export const fechaCierre = (q) =>
  q.fechas?.ganada ? { iso: q.fechas.ganada, aprox: false } : { iso: q.fecha || null, aprox: true };

// periodo: { desde: "YYYY-MM-DD" | "", hasta: "YYYY-MM-DD" | "" } (ambos inclusivos; vacío = sin límite)
export function analizar(quotes, calcularResumen, { desde = "", hasta = "" } = {}) {
  const ganadas = [];
  const pipeline = Object.fromEntries(ORDEN_ESTADOS.map((e) => [e, { cantidad: 0, venta: 0 }]));

  for (const q of quotes) {
    const enPeriodo = (iso) => {
      if (!desde && !hasta) return true;
      const dia = diaLima(iso);
      if (!dia) return false; // sin fecha no se puede ubicar en un periodo
      return (!desde || dia >= desde) && (!hasta || dia <= hasta);
    };
    const s = calcularResumen(q);

    if (enPeriodo(q.fecha) && pipeline[q.status]) {
      pipeline[q.status].cantidad += 1;
      pipeline[q.status].venta += s.ventaTotal;
    }

    if (q.status === "ganada") {
      const cierre = fechaCierre(q);
      if (!enPeriodo(cierre.iso)) continue;
      ganadas.push({
        id: q.id,
        numero: q.numero,
        cliente: q.cliente,
        proyecto: q.proyecto,
        cierre: cierre.iso,
        aprox: cierre.aprox,
        venta: s.ventaTotal,
        subtotal: s.subtotal,
        utilidad: s.margen,
        margenPct: s.subtotal > 0 ? s.margenPct : null, // N/D si no hay base
      });
    }
  }

  ganadas.sort((a, b) => String(b.cierre || "").localeCompare(String(a.cierre || "")));

  const n = ganadas.length;
  const venta = ganadas.reduce((a, g) => a + g.venta, 0);
  const utilidad = ganadas.reduce((a, g) => a + g.utilidad, 0);
  const base = ganadas.reduce((a, g) => a + g.subtotal, 0);

  return {
    ganadas,
    pipeline,
    kpis: {
      cantidad: n,
      venta,
      utilidad,
      margenPct: base > 0 ? (utilidad / base) * 100 : null,
      ticket: n > 0 ? venta / n : null,
    },
  };
}