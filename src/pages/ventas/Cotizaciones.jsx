import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  Plus,
  Trash2,
  Zap,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  GripVertical,
  Pencil,
  Save,
  Images,
  History,
} from "lucide-react";
import KitPicker from "../../components/KitPicker";
import ProductoSelect, { BuscadorProductos } from "../../components/ProductoSelect";
import { PreviewModal, ExportModal } from "../../components/ModalesCotizacion";
import { exportarPDF, exportarPDFConCarpeta, plantillaDe } from "../../utils/exportarPDF";
import { getCarpetaExport } from "../../utils/carpetaExport";
import {
  duplicarCotizacion,
  tokens,
  coincide,
  productosQueCoinciden,
} from "../../utils/cotizaciones";
import { normalizarTexto, limpiarEspacios, normalizarCotizacion, clave } from "../../utils/textos";
import { consultarDocumento } from "../../components/consultarDocument";
import {
  getCotizaciones,
  putCotizacion,
  getCatalogo,
  putCatalogoKit,
  putCatalogoProducto,
} from "../../api";
import { Select, MenuItem, Box } from "@mui/material";

import { useNavigate } from "react-router-dom";
import { Receipt } from "lucide-react";
import { postRecibo, syncReciboDeCotizacion } from "../../api";
import { reciboDesdeCotizacion } from "../../utils/recibos";
import BotonPriv from "../../components/BotonPriv";
import useAtajosEditor from "../../utils/useAtajosEditor";
import GaleriaImagenes from "../../components/GaleriaImagenes";
import HistorialVersiones from "../../components/HistorialVersiones";
import { alertaSwal, confirmarSwal } from "../../common/common";

const RUTA_COBRAR = "/cobrar";

const CUSTOM_OPTION = "__custom__";
const STATUS_LABELS = { borrador: "Borrador", revision: "En revisión", aprobada: "Aprobada", enviada: "Enviada", ganada: "Ganada", anulada: "Anulada" };
const STATUS_NEXT = { borrador: "revision", revision: "aprobada", aprobada: "enviada", enviada: "ganada" };
const STATUS_BTN = { borrador: "Enviar a revisión", revision: "Aprobar cotización", aprobada: "Marcar enviada", enviada: "Marcar ganada" };
const STATUS_BADGE_CLASS = { borrador: "status-borrador", revision: "status-revision", aprobada: "status-aprobada", enviada: "status-enviada", ganada: "status-aprobada", anulada: "status-anulada" };
const PUEDE_AVANZAR = { borrador: ["vendedor", "supervisor", "gerente"], revision: ["supervisor", "gerente"], aprobada: ["vendedor", "supervisor", "gerente"], enviada: ["vendedor", "supervisor", "gerente"] };
const TITULO_AC = { simple: "Accesorios de instalación", alarma: "Adicionales", caci: "Materiales para la instalación", cerco: "Materiales para la instalación" };

const STATUS_COLORS = {
  borrador: { bg: "#f1f5f9", fg: "#475569", dot: "#94a3b8" },
  revision: { bg: "#fef3c7", fg: "#92400e", dot: "#f59e0b" },
  aprobada: { bg: "#dcfce7", fg: "#166534", dot: "#22c55e" },
  enviada: { bg: "#dbeafe", fg: "#1e40af", dot: "#3b82f6" },
  ganada: { bg: "#bbf7d0", fg: "#14532d", dot: "#16a34a" },
  anulada: { bg: "#fee2e2", fg: "#991b1b", dot: "#ef4444" },
};

const fmt = (n) => "S/ " + (n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const blankExtra = () => ({ required: false, value: 0, approval: null });
const blankCustomItem = () => ({ pid: null, name: "", qty: 1, costo: 0, precio: 0 });
// Servicios adicionales y descuentos: listas de { descripcion, monto } que el usuario agrega y describe.
// Solo cuentan las líneas con monto > 0 (las cotizaciones antiguas no traen estas listas).
const blankLinea = () => ({ descripcion: "", monto: 0 });
const sumaLineas = (arr) => (arr || []).reduce((a, l) => a + (l.monto > 0 ? l.monto : 0), 0);
// Garantía en Términos y condiciones: el usuario decide si va y con qué texto exacto.
const garantiaDefault = () => ({ activa: true, texto: "Garantía por servicio y equipos: 01 año" });
// Lo que carga un kit queda marcado (deKit): el PDF lo agrupa como KIT.
// Todo equipo que se agregue después va como adicional. No hay nada que elegir.
const marcarKit = (patch) =>
  patch.items?.equipos
    ? { ...patch, items: { ...patch.items, equipos: patch.items.equipos.map((it) => ({ ...it, deKit: true })) } }
    : patch;

    
// Escritorio = 768px o más. Por debajo, las columnas de costo arrancan ocultas.
const esEscritorio = () =>
  typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;

// ---------------------------------------------------------------------------
// MARGEN (misma lógica que el Excel)
// Excel:  CU.NETO venta = CU.TOTAL compra / (1 - %)   →   luego + IGV (x 1.18)
// El % es un DATO guardado en el ítem (item.margen) y el precio sale de él.
// Solo se recalcula el % cuando el precio de venta se escribe a mano.
// ---------------------------------------------------------------------------
const IGV_F = 1.18;
const redondear = (n) => Math.round(n * 100) / 100;
// % (estilo Excel) → precio de venta con IGV
// const precioDesdeMargen = (costo, m) => redondear((costo / (1 - m / 100)) * IGV_F);
// Tu fórmula de Excel: =E63*35%+E63  →  costo * (1 + %)
// const precioDesdeMargen = (costo, m) => redondear(costo * (1 + m / 100) * IGV_F);
const precioDesdeMargen = (costo, m) => costo * (1 + m / 100) * IGV_F;
// precio de venta con IGV → % (estilo Excel) que lo produce
// const margenDesdePrecio = (costo, precio) =>
//   costo > 0 && precio > 0 ? (1 - (costo * IGV_F) / precio) * 100 : 0;
// // % vigente del ítem: el guardado, o el que sale del precio de catálogo si aún no se tocó
const margenDesdePrecio = (costo, precio) =>
  costo > 0 && precio > 0 ? (precio / (costo * IGV_F) - 1) * 100 : 0;


const margenDe = (item) => item.margen ?? margenDesdePrecio(item.costo, item.precio);

// const sinMargenViejo = (q) => ({
//   ...q,
//   items: Object.fromEntries(
//     Object.entries(q.items || {}).map(([k, l]) => [k, l.map(({ margen, ...it }) => it)])
//   ),
// });
// ---------------------------------------------------------------------------
// RESUMEN FINANCIERO: ÚNICA fuente de verdad de los totales.
// La usan el editor, la lista, la vista previa y el PDF, así nunca pueden diferir.
// Cada línea se redondea a céntimos, igual que lo que se imprime en el PDF.
//
// IGV opcional (checkbox "Agregar IGV (18%)", quote.aplicarIgv):
//   subtotal   = suma de todo (antes del IGV agregado)
//   igv        = 18% del subtotal, solo si el checkbox está marcado
//   ventaTotal = subtotal + igv  → es el total final que ve el cliente
// El margen se calcula sobre el subtotal: el IGV es un impuesto, no ganancia.
// ---------------------------------------------------------------------------
export function calcularResumen(q) {
  const suma = (arr) =>
    (arr || []).reduce(
      (a, it) => ({
        costo: a.costo + redondear((it.costo || 0) * (it.qty || 0)),
        venta: a.venta + redondear((it.precio || 0) * (it.qty || 0)),
      }),
      { costo: 0, venta: 0 }
    );
  const eq = suma(q.items?.equipos);
  const ac = suma(q.items?.accesorios);
  const aprobada = (e) => (e?.required && e?.approval === "approved" ? e.value || 0 : 0);

  // const labor = q.laborApproval === "approved" ? q.laborValue || 0 : 0;
  const transporte = aprobada(q.transporte);
  const certificado = aprobada(q.certificado);
  const servicios = sumaLineas(q.serviciosAdicionales);
  const descuentos = sumaLineas(q.descuentos);
  const labor = q.laborModo === "items" ? sumaLineas(q.laborItems) : (q.laborApproval === "approved" ? q.laborValue || 0 : 0);
  const costoTotal = redondear(eq.costo + ac.costo + labor + transporte + certificado);
  const subtotal = redondear(
    eq.venta + ac.venta + labor + transporte + certificado + servicios - descuentos + (q.ajusteGlobal || 0)
  );
  const igv = q.aplicarIgv ? redondear(subtotal * (IGV_F - 1)) : 0;
  const ventaTotal = redondear(subtotal + igv);
  const margen = redondear(subtotal - costoTotal);

  return {
    costoEq: eq.costo,
    ventaEq: eq.venta,
    costoAc: ac.costo,
    ventaAc: ac.venta,
    labor,
    transporte,
    certificado,
    servicios,
    descuentos,
    costoTotal,
    subtotal,
    igv,
    ventaTotal,
    margen,
    margenPct: subtotal > 0 ? (margen / subtotal) * 100 : 0,
    nItems: (q.items?.equipos?.length || 0) + (q.items?.accesorios?.length || 0),
  };
}
// El número (0476-2026) lo asigna el servidor la primera vez que se guarda.
function blankQuote() {
  return {
    id: `cot_${Date.now()}`,
    cliente: "",
    proyecto: "",
    atencion: "",
    direccion: "",
    ruc: "",
    numero: "",
    nombreArchivo: "",   // lo escribe el usuario al exportar
    status: "borrador",
    kitOrigen: null,
    mostrarIgv: false,   // solo en equipo simple: SUBTOTAL e IGV "si aplica"
    aplicarIgv: false,   // checkbox: suma 18% de IGV al total final
    laborValue: 0,
    laborApproval: null,
    transporte: blankExtra(),
    certificado: blankExtra(),
    laborModo: "total",     // "total" | "items"
    laborItems: [],
    laborPersonalizado: false,  // checkbox: usar título y descripción propios (solo modo "total")
    laborTitulo: "",
    laborDescripcion: "",
    serviciosAdicionales: [],
    descuentos: [],
    nota: "",              // texto libre; sale en el PDF antes de Términos y condiciones
    imagenesPdf: [],
    garantia: garantiaDefault(),
    ajusteGlobal: 0,      // heredado: ya no se edita; se respeta en cotizaciones antiguas
    fecha: new Date().toISOString(),
    items: { equipos: [], accesorios: [] },
  };
}

// Cotizaciones guardadas antes de tener el campo `garantia` no lo traen: se les asigna,
// la primera vez que se abren, el valor que tenían de forma implícita en el PDF (garantía
// fija solo en CACI y cerco eléctrico). De ahí en adelante queda guardado y es editable.
const aseguraGarantia = (q) => {
  if (q.garantia) return q;
  const p = plantillaDe(q);
  return { ...q, garantia: { activa: p === "caci" || p === "cerco", texto: "Garantía por servicio y equipos: 01 año" } };
};

const fechaCorta = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString("es-PE", { day: "2-digit", month: "short" });
};

// ---------------------------------------------------------------------------
// BORRADOR LOCAL: copia en el navegador de lo que aún no se guardó en el servidor.
// Si se cierra la pestaña, se cae el internet o falla el servidor, nada se pierde.
// ---------------------------------------------------------------------------
const BORRADORES_KEY = "cotizaciones_borradores_v1";
const leerBorradores = () => {
  try { return JSON.parse(localStorage.getItem(BORRADORES_KEY) || "{}") || {}; } catch { return {}; }
};
const escribirBorradores = (o) => {
  try {
    if (Object.keys(o).length) localStorage.setItem(BORRADORES_KEY, JSON.stringify(o));
    else localStorage.removeItem(BORRADORES_KEY);
  } catch { /* modo privado o sin espacio: no rompe nada */ }
};
const ponerBorrador = (q, base) =>
  escribirBorradores({ ...leerBorradores(), [q.id]: { quote: q, base, ts: Date.now() } });
const quitarBorrador = (id) => {
  const o = leerBorradores();
  delete o[id];
  escribirBorradores(o);
};
const fechaHora = (ts) =>
  new Date(ts).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

// Montos escritos pero sin «Confirmar»: no suman al total ni salen en el PDF.
const pendientesDeConfirmar = (q) => {
  const p = [];
  if ((q.laborModo || "total") === "total" && q.laborValue > 0 && q.laborApproval !== "approved") p.push("Instalación");
  if (q.transporte?.required && q.transporte.value > 0 && q.transporte.approval !== "approved") p.push("Transporte");
  if (q.certificado?.required && q.certificado.value > 0 && q.certificado.approval !== "approved") p.push("Certificado");
  return p;
};




const errGuardar = (e) =>
  alert(
    "No se pudo guardar: " + e.message +
    "\n\nNo se perdió nada: tu trabajo queda protegido en este navegador. Revisa tu conexión e intenta de nuevo."
  );

// ---------------------------------------------------------------------------
// CAMPO DE TEXTO. Por defecto solo limpia espacios al salir del campo.
// Con normalizar={true} además corrige mayúsculas/minúsculas.
// ---------------------------------------------------------------------------
function CampoTexto({ value, onChange, normalizar = false, ...props }) {
  return (
    <input
      type="text"
      {...props}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const limpio = normalizar ? normalizarTexto(e.target.value) : limpiarEspacios(e.target.value);
        if (limpio !== e.target.value) onChange(limpio);
      }}
    />
  );
}

// Campo numérico "amigable" para toda la fila de ítems: se edita como texto libre
// (sin flechitas, sin que el valor se autocorrija mientras se escribe).
// Selecciona todo al enfocar, y solo se sincroniza con el valor calculado al salir (blur).
function CampoNumero({ value, onChange, entero = false, ...props }) {
  const [texto, setTexto] = useState(() => String(value));
  const editando = useRef(false);

  useEffect(() => {
    if (!editando.current) setTexto(String(value));
  }, [value]);

  const patron = entero ? /^\d*$/ : /^-?\d*\.?\d*$/;

  return (
    <input
      type="text"
      inputMode={entero ? "numeric" : "decimal"}
      {...props}
      value={texto}
      onFocus={(e) => { editando.current = true; e.target.select(); }}
      onChange={(e) => {
        const v = e.target.value;
        if (patron.test(v)) { setTexto(v); onChange(v); }
      }}
      onBlur={() => { editando.current = false; setTexto(String(value)); }}
    />
  );
}

// ---------------------------------------------------------------------------
// COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------------
export default function CotizacionesApp() {
  const [view, setView] = useState("list");
  const [role, setRole] = useState("supervisor");
  const [quotes, setQuotes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [errorLista, setErrorLista] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [quote, setQuote] = useState(blankQuote());
  // Cómo estaba la cotización al abrirla o al guardarla: sirve para saber si hay cambios sin guardar.
  const [base, setBase] = useState(() => JSON.stringify(quote));
  // Borradores guardados en este navegador (cambios que no llegaron al servidor).
  const [borradores, setBorradores] = useState(leerBorradores);
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  const enCurso = useRef(false);            // bloqueo síncrono contra doble clic en Guardar
  const registrados = useRef(new Set());    // productos nuevos ya enviados al catálogo (evita duplicados)
  // Catálogo (productos) y kits: ya NO vienen de un archivo estático ni de localStorage.
  // Se cargan desde la misma base de datos que alimenta la pantalla de administración
  // del catálogo (src/pages/Catalogo.jsx → /api/catalogo), así nadie tiene que copiar
  // productos o kits nuevos a mano aquí.
  const [catalog, setCatalog] = useState({ equipos: [], accesorios: [] });
  const [kits, setKits] = useState([]);
  const [kitOpen, setKitOpen] = useState(false);
  const [galeriaOpen, setGaleriaOpen] = useState(false);
  // const [historialOpen, setHistorialOpen] = useState(false);
  const [historialId, setHistorialId] = useState(null); // id de la cotización cuyo historial se está viendo
  const [buscando, setBuscando] = useState(false);
  const [errorDoc, setErrorDoc] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [preview, setPreview] = useState(null);     // cotización que se está viendo
  const [exportando, setExportando] = useState(null); // cotización que se va a exportar
  const [exportandoPDF, setExportandoPDF] = useState(null); // texto del loader mientras se genera el PDF, o null
  const [aviso, setAviso] = useState("");           // mensaje breve de confirmación (toast)

  const [filtroEstado, setFiltroEstado] = useState("todas"); // "todas" | borrador | revision | ... | ganada

  const navigate = useNavigate();

  const generarRecibo = async (q) => {
    if (q.status !== "ganada") return;
    try {
      const recibo = await postRecibo(
        reciboDesdeCotizacion(q, calcularResumen(q), catalog, TITULO_AC[plantillaDe(q)])
      );
      navigate(RUTA_COBRAR, { state: { abrirId: recibo.id } });
    } catch (e) {
      alert("No se pudo generar el recibo: " + e.message);
    }
  };


//   const restaurarVersion = (datos) => {
//   const { version, ...resto } = datos;
//   setQuote((cur) =>
//     aseguraGarantia({ ...resto, id: cur.id, numero: cur.numero, status: cur.status, fechas: cur.fechas })
//   );
//   setHistorialOpen(false);
//   setAviso("Versión cargada en el editor. Pulsa Guardar para guardarla como versión nueva.");
// };
const restaurarVersion = (datos) => {
  const actual = quotes.find((x) => x.id === datos.id);
  if (!actual) return;
  const guardada = aseguraGarantia(actual);
  const { version, ...resto } = datos;

  // Se abre la versión vieja en el editor, pero la "base" es lo guardado hoy:
  // así aparece "● Sin guardar" y nada se pisa hasta que pulsen Guardar.
  const q = aseguraGarantia({
    ...resto,
    id: guardada.id,
    numero: guardada.numero,
    status: guardada.status,
    fechas: guardada.fechas,
  });
  reiniciar(q);
  setQuote(q);
  setBase(JSON.stringify(guardada));
  setView("editor");
  setPreview(null);
  setHistorialId(null);
  setAviso("Versión cargada. Revisa los cambios y pulsa Guardar para confirmarlos.");
};


const pdfDeVersion = async (datos) => {
  setExportandoPDF("Preparando PDF…");
  try {
    await exportarPDF(datos, calcularResumen(datos), catalog);
  } catch (e) {
    alert("No se pudo generar el PDF: " + e.message);
  } finally {
    setExportandoPDF(null);
  }
};

  // Cargar la lista desde el servidor
  const cargar = () => {
    setCargando(true);
    setErrorLista("");
    getCotizaciones()
      .then(setQuotes)
      .catch((e) => setErrorLista(e.message))
      .finally(() => setCargando(false));
  };
  useEffect(cargar, []);

  // Cargar el catálogo (productos + kits) desde el servidor. Es la MISMA fuente que
  // usa la pantalla de administración: cualquier producto o kit que se agregue ahí
  // (o automáticamente desde una cotización, ver más abajo) aparece aquí al instante.
  const cargarCatalogo = () => {
    getCatalogo()
      .then((d) => {
        const productos = d.productos ?? [];
        setCatalog({
          equipos: productos.filter((p) => p.tipo === "equipo"),
          accesorios: productos.filter((p) => p.tipo === "accesorio"),
        });
        setKits(d.kits ?? []);
      })
      .catch((e) => console.error("No se pudo cargar el catálogo:", e));
  };


  useEffect(cargarCatalogo, []);

  // Productos escritos a mano (sin pid): se registran en el catálogo del servidor y el
  // ítem queda vinculado a ese producto. Si ya existe uno con el mismo nombre, solo se vincula.
  // Si falla el registro de un producto, NO se bloquea el guardado de la cotización.
  const registrarProductosNuevos = async (q) => {
    let huboNuevos = false;
    const vistos = new Set(); // evita crear dos veces el mismo nombre en una misma cotización

    for (const cat of ["equipos", "accesorios"]) {
      const tipo = cat === "equipos" ? "equipo" : "accesorio";

      for (const it of q.items?.[cat] || []) {
        const nombre = normalizarTexto(it.name || "");
        // Sin pid, con nombre y con precio: si no, todavía está a medias
        if (it.pid || !nombre || !(it.precio > 0)) continue;

        const k = `${cat}:${clave(nombre)}`;
        // `registrados` evita crearlo dos veces si se guarda otra vez antes de que el catálogo recargue
        if (vistos.has(k) || registrados.current.has(k)) continue;
        vistos.add(k);

        // Si ya existe en el catálogo (sin importar mayúsculas ni tildes), no se hace nada
        if (catalog[cat].some((p) => clave(p.name) === clave(nombre))) continue;

        try {
          const id = `${cat[0]}-auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
          await putCatalogoProducto(tipo, id, {
            name: nombre,
            costo: it.costo || 0,
            precio: it.precio,
            marca: "Nuevos",
          });
          registrados.current.add(k);
          huboNuevos = true;
        } catch (e) {
          console.error("No se pudo registrar el producto en el catálogo:", e);
        }
      }
    }

    if (huboNuevos) cargarCatalogo();
  };




  // Guarda (o actualiza) un kit en el catálogo del servidor y recarga la lista.
  // Lo usa KitPicker cuando el usuario guarda una cotización actual como kit nuevo.
  const guardarKit = async (id, datos) => {
    await putCatalogoKit(id, datos);
    cargarCatalogo();
  };

  // El aviso de "guardado" desaparece solo
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  // Producto escrito a mano en una cotización (sin pid, osea "Agregar producto nuevo")
  // y que todavía no existe en el catálogo: se guarda como producto real en el servidor
  // (marca "Nuevos"), para que quede disponible para cualquier cotización futura sin que
  // nadie tenga que copiarlo a mano al catálogo. Si ya existe (y sigue marcado "Nuevos"),
  // solo se actualizan costo/precio si cambiaron.
  // useEffect(() => {
  //   const t = setTimeout(async () => {
  //     let cambio = false;
  //     for (const cat of ["equipos", "accesorios"]) {
  //       const tipo = cat === "equipos" ? "equipo" : "accesorio";
  //       for (const item of quote.items[cat]) {
  //         if (item.pid || !item.name?.trim()) continue;
  //         const nombre = normalizarTexto(item.name);
  //         // Compara sin mayúsculas ni tildes: "Cámara" y "camara" son el mismo producto
  //         const existente = catalog[cat].find((p) => clave(p.name) === clave(nombre));
  //         try {
  //           if (!existente) {
  //             const id = `${cat[0]}-auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  //             await putCatalogoProducto(tipo, id, {
  //               name: nombre,
  //               costo: item.costo,
  //               precio: item.precio,
  //               marca: "Nuevos",
  //             });
  //             cambio = true;
  //           } else if (
  //             existente.marca === "Nuevos" &&
  //             (existente.costo !== item.costo || existente.precio !== item.precio)
  //           ) {
  //             await putCatalogoProducto(tipo, existente.id, {
  //               ...existente,
  //               costo: item.costo,
  //               precio: item.precio,
  //             });
  //             cambio = true;
  //           }
  //         } catch (e) {
  //           console.error("No se pudo guardar el producto nuevo en el catálogo:", e);
  //         }
  //       }
  //     }
  //     if (cambio) cargarCatalogo();
  //   }, 800);
  //   return () => clearTimeout(t);
  // }, [quote, catalog]);

  const buscarDocumento = async () => {
    setErrorDoc("");
    setBuscando(true);
    try {
      const datos = await consultarDocumento(quote.ruc);
      // Los datos de SUNAT/RENIEC vienen en MAYÚSCULAS: se normalizan al traerlos
      setQuote((q) => normalizarCotizacion({ ...q, ...datos }));
    } catch (e) {
      setErrorDoc(e.message);
    } finally {
      setBuscando(false);
    }
  };

  // Abre una cotización en el editor y recuerda cómo estaba (para detectar cambios sin guardar).
  const abrirEnEditor = (q) => {
    reiniciar(q);
    setQuote(q);
    setBase(JSON.stringify(q));
    setView("editor");

  };
  // Cambia campos de la cotización abierta sin pisar lo demás.
  const aplicarCampos = (patch) => setQuote((cur) => ({ ...cur, ...patch }));

  const newQuote = () => {
    abrirEnEditor(blankQuote());
    setKitOpen(true);
  };

  // Recupera los cambios que quedaron guardados en este navegador.
  const recuperar = (id) => {
    const d = leerBorradores()[id];
    if (!d) return;
    const q = aseguraGarantia(d.quote);
    reiniciar(q);
    setQuote(q);
    setBase(d.base);
    setView("editor");
    setPreview(null);
  };

  const descartar = (id) => {
    if (!window.confirm("¿Descartar estos cambios sin guardar? No se podrán recuperar.")) return;
    quitarBorrador(id);
    setBorradores(leerBorradores());
  };

  const openQuote = (id) => {
    // Si hay cambios sin guardar de esta cotización, se abren esos (nunca la versión vieja)
    if (leerBorradores()[id]) return recuperar(id);
    const q = quotes.find((x) => x.id === id);
    if (q) { abrirEnEditor(aseguraGarantia(q)); setPreview(null); }
  };

  // Guarda en el servidor y devuelve la cotización con su número asignado.
  // Antes de guardar se normalizan todos los textos (red de seguridad).
  // const guardar = async (q = quote) => {
  //   setGuardando(true);
  //   try {
  //     const saved = await putCotizacion(normalizarCotizacion(q));
  //     setQuotes((prev) =>
  //       prev.some((x) => x.id === saved.id) ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev]
  //     );
  //     return saved;
  //   } finally {
  //     setGuardando(false);
  //   }
  // };

  const guardar = async (q = quote) => {
    setGuardando(true);
    try {
      await registrarProductosNuevos(q);
      const saved = await putCotizacion(normalizarCotizacion(q));
      if (!saved?.id) throw new Error("El servidor no confirmó el guardado");
      setQuotes((prev) =>
        prev.some((x) => x.id === saved.id) ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev]
      );

      if (saved.status === "ganada") {
        try {
          await syncReciboDeCotizacion(
            saved.id,
            reciboDesdeCotizacion(saved, calcularResumen(saved), catalog, TITULO_AC[plantillaDe(saved)])
          );
        } catch (e) {
          console.error("No se pudo actualizar el recibo:", e); // no bloquea el guardado
        }
      }

      // Si es la cotización abierta en el editor: se conserva lo que el usuario escribió
      // mientras se guardaba; el editor solo recibe el número que asignó el servidor.
      if (quoteRef.current.id === saved.id) {
        const numero = saved.numero ?? q.numero;
        const instantanea = JSON.stringify({ ...q, numero });
        setQuote((cur) => (cur.id === saved.id ? { ...cur, numero } : cur));
        setBase(instantanea);
        // Si no escribió nada nuevo durante el guardado, el borrador local ya no hace falta
        if (JSON.stringify({ ...quoteRef.current, numero }) === instantanea) quitarBorrador(saved.id);
      }
      return saved;
    } finally {
      setGuardando(false);
    }
  };

  // Descarga directa desde la lista: un clic, sin preguntas
  const descargarPDF = async (q) => {
    if (!(await validarImagenes(q))) return;
    setExportandoPDF("Preparando PDF…");
    try {
      await exportarPDF(q, calcularResumen(q), catalog);
      setAviso("PDF descargado");
    } catch (e) {
      alert("No se pudo generar el PDF: " + e.message);
    } finally {
      setExportandoPDF(null);
    }
  };


  // Una cotización nueva y vacía no se guarda (no gasta número)
  const estaVaciaYNueva = () =>
    !quotes.some((x) => x.id === quote.id) && summary.nItems === 0 && !quote.cliente && !quote.proyecto;

  //   const guardarYVolver = async () => {
  //      if (enCurso.current || guardando || exportandoPDF) return;
  //   if (estaVaciaYNueva()) {
  //     setAviso("Agrega un cliente, un proyecto o algún equipo antes de guardar");
  //     return;
  //   }
  //     enCurso.current = true; // bloquea el doble clic
  //   if (!(await validarImagenes(quote))) { enCurso.current = false; return; }
  //     if (estaVaciaYNueva()) { quitarBorrador(quote.id); return setView("list"); }
  //     if (!(await validarImagenes(quote))) return;  // guardarYVolver
  // if (!(await validarImagenes(q))) return;      // descargarPDF
  //     try {
  //       await guardar();
  //       setView("list");
  //     } catch (e) {
  //       errGuardar(e);
  //     }
  //   };
  const guardarYVolver = async () => {
    if (enCurso.current || guardando || exportandoPDF) return;

    // Cotización nueva y vacía: no se guarda, simplemente se vuelve a la lista
    if (estaVaciaYNueva()) {
      quitarBorrador(quote.id);
      return setView("list");
    }

    enCurso.current = true; // bloquea el doble clic
    try {
      await guardar();
      setView("list");
    } catch (e) {
      errGuardar(e);
    } finally {
      enCurso.current = false;
    }
  };




  const validarImagenes = async (q) => {
    if (q.imagenesPdf?.length) return true;
    const seguir = await confirmarSwal({
      title: "Sin imágenes",
      text: "¿Quieres continuar sin imágenes en el PDF?",
      confirmar: "Sí, continuar",
      cancelar: view === "editor" ? "Elegir imágenes" : "Cancelar",
    });
    if (!seguir && view === "editor") setGaleriaOpen(true);
    return seguir;
  };

  // Botón GUARDAR: guarda en el sistema y, si hay una carpeta compartida configurada,
  // deja también el PDF ahí (sin diálogo "Guardar como"). Sin carpeta, solo guarda en el sistema.
  const guardarManual = async () => {
    if (enCurso.current || guardando || exportandoPDF) return;
    if (estaVaciaYNueva()) {
      setAviso("Agrega un cliente, un proyecto o algún equipo antes de guardar");
      return;
    }
    enCurso.current = true; // bloqueo inmediato: un segundo clic no puede entrar

    // El permiso de la carpeta exige un clic reciente: se pide ANTES de ir al servidor.
    let carpeta = null;
    try { carpeta = await getCarpetaExport(); } catch { /* sin carpeta: solo se guarda en el sistema */ }

    try {
      const saved = await guardar();
      if (!carpeta) { setAviso("Cotización guardada"); return; }

      setExportandoPDF("Guardando PDF en la carpeta compartida…");
      const r = await exportarPDFConCarpeta(saved, calcularResumen(saved), catalog);
      if (r.guardadoEnCarpeta) {
        setAviso(`Guardada · PDF en «${carpeta.name}»`);
      } else {
        alert(
          "La cotización se guardó, pero el PDF no se pudo guardar en la carpeta compartida (se descargó por el navegador en su lugar):\n" +
          (r.error || "")
        );
      }
    } catch (e) {
      errGuardar(e);
    } finally {
      enCurso.current = false;
      setExportandoPDF(null);
    }
  };

  const updateField = (f, v) => setQuote((q) => ({ ...q, [f]: v }));

  // Replicar una cotización ya hecha: copia todo, con nuevo correlativo y en borrador.
  const duplicar = async (id) => {
    const orig = quotes.find((x) => x.id === id);
    if (!orig) return;
    try {
      const copia = await guardar(duplicarCotizacion(orig));
      abrirEnEditor(aseguraGarantia(copia));
      setPreview(null);
    } catch (e) {
      alert("No se pudo duplicar: " + e.message);
    }
  };

  // Exportar: guarda primero (así tiene número) y , o guarda directo en la carpeta
  // compartida configurada (ver ModalesCotizacion/ExportModal), "<correlativo> - <nombre>.pdf".
  // Mientras se genera el PDF se muestra un loader a pantalla completa.
  const confirmarExport = async (nombre, usarCarpeta) => {
    setExportandoPDF("Exportando PDF…");
    try {
      const saved = await guardar({ ...exportando, nombreArchivo: nombre });
      if (quoteRef.current.id === saved.id) aplicarCampos({ nombreArchivo: nombre });
      const resumen = calcularResumen(saved);
      if (usarCarpeta) {
        const r = await exportarPDFConCarpeta(saved, resumen, catalog);
        if (!r.guardadoEnCarpeta && r.error) {
          alert("No se pudo guardar en la carpeta compartida (se descargó por el navegador en su lugar):\n" + r.error);
        }
      } else {
        await exportarPDF(saved, resumen, catalog);
      }
      setExportando(null);
    } catch (e) {
      errGuardar(e);
    } finally {
      setExportandoPDF(null);
    }
  };

  // Agrega un producto del catálogo. Si se indica pid, agrega ese; si no, el primero.
  const addItem = (cat, pid) => {
    const p = pid ? catalog[cat]?.find((x) => x.id === pid) : catalog[cat]?.[0];
    if (!p) return addCustomItem(cat);
    setQuote((q) => ({ ...q, items: { ...q.items, [cat]: [...(q.items[cat] || []), { pid: p.id, qty: 1, costo: p.costo, precio: p.precio }] } }));
  };
  const addCustomItem = (cat) =>
    setQuote((q) => ({ ...q, items: { ...q.items, [cat]: [...(q.items[cat] || []), blankCustomItem()] } }));
  const removeItem = (cat, i) =>
    setQuote((q) => ({ ...q, items: { ...q.items, [cat]: (q.items[cat] || []).filter((_, idx) => idx !== i) } }));

  // Cambia de posición un ítem dentro de su lista (equipos o accesorios).
  const moveItem = (cat, from, to) =>
    setQuote((q) => {
      const list = [...(q.items[cat] || [])];
      if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return q;
      const [it] = list.splice(from, 1);
      list.splice(to, 0, it);
      return { ...q, items: { ...q.items, [cat]: list } };
    });

  const updateItem = (cat, i, field, val) => {
    setQuote((q) => {
      const list = [...q.items[cat]];
      const item = { ...list[i] };
      const numVal = parseFloat(val) || 0;
      const m0 = margenDe(item); // % vigente ANTES de editar

      // El costo cambia → el % se queda y el precio se recalcula (como en el Excel).
      const fijarCosto = (nuevo) => {
        const precioManda = !(item.costo > 0) && item.precio > 0; // precio escrito antes que el costo
        item.costo = nuevo;
        if (precioManda) item.margen = margenDesdePrecio(nuevo, item.precio);
        else { item.margen = m0; item.precio = precioDesdeMargen(nuevo, m0); }
      };
      // El precio se escribe a mano → se recalcula el %.
      const fijarPrecio = (nuevo) => {
        item.precio = nuevo;
        item.margen = item.costo > 0 && nuevo > 0 ? margenDesdePrecio(item.costo, nuevo) : m0;
      };

      if (field === "qty") item.qty = Math.max(1, parseInt(val) || 1);
      else if (field === "costo") fijarCosto(numVal);
      else if (field === "costo_neto") fijarCosto(numVal * IGV_F);
      else if (field === "sin_igv") {
        if (item.sinIgv) { item.sinIgv = false; fijarCosto(item.costo * IGV_F); }
        else { item.sinIgv = true; fijarCosto(item.costo / IGV_F); }
      }
      else if (field === "precio") fijarPrecio(numVal);
      else if (field === "precio_neto") fijarPrecio(numVal * IGV_F);
      else if (field === "total_venta") fijarPrecio(item.qty > 0 ? numVal / item.qty : 0);
      else if (field === "margen") {
        item.margen = Math.min(numVal, 99.99); // permite negativos (hay productos con costo = precio)
        item.precio = precioDesdeMargen(item.costo, item.margen);
      }
      else if (field === "name") item.name = val;
      else if (field === "pid") {
        delete item.margen; // se vuelve a calcular desde el precio de catálogo
        if (val === CUSTOM_OPTION) Object.assign(item, { pid: null, name: "", costo: 0, precio: 0 });
        else {
          const p = catalog[cat].find((x) => x.id === val);
          if (p) { item.pid = val; delete item.name; item.costo = p.costo; item.precio = p.precio; }
        }
      }
      list[i] = item;
      return { ...q, items: { ...q.items, [cat]: list } };
    });
  };

  const confirmLabor = () => updateField("laborApproval", "approved");
  const togglePersonalizarLabor = (on) =>
    setQuote((q) => ({
      ...q,
      laborPersonalizado: on,
      ...(on ? {} : { laborTitulo: "", laborDescripcion: "" }),
    }));

  const toggleExtraRequired = (f) =>
    setQuote((q) => ({ ...q, [f]: q[f].required ? blankExtra() : { ...q[f], required: true } }));
  const updateExtraValue = (f, v) =>
    setQuote((q) => ({ ...q, [f]: { ...q[f], value: parseFloat(v) || 0 } }));
  const confirmExtra = (f) =>
    setQuote((q) => ({ ...q, [f]: { ...q[f], approval: "approved" } }));

  // Servicios adicionales / descuentos (f = "serviciosAdicionales" | "descuentos")
  const addLinea = (f) =>
    setQuote((q) => ({ ...q, [f]: [...(q[f] || []), blankLinea()] }));
  const updateLinea = (f, i, campo, v) =>
    setQuote((q) => ({
      ...q,
      [f]: (q[f] || []).map((l, idx) =>
        idx === i ? { ...l, [campo]: campo === "monto" ? Math.max(0, parseFloat(v) || 0) : v } : l
      ),
    }));
  const removeLinea = (f, i) =>
    setQuote((q) => ({ ...q, [f]: (q[f] || []).filter((_, idx) => idx !== i) }));

  const advanceStatus = async () => {
    const permitidos = PUEDE_AVANZAR[quote.status] || [];
    if (!permitidos.includes(role)) { alert("Tu perfil no puede realizar este paso."); return; }
    const next = STATUS_NEXT[quote.status];
    if (!next) return;
    try {
      await guardar({ ...quote, status: next });
      aplicarCampos({ status: next });
    } catch (e) {
      alert("No se pudo guardar el cambio de estado: " + e.message);
    }
  };

  const cambiarEstado = async (row, nuevo) => {
    if (nuevo === row.status) return;
    try {
      await guardar({ ...row, status: nuevo });
      setAviso(`${row.numero || "Cotización"} · ${STATUS_LABELS[nuevo]}`);
    } catch (e) {
      alert("No se pudo cambiar el estado: " + e.message);
    }
  };

  const summary = useMemo(() => calcularResumen(quote), [quote]);

  // ¿Hay cambios sin guardar? (solo cuenta dentro del editor)
  const actual = useMemo(() => JSON.stringify(quote), [quote]);
  const sucio = view === "editor" && actual !== base;
  const pendientes = useMemo(() => pendientesDeConfirmar(quote), [quote]);

  // Copia de seguridad: mientras haya cambios sin guardar, también quedan en el navegador
  useEffect(() => {
    if (view !== "editor") return;
    if (sucio) ponerBorrador(quote, base);
    else quitarBorrador(quote.id);
  }, [view, sucio, actual, base]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al volver a la lista, se refresca el aviso de borradores
  useEffect(() => {
    if (view === "list") setBorradores(leerBorradores());
  }, [view]);

  // Cerrar la pestaña o recargar con cambios sin guardar: el navegador pide confirmar
  useEffect(() => {
    if (!sucio) return;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sucio]);

  // Lista filtrada: busca en número, cliente, proyecto, RUC, dirección, kit y en cada producto.
  const toks = useMemo(() => tokens(busqueda), [busqueda]);


  // const filtradas = useMemo(
  //   () => quotes.filter((q) => coincide(q, toks, catalog)),
  //   [quotes, toks, catalog]
  // );


  const filtradas = useMemo(
    () =>
      quotes.filter(
        (q) =>
          (filtroEstado === "todas" || q.status === filtroEstado) &&
          coincide(q, toks, catalog)
      ),
    [quotes, toks, catalog, filtroEstado]
  );

  // Conteo por estado para mostrarlo en los chips (sobre todas, sin filtrar)
  const conteoEstados = useMemo(() => {
    const c = { todas: quotes.length };
    quotes.forEach((q) => { c[q.status] = (c[q.status] || 0) + 1; });
    return c;
  }, [quotes]);

  // Total vendido de lo que se está viendo (útil con el filtro "Ganadas")
  const totalFiltrado = useMemo(
    () => filtradas.reduce((a, q) => a + calcularResumen(q).ventaTotal, 0),
    [filtradas]
  );

  const p = plantillaDe(quote);
  const esKit = p !== "simple";
  const conKit = p === "caci" || p === "cerco";
  const vacia = summary.nItems === 0;
  const puedeAvanzar = (PUEDE_AVANZAR[quote.status] || []).includes(role);
  const ocupado = guardando || !!exportandoPDF;

  const { reiniciar } = useAtajosEditor({
    quote,
    setQuote,
    enEditor: view === "editor",
    // bloqueado: !!(kitOpen || preview || exportando || exportandoPDF),
    // bloqueado: !!(kitOpen || galeriaOpen || preview || exportando || exportandoPDF),
    bloqueado: !!(kitOpen || galeriaOpen || historialId || preview || exportando || exportandoPDF),
    onGuardar: guardarManual,
    onAviso: setAviso,
  });

  return (
    <div className="app-root">
      <div className="app">
        {/* TOPBAR */}
        <header className="topbar">
          <div className="topbar-left">
            {view === "editor" && (
              <button className="back-btn" onClick={guardarYVolver} disabled={ocupado} aria-label="Volver a lista">
                <ArrowLeft size={16} />
                <span className="back-label">{guardando ? "Guardando…" : "Volver a lista"}</span>
              </button>
            )}
            <span className="page-title">
              {view === "list" ? "Cotizaciones" : quote.proyecto || "Nueva cotización"}
            </span>
            {view === "editor" && (sucio || quote.numero) && (
              <span className={`save-state ${sucio ? "pendiente" : "ok"}`}>
                {guardando ? "Guardando…" : sucio ? "● Sin guardar" : "✓ Guardado"}
              </span>
            )}
          </div>
          <div className="topbar-right">
            <div className="topbar-actions">
              {view === "list" ? (

              <button className="btn btn-primary" onClick={newQuote}>
  <Plus size={16} /> Nueva cotización
</button>

              ) : (
                <>
                  {STATUS_BTN[quote.status] && (
                    <button
                      className={`btn btn-status ${puedeAvanzar ? "btn-primary" : ""}`}
                      onClick={advanceStatus}
                      disabled={!puedeAvanzar || ocupado}
                    >
                      {STATUS_BTN[quote.status]}
                    </button>
                  )}
                  {/* {quote.numero && (
  <button className="btn" onClick={() => setHistorialOpen(true)} disabled={ocupado}
          title="Ver y comparar versiones anteriores (solo las ya guardadas)">
    <History size={16} /> Historial
  </button>
)} */}
                  <button className={`btn ${sucio ? "btn-primary" : ""}`} onClick={guardarManual} disabled={ocupado} title="Guardar la cotización (y el PDF en la carpeta compartida, si está configurada)">
                    <Save size={16} /> {guardando ? "Guardando…" : "Guardar"}
                  </button>
                  {/* <button
                    className="btn"
                    disabled={ocupado}
                    onClick={() => {
                      if (
                        pendientes.length &&
                        !window.confirm(`Falta confirmar: ${pendientes.join(", ")}.\nEse monto NO saldrá en el PDF. ¿Exportar de todos modos?`)
                      ) return;
                      setExportando(quote);
                    }}
                  >
                    <FileDown size={16} /> Exportar
                  </button> */}
                  <button
                    className="btn"
                    disabled={ocupado}
                    onClick={async () => {
                      if (!(await validarImagenes(quote))) return;
                      if (pendientes.length && !(await confirmarSwal({
                        title: `Falta confirmar: ${pendientes.join(", ")}`,
                        text: "Ese monto NO saldrá en el PDF. ¿Exportar de todos modos?",
                        confirmar: "Exportar",
                      }))) return;
                      setExportando(quote);
                    }}
                  >
                    <FileDown size={16} /> Exportar
                  </button>
                  {quote.status === "ganada" && (
                    <button
                      className="btn btn-primary"
                      disabled={ocupado}
                      onClick={async () => {
                        try { generarRecibo(await guardar()); }
                        catch (e) { errGuardar(e); }
                      }}
                    >
                      <Receipt size={16} /> Generar recibo
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </header>

        <div className="main">
          {/* LISTA */}
          {view === "list" && (
            <div id="viewList">
              {/* Cambios que no llegaron al servidor (cerraron la pestaña, se cayó la red, etc.) */}
              {Object.entries(borradores).map(([id, d]) => (
                <div key={id} className="alert-box alert-warning" style={{ margin: "12px 24px 0", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <span style={{ flex: "1 1 240px" }}>
                    <b>Cambios sin guardar</b> · {d.quote.numero || "Cotización nueva"} · {d.quote.cliente || d.quote.proyecto || "sin cliente"} · {fechaHora(d.ts)}
                  </span>
                  <button className="btn btn-primary" onClick={() => recuperar(id)}>Recuperar</button>
                  <button className="btn" onClick={() => descartar(id)}>Descartar</button>
                </div>
              ))}

              <div className="list-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <span className="list-title">Todas las cotizaciones</span>
                <div style={{ position: "relative", flex: "1 1 280px", maxWidth: 460 }}>
                  <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar por número, cliente, equipo, RUC…"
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
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", padding: "10px 24px 0" }}>
                {[["todas", "Todas"], ...Object.entries(STATUS_LABELS)].map(([k, label]) => {
                  const activo = filtroEstado === k;
                  const c = STATUS_COLORS[k];
                  return (
                    <button
                      key={k}
                      onClick={() => setFiltroEstado(k)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 12px",
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        border: activo ? `1.5px solid ${c?.dot || "#4f46e5"}` : "1.5px solid #e2e8f0",
                        background: activo ? (c?.bg || "#eef2ff") : "#fff",
                        color: activo ? (c?.fg || "#3730a3") : "#475569",
                      }}
                    >
                      {c && <span style={{ width: 8, height: 8, borderRadius: "50%", background: c.dot }} />}
                      {label}
                      <span style={{ opacity: 0.7, fontWeight: 600 }}>{conteoEstados[k] || 0}</span>
                    </button>
                  );
                })}

                {filtroEstado === "ganada" && filtradas.length > 0 && (
                  <span style={{ marginLeft: "auto", fontSize: 13, color: "#14532d", fontWeight: 700 }}>
                    {filtradas.length} vendidas · {fmt(totalFiltrado)}
                  </span>
                )}
              </div>


              {cargando ? (
                <div className="list-empty">
                  <div className="empty-text">Cargando cotizaciones…</div>
                </div>
              ) : errorLista ? (
                <div className="list-empty">
                  <div className="empty-title">No se pudieron cargar</div>
                  <div className="empty-text">{errorLista}</div>
                  <button className="btn" onClick={cargar}>Reintentar</button>
                </div>
              ) : quotes.length === 0 ? (
                <div className="list-empty">
                  <div className="empty-title">Aún no hay cotizaciones</div>
                  <div className="empty-text">
                    Crea una nueva y parte de un kit (CACI, alarmas, cerco) para no armarla desde cero.
                  </div>
                  <button className="btn btn-primary" onClick={newQuote}><Plus size={16} /> Nueva cotización</button>
                </div>
              ) : filtradas.length === 0 ? (
                <div className="list-empty">
                  <div className="empty-title">Sin resultados</div>
                  <div className="empty-text">
                    {busqueda
                      ? <>No hay cotizaciones que contengan “{busqueda}”{filtroEstado !== "todas" && <> en «{STATUS_LABELS[filtroEstado]}»</>}.</>
                      : <>No hay cotizaciones en estado «{STATUS_LABELS[filtroEstado]}».</>}
                  </div>
                </div>
              ) : (
                <table className="list-table">
                  <thead>
                    <tr>
                      <th>Cliente / Proyecto</th>
                      <th>Estado</th>
                      <th>Venta total</th>
                      <th>Margen</th>
                      <th>Fecha</th>
                      <th className="th-acciones">Acciones</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.map((row) => {
                      const s = calcularResumen(row);
                      const hits = productosQueCoinciden(row, toks, catalog);
                      return (
                        <tr key={row.id} onClick={() => openQuote(row.id)}>
                          <td className="cell-main">
                            <div className="client-name">
                              {row.numero && <span style={{ color: "#64748b", fontWeight: 600 }}>{row.numero} · </span>}
                              {row.cliente || "Sin cliente"}
                            </div>
                            <div className="project-name">{row.proyecto || "Sin proyecto"}</div>
                            {hits.length > 0 && (
                              <div style={{ fontSize: 11, color: "#4f46e5", marginTop: 2 }}>
                                Contiene: {hits.join(" · ")}
                              </div>
                            )}
                          </td>

                          {/*                           
                          <td data-label="Estado">
                            <span className={`status-badge ${STATUS_BADGE_CLASS[row.status]}`}>{STATUS_LABELS[row.status]}</span>
                          </td> */}

                          <td data-label="Estado" onClick={(e) => e.stopPropagation()}>
                            <select
                              className={`status-select ${STATUS_BADGE_CLASS[row.status]}`}
                              value={row.status}
                              disabled={ocupado}
                              onChange={(e) => cambiarEstado(row, e.target.value)}
                              aria-label="Cambiar estado"
                            >
                              {Object.entries(STATUS_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>{v}</option>
                              ))}
                            </select>
                          </td>

                          <td data-label="Venta total" className="cell-strong">{fmt(s.ventaTotal)}</td>
                          <td data-label="Margen" className={`cell-margin ${s.margenPct < 20 ? "c-danger" : "c-ok"}`}>
                            {s.margenPct.toFixed(1)}%
                          </td>
                          <td data-label="Fecha" className="cell-muted">{fechaCorta(row.fecha)}</td>

                          <td className="cell-actions" onClick={(e) => e.stopPropagation()}>
                            <div className="row-actions">
                             <BotonPriv
  privilegeName="PRIV_BTN_COTIZACION_HISTORIAL"
  className="btn-row"
  title="Ver cómo ha ido cambiando esta cotización"
  onClick={() => setHistorialId(row.id)}
  disabled={ocupado}
>
  <History size={14} /> Historial
</BotonPriv>
                              {row.status === "ganada" && (
                                <button
                                  className="btn-row btn-row-success"
                                  title="Crear el recibo de cobro de esta cotización ganada"
                                  onClick={() => generarRecibo(row)}
                                  disabled={ocupado}
                                >
                                  <Receipt size={14} /> Generar recibo
                                </button>
                              )}
                              <button
                                className="btn-row"
                                title="Ver cómo quedará el PDF de esta cotización"
                                onClick={() => setPreview(row)}
                              >
                                <Eye size={14} /> Vista previa
                              </button>
                              <button
                                className="btn-row"
                                title="Crear una copia de esta cotización con un nuevo número"
                                onClick={() => duplicar(row.id)}
                                disabled={ocupado}
                              >
                                <Copy size={14} /> Crear copia
                              </button>
                              <button
                                className="btn-row"
                                title="Descargar esta cotización en PDF"
                                onClick={() => descargarPDF(row)}
                                disabled={ocupado}
                              >
                                <FileDown size={14} /> Descargar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* EDITOR */}
          {view === "editor" && (
            <div id="viewEditor">
              <div className="editor">
                {/* Montos escritos pero sin confirmar: no suman al total ni salen en el PDF */}
                {pendientes.length > 0 && (
                  <div className="alert-box alert-warning">
                    Falta pulsar «Confirmar» en: <b>{pendientes.join(", ")}</b>. Mientras no se confirme, ese monto no suma al total ni sale en el PDF.
                  </div>
                )}

                {/* Datos del cliente */}
                <div className="card">
                  <div className="card-title card-title-block">Datos del cliente</div>
                  <div className="field-row">
                    <div className="field">
                      <label>Cliente</label>
                      <CampoTexto
                        placeholder="Nombre o razón social"
                        value={quote.cliente}
                        onChange={(v) => updateField("cliente", v)}
                      />
                    </div>
                    <div className="field">
                      <label>Proyecto</label>
                      <CampoTexto
                        placeholder="Ej. Detección 5 zonas – Local Surco"
                        value={quote.proyecto}
                        onChange={(v) => updateField("proyecto", v)}
                      />
                    </div>
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label>N° de cotización</label>
                      <input
                        type="text"
                        readOnly
                        placeholder="Se asigna al guardar"
                        value={quote.numero}
                      />
                    </div>

                    <div className="field">
                      <label>DNI / RUC</label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={11}
                          placeholder="8 dígitos (DNI) u 11 (RUC)"
                          value={quote.ruc || ""}
                          onChange={(e) => updateField("ruc", e.target.value.replace(/\D/g, ""))}
                          onKeyDown={(e) => e.key === "Enter" && buscarDocumento()}
                        />
                        <button className="btn" onClick={buscarDocumento} disabled={buscando} title="Buscar y autocompletar">
                          <Search size={16} /> {buscando ? "..." : "Buscar"}
                        </button>
                      </div>
                      {errorDoc && <small style={{ color: "#b91c1c" }}>{errorDoc}</small>}
                    </div>

                    <div className="field">
                      <label>Atención</label>
                      <CampoTexto
                        placeholder="Nombre de contacto (si difiere del cliente)"
                        value={quote.atencion}
                        onChange={(v) => updateField("atencion", v)}
                      />
                    </div>
                    <div className="field">
                      <label>Dirección</label>
                      <CampoTexto
                        placeholder="Distrito / referencia"
                        value={quote.direccion}
                        onChange={(v) => updateField("direccion", v)}
                      />
                    </div>
                  </div>
                </div>

                {vacia && (
                  <div className="card kit-banner">
                    <div>
                      <div className="kit-banner-title"><Zap size={16} /> Empieza desde un kit</div>
                      <div className="kit-banner-text">
                        CACI 5 y 8 zonas, alarmas SHOCTIX y HAGROY, cerco eléctrico. Se cargan equipos, accesorios y mano de obra base; después solo reemplazas modelos o agregas lo que falte.
                      </div>
                    </div>
                    <button className="btn btn-primary" onClick={() => setKitOpen(true)}>Elegir kit</button>
                  </div>
                )}

                <ItemsCard
                  title="Equipos principales"
                  cat="equipos"
                  items={quote.items.equipos}
                  catalogItems={catalog.equipos}
                  costo={summary.costoEq}
                  total={summary.ventaEq}
                  addItem={addItem}
                  addCustomItem={addCustomItem}
                  removeItem={removeItem}
                  moveItem={moveItem}
                  updateItem={updateItem}
                  onKit={() => setKitOpen(true)}
                />

                <ItemsCard
                  title={TITULO_AC[p]}
                  cat="accesorios"
                  items={quote.items.accesorios}
                  catalogItems={catalog.accesorios}
                  costo={summary.costoAc}
                  total={summary.ventaAc}
                  addItem={addItem}
                  addCustomItem={addCustomItem}
                  removeItem={removeItem}
                  moveItem={moveItem}
                  updateItem={updateItem}
                  onKit={() => setKitOpen(true)}
                />

                {/* Mano de obra + extras */}
                <div className="card">
                  <div className="card-header labor-header">
                    <span className="card-title">{esKit ? "Instalación" : "Servicios de Instalacion"}</span>
                    <span className="card-amount">{fmt(summary.labor)}</span>
                  </div>

                  <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                    <button
                      className={`btn btn-toggle-cols ${(quote.laborModo || "total") === "total" ? "is-active" : ""}`}
                      onClick={() => updateField("laborModo", "total")}
                    >
                      Monto total
                    </button>
                    <button
                      className={`btn btn-toggle-cols ${quote.laborModo === "items" ? "is-active" : ""}`}
                      onClick={() => updateField("laborModo", "items")}
                    >
                      Desglosar por ítems
                    </button>
                  </div>

                  {(quote.laborModo || "total") === "total" ? (
                    <>
                      <div className="labor-row">
                        <div className="labor-input-wrap">
                          <span>S/</span>
                          <input
                            type="number"
                            className="labor-input"
                            value={quote.laborApproval === "approved" ? quote.laborValue : quote.laborValue || ""}
                            readOnly={quote.laborApproval === "approved" && role === "vendedor"}
                            onChange={(e) => updateField("laborValue", parseFloat(e.target.value) || 0)}
                          />
                        </div>
                        {quote.laborApproval === "approved" ? (
                          <span className="approved-tag"><Check size={12} /> Aprobado</span>
                        ) : (
                          <button className="btn btn-primary" onClick={confirmLabor}>Confirmar</button>
                        )}
                      </div>

                      <label className="extra-cost-toggle" style={{ marginTop: 10 }}>
                        <input
                          type="checkbox"
                          checked={!!quote.laborPersonalizado}
                          onChange={(e) => togglePersonalizarLabor(e.target.checked)}
                        />
                        Personalizar título y descripción
                      </label>

                      {quote.laborPersonalizado && (
                        <>
                          <div className="field" style={{ marginTop: 8 }}>
                            <label>Título (si lo dejas vacío sale el de siempre)</label>
                            <CampoTexto
                              placeholder={esKit ? "Ej. INSTALACIÓN" : "Ej. SERVICIO DE INSTALACIÓN DE CCTV"}
                              value={quote.laborTitulo}
                              onChange={(v) => updateField("laborTitulo", v)}
                            />
                          </div>

                          <div className="field" style={{ marginTop: 8 }}>
                            <label>Descripción (una línea por renglón — si la dejas vacía sale el detalle de siempre)</label>
                            <textarea
                              rows={4}
                              placeholder={"Ej.\nInstalación y configuración de 8 cámaras IP\nTendido de cableado UTP y canalización\nCapacitación al finalizar el servicio"}
                              value={quote.laborDescripcion || ""}
                              onChange={(e) => updateField("laborDescripcion", e.target.value)}
                              onBlur={(e) => {
                                const limpio = e.target.value
                                  .split("\n")
                                  .map((s) => limpiarEspacios(s))
                                  .join("\n")
                                  .trim();
                                if (limpio !== e.target.value) updateField("laborDescripcion", limpio);
                              }}
                              style={{
                                width: "100%",
                                resize: "vertical",
                                fontFamily: "inherit",
                                fontSize: 14,
                                padding: "8px 10px",
                                borderRadius: 6,
                                border: "1px solid #cbd5e1",
                                boxSizing: "border-box",
                              }}
                            />
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="field" style={{ marginBottom: 10 }}>
                        <label>Título en el PDF (opcional — si lo dejas vacío sale el de siempre)</label>
                        <CampoTexto
                          placeholder={esKit ? "Ej. INSTALACIÓN" : "Ej. SERVICIO DE INSTALACIÓN Y MANTENIMIENTO"}
                          value={quote.laborTitulo}
                          onChange={(v) => updateField("laborTitulo", v)}
                        />
                      </div>
                      <LineasLibres
                        label="ÍTEMS DE INSTALACIÓN"
                        textoAgregar="Agregar ítem de instalación"
                        placeholder="Describe el ítem (Ej. Instalación de cámaras, Mantenimiento pozo a tierra)"
                        field="laborItems"
                        lineas={quote.laborItems || []}
                        onAdd={addLinea}
                        onUpdate={updateLinea}
                        onRemove={removeLinea}
                      />
                    </>
                  )}

                  <div className="separator spaced"></div>
                  <ExtraCostRow
                    label="Transporte"
                    field="transporte"
                    data={quote.transporte}
                    onToggle={toggleExtraRequired}
                    onChangeValue={updateExtraValue}
                    onConfirm={confirmExtra}
                    role={role}
                  />
                  <div className="separator spaced"></div>
                  <ExtraCostRow
                    label="CERTIFICADO"
                    field="certificado"
                    data={quote.certificado}
                    onToggle={toggleExtraRequired}
                    onChangeValue={updateExtraValue}
                    onConfirm={confirmExtra}
                    role={role}
                  />
                  <div className="separator spaced"></div>
                  <LineasLibres
                    label="SERVICIOS ADICIONALES"
                    textoAgregar="Agregar servicio adicional"
                    placeholder="Describe el servicio (Ej. Configuración de CCTV remoto)"
                    field="serviciosAdicionales"
                    lineas={quote.serviciosAdicionales || []}
                    onAdd={addLinea}
                    onUpdate={updateLinea}
                    onRemove={removeLinea}
                  />
                  <div className="separator spaced"></div>
                  <LineasLibres
                    label="DESCUENTOS"
                    textoAgregar="Agregar descuento"
                    placeholder="Describe el descuento (Ej. Descuento por pronto pago)"
                    field="descuentos"
                    lineas={quote.descuentos || []}
                    onAdd={addLinea}
                    onUpdate={updateLinea}
                    onRemove={removeLinea}
                    restar
                  />
                </div>

                {/* Nota y garantía: la nota sale en el PDF justo antes de Términos y condiciones */}
                <div className="card">
                  <div className="card-title card-title-block">Nota y garantía</div>

                  <div className="field">
                    <label>Nota (aparece en el PDF, antes de Términos y condiciones)</label>
                    <textarea
                      rows={3}
                      placeholder="Ej. Materiales según demanda, tiempos de entrega sujetos a stock…"
                      value={quote.nota || ""}
                      onChange={(e) => updateField("nota", e.target.value)}
                      onBlur={(e) => {
                        const limpio = limpiarEspacios(e.target.value);
                        if (limpio !== e.target.value) updateField("nota", limpio);
                      }}
                      style={{
                        width: "100%",
                        resize: "vertical",
                        fontFamily: "inherit",
                        fontSize: 14,
                        padding: "8px 10px",
                        borderRadius: 6,
                        border: "1px solid #cbd5e1",
                        boxSizing: "border-box",
                      }}
                    />
                  </div>

                  <div className="separator spaced"></div>

                  <label className="extra-cost-toggle">
                    <input
                      type="checkbox"
                      checked={!!quote.garantia?.activa}
                      onChange={(e) =>
                        setQuote((q) => ({
                          ...q,
                          garantia: { ...(q.garantia || garantiaDefault()), activa: e.target.checked },
                        }))
                      }
                    />
                    Incluir garantía en términos y condiciones
                  </label>
                  {quote.garantia?.activa && (
                    <CampoTexto
                      placeholder="Ej. Garantía por servicio y equipos: 01 año"
                      value={quote.garantia?.texto ?? ""}
                      onChange={(v) =>
                        setQuote((q) => ({ ...q, garantia: { ...(q.garantia || garantiaDefault()), texto: v } }))
                      }
                      style={{ width: "100%", marginTop: 6 }}
                    />
                  )}
                </div>
                <div className="separator spaced"></div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <button className="btn" onClick={() => setGaleriaOpen(true)}>
                    <Images size={16} /> Elegir imágenes para el PDF
                  </button>
                  <small style={{ color: "#64748b" }}>
                    {(quote.imagenesPdf || []).length > 0
                      ? `${quote.imagenesPdf.length} imagen(es) saldrán al final del PDF.`
                      : "Ninguna: el PDF sale solo con la cotización."}
                  </small>
                </div>


              </div>

              {/* RESUMEN FINANCIERO */}
              <aside className="summary-panel">
                <div className="summary-title">Resumen financiero</div>
                <div className="separator"></div>

                <div className="block-label">Costos</div>
                <div className="summary-line"><span>Costos por equipos</span><span>{fmt(summary.costoEq)}</span></div>
                <div className="summary-line"><span>Costos por {conKit ? "materiales" : "accesorios"}</span><span>{fmt(summary.costoAc)}</span></div>
                <div className="summary-line"><span>{esKit ? "Instalación" : "Mano de obra"}</span><span>{fmt(summary.labor)}</span></div>
                {quote.transporte?.required && (
                  <div className="summary-line"><span>Transporte</span><span>{fmt(summary.transporte)}</span></div>
                )}
                {quote.certificado?.required && (
                  <div className="summary-line"><span>Certificado</span><span>{fmt(summary.certificado)}</span></div>
                )}
                <div className="summary-line total"><span>Costo total</span><span>{fmt(summary.costoTotal)}</span></div>

                <div className="separator spaced-sm"></div>

                <div className="block-label">Coste de venta</div>
                <div className="summary-line"><span>Equipos</span><span>{fmt(summary.ventaEq)}</span></div>
                <div className="summary-line"><span>{conKit ? "Materiales" : "Accesorios"}</span><span>{fmt(summary.ventaAc)}</span></div>
                <div className="summary-line"><span>{esKit ? "Instalación" : "Mano de obra"}</span><span>{fmt(summary.labor)}</span></div>
                {quote.transporte?.required && (
                  <div className="summary-line"><span>Transporte</span><span>{fmt(summary.transporte)}</span></div>
                )}
                {quote.certificado?.required && (
                  <div className="summary-line"><span>Certificado</span><span>{fmt(summary.certificado)}</span></div>
                )}

                {/* Solo la categoría, con su total. El detalle queda en el editor y en el PDF. */}
                {summary.servicios > 0 && (
                  <div className="summary-line"><span>Servicios adicionales</span><span>{fmt(summary.servicios)}</span></div>
                )}
                {summary.descuentos > 0 && (
                  <div className="summary-line"><span>Descuentos</span><span>-{fmt(summary.descuentos)}</span></div>
                )}

                {/* Ajuste heredado: solo aparece en cotizaciones antiguas que ya lo tenían */}
                {!!quote.ajusteGlobal && (
                  <div className="summary-line with-input">
                    <span>Ajuste / Descuento</span>
                    <input
                      type="number"
                      step="0.01"
                      className="adjust-input"
                      value={quote.ajusteGlobal || ""}
                      placeholder="S/ 0.00"
                      onChange={(e) => updateField("ajusteGlobal", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                )}

                <div className="separator spaced-sm"></div>

                {/* IGV opcional: solo se suma al total final si el usuario marca el checkbox */}
                <label className="extra-cost-toggle">
                  <input
                    type="checkbox"
                    checked={!!quote.aplicarIgv}
                    onChange={(e) => updateField("aplicarIgv", e.target.checked)}
                  />
                  Agregar IGV (18%)
                </label>

                {quote.aplicarIgv && (
                  <>
                    <div className="summary-line"><span>Subtotal</span><span>{fmt(summary.subtotal)}</span></div>
                    <div className="summary-line"><span>IGV (18%)</span><span>{fmt(summary.igv)}</span></div>
                  </>
                )}

                <div className="summary-line total primary">
                  <span>Venta total</span><span>{fmt(summary.ventaTotal)}</span>
                </div>

                <div className="separator spaced-sm"></div>

                <div className="summary-line total">
                  <span>Margen de ganancia</span>
                  <span className={summary.margenPct < 20 ? "c-danger" : "c-ok"}>
                    {fmt(summary.margen)} · {summary.margenPct.toFixed(1)}%
                  </span>
                </div>

                <div className="separator"></div>


                <div className="separator"></div>
              </aside>
            </div>
          )}
        </div>

        <KitPicker
          open={kitOpen}
          onClose={() => setKitOpen(false)}
          kits={kits}
          catalogo={catalog}
          quote={quote}
          onSaveKit={guardarKit}
          onApply={(patch) => setQuote((q) => ({ ...q, ...marcarKit(patch), kitOrigen: patch.kitOrigen ?? q.kitOrigen }))}
        />

    <HistorialVersiones
  open={!!historialId}
  onClose={() => setHistorialId(null)}
  quoteId={historialId}
  catalog={catalog}
  calcular={calcularResumen}
  estados={STATUS_LABELS}
  onRestaurar={restaurarVersion}
  onPdf={pdfDeVersion}
/>
        <GaleriaImagenes
          open={galeriaOpen}
          onClose={() => setGaleriaOpen(false)}
          catalog={catalog}
          quote={quote}
          seleccion={quote.imagenesPdf || []}
          onChange={(v) => updateField("imagenesPdf", v)}
        />

        {preview && (
          <PreviewModal
            quote={preview}
            summary={calcularResumen(preview)}
            catalog={catalog}
            onClose={() => setPreview(null)}
            onEdit={openQuote}
            onDuplicate={duplicar}
            // onExport={(q) => setExportando(q)}
            onExport={async (q) => { if (await validarImagenes(q)) setExportando(q); }}
          />
        )}

        {exportando && (
          <ExportModal
            quote={exportando}
            onClose={() => setExportando(null)}
            onConfirm={confirmarExport}
          />
        )}

        {/* LOADER: se muestra mientras se genera / guarda el PDF (queda por encima de los modales) */}
        {exportandoPDF && (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 10000,
              background: "rgba(15,23,42,.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <style>{"@keyframes girar{to{transform:rotate(360deg)}}"}</style>
            <div
              style={{
                background: "#fff",
                borderRadius: 12,
                padding: "20px 28px",
                display: "flex",
                alignItems: "center",
                gap: 14,
                boxShadow: "0 10px 30px rgba(0,0,0,.25)",
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  border: "3px solid #e2e8f0",
                  borderTopColor: "#4f46e5",
                  animation: "girar .8s linear infinite",
                }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{exportandoPDF}</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>Un momento, no cierres esta ventana.</div>
              </div>
            </div>
          </div>
        )}

        {/* AVISO breve de confirmación */}
        {aviso && (
          <div
            role="status"
            style={{
              position: "fixed",
              bottom: 20,
              right: 20,
              zIndex: 10000,
              background: "#15803d",
              color: "#fff",
              padding: "10px 16px",
              borderRadius: 8,
              fontSize: 14,
              boxShadow: "0 4px 14px rgba(0,0,0,.2)",
            }}
          >
            <Check size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            {aviso}
          </div>
        )}
      </div>
    </div>
  );
}

function ExtraCostRow({ label, field, data, onToggle, onChangeValue, onConfirm, role }) {
  const canEdit = role === "gerente" || role === "supervisor";
  return (
    <div className="extra-cost-block">
      <div className="extra-cost-header">
        <span className="extra-cost-name">{label}</span>
        {data.required
          ? <span className="card-amount">{data.approval === "approved" ? fmt(data.value) : "S/ 0.00"}</span>
          : <span className="not-required-tag">No requerido</span>}
      </div>
      <label className="extra-cost-toggle">
        <input type="checkbox" checked={data.required} onChange={() => onToggle(field)} />
        ¿Se requiere {label.toLowerCase()}?
      </label>
      {data.required && (
        <div className="labor-row">
          <div className="labor-input-wrap">
            <span>S/</span>
            <input
              type="number"
              className="labor-input"
              value={data.approval === "approved" ? data.value : data.value || ""}
              readOnly={data.approval === "approved" && !canEdit}
              onChange={(e) => onChangeValue(field, e.target.value)}
            />
          </div>
          {data.approval === "approved"
            ? <span className="approved-tag"><Check size={12} /> Aprobado</span>
            : <button className="btn btn-primary" onClick={() => onConfirm(field)}>Confirmar</button>}
        </div>
      )}
    </div>
  );
}

function EstadoSelect({ value, onChange, disabled }) {
  const c = STATUS_COLORS[value] || STATUS_COLORS.borrador;

  return (
    <Select
      size="small"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      IconComponent={ChevronDown}
      inputProps={{ "aria-label": "Cambiar estado" }}
      sx={{
        borderRadius: 999,
        bgcolor: c.bg,
        color: c.fg,
        fontFamily: "inherit",
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: ".04em",
        textTransform: "uppercase",
        "& fieldset": { border: "none" },
        "& .MuiSelect-select": { py: "4px", pl: "12px", pr: "30px !important" },
        "& .MuiSelect-icon": { color: c.fg, right: 8, width: 14, height: 14, top: "calc(50% - 7px)" },
        "&.Mui-focused": { boxShadow: `0 0 0 3px ${c.dot}33` },
      }}
      MenuProps={{
        slotProps: {
          paper: {
            sx: {
              mt: 0.5,
              borderRadius: "10px",
              border: "1px solid #e2e8f0",
              boxShadow: "0 10px 30px rgba(15,23,42,.15)",
              "& .MuiList-root": { p: 0.5 },
            },
          },
        },
      }}
    >
      {Object.entries(STATUS_LABELS).map(([k, label]) => (
        <MenuItem
          key={k}
          value={k}
          sx={{
            borderRadius: "6px",
            fontFamily: "inherit",
            fontSize: 13,
            gap: 1.25,
            "&.Mui-selected": { bgcolor: "#f1f5f9", fontWeight: 600 },
            "&.Mui-selected:hover": { bgcolor: "#e2e8f0" },
          }}
        >
          <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: STATUS_COLORS[k].dot, flexShrink: 0 }} />
          {label}
        </MenuItem>
      ))}
    </Select>
  );
}

// Bloque opcional (servicios adicionales / descuentos): el usuario agrega líneas y escribe
// qué es cada una y su monto. Se ve igual que Transporte o Certificado.
function LineasLibres({ label, textoAgregar, placeholder, field, lineas, onAdd, onUpdate, onRemove, restar = false }) {
  const total = lineas.reduce((a, l) => a + (l.monto > 0 ? l.monto : 0), 0);
  return (
    <div className="extra-cost-block">
      <div className="extra-cost-header">
        <span className="extra-cost-name">{label}</span>
        {lineas.length > 0
          ? <span className="card-amount">{restar && total > 0 ? "-" : ""}{fmt(total)}</span>
          : <span className="not-required-tag">No aplica</span>}
      </div>

      {lineas.map((l, i) => (
        <div className="labor-row" key={i} style={{ flexWrap: "wrap" }}>
          <CampoTexto
            placeholder={placeholder}
            value={l.descripcion}
            onChange={(v) => onUpdate(field, i, "descripcion", v)}
            style={{ flex: "1 1 220px", minWidth: 0 }}
          />
          <div className="labor-input-wrap">
            <span>{restar ? "- S/" : "S/"}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              className="labor-input"
              value={l.monto || ""}
              onChange={(e) => onUpdate(field, i, "monto", e.target.value)}
            />
          </div>
          <button className="del-btn" onClick={() => onRemove(field, i)} aria-label={`Quitar de ${label.toLowerCase()}`}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}

      <div style={{ marginTop: lineas.length ? 8 : 0 }}>
        <button className="add-btn secondary" onClick={() => onAdd(field)}>
          <Plus size={14} /> {textoAgregar}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ITEMS CARD
// ---------------------------------------------------------------------------
const COLORES = {
  compra: { group: "#fcd34d", sub: "#fef3c7", cell: "#fffbeb", strong: "#fde68a", text: "#78350f" },
  venta: { group: "#93c5fd", sub: "#dbeafe", cell: "#eff6ff", strong: "#bfdbfe", text: "#1e3a8a" },
  igv: { group: "#fca5a5", sub: "#fee2e2", cell: "#fef2f2", strong: "#fecaca", text: "#b91c1c" },
  margen: { group: "#86efac", sub: "#dcfce7", cell: "#f0fdf4", text: "#14532d" },
  ok: "#15803d",
  bad: "#b91c1c",
};

const LINEA = "1px solid rgba(15, 23, 42, 0.08)";
const SEPARADOR = "3px solid #ffffff";

// Ancho de la columna "ORDEN" (asa + flechas) que aparece al activar el modo ordenar.
const ANCHO_ORDEN = 84;

const estiloGrupo = (c) => ({
  textAlign: "center",
  padding: "6px 4px",
  fontSize: 10,
  fontWeight: 800,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  background: c.group,
  color: c.text,
  borderLeft: SEPARADOR,
});

const estiloSub = (c, { strong = false } = {}) => ({
  textAlign: "right",
  padding: "5px 6px",
  fontSize: 10,
  fontWeight: strong ? 800 : 700,
  whiteSpace: "nowrap",
  background: strong ? c.strong : c.sub,
  color: c.text,
  borderLeft: LINEA,
  borderTop: LINEA,
});

const estiloCelda = (bg, extra = {}) => ({
  padding: "4px 6px",
  borderLeft: LINEA,
  verticalAlign: "middle",
  background: bg,
  ...extra,
});

const estiloCeldaInicioGrupo = (bg, extra = {}) =>
  estiloCelda(bg, { borderLeft: SEPARADOR, ...extra });

const estiloSoloLectura = (c, extra = {}) =>
  estiloCelda(c.cell, {
    textAlign: "right",
    fontSize: 12,
    color: c.text,
    fontWeight: 600,
    ...extra,
  });

function ItemsCard({ title, cat, items, catalogItems, addItem, addCustomItem, removeItem, moveItem, updateItem, costo, total, onKit }) {
  const [showCols, setShowCols] = useState(esEscritorio);
  const [agregando, setAgregando] = useState(false); // buscador de "Agregar del catálogo" abierto
  const [ordenando, setOrdenando] = useState(false); // modo ordenar (toggle)
  const [drag, setDrag] = useState({ from: null, over: null }); // fila que se arrastra / fila sobre la que está
  const addRef = useRef(null);

  // Filas (por índice) cuyo nombre se está editando a mano, sin tocar el producto del catálogo.
  // El botón que lo activa vive en la columna de acciones, junto al de eliminar.
  const [editandoNombre, setEditandoNombre] = useState(() => new Set());
  const toggleEditarNombre = (i) =>
    setEditandoNombre((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });

  // El modo ordenar solo tiene sentido con 2 o más ítems
  const modoOrden = ordenando && items.length > 1;
  // Con la columna ORDEN visible, las columnas fijas (CANT y nombre) se corren a la derecha
  const izq1 = modoOrden ? { left: ANCHO_ORDEN } : undefined;
  const izq2 = modoOrden ? { left: ANCHO_ORDEN + 60 } : undefined;

  const grupos = useMemo(() => {
    const g = catalogItems.reduce((acc, p) => {
      (acc[p.marca || "General"] ||= []).push(p);
      return acc;
    }, {});
    return Object.fromEntries(
      Object.entries(g)
        .sort(([a], [b]) => a.localeCompare(b, "es"))
        .map(([m, lista]) => [
          m,
          [...lista].sort((x, y) => x.name.localeCompare(y.name, "es", { numeric: true })),
        ])
    );
  }, [catalogItems]);

  const etiqueta = cat === "equipos" ? "equipo" : "accesorio";

  return (
    <div className="card">
      <div className="card-header items-card-header">
        <div className="items-card-title">
          <span className="card-title">{title}</span>
          <button className="btn btn-toggle-cols" onClick={() => setShowCols(!showCols)}>
            {showCols ? <EyeOff size={14} /> : <Eye size={14} />}
            {showCols ? "Ocultar columnas" : "Ver columnas"}
          </button>
          {items.length > 1 && (
            <button
              className={`btn btn-toggle-cols ${modoOrden ? "is-active" : ""}`}
              onClick={() => { setOrdenando(!ordenando); setDrag({ from: null, over: null }); }}
            >
              <ArrowUpDown size={14} />
              {modoOrden ? "Listo" : "Ordenar"}
            </button>
          )}
        </div>
        <div className="items-card-total">
          <span className="card-amount">{fmt(total)}</span>
          {showCols && <span className="card-sub">costo {fmt(costo)}</span>}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="items-empty">Sin {etiqueta}s todavía. Carga un kit o agrégalos uno por uno.</div>
      ) : (
        <>
          <div className="scroll-hint">Desliza horizontalmente para ver todas las columnas →</div>
          <div className="items-scroll">
            <table className="items-table" style={{ minWidth: (showCols ? 1050 : 500) + (modoOrden ? ANCHO_ORDEN : 0) }}>
              <thead>
                {/* Fila 1: grupos. Los colSpan DEBEN coincidir con las columnas de la fila 2 y del cuerpo:
                    compra = 4 | venta = 5 (visible) o 3 (oculto) | margen = 2 */}
                <tr>
                  {modoOrden && (
                    <th rowSpan={2} className="sticky-0" style={{ width: ANCHO_ORDEN, minWidth: ANCHO_ORDEN }}>ORDEN</th>
                  )}
                  <th rowSpan={2} className="sticky-1" style={izq1}>CANT</th>
                  <th rowSpan={2} className="sticky-2" style={{ minWidth: 200, ...izq2 }}>{etiqueta.toUpperCase()}</th>
                  {showCols && <th colSpan={4} style={estiloGrupo(COLORES.compra)}>Costo de compra</th>}
                  <th colSpan={showCols ? 5 : 3} style={estiloGrupo(COLORES.venta)}>Costo de venta</th>
                  {showCols && <th colSpan={2} style={estiloGrupo(COLORES.margen)}>Margen</th>}
                  <th rowSpan={2} className="col-actions"></th>
                </tr>
                {/* Fila 2: columnas */}

                <tr>
                  {/* Costo de compra (4) */}
                  {showCols && <th style={estiloSub(COLORES.compra)}>CU.NETO</th>}
                  {showCols && <th style={estiloSub(COLORES.igv)}>IGV</th>}
                  {showCols && <th style={estiloSub(COLORES.compra)}>CU.TOTAL</th>}
                  {showCols && <th style={estiloSub(COLORES.compra, { strong: true })}>C. TOTAL</th>}

                  {/* Costo de venta: CU.NETO → % MARGEN → IGV UNIT → CU.TOTAL → C. TOTAL (5) */}
                  {showCols && <th style={estiloSub(COLORES.venta)}>CU.NETO</th>}
                  {showCols && <th style={estiloSub(COLORES.venta)}>% MARGEN</th>}

                  {showCols && <th style={estiloSub(COLORES.igv)}>IGV UNIT</th>}
                  <th style={estiloSub(COLORES.venta, { strong: true })}>CU.TOTAL</th>

                  {!showCols && <th style={estiloSub(COLORES.venta)}>% MARGEN</th>}
                  <th style={estiloSub(COLORES.venta)}>C. TOTAL</th>

                  {/* Margen (2) */}
                  {showCols && <th style={estiloSub(COLORES.margen)}>UNIT</th>}
                  {showCols && <th style={estiloSub(COLORES.margen)}>FINAL</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => {
                  const isCustom = !item.pid;
                  const editandoEsteNombre = editandoNombre.has(i);

                  const cuTotalCompra = item.costo || 0;
                  const cuNetoCompra = cuTotalCompra / 1.18;
                  const igvCompra = cuTotalCompra - cuNetoCompra;
                  const cTotalCompra = cuTotalCompra * item.qty;

                  const cuTotalVenta = item.precio || 0;
                  const cuNetoVenta = cuTotalVenta / 1.18;
                  const igvVenta = cuTotalVenta - cuNetoVenta;
                  const cTotalVenta = cuTotalVenta * item.qty;

                  // % MARGEN estilo Excel: es un dato guardado en el ítem (item.margen).
                  // Si el ítem aún no se tocó, sale del precio de catálogo.
                  const margenActual = margenDe(item);
                  const mUnit = cuTotalVenta - cuTotalCompra;
                  const mTotal = cTotalVenta - cTotalCompra;

                  // Clases de la fila mientras se arrastra: la arrastrada se atenúa y
                  // la de destino muestra una línea donde caerá.
                  const claseFila = [
                    drag.from === i ? "dragging" : "",
                    modoOrden && drag.from !== null && drag.over === i && drag.from !== i
                      ? (drag.from > i ? "drop-before" : "drop-after")
                      : "",
                  ].join(" ").trim();

                  // Celda de % MARGEN (se usa en una u otra posición según showCols)
                  const celdaMargenPct = (
                    <td style={estiloCelda(COLORES.venta.cell)}>
                      <CampoNumero
                        className="compact-input"
                        value={Number(margenActual.toFixed(3))}
                        onChange={(v) => updateItem(cat, i, "margen", v)}
                        title={`CU.NETO venta = ${cuTotalCompra.toFixed(2)} × (1 + ${margenActual.toFixed(3)}%) = ${(cuTotalCompra * (1 + margenActual / 100)).toFixed(2)}`}
                      />
                    </td>
                  );
                  return (
                    <tr
                      key={i}
                      className={claseFila || undefined}
                      draggable={modoOrden}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(i));
                        setDrag({ from: i, over: i });
                      }}
                      onDragOver={(e) => {
                        if (drag.from === null) return;
                        e.preventDefault();
                        if (drag.over !== i) setDrag((d) => ({ ...d, over: i }));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (drag.from !== null) moveItem(cat, drag.from, i);
                        setDrag({ from: null, over: null });
                      }}
                      onDragEnd={() => setDrag({ from: null, over: null })}
                    >
                      {modoOrden && (
                        <td className="sticky-0" style={{ width: ANCHO_ORDEN, minWidth: ANCHO_ORDEN }}>
                          <div className="order-cell">
                            <span className="drag-handle" title="Arrastra para ordenar">
                              <GripVertical size={16} />
                            </span>
                            <button
                              className="del-btn"
                              disabled={i === 0}
                              onClick={() => moveItem(cat, i, i - 1)}
                              aria-label="Subir"
                              title="Subir"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              className="del-btn"
                              disabled={i === items.length - 1}
                              onClick={() => moveItem(cat, i, i + 1)}
                              aria-label="Bajar"
                              title="Bajar"
                            >
                              <ArrowDown size={14} />
                            </button>
                          </div>
                        </td>
                      )}

                      {/* <td className="sticky-1" style={izq1}>
                        <input
                          type="number"
                          min="1"
                          className="compact-input qty-input"
                          value={item.qty}
                          onChange={(e) => updateItem(cat, i, "qty", e.target.value)}
                        />
                      </td> */}

                      <td className="sticky-1" style={izq1}>
                        <CampoNumero
                          entero
                          className="compact-input qty-input"
                          value={item.qty}
                          onChange={(v) => updateItem(cat, i, "qty", v)}
                        />
                      </td>

                      <td className="sticky-2" style={izq2}>
                        {isCustom ? (
                          <div className="custom-name-wrap">
                            <span className="custom-name-tag">Nuevo</span>
                            <CampoTexto
                              className="compact-input full"
                              placeholder="Nombre del producto"
                              value={item.name || ""}
                              onChange={(v) => updateItem(cat, i, "name", v)}
                            />
                          </div>
                        ) : editandoEsteNombre ? (
                          <CampoTexto
                            className="compact-input full"
                            placeholder="Nombre del producto"
                            autoFocus
                            value={item.name ?? catalogItems.find((x) => x.id === item.pid)?.name ?? ""}
                            onChange={(v) => updateItem(cat, i, "name", v)}
                            onKeyDown={(e) => e.key === "Enter" && toggleEditarNombre(i)}
                          />
                        ) : (
                          <ProductoSelect
                            value={item.pid}
                            nombre={item.name || catalogItems.find((x) => x.id === item.pid)?.name}
                            grupos={grupos}
                            onChange={(pid) => updateItem(cat, i, "pid", pid)}
                          />
                        )}
                      </td>

                      {/* COSTO DE COMPRA (4) */}
                      {showCols && (
                        <td style={estiloCeldaInicioGrupo(COLORES.compra.cell)}>
                          {/* <input
                            type="number"
                            className="compact-input"
                            step="0.01"
                            value={cuNetoCompra.toFixed(2)}
                            onChange={(e) => updateItem(cat, i, "costo_neto", e.target.value)}
                            title="Editar Neto"
                          /> */}
                          <CampoNumero
                            className="compact-input"
                            value={cuNetoCompra.toFixed(2)}
                            onChange={(v) => updateItem(cat, i, "costo_neto", v)}
                            title="Editar Neto"
                          />
                        </td>
                      )}
                      {showCols && (
                        <td style={estiloSoloLectura(COLORES.igv)}>
                          {igvCompra.toFixed(2)}
                        </td>
                      )}
                      {showCols && (
                        <td style={estiloCelda(COLORES.compra.cell)}>
                          {/* <input
                            type="number"
                            className="compact-input"
                            step="0.01"
                            value={cuTotalCompra.toFixed(2)}
                            onChange={(e) => updateItem(cat, i, "costo", e.target.value)}
                            title="Editar CU Total"
                          /> */}
                          <CampoNumero
                            className="compact-input"
                            value={cuTotalCompra.toFixed(2)}
                            onChange={(v) => updateItem(cat, i, "costo", v)}
                            title="Editar CU Total"
                          />
                        </td>
                      )}
                      {showCols && (
                        <td style={estiloSoloLectura(
                          { cell: COLORES.compra.strong, text: COLORES.compra.text },
                          { fontWeight: 800 }
                        )}>
                          {item.qty > 0 ? cTotalCompra.toFixed(2) : "-"}
                        </td>
                      )}

                      {/* COSTO DE VENTA: CU.NETO → % MARGEN → IGV UNIT → CU.TOTAL → C. TOTAL (5) */}
                      {showCols && (
                        <td style={estiloCeldaInicioGrupo(COLORES.venta.cell)}>
                          {/* <input
                            type="number"
                            className="compact-input"
                            step="0.01"
                            value={cuNetoVenta.toFixed(2)}
                            onChange={(e) => updateItem(cat, i, "precio_neto", e.target.value)}
                            title="Editar Neto Venta"
                          /> */}
                          <CampoNumero
                            className="compact-input"
                            value={cuNetoVenta.toFixed(2)}
                            onChange={(v) => updateItem(cat, i, "precio_neto", v)}
                            title="Editar Neto Venta"
                          />
                        </td>
                      )}
                      {showCols && celdaMargenPct}
                      {showCols && (
                        <td style={estiloSoloLectura(COLORES.igv)}>
                          {igvVenta.toFixed(2)}
                        </td>
                      )}
                      <td style={estiloCelda(COLORES.venta.strong, showCols ? {} : { borderLeft: SEPARADOR })}>
                        {/* <input
                          type="number"
                          className="compact-input hl-venta-input"
                          step="0.01"
                          value={cuTotalVenta.toFixed(2)}
                          onChange={(e) => updateItem(cat, i, "precio", e.target.value)}
                        /> */}
                        <CampoNumero
                          className="compact-input hl-venta-input"
                          value={cuTotalVenta.toFixed(2)}
                          onChange={(v) => updateItem(cat, i, "precio", v)}
                        />
                      </td>
                      {!showCols && celdaMargenPct}
                      <td className="total-cell" style={estiloCelda(COLORES.venta.cell)}>
                        {/* <input
                          type="number"
                          className="compact-input bold-input"
                          step="0.01"
                          value={cTotalVenta.toFixed(2)}
                          onChange={(e) => updateItem(cat, i, "total_venta", e.target.value)}
                        /> */}
                        <CampoNumero
                          className="compact-input bold-input"
                          value={cTotalVenta.toFixed(2)}
                          onChange={(v) => updateItem(cat, i, "total_venta", v)}
                        />
                      </td>

                      {/* MARGEN (2) */}
                      {showCols && (
                        <td style={estiloCeldaInicioGrupo(COLORES.margen.cell, {
                          textAlign: "right",
                          fontSize: 12,
                          fontWeight: 600,
                          color: mUnit < 0 ? COLORES.bad : COLORES.margen.text,
                        })}>
                          {mUnit.toFixed(2)}
                        </td>
                      )}
                      {showCols && (
                        <td style={estiloSoloLectura(COLORES.margen, {
                          fontWeight: 800,
                          color: mTotal < 0 ? COLORES.bad : COLORES.ok,
                        })}>
                          {mTotal.toFixed(2)}
                        </td>
                      )}

                      <td className="col-actions">
                        {!isCustom && (
                          <button
                            className="del-btn"
                            onClick={() => toggleEditarNombre(i)}
                            aria-label={editandoEsteNombre ? "Terminar de editar nombre" : "Editar nombre del producto"}
                            title={editandoEsteNombre ? "Listo" : "Editar nombre"}
                          >
                            {editandoEsteNombre ? <Check size={16} /> : <Pencil size={16} />}
                          </button>
                        )}
                        <button className="del-btn" onClick={() => removeItem(cat, i)} aria-label="Eliminar">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="items-footer">
        {catalogItems.length > 0 && (
          <>
            <button ref={addRef} className="add-btn" onClick={() => setAgregando((v) => !v)}>
              <Plus size={14} /> Agregar {etiqueta}
            </button>
            {agregando && (
              <BuscadorProductos
                anchorEl={addRef.current}
                grupos={grupos}
                onElegir={(pid) => { addItem(cat, pid); setAgregando(false); }}
                onCustom={() => { addCustomItem(cat); setAgregando(false); }}
                onCerrar={() => setAgregando(false)}
              />
            )}
          </>
        )}
        <button className="add-btn secondary" onClick={() => addCustomItem(cat)}>
          <Plus size={14} /> Agregar producto nuevo
        </button>
        {items.length === 0 && onKit && (
          <button className="add-btn secondary" onClick={onKit}>
            <Zap size={14} /> Cargar desde kit
          </button>
        )}
      </div>
    </div>
  );
}