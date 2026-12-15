// src/pages/Catalogo.jsx
// Catálogo editable: equipos, accesorios y kits.
// Lo que se guarda aquí es lo que leen las cotizaciones (GET /api/catalogo).
//
// Forma de un kit (la misma que ya usan las cotizaciones):
// { id, name, categoria, laborValue?, precioReferencia?, nota?,
//   items:      { equipos: [{ pid, qty }], accesorios: [{ pid, qty }] },
//   opcionales: { equipos: [{ pid, qty }], accesorios: [{ pid, qty }] } }
//
// Los estilos están en ./Catalogo.css (prefijo cg-), no hay que tocar el CSS global.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Plus, Minus, Search, X, Trash2, ChevronDown, ImagePlus } from 'lucide-react';
import {
  getCatalogo,
  putCatalogoProducto,
  deleteCatalogoProducto,
  putCatalogoKit,
  deleteCatalogoKit,
  subirImagenProducto,
} from '../api';


const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
/* ───────────── Utilidades ───────────── */

const TIPOS = {
  equipo: { plural: 'Equipos', singular: 'equipo' },
  accesorio: { plural: 'Accesorios', singular: 'accesorio' },
};

const money = (n) =>
  'S/ ' +
  (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const slug = (s) =>
  norm(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);

// Genera un id que no choque con los existentes
function idUnico(base, usados) {
  const b = base || 'item';
  let id = b;
  let n = 2;
  while (usados.has(id)) id = `${b}-${n++}`;
  return id;
}

// Busca por varias palabras en cualquier orden: "camara hik" encuentra "Cámara bala HIKVISION"
const coincide = (texto, consulta) => {
  const palabras = norm(consulta).split(/\s+/).filter(Boolean);
  const t = norm(texto);
  return palabras.every((p) => t.includes(p));
};

const margenPct = (costo, precio) =>
  Number(precio) > 0 ? ((Number(precio) - Number(costo)) / Number(precio)) * 100 : null;

// Sin costo no hay margen real (daría 100 %), así que se muestra un guion
function Margen({ costo, precio }) {
  const m = margenPct(costo, precio);
  if (m == null || !(Number(costo) > 0)) return <span className="cg-pill none">—</span>;
  const nivel = m < 0 ? 'bad' : m < 15 ? 'mid' : 'ok';
  return <span className={`cg-pill ${nivel}`}>{m.toFixed(0)}%</span>;
}

/* ── Imágenes: se guardan como archivo en el servidor, la BD solo guarda el nombre ── */

// Si entran desde otras PCs de la red, cambia localhost por la IP del servidor
const urlImg = (n) => `${API_URL}/uploads/catalogo/${n}`;

// Reduce la foto a máx. 800px y la convierte a JPEG liviano
function reducirImagen(file, max = 800) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo procesar la imagen'))), 'image/jpeg', 0.82);
    };
    img.onerror = () => reject(new Error('Imagen no válida'));
    img.src = url;
  });
}

/* ── Kits: conversión entre la forma guardada y filas planas para editar ── */

const SECCION = { equipo: 'equipos', accesorio: 'accesorios' };

function kitAFilas(kit) {
  const filas = [];
  for (const grupo of ['items', 'opcionales']) {
    for (const tipo of ['equipo', 'accesorio']) {
      for (const r of kit?.[grupo]?.[SECCION[tipo]] ?? []) {
        filas.push({ grupo, tipo, pid: r.pid, qty: Number(r.qty) || 1 });
      }
    }
  }
  return filas;
}

function filasAKit(filas) {
  const out = {
    items: { equipos: [], accesorios: [] },
    opcionales: { equipos: [], accesorios: [] },
  };
  for (const f of filas) {
    out[f.grupo][SECCION[f.tipo]].push({ pid: f.pid, qty: Number(f.qty) || 1 });
  }
  return out;
}

// ¿El kit usa este producto (en incluidos u opcionales)?
const kitUsa = (kit, p) => kitAFilas(kit).some((f) => f.tipo === p.tipo && f.pid === p.id);

// Costo / venta de los productos incluidos (sin opcionales) y cantidad de ítems
function resumenKit(kit, mapa) {
  let costo = 0;
  let precio = 0;
  let n = 0;
  let opc = 0;
  for (const tipo of ['equipo', 'accesorio']) {
    for (const r of kit.items?.[SECCION[tipo]] ?? []) {
      n++;
      const p = mapa.get(`${tipo}:${r.pid}`);
      if (!p) continue;
      const qty = Number(r.qty) || 1;
      costo += p.costo * qty;
      precio += p.precio * qty;
    }
    opc += (kit.opcionales?.[SECCION[tipo]] ?? []).length;
  }
  return { costo, precio, n, opc };
}

/* ── Productos: "incluye" se guarda como pares [cantidad, texto] ── */

const esPar = (x) => Array.isArray(x) && x.length === 2;

const incluyeATexto = (arr) =>
  (arr ?? []).map((x) => (esPar(x) ? `${x[0]}x ${x[1]}` : `1x ${x}`)).join('\n');

const textoAIncluye = (t) =>
  t
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
      return m ? [Number(m[1]), m[2].trim()] : [1, l];
    });

/* ───────────── Piezas pequeñas compartidas ───────────── */

// Ventana: se cierra con Esc, con la X o tocando fuera
function Ventana({ titulo, ancho, onClose, pie, children }) {
  useEffect(() => {
    const alTeclear = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [onClose]);

  return (
    <div className="cg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`cg-modal ${ancho ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="cg-m-head">
          <div className="cg-m-title">{titulo}</div>
          <button className="cg-m-x" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="cg-m-body">{children}</div>
        <div className="cg-m-foot">{pie}</div>
      </div>
    </div>
  );
}

// Campo de texto que sugiere valores ya usados (marca, unidad, categoría), pero deja escribir uno nuevo
function Combo({ value, onChange, opciones, placeholder }) {
  const [abierto, setAbierto] = useState(false);
  const t = norm(value);
  const lista = opciones.filter((o) => norm(o).includes(t) && norm(o) !== t);

  return (
    <div className="cg-combo">
      <input
        className="cg-input"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setAbierto(true);
        }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setAbierto(false)}
      />
      {abierto && lista.length > 0 && (
        <div className="cg-combo-list">
          {lista.map((o) => (
            <button
              type="button"
              key={o}
              className="cg-combo-op"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(o);
                setAbierto(false);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Botón de + / − para cantidades
function Cantidad({ value, onChange }) {
  const n = Math.max(1, Number(value) || 1);
  return (
    <div className="cg-step">
      <button type="button" onClick={() => onChange(n - 1)} disabled={n <= 1} aria-label="Menos">
        <Minus size={14} />
      </button>
      <input
        type="number"
        min="1"
        step="1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onChange(n)}
        aria-label="Cantidad"
      />
      <button type="button" onClick={() => onChange(n + 1)} aria-label="Más">
        <Plus size={14} />
      </button>
    </div>
  );
}

// Buscador para agregar un producto a un kit: escribes, tocas y se agrega
function AgregarProducto({ productos, onAdd, placeholder }) {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);

  const resultados = useMemo(() => {
    if (!q.trim()) return [];
    return productos
      .filter((p) => coincide(`${p.name} ${p.codigo ?? ''} ${p.marca ?? ''}`, q))
      .slice(0, 30);
  }, [q, productos]);

  return (
    <div className="cg-add">
      <Search size={16} />
      <input
        className="cg-input"
        value={q}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setAbierto(true)}
        onBlur={() => setAbierto(false)}
      />
      {abierto && q.trim() && (
        <div className="cg-add-list">
          {resultados.length === 0 ? (
            <div className="cg-add-none">No hay productos con “{q.trim()}”</div>
          ) : (
            resultados.map((p) => (
              <button
                type="button"
                key={`${p.tipo}:${p.id}`}
                className="cg-add-op"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onAdd(p);
                  setQ('');
                }}
              >
                <div>
                  <b>{p.name}</b>
                  <small>{[TIPOS[p.tipo].singular, p.marca].filter(Boolean).join(', ')}</small>
                </div>
                <span>{money(p.precio)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────── Ventana: producto ───────────── */

function ProductoModal({ tipo, item, idsUsados, marcas, unidades, onClose, onSave }) {
  const editando = !!item;
  // Si "incluye" viene en un formato desconocido no lo tocamos
  const incluyeEditable =
    !item?.incluye ||
    (Array.isArray(item.incluye) && item.incluye.every((x) => esPar(x) || typeof x === 'string'));

  const [f, setF] = useState({
    name: item?.name ?? '',
    codigo: item?.codigo ?? '',
    marca: item?.marca ?? '',
    unidad: item?.unidad ?? '',
    costo: item?.costo ?? '',
    precio: item?.precio ?? '',
    nota: item?.nota ?? '',
    incluye: incluyeEditable ? incluyeATexto(item?.incluye) : '',
  });
  const [foto, setFoto] = useState(null);
  const [preview, setPreview] = useState(item?.imagen ? urlImg(item.imagen) : '');
  // "Más opciones" arranca abierto solo si el producto ya tiene algo ahí
  const [mas, setMas] = useState(
    () => !!(item && (item.codigo || item.unidad || item.nota || item.imagen || item.incluye?.length))
  );
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setVal = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  const elegirFoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setError('');
      const blob = await reducirImagen(file);
      setFoto(blob);
      setPreview(URL.createObjectURL(blob));
    } catch (err) {
      setError(err.message);
    }
  };

  const enviar = async () => {
    const costo = f.costo === '' ? 0 : Number(f.costo);
    const precio = Number(f.precio);
    if (!f.name.trim()) return setError('Escribe el nombre del producto');
    if (f.precio === '' || !Number.isFinite(precio) || precio < 0) return setError('Escribe el precio de venta');
    if (!Number.isFinite(costo) || costo < 0) return setError('El costo no es válido');

    const lista = textoAIncluye(f.incluye);
    const body = {
      name: f.name.trim(),
      codigo: f.codigo.trim(),
      marca: f.marca.trim(),
      unidad: f.unidad.trim(),
      costo,
      precio,
      nota: f.nota.trim(),
      incluye: incluyeEditable ? (lista.length ? lista : null) : item.incluye,
    };
    const id = editando ? item.id : idUnico(slug(f.name), idsUsados);

    try {
      setGuardando(true);
      setError('');
      await onSave(tipo, id, body, foto);
    } catch (e) {
      setError(e.message || 'No se pudo guardar');
      setGuardando(false);
    }
  };

  const costoN = f.costo === '' ? 0 : Number(f.costo);
  const precioN = Number(f.precio);

  return (
    <Ventana
      titulo={`${editando ? 'Editar' : 'Nuevo'} ${TIPOS[tipo].singular}`}
      onClose={onClose}
      pie={
        <>
          <button className="cg-btn" onClick={onClose}>Cancelar</button>
          <button className="cg-btn primary" onClick={enviar} disabled={guardando}>
            {guardando && <span className="cg-spinner" />} Guardar
          </button>
        </>
      }
    >
      <div
        style={{ display: 'contents' }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'file') enviar();
        }}
      >
        <div className="cg-field">
          <label>Nombre</label>
          <input className="cg-input" value={f.name} onChange={set('name')} autoFocus placeholder="Ej. Cámara bala 2MP" />
        </div>

        <div className="cg-field">
          <label>Marca <span className="cg-opt">(opcional)</span></label>
          <Combo value={f.marca} onChange={setVal('marca')} opciones={marcas} placeholder="Ej. HIKVISION" />
        </div>

        <div className="cg-two">
          <div className="cg-field">
            <label>Costo (S/) <span className="cg-opt">(lo que te cuesta)</span></label>
            <input className="cg-input" type="number" min="0" step="0.01" value={f.costo} onChange={set('costo')} placeholder="0.00" />
          </div>
          <div className="cg-field">
            <label>Precio de venta (S/)</label>
            <input className="cg-input" type="number" min="0" step="0.01" value={f.precio} onChange={set('precio')} placeholder="0.00" />
          </div>
        </div>

        <div className="cg-gain">
          {precioN > 0 && costoN > 0 ? (
            <>
              Ganas <b>{money(precioN - costoN)}</b> por unidad <Margen costo={costoN} precio={precioN} />
            </>
          ) : (
            'Con el costo y el precio verás cuánto ganas.'
          )}
        </div>

        <div>
          <button type="button" className={`cg-more ${mas ? 'open' : ''}`} onClick={() => setMas((v) => !v)} aria-expanded={mas}>
            {mas ? 'Ocultar opciones' : 'Más opciones: código, foto, nota…'}
            <ChevronDown size={16} />
          </button>

          {mas && (
            <div className="cg-more-body">
              <div className="cg-two">
                <div className="cg-field">
                  <label>Código</label>
                  <input className="cg-input" value={f.codigo} onChange={set('codigo')} placeholder="Ej. DS-2CE16D0T" />
                </div>
                <div className="cg-field">
                  <label>Unidad</label>
                  <Combo value={f.unidad} onChange={setVal('unidad')} opciones={unidades} placeholder="und, m, rollo…" />
                </div>
              </div>

              <div className="cg-field">
                <label>Foto</label>
                <div className="cg-photo">
                  <div className="cg-photo-box">
                    {preview ? <img src={preview} alt="" /> : <ImagePlus size={22} />}
                  </div>
                  <label className="cg-btn">
                    <input type="file" accept="image/*" className="cg-file" onChange={elegirFoto} />
                    {preview ? 'Cambiar foto' : 'Subir foto'}
                  </label>
                </div>
              </div>

              <div className="cg-field">
                <label>Nota</label>
                <input className="cg-input" value={f.nota} onChange={set('nota')} placeholder="Aparece junto al producto en la cotización" />
              </div>

              {incluyeEditable && (
                <div className="cg-field">
                  <label>Qué incluye</label>
                  <textarea
                    className="cg-textarea"
                    rows={4}
                    value={f.incluye}
                    onChange={set('incluye')}
                    placeholder={'1x Fuente 12V 2A\n2x Pulsador'}
                  />
                  <span className="cg-hint">Una línea por ítem, con la cantidad al inicio.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {error && <div className="cg-m-error">{error}</div>}
      </div>
    </Ventana>
  );
}

/* ───────────── Ventana: kit ───────────── */

function KitModal({ kit, productos, mapa, idsUsados, categorias, onClose, onSave }) {
  const editando = !!kit;

  const [name, setName] = useState(kit?.name ?? '');
  const [categoria, setCategoria] = useState(kit?.categoria ?? '');
  const [labor, setLabor] = useState(kit?.laborValue ?? '');
  const [refPrecio, setRefPrecio] = useState(kit?.precioReferencia ?? '');
  const [nota, setNota] = useState(kit?.nota ?? '');
  const [filas, setFilas] = useState(() => kitAFilas(kit));
  const [mas, setMas] = useState(() => !!(kit && (kit.laborValue != null || kit.precioReferencia != null || kit.nota)));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const resumen = useMemo(() => resumenKit(filasAKit(filas), mapa), [filas, mapa]);

  // Si ya está en esa lista, suma 1 en vez de repetir la fila
  const agregar = (grupo, p) =>
    setFilas((arr) => {
      const i = arr.findIndex((f) => f.grupo === grupo && f.tipo === p.tipo && f.pid === p.id);
      if (i >= 0) return arr.map((f, j) => (j === i ? { ...f, qty: (Number(f.qty) || 1) + 1 } : f));
      return [...arr, { grupo, tipo: p.tipo, pid: p.id, qty: 1 }];
    });
  const setQty = (idx, v) => setFilas((arr) => arr.map((f, i) => (i === idx ? { ...f, qty: v === '' ? '' : Math.max(1, Number(v) || 1) } : f)));
  const quitar = (idx) => setFilas((arr) => arr.filter((_, i) => i !== idx));

  const enviar = async () => {
    if (!name.trim()) return setError('Escribe el nombre del kit');
    if (labor !== '' && !(Number(labor) >= 0)) return setError('La mano de obra no es válida');
    if (refPrecio !== '' && !(Number(refPrecio) >= 0)) return setError('El precio de referencia no es válido');

    // Se parte del kit original para no perder ningún campo que este editor no muestre
    const datos = { ...(kit ?? {}), name: name.trim(), categoria: categoria.trim(), ...filasAKit(filas) };
    if (labor !== '') datos.laborValue = Number(labor); else delete datos.laborValue;
    if (refPrecio !== '') datos.precioReferencia = Number(refPrecio); else delete datos.precioReferencia;
    if (nota.trim()) datos.nota = nota.trim(); else delete datos.nota;
    delete datos.id;

    const id = editando ? kit.id : idUnico(slug(name), idsUsados);

    try {
      setGuardando(true);
      setError('');
      await onSave(id, datos);
    } catch (e) {
      setError(e.message || 'No se pudo guardar');
      setGuardando(false);
    }
  };

  const renderFila = (f, idx) => {
    const p = mapa.get(`${f.tipo}:${f.pid}`);
    return (
      <div className="cg-line" key={idx}>
        <div className="cg-line-txt">
          {p ? (
            <>
              <div className="cg-line-name">{p.name}</div>
              <div className="cg-line-sub">{[TIPOS[f.tipo].singular, p.marca].filter(Boolean).join(', ')}</div>
            </>
          ) : (
            <>
              <div className="cg-line-name missing">{f.pid}</div>
              <div className="cg-line-sub">Ya no existe en el catálogo. Quítalo o cámbialo.</div>
            </>
          )}
        </div>
        <Cantidad value={f.qty} onChange={(v) => setQty(idx, v)} />
        <button className="cg-icon-btn" onClick={() => quitar(idx)} aria-label="Quitar del kit">
          <Trash2 size={16} />
        </button>
      </div>
    );
  };

  const renderSeccion = (grupo, titulo, ayuda) => {
    const delGrupo = filas.map((f, idx) => [f, idx]).filter(([f]) => f.grupo === grupo);
    return (
      <div className="cg-sec">
        <div className="cg-sec-head">
          <div className="cg-sec-title">{titulo}</div>
          <div className="cg-sec-sub">{ayuda}</div>
        </div>
        <div className="cg-lines">
          {delGrupo.length === 0 ? (
            <div className="cg-lines-empty">Todavía no hay productos.</div>
          ) : (
            delGrupo.map(([f, idx]) => renderFila(f, idx))
          )}
        </div>
        <AgregarProducto productos={productos} onAdd={(p) => agregar(grupo, p)} placeholder="Buscar un equipo o accesorio para agregar…" />
      </div>
    );
  };

  return (
    <Ventana
      titulo={editando ? 'Editar kit' : 'Nuevo kit'}
      ancho
      onClose={onClose}
      pie={
        <>
          <button className="cg-btn" onClick={onClose}>Cancelar</button>
          <button className="cg-btn primary" onClick={enviar} disabled={guardando}>
            {guardando && <span className="cg-spinner" />} Guardar
          </button>
        </>
      }
    >
      <div className="cg-two">
        <div className="cg-field">
          <label>Nombre del kit</label>
          <input className="cg-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Ej. Kit alarma RF3 SMART" />
        </div>
        <div className="cg-field">
          <label>Categoría <span className="cg-opt">(opcional)</span></label>
          <Combo value={categoria} onChange={setCategoria} opciones={categorias} placeholder="Ej. Alarmas" />
        </div>
      </div>

      {renderSeccion('items', 'Qué trae el kit', 'Va siempre en la cotización')}
      {renderSeccion('opcionales', 'Opcionales', 'Se pueden sumar al cotizar')}

      <div className="cg-sum">
        <div><span>Costo</span><b>{money(resumen.costo)}</b></div>
        <div><span>Venta</span><b>{money(resumen.precio)}</b></div>
        <div><span>Margen</span><b><Margen costo={resumen.costo} precio={resumen.precio} /></b></div>
      </div>
      <div className="cg-sum-note">Solo cuenta lo que trae el kit, sin opcionales ni mano de obra.</div>

      <div>
        <button type="button" className={`cg-more ${mas ? 'open' : ''}`} onClick={() => setMas((v) => !v)} aria-expanded={mas}>
          {mas ? 'Ocultar opciones' : 'Más opciones: mano de obra, nota…'}
          <ChevronDown size={16} />
        </button>
        {mas && (
          <div className="cg-more-body">
            <div className="cg-two">
              <div className="cg-field">
                <label>Mano de obra (S/)</label>
                <input className="cg-input" type="number" min="0" step="0.01" value={labor} onChange={(e) => setLabor(e.target.value)} placeholder="0.00" />
              </div>
              <div className="cg-field">
                <label>Precio de referencia (S/)</label>
                <input className="cg-input" type="number" min="0" step="0.01" value={refPrecio} onChange={(e) => setRefPrecio(e.target.value)} placeholder="0.00" />
              </div>
            </div>
            <div className="cg-field">
              <label>Nota</label>
              <input className="cg-input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Aclaración que acompaña al kit" />
            </div>
          </div>
        )}
      </div>

      {error && <div className="cg-m-error">{error}</div>}
    </Ventana>
  );
}

/* ───────────── Vista principal ───────────── */

export default function Catalogo() {
  const [data, setData] = useState({ productos: [], kits: [] });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('equipo'); // equipo | accesorio | kit
  const [q, setQ] = useState('');
  const [marca, setMarca] = useState('');
  const [modal, setModal] = useState(null); // { kind: 'producto'|'kit', tipo?, item? }
  const [toast, setToast] = useState(null);

  const avisar = useCallback((msg, kind = 'success') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  }, []);

  const cargar = useCallback(async () => {
    try {
      setError('');
      const d = await getCatalogo();
      setData({ productos: d.productos ?? [], kits: d.kits ?? [] });
    } catch (e) {
      setError(e.message || 'No se pudo cargar el catálogo');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const esKit = tab === 'kit';
  const mapa = useMemo(() => new Map(data.productos.map((p) => [`${p.tipo}:${p.id}`, p])), [data.productos]);
  const porTipo = useMemo(
    () => ({
      equipo: data.productos.filter((p) => p.tipo === 'equipo'),
      accesorio: data.productos.filter((p) => p.tipo === 'accesorio'),
    }),
    [data.productos]
  );
  const lista = esKit ? data.kits : porTipo[tab];

  const ordenar = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const marcas = useMemo(() => ordenar(data.productos.map((p) => p.marca)), [data.productos]);
  const unidades = useMemo(
    () => [...new Set(['und', 'm', ...data.productos.map((p) => p.unidad).filter(Boolean)])],
    [data.productos]
  );
  const categorias = useMemo(() => ordenar(data.kits.map((k) => k.categoria)), [data.kits]);
  const marcasTab = useMemo(
    () => (esKit ? [] : ordenar(porTipo[tab].map((p) => p.marca))),
    [esKit, porTipo, tab]
  );

  const filtrados = useMemo(
    () =>
      lista.filter((x) => {
        if (!esKit && marca && x.marca !== marca) return false;
        if (!q.trim()) return true;
        const texto = esKit
          ? `${x.name} ${x.categoria ?? ''}`
          : `${x.name} ${x.codigo ?? ''} ${x.marca ?? ''} ${x.nota ?? ''}`;
        return coincide(texto, q);
      }),
    [lista, q, marca, esKit]
  );

  /* ── Acciones ── */

  const guardarProducto = async (tipo, id, body, foto) => {
    await putCatalogoProducto(tipo, id, body);
    if (foto) await subirImagenProducto(tipo, id, foto);
    await cargar();
    setModal(null);
    avisar('Producto guardado');
  };

  const borrarProducto = async (p) => {
    const enKits = data.kits.filter((k) => kitUsa(k, p));
    const aviso = enKits.length
      ? `\n\nOjo: está en ${enKits.length} kit(s): ${enKits.map((k) => k.name).join(', ')}.`
      : '';
    if (!window.confirm(`¿Eliminar "${p.name}" del catálogo?${aviso}`)) return;
    try {
      await deleteCatalogoProducto(p.tipo, p.id);
      await cargar();
      avisar('Producto eliminado');
    } catch (e) {
      avisar(e.message || 'No se pudo eliminar', 'err');
    }
  };

  const guardarKit = async (id, datos) => {
    await putCatalogoKit(id, datos);
    await cargar();
    setModal(null);
    avisar('Kit guardado');
  };

  const borrarKit = async (k) => {
    if (!window.confirm(`¿Eliminar el kit "${k.name}"?`)) return;
    try {
      await deleteCatalogoKit(k.id);
      await cargar();
      avisar('Kit eliminado');
    } catch (e) {
      avisar(e.message || 'No se pudo eliminar', 'err');
    }
  };

  const nuevo = () => setModal(esKit ? { kind: 'kit' } : { kind: 'producto', tipo: tab });

  const cambiarTab = (t) => {
    setTab(t);
    setMarca('');
    setQ('');
  };

  // La fila entera abre la edición; el tacho borra sin abrirla
  const abrible = (alAbrir) => ({
    role: 'button',
    tabIndex: 0,
    onClick: alAbrir,
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        alAbrir();
      }
    },
  });

  const textoNuevo = esKit ? 'Nuevo kit' : `Nuevo ${TIPOS[tab].singular}`;
  const nombreLista = esKit ? 'kits' : TIPOS[tab].plural.toLowerCase();

  /* ── Render ── */

  return (
    <div className="cg-page">
      <div className="cg-head">
        <div className="cg-brand">
          <div className="cg-brand-ico"><Package size={20} /></div>
          <div>
            <h1>Catálogo</h1>
            <p>Equipos, accesorios y kits que aparecen en las cotizaciones</p>
          </div>
        </div>
        <button className="cg-btn primary" onClick={nuevo} disabled={cargando}>
          <Plus size={16} /> {textoNuevo}
        </button>
      </div>

      {error && (
        <div className="cg-banner">
          <span>{error}</span>
          <button className="cg-btn" onClick={cargar}>Reintentar</button>
        </div>
      )}

      <div className="cg-tabs" role="tablist">
        {[
          ['equipo', 'Equipos', porTipo.equipo.length],
          ['accesorio', 'Accesorios', porTipo.accesorio.length],
          ['kit', 'Kits', data.kits.length],
        ].map(([clave, nombre, n]) => (
          <button
            key={clave}
            role="tab"
            aria-selected={tab === clave}
            className={`cg-tab ${tab === clave ? 'on' : ''}`}
            onClick={() => cambiarTab(clave)}
          >
            {nombre} <span>{n}</span>
          </button>
        ))}
      </div>

      <div className="cg-card">
        <div className="cg-toolbar">
          <div className="cg-search">
            <Search size={16} />
            <input
              className="cg-input"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={esKit ? 'Buscar kit…' : 'Buscar por nombre, código o marca…'}
              aria-label="Buscar"
            />
            {q && (
              <button className="cg-search-x" onClick={() => setQ('')} aria-label="Borrar búsqueda">
                <X size={15} />
              </button>
            )}
          </div>
          {!esKit && marcasTab.length > 0 && (
            <select className="cg-select" value={marca} onChange={(e) => setMarca(e.target.value)} aria-label="Filtrar por marca">
              <option value="">Todas las marcas</option>
              {marcasTab.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          )}
          {!cargando && (
            <div className="cg-count">
              {filtrados.length === lista.length
                ? `${lista.length} ${nombreLista}`
                : `${filtrados.length} de ${lista.length} ${nombreLista}`}
            </div>
          )}
        </div>

        {cargando ? (
          <div className="cg-empty"><p>Cargando catálogo…</p></div>
        ) : filtrados.length === 0 ? (
          <div className="cg-empty">
            <div className="cg-empty-ico"><Package size={24} /></div>
            {lista.length === 0 ? (
              <>
                <b>Aún no hay {nombreLista}</b>
                <p>Agrega el primero y aparecerá al cotizar.</p>
                <button className="cg-btn primary" onClick={nuevo}><Plus size={16} /> {textoNuevo}</button>
              </>
            ) : (
              <>
                <b>No encontramos nada</b>
                <p>Prueba con otra palabra o quita el filtro de marca.</p>
                <button className="cg-btn" onClick={() => { setQ(''); setMarca(''); }}>Ver todos</button>
              </>
            )}
          </div>
        ) : esKit ? (
          <div>
            <div className="cg-thead cg-cols-kit">
              <div>Kit</div>
              <div>Categoría</div>
              <div>Ítems</div>
              <div className="cg-r">Costo</div>
              <div className="cg-r">Venta</div>
              <div className="cg-r">Margen</div>
              <div />
            </div>
            {filtrados.map((k) => {
              const r = resumenKit(k, mapa);
              return (
                <div key={k.id} className="cg-row cg-cols-kit" {...abrible(() => setModal({ kind: 'kit', item: k }))}>
                  <div className="cg-prod">
                    <div className="cg-prod-txt">
                      <div className="cg-name">{k.name}</div>
                      {k.categoria && <div className="cg-sub cg-m-only">{k.categoria}</div>}
                    </div>
                  </div>
                  <div className="cg-cell cg-hide-m">{k.categoria || <span className="cg-dash">—</span>}</div>
                  <div className="cg-cell cg-hide-m">
                    {r.n}
                    {r.opc > 0 && <span className="cg-opc"> (+{r.opc} opc.)</span>}
                  </div>
                  <div className="cg-cell cg-money cg-a" data-label="Costo">{money(r.costo)}</div>
                  <div className="cg-cell cg-money cg-strong cg-b" data-label="Venta">{money(r.precio)}</div>
                  <div className="cg-cell cg-money cg-pill-cell cg-c" data-label="Margen"><Margen costo={r.costo} precio={r.precio} /></div>
                  <div className="cg-actions">
                    <button
                      className="cg-icon-btn"
                      onClick={(e) => { e.stopPropagation(); borrarKit(k); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      aria-label={`Eliminar ${k.name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div>
            <div className="cg-thead cg-cols-prod">
              <div>Producto</div>
              <div>Marca</div>
              <div className="cg-r">Costo</div>
              <div className="cg-r">Precio</div>
              <div className="cg-r">Margen</div>
              <div />
            </div>
            {filtrados.map((p) => {
              const detalle = [p.codigo && `Cód. ${p.codigo}`, p.unidad && `Unidad: ${p.unidad}`].filter(Boolean).join(', ');
              return (
                <div key={`${p.tipo}:${p.id}`} className="cg-row cg-cols-prod" {...abrible(() => setModal({ kind: 'producto', tipo: p.tipo, item: p }))}>
                  <div className="cg-prod">
                    <div className="cg-thumb">
                      {p.imagen ? <img src={urlImg(p.imagen)} alt="" loading="lazy" /> : <Package size={18} />}
                    </div>
                    <div className="cg-prod-txt">
                      <div className="cg-name">{p.name}</div>
                      {p.marca && <div className="cg-sub cg-m-only">{p.marca}</div>}
                      {detalle && <div className="cg-sub">{detalle}</div>}
                      {p.nota && <div className="cg-sub">{p.nota}</div>}
                    </div>
                  </div>
                  <div className="cg-cell cg-hide-m">{p.marca || <span className="cg-dash">—</span>}</div>
                  <div className="cg-cell cg-money cg-a" data-label="Costo">{money(p.costo)}</div>
                  <div className="cg-cell cg-money cg-strong cg-b" data-label="Precio">{money(p.precio)}</div>
                  <div className="cg-cell cg-money cg-pill-cell cg-c" data-label="Margen"><Margen costo={p.costo} precio={p.precio} /></div>
                  <div className="cg-actions">
                    <button
                      className="cg-icon-btn"
                      onClick={(e) => { e.stopPropagation(); borrarProducto(p); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      aria-label={`Eliminar ${p.name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modal?.kind === 'producto' && (
        <ProductoModal
          key={modal.item?.id ?? 'nuevo'}
          tipo={modal.tipo}
          item={modal.item}
          idsUsados={new Set(porTipo[modal.tipo].map((p) => p.id))}
          marcas={marcas}
          unidades={unidades}
          onClose={() => setModal(null)}
          onSave={guardarProducto}
        />
      )}

      {modal?.kind === 'kit' && (
        <KitModal
          key={modal.item?.id ?? 'nuevo'}
          kit={modal.item}
          productos={data.productos}
          mapa={mapa}
          idsUsados={new Set(data.kits.map((k) => k.id))}
          categorias={categorias}
          onClose={() => setModal(null)}
          onSave={guardarKit}
        />
      )}

      {toast && (
        <div className={`cg-toast ${toast.kind === 'err' ? 'err' : ''}`} role="status">
          {toast.msg}
        </div>
      )}
    </div>
  );
}