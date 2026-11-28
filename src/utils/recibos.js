// src/utils/recibos.js
// Lógica compartida de Recibos internos. No importa nada de Cotizaciones.jsx
// (así no hay import circular): el resumen ya calculado se pasa como parámetro.

export const redondear = (n) => Math.round(n * 100) / 100;

export const fmt = (n) => "S/ " + (n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const BANCOS = ["INTERBANK", "BCP", "BBVA", "SCOTIABANK", "YAPE / PLIN", "EFECTIVO"];

// Mismas clases de píldora que ya existen en tu CSS (status-*)
export const ESTADO_RECIBO = {
  pendiente: { label: "Pendiente", clase: "status-borrador" },
  parcial:   { label: "Parcial",   clase: "status-revision" },
  pagado:    { label: "Pagado",    clase: "status-aprobada" },
};

// Lo único que NO se escribe: abonado, restante y estado salen de los abonos.
// export function calcRecibo(r) {
//   const abonado = redondear((r.abonos || []).reduce((a, b) => a + (Number(b.monto) || 0), 0));
//   const restante = redondear((r.total || 0) - abonado);
//   const estado = abonado <= 0 ? "pendiente" : restante > 0 ? "parcial" : "pagado";
//   return { abonado, restante, estado };
// }
export const GRUPO_CAMBIOS = "CAMBIOS POSTERIORES";
export const GRUPO_DESCUENTOS = "DESCUENTOS";

// export function calcRecibo(r) {
//   const abonado = redondear((r.abonos || []).reduce((a, b) => a + (Number(b.monto) || 0), 0));
//   const cambios = redondear(
//     (r.lineas || []).filter((l) => l.grupo === GRUPO_CAMBIOS).reduce((a, l) => a + (Number(l.subtotal) || 0), 0)
//   );
//   const totalFinal = redondear((r.total || 0) + cambios);
//   const restante = redondear(totalFinal - abonado);
//   const estado = abonado <= 0 ? "pendiente" : restante > 0 ? "parcial" : "pagado";
//   return { abonado, cambios, totalFinal, restante, estado };
// }
export function calcRecibo(r) {
  const abonado = redondear((r.abonos || []).reduce((a, b) => a + (Number(b.monto) || 0), 0));
  const suma = (g) =>
    redondear((r.lineas || []).filter((l) => l.grupo === g).reduce((a, l) => a + (Number(l.subtotal) || 0), 0));
  const cambios = suma(GRUPO_CAMBIOS);
  const descuentos = suma(GRUPO_DESCUENTOS); // sale negativo
  const totalFinal = redondear((r.total || 0) + cambios + descuentos);
  const restante = redondear(totalFinal - abonado);
  const estado = abonado <= 0 ? "pendiente" : restante > 0 ? "parcial" : "pagado";
  return { abonado, cambios, descuentos, totalFinal, restante, estado };
}
// Fecha de hoy en hora local (toISOString daría el día siguiente por la noche en Lima)
export const hoyLocal = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// "2026-11-04" o ISO completo → "04/11/2026" (sin pasar por Date, evita desfases de zona horaria)
export const dmy = (s) => {
  if (!s) return "";
  const [y, m, d] = String(s).slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

const nombreDe = (it, lista) => it.name || lista?.find((p) => p.id === it.pid)?.name || "(sin nombre)";

// Copia FIJA de la cotización. Después de generado, editar la cotización no mueve la deuda.
// - Resuelve el nombre del producto (en la cotización solo se guarda el pid).
// - Usa el resumen de calcularResumen(), así el total es idéntico al de la cotización.
// - Cada línea se redondea igual que en calcularResumen y en el PDF de la cotización.
export function reciboDesdeCotizacion(q, resumen, catalog, tituloAccesorios = "MATERIALES DE INSTALACIÓN") {
  const items = (arr, lista, grupo) =>
    (arr || []).map((it) => ({
      grupo,
      nombre: nombreDe(it, lista),
      qty: it.qty || 1,
      precio: redondear(it.precio || 0),
      subtotal: redondear((it.precio || 0) * (it.qty || 0)),
    }));

  // Líneas sueltas (sin grupo): se muestran en negrita, como "SERVICIO DE INSTALACION" en tu Excel
  const suelta = (nombre, monto) => ({ grupo: "", nombre, qty: 1, precio: monto, subtotal: monto });

  const lineas = [
    ...items(q.items?.equipos, catalog?.equipos, "EQUIPOS PRINCIPALES"),
    ...items(q.items?.accesorios, catalog?.accesorios, String(tituloAccesorios).toUpperCase()),
  ];

  if (q.laborModo === "items") {
    (q.laborItems || []).filter((l) => l.monto > 0).forEach((l) =>
      lineas.push(suelta((l.descripcion || "SERVICIO DE INSTALACIÓN").toUpperCase(), redondear(l.monto)))
    );
  } else if (resumen.labor > 0) {
    lineas.push(suelta((q.laborTitulo || "SERVICIO DE INSTALACIÓN").toUpperCase(), resumen.labor));
  }
  if (resumen.transporte > 0) lineas.push(suelta("TRANSPORTE", resumen.transporte));
  if (resumen.certificado > 0) lineas.push(suelta("CERTIFICADO", resumen.certificado));
  (q.serviciosAdicionales || []).filter((l) => l.monto > 0).forEach((l) =>
    lineas.push(suelta((l.descripcion || "SERVICIO ADICIONAL").toUpperCase(), redondear(l.monto)))
  );
  (q.descuentos || []).filter((l) => l.monto > 0).forEach((l) =>
    lineas.push(suelta(("DESCUENTO: " + (l.descripcion || "")).trim().toUpperCase(), -redondear(l.monto)))
  );
  if (q.ajusteGlobal) lineas.push(suelta("AJUSTE", redondear(q.ajusteGlobal)));
  if (resumen.igv > 0) lineas.push(suelta("IGV (18%)", resumen.igv));

  return {
    id: `rec_${Date.now()}`,
    numero: "", // lo asigna el servidor (320-2026)
    cotizacionId: q.id,
    cotizacionNumero: q.numero || "",
    fecha: new Date().toISOString(),
    cliente: q.cliente || "",
    ruc: q.ruc || "",
    atencion: q.atencion || "",
    direccion: q.direccion || "",
    proyecto: q.proyecto || "",
    lineas,
    total: resumen.ventaTotal,
    abonos: [],
  };
}