// src/utils/exportarReporteRecibos.js
// Reporte Excel de recibos. Usa el generador mínimo crearXlsx (ajusta la ruta del import).
//
// Hojas:
//   1. Resumen                  → indicadores + por estado + por banco (fórmulas sobre las otras hojas)
//   2. Recibos                  → 1 fila por recibo, con filtro propio
//   3. Abonos                   → 1 fila por pago, con filtro propio
//   4. Adicionales y descuentos → 1 fila por ajuste, con filtro propio
//
// Excel solo permite UN autofiltro por hoja; por eso los filtros van separados por hoja.
// En cada hoja de datos la fila 3 tiene totales con SUBTOTAL: se recalculan según lo que filtres.

import { crearXlsx } from "./xlsx";
import { calcRecibo, ESTADO_RECIBO, GRUPO_CAMBIOS, GRUPO_DESCUENTOS, hoyLocal } from "./recibos";

const EXTRAS = [GRUPO_CAMBIOS, GRUPO_DESCUENTOS];
const PRIMERA = 5; // primera fila de datos (1 título, 2 subtítulo, 3 totales, 4 encabezado)

// ───────────────────────── Estilos ─────────────────────────
// [numFmtId, fontId, fillId, borderId, alineación, wrap]
const XFS = {
  base: [0, 0, 0, 0],
  titulo: [0, 2, 0, 0],
  sub: [0, 3, 0, 0],
  th: [0, 1, 2, 1, "center", true],
  txt: [0, 0, 0, 1, "left"],
  ctr: [0, 0, 0, 1, "center"],
  num: [0, 0, 0, 1, "right"],
  money: [164, 0, 0, 1, "right"],
  fecha: [165, 0, 0, 1, "center"],
  pct: [9, 0, 0, 1, "center"],
  ok: [0, 6, 4, 1, "center"],
  warn: [0, 7, 5, 1, "center"],
  bad: [0, 8, 6, 1, "center"],
  totTxt: [0, 4, 3, 2, "left"],
  totMoney: [164, 4, 3, 2, "right"],
  totCnt: [166, 4, 3, 2, "center"],
  totPct: [9, 4, 3, 2, "center"],
  kpiLbl: [0, 3, 3, 1, "left"],
  kpiMoney: [164, 5, 3, 1, "right"],
  kpiCnt: [1, 5, 3, 1, "right"],
  kpiPct: [10, 5, 3, 1, "right"],
  seccion: [0, 4, 0, 2, "left"],
};
const S = Object.fromEntries(Object.keys(XFS).map((k, i) => [k, i]));

const xf = ([fmt, font, fill, border, h = "left", wrap]) =>
  `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" ` +
  `applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">` +
  `<alignment horizontal="${h}" vertical="center"${wrap ? ' wrapText="1"' : ""}/></xf>`;

const font = (extra, sz, rgb) =>
  `<font>${extra}<sz val="${sz}"/><color rgb="${rgb}"/><name val="Calibri"/></font>`;

const ESTILOS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="3">` +
  `<numFmt numFmtId="164" formatCode="&quot;S/ &quot;#,##0.00"/>` +
  `<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>` +
  `<numFmt numFmtId="166" formatCode="0&quot; recibos&quot;"/>` +
  `</numFmts>` +
  `<fonts count="9">` +
  font("", 10, "FF1E293B") + //                0 normal
  font("<b/>", 10, "FFFFFFFF") + //            1 encabezado (blanco)
  font("<b/>", 16, "FF0F172A") + //            2 título
  font("", 10, "FF64748B") + //                3 gris
  font("<b/>", 10, "FF0F172A") + //            4 negrita
  font("<b/>", 14, "FF0F172A") + //            5 KPI
  font("<b/>", 10, "FF166534") + //            6 verde
  font("<b/>", 10, "FF92400E") + //            7 ámbar
  font("<b/>", 10, "FF991B1B") + //            8 rojo
  `</fonts>` +
  `<fills count="7">` +
  `<fill><patternFill patternType="none"/></fill>` +
  `<fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>` +
  `</fills>` +
  `<borders count="3">` +
  `<border><left/><right/><top/><bottom/><diagonal/></border>` +
  `<border>` +
  `<left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right>` +
  `<top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/>` +
  `</border>` +
  `<border><left/><right/><top style="thin"><color rgb="FF94A3B8"/></top><bottom style="thin"><color rgb="FF94A3B8"/></bottom><diagonal/></border>` +
  `</borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="${Object.keys(XFS).length}">${Object.values(XFS).map(xf).join("")}</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

// ───────────────────────── Helpers ─────────────────────────
// "2026-12-11" → número de serie de Excel (fecha real, filtrable por año/mes)
const serial = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 + 25569 : null;
};
const celdasVacias = (estilo, n) => Array.from({ length: n }, () => ({ v: "", s: estilo }));
const rango = (col, ult) => `${col}${PRIMERA}:${col}${ult}`;
const ultima = (n) => PRIMERA + Math.max(n, 1) - 1;
const ESTADO_ESTILO = { pendiente: S.bad, parcial: S.warn, pagado: S.ok };

const cabecera = (titulo, subtitulo) => [
  { h: 28, cells: [{ v: titulo, s: S.titulo }] },
  { cells: [{ v: subtitulo, s: S.sub }] },
];
const encabezado = (...titulos) => ({ h: 30, cells: titulos.map((v) => ({ v, s: S.th })) });

// ───────────────────────── Hoja: Recibos ─────────────────────────
function hojaRecibos(filas, generado) {
  const ult = ultima(filas.length);
  const sum = (col, v) => ({ v, s: S.totMoney, f: `SUBTOTAL(109,${rango(col, ult)})` });
  const tot = (k) => filas.reduce((a, x) => a + k(x), 0);
  const tTotal = tot((x) => x.c.totalFinal);
  const tAbon = tot((x) => x.c.abonado);

  const rows = [
    ...cabecera("Reporte de recibos", `Generado el ${generado} · Usa las flechas del encabezado para filtrar; los totales de la fila 3 se ajustan al filtro`),
    {
      h: 22,
      cells: [
        { v: "TOTAL (según filtros)", s: S.totTxt },
        ...celdasVacias(S.totTxt, 5),
        { v: filas.length, s: S.totCnt, f: `SUBTOTAL(103,${rango("A", ult)})` },
        sum("H", tot((x) => x.r.total || 0)),
        sum("I", tot((x) => x.c.cambios)),
        sum("J", tot((x) => Math.abs(x.c.descuentos))),
        sum("K", tTotal),
        sum("L", tAbon),
        sum("M", tot((x) => x.c.restante)),
        { v: tTotal > 0 ? tAbon / tTotal : 0, s: S.totPct, f: "IF(K3>0,L3/K3,0)" },
      ],
    },
    encabezado("N° recibo", "Fecha", "Cliente", "DNI / RUC", "Proyecto", "Cotización", "Estado",
      "Total original", "Adicionales", "Descuentos", "Total a cobrar", "Abonado", "Restante", "% cobrado"),
  ];

  filas.forEach(({ r, c }, i) => {
    const n = PRIMERA + i;
    rows.push({
      cells: [
        { v: r.numero, s: S.ctr },
        { v: serial(r.fecha) ?? "", s: S.fecha },
        { v: r.cliente || "Sin cliente", s: S.txt },
        { v: r.ruc || "", s: S.ctr },
        { v: r.proyecto || "", s: S.txt },
        { v: r.cotizacionNumero || "", s: S.ctr },
        { v: ESTADO_RECIBO[c.estado].label, s: ESTADO_ESTILO[c.estado] ?? S.ctr },
        { v: r.total || 0, s: S.money },
        { v: c.cambios, s: S.money },
        { v: Math.abs(c.descuentos), s: S.money },
        { v: c.totalFinal, s: S.money, f: `H${n}+I${n}-J${n}` },
        { v: c.abonado, s: S.money },
        { v: c.restante, s: S.money, f: `K${n}-L${n}` },
        { v: c.totalFinal > 0 ? c.abonado / c.totalFinal : 0, s: S.pct, f: `IF(K${n}>0,L${n}/K${n},0)` },
      ],
    });
  });

  return {
    name: "Recibos",
    cols: [12, 12, 34, 14, 30, 13, 13, 15, 15, 15, 16, 15, 15, 11],
    rows,
    freezeRows: 4,
    autoFilter: `A4:N${ult}`,
    repeatRow: 4,
    grid: false,
    landscape: true,
    pie: "CAPTUSTEC · Reporte de recibos",
  };
}

// ───────────────────────── Hoja: Abonos ─────────────────────────
function hojaAbonos(abonos, generado) {
  const ult = ultima(abonos.length);
  const rows = [
    ...cabecera("Abonos recibidos", `Generado el ${generado} · Filtra por banco, fecha o cliente`),
    {
      h: 22,
      cells: [
        { v: "TOTAL (según filtros)", s: S.totTxt },
        ...celdasVacias(S.totTxt, 2),
        { v: abonos.length, s: S.totCnt, f: `SUBTOTAL(103,${rango("A", ult)})` },
        { v: abonos.reduce((a, x) => a + x.a.monto, 0), s: S.totMoney, f: `SUBTOTAL(109,${rango("E", ult)})` },
      ],
    },
    encabezado("N° recibo", "Cliente", "Fecha", "Banco", "Monto"),
    ...abonos.map(({ r, a }) => ({
      cells: [
        { v: r.numero, s: S.ctr },
        { v: r.cliente || "Sin cliente", s: S.txt },
        { v: serial(a.fecha) ?? "", s: S.fecha },
        { v: a.banco || "—", s: S.ctr },
        { v: a.monto, s: S.money },
      ],
    })),
  ];
  // Nota: la columna D del total muestra el conteo con formato "N recibos"; aquí cuenta abonos
  return {
    name: "Abonos",
    cols: [12, 36, 13, 18, 16],
    rows,
    freezeRows: 4,
    autoFilter: `A4:E${ult}`,
    repeatRow: 4,
    grid: false,
    pie: "CAPTUSTEC · Abonos",
  };
}

// ───────────────────────── Hoja: Adicionales y descuentos ─────────────────────────
function hojaExtras(extras, generado) {
  const ult = ultima(extras.length);
  const importe = ({ l }) => (l.grupo === GRUPO_DESCUENTOS ? -1 : 1) * Math.abs(l.subtotal);
  const rows = [
    ...cabecera("Adicionales y descuentos", `Generado el ${generado} · Filtra por tipo, cliente o concepto. El importe de los descuentos va en negativo`),
    {
      h: 22,
      cells: [
        { v: "TOTAL NETO (según filtros)", s: S.totTxt },
        ...celdasVacias(S.totTxt, 5),
        { v: extras.reduce((a, x) => a + importe(x), 0), s: S.totMoney, f: `SUBTOTAL(109,${rango("G", ult)})` },
      ],
    },
    encabezado("N° recibo", "Cliente", "Tipo", "Concepto", "Cant.", "Costo unit.", "Importe (+/−)"),
    ...extras.map((x, i) => {
      const n = PRIMERA + i;
      const { r, l } = x;
      return {
        cells: [
          { v: r.numero, s: S.ctr },
          { v: r.cliente || "Sin cliente", s: S.txt },
          { v: l.grupo === GRUPO_DESCUENTOS ? "Descuento" : "Adicional", s: S.ctr },
          { v: l.nombre, s: S.txt },
          { v: l.qty, s: S.num },
          { v: l.precio, s: S.money },
          { v: importe(x), s: S.money, f: `IF(C${n}="Descuento",-1,1)*ABS(E${n}*F${n})` },
        ],
      };
    }),
  ];
  return {
    name: "Adicionales y descuentos",
    cols: [12, 36, 13, 38, 9, 14, 16],
    rows,
    freezeRows: 4,
    autoFilter: `A4:G${ult}`,
    repeatRow: 4,
    grid: false,
    landscape: true,
    pie: "CAPTUSTEC · Adicionales y descuentos",
  };
}

// ───────────────────────── Hoja: Resumen ─────────────────────────
function hojaResumen(filas, abonos, generado) {
  const ultR = ultima(filas.length);
  const ultA = ultima(abonos.length);
  const R = (col) => `Recibos!$${col}$${PRIMERA}:$${col}$${ultR}`;
  const A = (col) => `Abonos!$${col}$${PRIMERA}:$${col}$${ultA}`;

  const rows = [];
  const add = (cells = [], h) => (rows.push({ cells, h }), rows.length); // devuelve el nº de fila
  const seccion = (t, n = 2) => add([{ v: t, s: S.seccion }, ...celdasVacias(S.seccion, n - 1)], 20);

  const totalFinal = filas.reduce((a, x) => a + x.c.totalFinal, 0);
  const abonado = filas.reduce((a, x) => a + x.c.abonado, 0);
  const saldo = filas.reduce((a, x) => a + Math.max(0, x.c.restante), 0);

  add([{ v: "Resumen de cobranza", s: S.titulo }], 28);
  add([{ v: `Generado el ${generado} · Los datos salen de las hojas Recibos y Abonos`, s: S.sub }]);
  add();

  seccion("Indicadores");
  const lbl = (v) => ({ v, s: S.kpiLbl });
  add([lbl("Recibos"), { v: filas.length, s: S.kpiCnt, f: `COUNTA(${R("A")})` }], 24);
  const rTot = add([lbl("Total a cobrar"), { v: totalFinal, s: S.kpiMoney, f: `SUM(${R("K")})` }], 24);
  const rAb = add([lbl("Total abonado"), { v: abonado, s: S.kpiMoney, f: `SUM(${R("L")})` }], 24);
  add([lbl("Saldo por cobrar"), { v: saldo, s: S.kpiMoney, f: `SUMIF(${R("M")},">0")` }], 24);
  add([lbl("% cobrado"), { v: totalFinal > 0 ? abonado / totalFinal : 0, s: S.kpiPct, f: `IF(B${rTot}>0,B${rAb}/B${rTot},0)` }], 24);
  add();

  // ── Por estado ──
  seccion("Por estado", 5);
  add([encabezado("Estado", "Recibos", "Total a cobrar", "Abonado", "Restante").cells].flat(), 24);
  const ini = rows.length + 1;
  ["pendiente", "parcial", "pagado"].forEach((k) => {
    const n = rows.length + 1;
    const g = filas.filter((x) => x.c.estado === k);
    add([
      { v: ESTADO_RECIBO[k].label, s: ESTADO_ESTILO[k] },
      { v: g.length, s: S.num, f: `COUNTIF(${R("G")},$A${n})` },
      { v: g.reduce((a, x) => a + x.c.totalFinal, 0), s: S.money, f: `SUMIF(${R("G")},$A${n},${R("K")})` },
      { v: g.reduce((a, x) => a + x.c.abonado, 0), s: S.money, f: `SUMIF(${R("G")},$A${n},${R("L")})` },
      { v: g.reduce((a, x) => a + x.c.restante, 0), s: S.money, f: `SUMIF(${R("G")},$A${n},${R("M")})` },
    ]);
  });
  const fin = rows.length;
  add([
    { v: "Total", s: S.totTxt },
    { v: filas.length, s: S.totCnt, f: `SUM(B${ini}:B${fin})` },
    { v: totalFinal, s: S.totMoney, f: `SUM(C${ini}:C${fin})` },
    { v: abonado, s: S.totMoney, f: `SUM(D${ini}:D${fin})` },
    { v: filas.reduce((a, x) => a + x.c.restante, 0), s: S.totMoney, f: `SUM(E${ini}:E${fin})` },
  ], 22);

  // ── Por banco ──
  const bancos = [...new Set(abonos.map((x) => x.a.banco || "—"))].sort((a, b) => a.localeCompare(b, "es"));
  if (bancos.length) {
    add();
    seccion("Abonos por banco", 3);
    add(encabezado("Banco", "Abonos", "Monto").cells, 24);
    const bi = rows.length + 1;
    bancos.forEach((b) => {
      const n = rows.length + 1;
      const g = abonos.filter((x) => (x.a.banco || "—") === b);
      add([
        { v: b, s: S.txt },
        { v: g.length, s: S.num, f: `COUNTIF(${A("D")},$A${n})` },
        { v: g.reduce((a, x) => a + x.a.monto, 0), s: S.money, f: `SUMIF(${A("D")},$A${n},${A("E")})` },
      ]);
    });
    const bf = rows.length;
    add([
      { v: "Total", s: S.totTxt },
      { v: abonos.length, s: S.totCnt, f: `SUM(B${bi}:B${bf})` },
      { v: abonos.reduce((a, x) => a + x.a.monto, 0), s: S.totMoney, f: `SUM(C${bi}:C${bf})` },
    ], 22);
  }

  return { name: "Resumen", cols: [30, 16, 18, 18, 18], rows, grid: false, pie: "CAPTUSTEC · Resumen de cobranza" };
}

// ───────────────────────── Armado y descarga ─────────────────────────
export function construirReporteRecibos(recibos) {
  const generado = new Date().toLocaleDateString("es-PE");

  const filas = recibos
    .map((r) => ({ r, c: calcRecibo(r) }))
    .sort((a, b) => (serial(b.r.fecha) || 0) - (serial(a.r.fecha) || 0));

  const abonos = filas
    .flatMap(({ r }) => (r.abonos || []).map((a) => ({ r, a })))
    .sort((x, y) => (serial(y.a.fecha) || 0) - (serial(x.a.fecha) || 0));

  const extras = filas.flatMap(({ r }) =>
    (r.lineas || []).filter((l) => EXTRAS.includes(l.grupo)).map((l) => ({ r, l }))
  );

  return crearXlsx({
    titulo: "Reporte de recibos",
    estilosXml: ESTILOS,
    hojas: [
      hojaResumen(filas, abonos, generado),
      hojaRecibos(filas, generado),
      hojaAbonos(abonos, generado),
      hojaExtras(extras, generado),
    ],
  });
}

export function exportarReporteRecibos(recibos) {
  const bytes = construirReporteRecibos(recibos);
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Reporte-recibos-${hoyLocal()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}