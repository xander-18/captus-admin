import jsPDF from "jspdf";
import logoUrl from "../assets/logo.png";
import { calcRecibo, dmy, ESTADO_RECIBO, GRUPO_CAMBIOS, GRUPO_DESCUENTOS } from "./recibos";

// ---------------------------------------------------------------------------
// Datos de la empresa
// ---------------------------------------------------------------------------
const EMPRESA = {
  nombre: "CAPTUS SOLUCIONES TECNOLÓGICAS S.A.C.",
  lineas: ["R.U.C. 20609689804", "VILLA MARÍA DEL TRIUNFO - LIMA", "ventas@captustec.com"],
  pie: "954135990   ·   (01) 7556748   ·   ventas@captustec.com   ·   Captustec",
};

const ETQ = "RECIBO INTERNO Nº";
const ETQ_MINI = "RECIBO INTERNO N°";

// ---------------------------------------------------------------------------
// Medidas (mm) y colores (los mismos de la cotización)
// ---------------------------------------------------------------------------
const W = 210;
const L = 15, R = 195;
const COL = { cant: 128, unit: 142, tot: 168 }; // la descripción empieza en L (sin columna N°)
const FOOTER_SAFE_Y = 278;
const Y_CONTINUACION = 32;  

const C = {
  azul: [16, 134, 191],
  verde: [116, 175, 53],
  caja: [238, 244, 232],
  linea: [205, 210, 215],
  gris: [90, 90, 90],
};
const AMBAR = [194, 98, 10];
const GRIS_FONDO = [244, 246, 248];
const GRIS_LINEA = [214, 219, 224];
const GRIS_TXT = [100, 110, 120];

const T = { fs: 9, lh: 4.6, vacio: 3, pad: 0.8 }; // tamaños de la tabla

const ESTADO_PDF = {
  pendiente: "PENDIENTE DE PAGO",
  parcial: "PAGO PARCIAL",
  pagado: "PAGADO",
};

// Nombre con que se muestran los grupos agregados después de la cotización
const TITULO_GRUPO = {
  [GRUPO_CAMBIOS]: "ADICIONALES",
  [GRUPO_DESCUENTOS]: "DESCUENTOS",
};

const H_FILA = 6; // alto de cada fila de abono
const H_ENC = 8; // título + línea del historial
const H_CAB = 6; // encabezado de columnas
const H_RESUMEN = 28; // ABONADO + RESTANTE + etiqueta de estado

const n2 = (n) => (Number(n) || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function cargarLogo(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      c.getContext("2d").drawImage(img, 0, 0);
      resolve({ data: c.toDataURL("image/png"), ratio: img.width / img.height });
    };
    img.onerror = reject;
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// Encabezado (primera página) y mini encabezado (páginas siguientes)
// ---------------------------------------------------------------------------
function encabezado(doc, logo, r) {
  const lw = 50, lh = lw / logo.ratio, yTop = 9;
  doc.addImage(logo.data, "PNG", L, yTop, lw, lh);

  const xe = L + lw + 5, xCaja = 142, we = xCaja - xe - 4, alto = 3.7;
  doc.setLineHeightFactor(1.2);
  let ye = 13;
  [[EMPRESA.nombre, true], ...EMPRESA.lineas.map((s) => [s, false])].forEach(([txt, bold]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 8.5 : 8);
    doc.setTextColor(...(bold ? [0, 0, 0] : C.gris));
    const ls = doc.splitTextToSize(txt, we);
    doc.text(ls, xe, ye);
    ye += ls.length * alto;
  });

  const num = String(r.numero || "");
  doc.setFillColor(...C.caja);
  doc.setDrawColor(...C.gris);
  doc.setLineWidth(0.3);
  doc.rect(xCaja, 10, R - xCaja, 26, "FD");
  doc.setTextColor(0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(ETQ, (xCaja + R) / 2, 18, { align: "center" });
  doc.setFontSize(num.length > 8 ? 14 : 18);
  doc.text(num, (xCaja + R) / 2, 29, { align: "center" });

  const yFin = Math.max(yTop + lh, ye, 36) + 3;
  doc.setDrawColor(...C.verde);
  doc.setLineWidth(0.7);
  doc.line(L, yFin, R, yFin);
  doc.setLineWidth(0.2);
  return yFin + 7;
}

function mini(doc, logo, r) {
  const w = 30;
  doc.addImage(logo.data, "PNG", L, 8, w, w / logo.ratio);
  doc.setTextColor(0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`${ETQ_MINI} ${r.numero || ""}`, R, 17, { align: "right" });
  doc.setDrawColor(...C.verde);
  doc.setLineWidth(0.7);
  doc.line(L, 24, R, 24);
  doc.setLineWidth(0.2);
}

// ---------------------------------------------------------------------------
// Datos del cliente (izquierda) y del recibo (derecha)
// ---------------------------------------------------------------------------
function datos(doc, r, y0, estado) {
  const fs = 9, lh = fs * 1.2 * 0.3528;
  doc.setLineHeightFactor(1.2);
  doc.setFontSize(fs);

  const nro = (r.ruc || "").trim();
  const izq = [["Cliente:", (r.cliente || "").trim() || "—"]];
  if (nro) izq.push([nro.length === 8 ? "DNI:" : "RUC:", nro]);
  if ((r.direccion || "").trim()) izq.push(["Dirección:", r.direccion.trim()]);
  if ((r.atencion || "").trim()) izq.push(["Atención:", r.atencion.trim()]);

  const der = [["Fecha:", dmy(r.fecha)]];
  if (r.cotizacionNumero) der.push(["Cotización:", r.cotizacionNumero]);
  der.push(["Estado:", estado]);

  const bloque = (filas, xl, xv, ancho) => {
    let y = y0;
    filas.forEach(([lab, val]) => {
      doc.setFont("helvetica", "bold");
      doc.text(lab, xl, y);
      doc.setFont("helvetica", "normal");
      const ls = doc.splitTextToSize(String(val), ancho);
      doc.text(ls, xv, y);
      y += ls.length * lh + 1.4;
    });
    return y;
  };

  doc.setTextColor(0);
  const yi = bloque(izq, L, L + 22, 128 - (L + 22) - 3);
  const yd = bloque(der, 134, 134 + 24, R - (134 + 24));
  return Math.max(yi, yd) + 4;
}

// ---------------------------------------------------------------------------
// Líneas del recibo → filas de la tabla
// (cada grupo con su título y subtotal; las líneas sin grupo van en negrita)
// ---------------------------------------------------------------------------
function filasDe(r) {
  const rows = [];
  let ult = null;
  (r.lineas || []).forEach((l) => {
    const g = l.grupo || "";
    if (rows.length && g !== ult) rows.push({ t: "vacio" });
    if (g && g !== ult) {
      const valor = r.lineas.filter((x) => x.grupo === g).reduce((a, x) => a + x.subtotal, 0);
      rows.push({ t: "seccion", texto: TITULO_GRUPO[g] || g, valor });
    }
    rows.push({ t: "item", qty: l.qty, nombre: l.nombre, pu: l.precio, bold: !g });
    ult = g;
  });
  return rows;
}

// ---------------------------------------------------------------------------
// Tabla de conceptos (sin columna N°) + caja azul de TOTAL
// ---------------------------------------------------------------------------
function tabla(doc, rows, total, y0, logo, r) {
  let y = y0;
  doc.setLineHeightFactor(T.lh / (T.fs * 0.3528));
  const xd = L; // la descripción empieza en el margen

  const cabecera = () => {
    doc.setFillColor(...C.azul);
    doc.rect(L, y, R - L, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255);
    const ty = y + 4.7;
    doc.text("DESCRIPCIÓN", (xd + COL.cant) / 2, ty, { align: "center" });
    doc.text("CANT.", (COL.cant + COL.unit) / 2, ty, { align: "center" });
    doc.text("P. UNIT. (S/)", (COL.unit + COL.tot) / 2, ty, { align: "center" });
    doc.text("TOTAL (S/)", (COL.tot + R) / 2, ty, { align: "center" });
    doc.setTextColor(0);
    y += 7;
  };
  const fuente = (negrita) => {
    doc.setFont("helvetica", negrita ? "bold" : "normal");
    doc.setFontSize(T.fs);
    doc.setTextColor(0);
  };
  const pagina = () => {
    doc.addPage();
    mini(doc, logo, r);
    y = Y_CONTINUACION;
    cabecera();
  };
  const linea = () => {
    doc.setDrawColor(...C.linea);
    doc.setLineWidth(0.2);
    doc.line(L, y, R, y);
  };

  cabecera();

  rows.forEach((row) => {
    if (row.t === "vacio") {
      y += T.vacio;
      return;
    }
    const negrita = !!row.bold || row.t === "seccion";
    fuente(negrita);
    const ls = doc.splitTextToSize(row.texto ?? row.nombre, COL.cant - xd - 4);
    const h = ls.length * T.lh + T.pad * 2;
    if (y + h > FOOTER_SAFE_Y - 10) {
      pagina();
      fuente(negrita);
    }

    const by = y + T.pad + T.lh * 0.78;
    if (row.t === "item") doc.text(String(row.qty), (COL.cant + COL.unit) / 2, by, { align: "center" });
    doc.text(ls, xd + 2, by);
    if (row.t === "item") {
      doc.text(n2(row.pu), COL.tot - 2, by, { align: "right" });
      doc.text(n2(row.pu * row.qty), R - 2, by, { align: "right" });
    }
    if (row.valor != null) doc.text(n2(row.valor), R - 2, by, { align: "right" });
    y += h;

    if (row.t !== "seccion") linea();
  });

  linea();
  y += 4;
  if (y + 9 > FOOTER_SAFE_Y) {
    pagina();
    y += 2;
  }

  doc.setTextColor(0);
  const xEt = COL.tot - 5;
  doc.setFillColor(...C.azul);
  doc.rect(COL.cant - 8, y, R - (COL.cant - 8), 9, "F");
  doc.setTextColor(255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("TOTAL", xEt, y + 6.2, { align: "right" });
  doc.text("S/ " + n2(total), R - 3, y + 6.2, { align: "right" });
  doc.setTextColor(0);
  return y + 9;
}

// ---------------------------------------------------------------------------
// Historial de pagos (izquierda) + resumen de saldo (derecha). Devuelve la nueva y.
// ---------------------------------------------------------------------------
function pagos(doc, y, abonos, c) {
  const xDer = COL.cant - 8; // misma x donde empieza la caja azul de TOTAL
  const wDer = R - xDer;
  const wIzq = xDer - 6 - L;
  const xEt = COL.tot - 5; // etiquetas alineadas con "TOTAL"

  // ── Izquierda: historial ──
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...C.azul);
  doc.text("HISTORIAL DE PAGOS", L, y + 4);
  doc.setDrawColor(...C.azul).setLineWidth(0.5).line(L, y + 6, L + wIzq, y + 6);

  const y0 = y + H_ENC;
  const cN = L + 2;
  const cFecha = L + 12;
  const cMedio = L + 36;
  const cMonto = L + wIzq - 3;

  doc.setFillColor(...GRIS_FONDO).rect(L, y0, wIzq, H_CAB, "F");
  doc.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(...GRIS_TXT);
  doc.text("N°", cN, y0 + 4.1);
  doc.text("FECHA", cFecha, y0 + 4.1);
  doc.text("MEDIO DE PAGO", cMedio, y0 + 4.1);
  doc.text("MONTO (S/)", cMonto, y0 + 4.1, { align: "right" });

  doc.setDrawColor(...GRIS_LINEA).setLineWidth(0.2);
  if (abonos.length === 0) {
    const yy = y0 + H_CAB;
    doc.setFont("helvetica", "italic").setFontSize(8.5).setTextColor(...GRIS_TXT);
    doc.text("Aún no se registran pagos.", cN, yy + 4.2);
    doc.line(L, yy + H_FILA, L + wIzq, yy + H_FILA);
  } else {
    abonos.forEach((a, i) => {
      const yy = y0 + H_CAB + i * H_FILA;
      doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(0);
      doc.text(String(i + 1), cN, yy + 4.2);
      doc.text(dmy(a.fecha), cFecha, yy + 4.2);
      doc.text(String(a.banco || "—"), cMedio, yy + 4.2);
      doc.setFont("helvetica", "bold");
      doc.text(n2(a.monto), cMonto, yy + 4.2, { align: "right" });
      doc.line(L, yy + H_FILA, L + wIzq, yy + H_FILA);
    });
  }

  // ── Derecha: resumen de saldo ──
  const debe = c.restante > 0;
  const colorRest = debe ? AMBAR : C.verde;

  doc.setFillColor(...GRIS_FONDO).rect(xDer, y, wDer, 8, "F");
  doc.setTextColor(60).setFont("helvetica", "bold").setFontSize(9.5);
  doc.text("ABONADO", xEt, y + 5.5, { align: "right" });
  doc.text("S/ " + n2(c.abonado), R - 3, y + 5.5, { align: "right" });

  doc.setFillColor(...colorRest).rect(xDer, y + 8, wDer, 10, "F");
  doc.setTextColor(255).setFont("helvetica", "bold").setFontSize(11);
  doc.text("RESTANTE", xEt, y + 14.6, { align: "right" });
  doc.text("S/ " + n2(c.restante), R - 3, y + 14.6, { align: "right" });

  doc.setDrawColor(...colorRest).setLineWidth(0.5);
  doc.roundedRect(xDer, y + 21, wDer, 6.5, 1.2, 1.2, "S");
  doc.setTextColor(...colorRest).setFont("helvetica", "bold").setFontSize(8);
  doc.text(ESTADO_PDF[c.estado], xDer + wDer / 2, y + 25.5, { align: "center" });

  doc.setTextColor(0).setDrawColor(0).setLineWidth(0.2);

  const altoIzq = H_ENC + H_CAB + Math.max(1, abonos.length) * H_FILA;
  return y + Math.max(altoIzq, H_RESUMEN);
}

// ---------------------------------------------------------------------------
// Pie de página en todas las hojas
// ---------------------------------------------------------------------------
function pies(doc) {
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...C.linea);
    doc.setLineWidth(0.2);
    doc.line(L, 284, R, 284);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...C.gris);
    doc.text(EMPRESA.pie, W / 2, 289, { align: "center" });
    doc.text(`Página ${i} de ${total}`, W / 2, 293, { align: "center" });
  }
  doc.setTextColor(0);
}

// ---------------------------------------------------------------------------
// Principal
// ---------------------------------------------------------------------------
// export async function exportarRecibo(r) {
//   const c = calcRecibo(r);
//   const est = ESTADO_RECIBO[c.estado];
//   const logo = await cargarLogo(logoUrl);
//   const doc = new jsPDF({ unit: "mm", format: "a4" });

//   const limpio = (s) => String(s || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
//   const nombre = `RI ${limpio(r.numero)} - ${limpio(r.cliente)}`;
//   doc.setProperties({ title: nombre });

//   let y = encabezado(doc, logo, r);
//   y = datos(doc, r, y, est.label);
//   y = tabla(doc, filasDe(r), c.totalFinal, y, logo, r);

//   // Bloque de pagos: si no cabe completo, pasa entero a la página siguiente
//   const abonos = r.abonos || [];
//   const altoBloque = Math.max(H_ENC + H_CAB + Math.max(1, abonos.length) * H_FILA, H_RESUMEN) + 4;
//   y += 4;
//   if (y + altoBloque > FOOTER_SAFE_Y) {
//     doc.addPage();
//     mini(doc, logo, r);
//     y = Y_CONTINUACION;
//   }
//   pagos(doc, y, abonos, c);

//   pies(doc);
//   doc.save(nombre + ".pdf");
// }
async function generarPDF(r) {
  const c = calcRecibo(r);
  const est = ESTADO_RECIBO[c.estado];
  const logo = await cargarLogo(logoUrl);
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  const limpio = (s) => String(s || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  const nombre = `RI ${limpio(r.numero)} - ${limpio(r.cliente)}`;
  doc.setProperties({ title: nombre });

  let y = encabezado(doc, logo, r);
  y = datos(doc, r, y, est.label);
  y = tabla(doc, filasDe(r), c.totalFinal, y, logo, r);

  // Bloque de pagos: si no cabe completo, pasa entero a la página siguiente
  const abonos = r.abonos || [];
  const altoBloque = Math.max(H_ENC + H_CAB + Math.max(1, abonos.length) * H_FILA, H_RESUMEN) + 4;
  y += 4;
  if (y + altoBloque > FOOTER_SAFE_Y) {
    doc.addPage();
    mini(doc, logo, r);
    y = Y_CONTINUACION;
  }
  pagos(doc, y, abonos, c);

  pies(doc);
  return { doc, nombre };
}

export async function exportarRecibo(r) {
  const { doc, nombre } = await generarPDF(r);
  doc.save(nombre + ".pdf");
}

export async function previsualizarRecibo(r) {
  const { doc } = await generarPDF(r);
  return URL.createObjectURL(doc.output("blob"));
}