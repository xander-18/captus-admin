import { useEffect, useRef } from "react";

// Para comparar versiones ignoramos lo que asigna el sistema (número y estado)
const claveDe = (q) => JSON.stringify({ ...q, numero: "", status: "" });

// ── Texto del aviso: qué se deshizo / rehizo ──
const ETIQUETAS = {
  cliente: "Cliente", proyecto: "Proyecto", atencion: "Atención", direccion: "Dirección", ruc: "DNI / RUC",
  laborValue: "Instalación (monto)", laborApproval: "Instalación (confirmación)", laborModo: "Instalación (modo)",
  laborItems: "Ítems de instalación", laborPersonalizado: "Instalación personalizada",
  laborTitulo: "Título de instalación", laborDescripcion: "Descripción de instalación",
  transporte: "Transporte", certificado: "Certificado",
  serviciosAdicionales: "Servicios adicionales", descuentos: "Descuentos",
  nota: "Nota", garantia: "Garantía", aplicarIgv: "IGV", ajusteGlobal: "Ajuste", kitOrigen: "Kit",
};
const CAMPOS_ITEM = { qty: "cantidad", costo: "costo", precio: "precio", margen: "margen", name: "nombre", pid: "producto" };

function describirCambio(a, b) {
  const out = [];
  for (const k in ETIQUETAS) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(ETIQUETAS[k]);
  for (const [cat, nom] of [["equipos", "Equipo"], ["accesorios", "Accesorio"]]) {
    const la = a.items?.[cat] || [], lb = b.items?.[cat] || [];
    if (la.length !== lb.length) {
      out.push(`${nom}s ${lb.length > la.length ? "+" : "−"}${Math.abs(lb.length - la.length)}`);
      continue;
    }
    lb.forEach((it, i) => {
      const campos = Object.keys(CAMPOS_ITEM).filter((f) => JSON.stringify(la[i]?.[f]) !== JSON.stringify(it[f]));
      if (campos.length) out.push(`${nom} ${i + 1} · ${campos.map((f) => CAMPOS_ITEM[f]).join(", ")}`);
    });
  }
  if (!out.length) return "cambio";
  return out.length > 3 ? `${out.slice(0, 3).join(" · ")} y ${out.length - 3} más` : out.join(" · ");
}

// ── Resaltar en pantalla lo que cambió ──
const SEL_CAMPOS = "#viewEditor .editor input, #viewEditor .editor textarea, #viewEditor .editor .ps-trigger-txt";
const valorDe = (el) =>
  el.type === "checkbox" ? String(el.checked) : el.matches("input,textarea") ? el.value : el.textContent;

function leerPantalla() {
  const campos = [...document.querySelectorAll(SEL_CAMPOS)].map((el) => ({ el, v: valorDe(el) }));

  const tarjetas = new Map();
  document.querySelectorAll("#viewEditor .editor .card").forEach((c, i) => {
    const t = c.querySelector(".card-title")?.textContent || `tarjeta-${i}`;
    tarjetas.set(t, { el: c, texto: [...c.querySelectorAll("input,textarea,.ps-trigger-txt")].map(valorDe).join("¦") });
  });

  const resumen = new Map();
  const veces = {};
  document.querySelectorAll("#viewEditor .summary-line").forEach((l) => {
    const sp = l.querySelectorAll(":scope > span");
    const et = sp[0]?.textContent || "";
    veces[et] = (veces[et] || 0) + 1;
    resumen.set(`${et}#${veces[et]}`, { el: l, texto: sp[sp.length - 1]?.textContent ?? "" });
  });

  return { campos, tarjetas, resumen };
}

const parpadear = (el) => {
  el.classList.remove("flash-cambio");
  void el.offsetWidth;
  el.classList.add("flash-cambio");
  setTimeout(() => el.classList.remove("flash-cambio"), 1800);
};

function resaltarCambios(antes) {
  const ahora = leerPantalla();
  const principales = [];

  if (antes.campos.length === ahora.campos.length) {
    ahora.campos.forEach((c, i) => {
      if (c.v !== antes.campos[i].v) principales.push(c.el.closest(".ps-trigger") || c.el);
    });
  } else {
    ahora.tarjetas.forEach((t, k) => {
      if (antes.tarjetas.get(k)?.texto !== t.texto) principales.push(t.el);
    });
  }

  const lineas = [];
  ahora.resumen.forEach((r, k) => {
    if (antes.resumen.get(k)?.texto !== r.texto) lineas.push(r.el);
  });

  [...principales, ...lineas].forEach(parpadear);
  principales[0]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
}

// ---------------------------------------------------------------------------
// HOOK: Ctrl+G guardar · Ctrl+Z deshacer · Ctrl+Y (o Ctrl+Shift+Z) rehacer
// ---------------------------------------------------------------------------
export default function useAtajosEditor({ quote, setQuote, enEditor, bloqueado, onGuardar, onAviso }) {
  const quoteRef = useRef(quote);
  quoteRef.current = quote;

  const hist = useRef({ past: [], future: [], ultimo: null, clave: "", timer: null });

  // Se llama al abrir una cotización: empieza un historial nuevo
  const reiniciar = (q) => {
    const h = hist.current;
    clearTimeout(h.timer);
    h.past = []; h.future = []; h.ultimo = q; h.clave = claveDe(q);
  };

  // Registra los cambios en bloques de 600 ms (un Ctrl+Z deshace "lo último que escribí")
  useEffect(() => {
    if (!enEditor) return;
    const h = hist.current;
    if (h.ultimo === null) { reiniciar(quote); return; }

    if (claveDe(quote) === h.clave) {
      clearTimeout(h.timer);
      h.ultimo = quote;
      return;
    }
    h.future = [];
    clearTimeout(h.timer);
    h.timer = setTimeout(() => {
      h.past.push(h.ultimo);
      if (h.past.length > 100) h.past.shift();
      h.ultimo = quoteRef.current;
      h.clave = claveDe(quoteRef.current);
    }, 600);
  }, [quote, enEditor]); // eslint-disable-line react-hooks/exhaustive-deps

  const aplicar = (nuevo, actual, verbo) => {
    const a = document.activeElement;
    if (a && a !== document.body) a.blur(); // los campos numéricos se resincronizan al soltar el foco
    const antes = leerPantalla();
    setQuote(nuevo);
    onAviso(`${verbo} · ${describirCambio(actual, nuevo)}`);
    setTimeout(() => resaltarCambios(antes), 80);
  };

  const deshacer = () => {
    const h = hist.current;
    clearTimeout(h.timer);
    const cur = quoteRef.current;
    const pendiente = claveDe(cur) !== h.clave;
    if (!pendiente && !h.past.length) return;
    h.future.push(cur);
    const snap = pendiente ? h.ultimo : h.past.pop();
    const nuevo = { ...snap, numero: cur.numero, status: cur.status };
    h.ultimo = nuevo; h.clave = claveDe(nuevo);
    aplicar(nuevo, cur, "Deshecho");
  };

  const rehacer = () => {
    const h = hist.current;
    if (!h.future.length) return;
    clearTimeout(h.timer);
    const cur = quoteRef.current;
    h.past.push(h.ultimo);
    const snap = h.future.pop();
    const nuevo = { ...snap, numero: cur.numero, status: cur.status };
    h.ultimo = nuevo; h.clave = claveDe(nuevo);
    aplicar(nuevo, cur, "Rehecho");
  };

  // Siempre se llama a la versión más reciente de cada función
  const ult = useRef({});
  ult.current = { deshacer, rehacer, onGuardar };

  useEffect(() => {
    if (!enEditor || bloqueado) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();

      if (k === "g") {
        e.preventDefault();
        if (!e.repeat) ult.current.onGuardar();
        return;
      }
      if (e.target.closest?.(".ps-panel")) return; // en el buscador de productos, comportamiento normal

      if (k === "z" && !e.shiftKey) { e.preventDefault(); ult.current.deshacer(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); ult.current.rehacer(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enEditor, bloqueado]);

  return { reiniciar };
}