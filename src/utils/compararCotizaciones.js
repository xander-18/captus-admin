import { clave } from "./textos";

const RESUMEN = [
  ["ventaEq", "Equipos (venta)"],
  ["ventaAc", "Accesorios / materiales (venta)"],
  ["labor", "Instalación"],
  ["transporte", "Transporte"],
  ["certificado", "Certificado"],
  ["servicios", "Servicios adicionales"],
  ["descuentos", "Descuentos"],
  ["igv", "IGV"],
  ["ventaTotal", "Venta total"],
  ["costoTotal", "Costo total"],
  ["margenPct", "Margen %"],
];

const CAMPOS = [
  ["cliente", "Cliente"], ["proyecto", "Proyecto"], ["atencion", "Atención"],
  ["direccion", "Dirección"], ["ruc", "DNI / RUC"], ["nota", "Nota"], ["status", "Estado"],
];

const nombreDe = (it, catalog) =>
  it.name ||
  [...(catalog.equipos || []), ...(catalog.accesorios || [])].find((p) => p.id === it.pid)?.name ||
  "(sin nombre)";

// Clave por producto; si el mismo producto está 2 veces, se distingue por aparición
const conClave = (lista, catalog) => {
  const visto = {};
  return (lista || []).map((it) => {
    const base = it.pid || `n:${clave(it.name || "")}`;
    visto[base] = (visto[base] || 0) + 1;
    return { k: `${base}#${visto[base]}`, it, nombre: nombreDe(it, catalog) };
  });
};

function compararItems(antes, despues, catalog) {
  const A = new Map(conClave(antes, catalog).map((x) => [x.k, x]));
  const B = new Map(conClave(despues, catalog).map((x) => [x.k, x]));
  const filas = [];

  for (const [k, b] of B) {
    const a = A.get(k);
    if (!a) { filas.push({ tipo: "nuevo", nombre: b.nombre, it: b.it }); continue; }
    const cambios = ["qty", "costo", "precio"]
      .filter((f) => Math.abs((a.it[f] || 0) - (b.it[f] || 0)) > 0.004)
      .map((f) => ({ campo: f, antes: a.it[f] || 0, despues: b.it[f] || 0 }));
    if (cambios.length) filas.push({ tipo: "cambio", nombre: b.nombre, cambios });
  }
  for (const [k, a] of A) if (!B.has(k)) filas.push({ tipo: "quitado", nombre: a.nombre, it: a.it });
  return filas;
}

export function compararCotizaciones(a, b, catalog, calcular) {
  const ra = calcular(a), rb = calcular(b);
  return {
    resumen: RESUMEN.map(([k, label]) => ({
      label, pct: k === "margenPct", antes: ra[k] || 0, despues: rb[k] || 0,
    })),
    campos: CAMPOS
      .filter(([k]) => (a[k] || "") !== (b[k] || ""))
      .map(([k, label]) => ({ label, antes: a[k] || "—", despues: b[k] || "—" })),
    equipos: compararItems(a.items?.equipos, b.items?.equipos, catalog),
    accesorios: compararItems(a.items?.accesorios, b.items?.accesorios, catalog),
  };
}