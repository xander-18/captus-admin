// Generador mínimo de archivos .xlsx (sin dependencias). Devuelve un Uint8Array.
// Una hoja: { name, cols: [anchos], rows: [{ h?, cells: [celda...] }], merges?, freezeRows?, autoFilter?,
//             repeatRow?, grid?, landscape? }
// Una celda: null | valor | { v, s, f }   (s = índice de estilo, f = fórmula; v es el valor mostrado/guardado)

const enc = new TextEncoder();

const limpia = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const esc = (s) => limpia(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const colLetra = (i) => {
  let n = i + 1, s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

// ---------- ZIP (sin compresión) ----------
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(archivos) {
  const DOS_FECHA = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const partes = [];
  const central = [];
  let offset = 0;

  for (const { nombre, datos } of archivos) {
    const nom = enc.encode(nombre);
    const crc = crc32(datos);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint16(8, 0, true); // sin compresión
    local.setUint16(10, 0, true);
    local.setUint16(12, DOS_FECHA, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nom.length, true);
    local.setUint16(28, 0, true);
    partes.push(new Uint8Array(local.buffer), nom, datos);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, 0, true);
    c.setUint16(14, DOS_FECHA, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, datos.length, true);
    c.setUint32(24, datos.length, true);
    c.setUint16(28, nom.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nom);

    offset += 30 + nom.length + datos.length;
  }

  const tamCentral = central.reduce((a, p) => a + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tamCentral, true);
  fin.setUint32(16, offset, true);

  const todo = [...partes, ...central, new Uint8Array(fin.buffer)];
  const out = new Uint8Array(todo.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of todo) { out.set(p, pos); pos += p.length; }
  return out;
}

// ---------- Hojas ----------
function celdaXml(ref, c) {
  const { v, s = 0, f } = c !== null && typeof c === "object" ? c : { v: c };
  const est = s ? ` s="${s}"` : "";
  const fx = f ? `<f>${esc(f)}</f>` : "";
  if (v === null || v === undefined || v === "") return f ? `<c r="${ref}"${est}>${fx}</c>` : `<c r="${ref}"${est}/>`;
  if (typeof v === "number" && isFinite(v)) return `<c r="${ref}"${est}>${fx}<v>${v}</v></c>`;
  if (f) return `<c r="${ref}"${est} t="str">${fx}<v>${esc(v)}</v></c>`;
  return `<c r="${ref}"${est} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

function hojaXml(h) {
  const filas = h.rows
    .map((fila, i) => {
      const r = i + 1;
      const celdas = (fila.cells || []).map((c, j) => celdaXml(colLetra(j) + r, c)).join("");
      const ht = fila.h ? ` ht="${fila.h}" customHeight="1"` : "";
      return `<row r="${r}"${ht}>${celdas}</row>`;
    })
    .join("");

  const cols = h.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const congelar = h.freezeRows
    ? `<pane ySplit="${h.freezeRows}" topLeftCell="A${h.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>`
    : "";
  const merges = h.merges?.length
    ? `<mergeCells count="${h.merges.length}">${h.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
    : "";
  const filtro = h.autoFilter ? `<autoFilter ref="${h.autoFilter}"/>` : "";

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView workbookViewId="0"${h.grid === false ? ' showGridLines="0"' : ""}>${congelar}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${cols}</cols><sheetData>${filas}</sheetData>${filtro}${merges}` +
    `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.7" header="0.3" footer="0.3"/>` +
    `<pageSetup paperSize="9" orientation="${h.landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>` +
    `<headerFooter><oddFooter>&amp;L${esc(h.pie || "")}&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter>` +
    `</worksheet>`
  );
}

// opciones: { hojas, estilosXml, titulo }
export function crearXlsx({ hojas, estilosXml, titulo = "Reporte" }) {
  const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const xml = (s) => enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`);

  const nombres = hojas.map((h) => h.name);
  const titulos = hojas
    .map((h, i) => (h.repeatRow ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(h.name)}'!$${h.repeatRow}:$${h.repeatRow}</definedName>` : ""))
    .join("");

  const archivos = [
    {
      nombre: "[Content_Types].xml",
      datos: xml(
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
          hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
          `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
          `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
          `</Types>`
      ),
    },
    {
      nombre: "_rels/.rels",
      datos: xml(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
          `</Relationships>`
      ),
    },
    {
      nombre: "docProps/core.xml",
      datos: xml(
        `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">` +
          `<dc:title>${esc(titulo)}</dc:title><dc:creator>CAPTUSTEC</dc:creator></cp:coreProperties>`
      ),
    },
    {
      nombre: "xl/workbook.xml",
      datos: xml(
        `<workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
          `<bookViews><workbookView/></bookViews><sheets>` +
          nombres.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
          `</sheets>${titulos ? `<definedNames>${titulos}</definedNames>` : ""}<calcPr fullCalcOnLoad="1"/></workbook>`
      ),
    },
    {
      nombre: "xl/_rels/workbook.xml.rels",
      datos: xml(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
          `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          `</Relationships>`
      ),
    },
    { nombre: "xl/styles.xml", datos: enc.encode(estilosXml) },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, datos: enc.encode(hojaXml(h)) })),
  ];

  return zip(archivos);
}