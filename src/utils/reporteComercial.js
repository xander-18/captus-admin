// Exporta a Excel (.xlsx) la tabla de cotizaciones ganadas del periodo elegido:
// N° de cotización, cliente, venta y ganancia, con su total. Colores CAPTUSTEC. Moneda PEN.
import { crearXlsx } from "../common/xlsxMini";

const FUENTES = [
  '<font><sz val="11"/><name val="Calibri"/></font>', // 0 normal
  '<font><b/><sz val="11"/><name val="Calibri"/></font>', // 1 negrita
  '<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>', // 2 título
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>', // 3 cabecera
  '<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/></font>', // 4 nota
  '<font><b/><sz val="12"/><color rgb="FF0F172A"/><name val="Calibri"/></font>', // 5 periodo
];
const RELLENOS = [
  '<fill><patternFill patternType="none"/></fill>',
  '<fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FF69AD23"/><bgColor indexed="64"/></patternFill></fill>', // 2 verde
  '<fill><patternFill patternType="solid"><fgColor rgb="FF008BC4"/><bgColor indexed="64"/></patternFill></fill>', // 3 azul
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>', // 4 gris claro
];
const lado = (n, c) => `<${n} style="thin"><color rgb="${c}"/></${n}>`;
const BORDES = [
  "<border><left/><right/><top/><bottom/><diagonal/></border>",
  `<border><left/><right/><top/>${lado("bottom", "FFE2E8F0")}<diagonal/></border>`, // 1 línea fina
  `<border><left/><right/>${lado("top", "FF0F172A")}${lado("bottom", "FF0F172A")}<diagonal/></border>`, // 2 total
];
const MONEDA = '"S/ "#,##0.00;[Red]\\-"S/ "#,##0.00';

// [formato, fuente, relleno, borde, alineación]
export const E = {};
const XFS = [];
const xf = (nombre, fmt, fuente, relleno, borde, al = "") => { E[nombre] = XFS.length; XFS.push([fmt, fuente, relleno, borde, al]); };
xf("base", 0, 0, 0, 0);
xf("titulo", 0, 2, 2, 0, 'horizontal="left" vertical="center" indent="1"');
xf("periodo", 0, 5, 0, 0, 'horizontal="left" vertical="center"');
xf("nota", 0, 4, 0, 0, 'horizontal="left" vertical="top" wrapText="1"');
xf("cab", 0, 3, 3, 0, 'horizontal="center" vertical="center" wrapText="1"');
xf("txt", 0, 0, 0, 1, 'horizontal="left" vertical="center" indent="1"');
xf("money", 164, 0, 0, 1, 'horizontal="right" vertical="center"');
xf("totTxt", 0, 1, 4, 2, 'horizontal="left" vertical="center" indent="1"');
xf("totMoney", 164, 1, 4, 2, 'horizontal="right" vertical="center"');

const ESTILOS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="1"><numFmt numFmtId="164" formatCode="${MONEDA.replace(/"/g, "&quot;")}"/></numFmts>` +
  `<fonts count="${FUENTES.length}">${FUENTES.join("")}</fonts>` +
  `<fills count="${RELLENOS.length}">${RELLENOS.join("")}</fills>` +
  `<borders count="${BORDES.length}">${BORDES.join("")}</borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="${XFS.length}">${XFS.map(([n, f, r, b, al]) =>
    `<xf numFmtId="${n}" fontId="${f}" fillId="${r}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ' applyAlignment="1">' + `<alignment ${al}/></xf>` : "/>"}`
  ).join("")}</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

const diaCorto = (d) => { const [y, m, dd] = d.split("-"); return `${dd}/${m}/${y}`; };

export const nombreArchivoReporte = (desde, hasta) =>
  !desde && !hasta ? "Cotizaciones-ganadas_historial-completo.xlsx" : `Cotizaciones-ganadas_${desde || "inicio"}_a_${hasta || "hoy"}.xlsx`;

// ganadas: filas de analizar() { numero, cliente, venta, utilidad, aprox }
export function construirReporte({ desde = "", hasta = "", ganadas }) {
  const periodo =
    !desde && !hasta ? "Periodo: historial completo" : `Periodo: del ${desde ? diaCorto(desde) : "inicio"} al ${hasta ? diaCorto(hasta) : "día de hoy"}`;
  const aprox = ganadas.filter((g) => g.aprox).length;

  const rows = [
    { h: 32, cells: [{ v: "CAPTUSTEC · Cotizaciones ganadas", s: E.titulo }, { s: E.titulo }, { s: E.titulo }, { s: E.titulo }] },
    { h: 22, cells: [{ v: periodo, s: E.periodo }] },
    {},
    { h: 24, cells: ["N° Cotización", "Cliente", "Venta", "Ganancia"].map((v) => ({ v, s: E.cab })) },
  ];
  const merges = ["A1:D1", "A2:D2"];
  const cab = rows.length;
  let autoFilter;

  if (ganadas.length === 0) {
    rows.push({ h: 24, cells: [{ v: "No hay cotizaciones ganadas en este periodo.", s: E.nota }] });
    merges.push(`A${rows.length}:D${rows.length}`);
  } else {
    for (const g of ganadas) {
      rows.push({
        cells: [
          { v: g.numero || "", s: E.txt },
          { v: g.cliente || "Sin cliente", s: E.txt },
          { v: g.venta, s: E.money },
          { v: g.utilidad, s: E.money },
        ],
      });
    }
    const a = cab + 1, b = rows.length;
    rows.push({
      h: 22,
      cells: [
        { v: `Total · ${ganadas.length} cotización(es)`, s: E.totTxt },
        { s: E.totTxt },
        { v: ganadas.reduce((x, g) => x + g.venta, 0), s: E.totMoney, f: `SUM(C${a}:C${b})` },
        { v: ganadas.reduce((x, g) => x + g.utilidad, 0), s: E.totMoney, f: `SUM(D${a}:D${b})` },
      ],
    });
    merges.push(`A${rows.length}:B${rows.length}`);
    autoFilter = `A${cab}:D${b}`;
    if (aprox > 0) {
      rows.push({});
      rows.push({ h: 30, cells: [{ v: `Nota: ${aprox} cotización(es) ganada(s) es(son) anterior(es) al registro de la fecha de cierre; se ubicaron en el periodo por su fecha de creación.`, s: E.nota }] });
      merges.push(`A${rows.length}:D${rows.length}`);
    }
  }

  const hoja = {
    name: "Cotizaciones", cols: [18, 46, 20, 20], rows, merges,
    freezeRows: cab, autoFilter, repeatRow: cab, grid: false, landscape: false, pie: "CAPTUSTEC · Cotizaciones ganadas",
  };
  return crearXlsx({ hojas: [hoja], estilosXml: ESTILOS_XML, titulo: "Cotizaciones ganadas CAPTUSTEC" });
}