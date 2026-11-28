import { useState, useEffect, useCallback } from 'react';
import {
  getProductos, postProducto, putProducto, deleteProducto,
  getMovimientos, postMovimiento, deleteMovimiento,
  getProveedores, postProveedor, putProveedor, deleteProveedor,
} from '../../api';
import {useFechas, fechaIso, fechaDisplay} from '../../hooks/useFechas';
import { useToast } from '../../components/Toast';
import FiltroFecha from '../../components/FiltroFecha';

const UNIDADES = ['unidad', 'metro', 'caja', 'paquete', 'rollo', 'kit', 'par'];
const PLURAL = { unidad: 'unidades', metro: 'metros', caja: 'cajas', paquete: 'paquetes', rollo: 'rollos', kit: 'kits', par: 'pares' };
// Solo estas unidades admiten fracciones (ej. 12.5 m de cable). El resto, enteros.
const UNIDADES_DECIMALES = ['metro'];
const CATEGORIAS_SUGERIDAS = ['Cámaras', 'Sensores', 'Alarmas', 'Redes', 'Cableado', 'Eléctrico', 'Accesorios', 'Herramientas', 'Otros'];

// Motivo = categoría del movimiento. El detalle libre va en "nota".
const MOTIVOS = {
  entrada: [['compra', 'Compra a proveedor'], ['devolucion', 'Devolución de obra'], ['ajuste', 'Ajuste de inventario'], ['otro', 'Otro']],
  salida: [['obra', 'Uso en obra o proyecto'], ['venta', 'Venta directa'], ['prestamo', 'Préstamo'], ['merma', 'Merma o producto dañado'], ['ajuste', 'Ajuste de inventario'], ['otro', 'Otro']],
};
const MOTIVO_LABEL = Object.fromEntries([...MOTIVOS.entrada, ...MOTIVOS.salida]);

const POR_PAGINA = 10;
const LIMITE_COMBO = 6;

const PRODUCTO_VACIO = {
  codigo: '', nombre: '', marca: '', modelo: '',
  categoria: '', unidad: 'unidad', stock_minimo: '', precio: '',
};
const PROVEEDOR_VACIO = { nombre: '', ruc: '', telefono: '', email: '' };
const movVacio = tipo => ({
  tipo, producto_id: '', query: '', cantidad: '', fecha: fechaIso(),
  motivo: MOTIVOS[tipo][0][0], proveedor_id: '', destino: '', responsable: '', documento: '', nota: '',
});

// ── Utilidades ──
const num = v => Number(v) || 0;                       // MySQL entrega DECIMAL como texto: se normaliza
const fmt = n => Number(n).toLocaleString('es-PE', { maximumFractionDigits: 2 });   // 5.00 → 5
const qty = (n, u) => `${fmt(n)} ${Number(n) === 1 ? u : (PLURAL[u] || u)}`;
const esDecimal = u => UNIDADES_DECIMALES.includes(u);
const juntar = (...partes) => partes.filter(Boolean).join(' · ');

// agotado = 0 · bajo = igual o menos que el mínimo · ok = todo bien
const estadoDe = p => (p.stock_actual <= 0 ? 'agotado' : p.stock_actual <= p.stock_minimo ? 'bajo' : 'ok');
const enter = fn => e => { if (e.key === 'Enter') fn(); };

function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function Almacen() {
  const toast = useToast();
  const { periodo, setPeriodo, rangoDesde, setRangoDesde, rangoHasta, setRangoHasta, calcRango, labelPeriodo } = useFechas();

  const [productos, setProductos] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [offline, setOffline] = useState(false);
  const [tab, setTab] = useState('productos');

  // Lista de productos
  const [busqueda, setBusqueda] = useState('');
  const [soloBajo, setSoloBajo] = useState(false);
  const [pagina, setPagina] = useState(1);

  // Ventana: producto
  const [prodModal, setProdModal] = useState(null); // null = cerrada · { editar: producto | null }
  const [form, setForm] = useState(PRODUCTO_VACIO);
  const [formErr, setFormErr] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Ventana: movimiento
  const [movModal, setMovModal] = useState(false);
  const [mov, setMov] = useState(movVacio('entrada'));
  const [movErr, setMovErr] = useState('');
  const [movLoading, setMovLoading] = useState(false);
  const [provRapido, setProvRapido] = useState(null); // null = oculto · string = nombre en edición

  // Ventana: proveedor
  const [provModal, setProvModal] = useState(null); // null = cerrada · { editar: proveedor | null }
  const [formProv, setFormProv] = useState(PROVEEDOR_VACIO);
  const [provErr, setProvErr] = useState('');
  const [provGuardando, setProvGuardando] = useState(false);

  const busquedaDebounced = useDebounce(busqueda, 300);
  const queryDebounced = useDebounce(mov.query, 300);

  const cambiarForm = campos => setForm(f => ({ ...f, ...campos }));
  const cambiarMov = campos => setMov(m => ({ ...m, ...campos }));
  const cambiarProv = campos => setFormProv(f => ({ ...f, ...campos }));

  // ── Carga de datos ──
  const cargarProductos = useCallback(async () => {
    try {
      const lista = await getProductos();
      setProductos(lista.map(p => ({ ...p, stock_actual: num(p.stock_actual), stock_minimo: num(p.stock_minimo), precio: num(p.precio) })));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  const cargarMovimientos = useCallback(async () => {
    const rango = calcRango();
    if (!rango.desde || !rango.hasta) return;
    try {
      const lista = await getMovimientos(rango.desde, rango.hasta);
      setMovimientos(lista.map(m => ({ ...m, cantidad: num(m.cantidad) })));
    } catch { /* el aviso de conexión ya lo cubre getProductos */ }
  }, [calcRango]);

  const cargarProveedores = useCallback(async () => {
    try {
      setProveedores(await getProveedores());
    } catch { setProveedores([]); }
  }, []);

  useEffect(() => { cargarProductos(); cargarProveedores(); }, [cargarProductos, cargarProveedores]);
  useEffect(() => { cargarMovimientos(); }, [periodo, rangoDesde, rangoHasta, cargarMovimientos]);
  useEffect(() => { setPagina(1); }, [busquedaDebounced, soloBajo]);

  // Esc cierra cualquier ventana
  useEffect(() => {
    if (!prodModal && !movModal && !provModal) return;
    const onKey = e => { if (e.key === 'Escape') { setProdModal(null); setMovModal(false); setProvModal(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prodModal, movModal, provModal]);

  // ── Producto ──
  function abrirProducto(p = null) {
    setForm(p ? {
      codigo: p.codigo || '', nombre: p.nombre, marca: p.marca || '', modelo: p.modelo || '',
      categoria: p.categoria || '', unidad: p.unidad,
      stock_minimo: String(p.stock_minimo), precio: String(p.precio),
    } : PRODUCTO_VACIO);
    setFormErr('');
    setProdModal({ editar: p });
  }

  async function guardarProducto() {
    setFormErr('');
    if (!form.nombre.trim()) { setFormErr('Escribe el nombre del producto.'); return; }
    const datos = {
      codigo: form.codigo.trim(),
      nombre: form.nombre.trim(),
      marca: form.marca.trim(),
      modelo: form.modelo.trim(),
      categoria: form.categoria.trim() || 'Otros',
      unidad: form.unidad,
      stock_minimo: parseFloat(form.stock_minimo) || 0,
      precio: parseFloat(form.precio) || 0,
    };
    const editar = prodModal.editar;
    setGuardando(true);
    try {
      if (editar) await putProducto(editar.id, datos);
      else await postProducto(datos);
      await cargarProductos();
      setProdModal(null);
      toast(editar ? 'Producto actualizado' : 'Producto agregado', 'success');
    } catch (e) { setFormErr('Error al guardar: ' + (e.message || 'intenta de nuevo')); }
    finally { setGuardando(false); }
  }

  async function eliminarProducto(p) {
    if (!window.confirm(`¿Eliminar "${p.nombre}"? Esta acción no se puede deshacer.`)) return;
    try {
      await deleteProducto(p.id);
      await cargarProductos();
      await cargarMovimientos();
      toast('Producto eliminado', '');
    } catch (e) { toast('Error al eliminar: ' + (e.message || ''), 'err'); }
  }

  // ── Movimiento ──
  function abrirMovimiento(tipo) {
    setMov(movVacio(tipo));
    setMovErr('');
    setProvRapido(null);
    setMovModal(true);
  }

  function cambiarTipo(tipo) {
    if (tipo === mov.tipo) return;
    cambiarMov({ tipo, motivo: MOTIVOS[tipo][0][0], proveedor_id: '', destino: '', responsable: '' });
    setMovErr('');
    setProvRapido(null);
  }

  function ajustarCantidad(delta) {
    const actual = parseFloat(mov.cantidad) || 0;
    cambiarMov({ cantidad: String(Math.max(0, +(actual + delta).toFixed(2))) });
  }

  async function crearProveedorRapido() {
    const nombre = (provRapido || '').trim();
    if (!nombre) return;
    try {
      await postProveedor({ nombre });
      const lista = await getProveedores();
      setProveedores(lista);
      const nuevo = lista.find(p => p.nombre === nombre);
      if (nuevo) cambiarMov({ proveedor_id: String(nuevo.id) });
      setProvRapido(null);
      toast('Proveedor agregado', 'success');
    } catch (e) { setMovErr('No se pudo crear el proveedor: ' + (e.message || 'intenta de nuevo')); }
  }

  async function guardarMovimiento() {
    setMovErr('');
    const cantidad = parseFloat(mov.cantidad);
    if (!elegido) { setMovErr('Elige el producto.'); return; }
    if (!cantidad || cantidad <= 0) { setMovErr('Ingresa una cantidad mayor a 0.'); return; }
    if (!esDecimal(elegido.unidad) && !Number.isInteger(cantidad)) { setMovErr(`Los ${PLURAL[elegido.unidad] || elegido.unidad} se registran en cantidades enteras.`); return; }
    if (mov.tipo === 'salida' && mov.motivo === 'obra' && !mov.destino.trim()) { setMovErr('Indica el proyecto u obra de destino.'); return; }
    setMovLoading(true);
    try {
      await postMovimiento({
        producto_id: parseInt(mov.producto_id, 10),
        tipo: mov.tipo,
        cantidad,
        fecha: mov.fecha,
        motivo: mov.motivo,
        proveedor_id: mov.tipo === 'entrada' && mov.proveedor_id ? parseInt(mov.proveedor_id, 10) : null,
        destino: mov.tipo === 'salida' ? mov.destino.trim() : '',
        responsable: mov.tipo === 'salida' ? mov.responsable.trim() : '',
        documento: mov.documento.trim(),
        nota: mov.nota.trim(),
      });
      await cargarProductos();
      await cargarMovimientos();
      setMovModal(false);
      toast(mov.tipo === 'entrada' ? 'Entrada registrada' : 'Salida registrada', 'success');
    } catch (e) { setMovErr(e.message || 'No se pudo registrar. Intenta de nuevo.'); }
    finally { setMovLoading(false); }
  }

  async function eliminarMovimiento(m) {
    if (!window.confirm('¿Eliminar este movimiento? La existencia del producto se ajustará.')) return;
    try {
      await deleteMovimiento(m.id);
      await cargarProductos();
      await cargarMovimientos();
      toast('Movimiento eliminado', '');
    } catch (e) { toast('Error al eliminar: ' + (e.message || ''), 'err'); }
  }

  // ── Proveedor ──
  function abrirProveedor(p = null) {
    setFormProv(p ? { nombre: p.nombre, ruc: p.ruc || '', telefono: p.telefono || '', email: p.email || '' } : PROVEEDOR_VACIO);
    setProvErr('');
    setProvModal({ editar: p });
  }

  async function guardarProveedor() {
    setProvErr('');
    const datos = {
      nombre: formProv.nombre.trim(),
      ruc: formProv.ruc.trim(),
      telefono: formProv.telefono.trim(),
      email: formProv.email.trim(),
    };
    if (!datos.nombre) { setProvErr('Escribe el nombre o razón social.'); return; }
    if (datos.ruc && !/^\d{11}$/.test(datos.ruc)) { setProvErr('El RUC debe tener 11 dígitos.'); return; }
    const editar = provModal.editar;
    setProvGuardando(true);
    try {
      if (editar) await putProveedor(editar.id, datos);
      else await postProveedor(datos);
      await cargarProveedores();
      setProvModal(null);
      toast(editar ? 'Proveedor actualizado' : 'Proveedor agregado', 'success');
    } catch (e) { setProvErr('Error al guardar: ' + (e.message || 'intenta de nuevo')); }
    finally { setProvGuardando(false); }
  }

  async function eliminarProveedor(p) {
    if (!window.confirm(`¿Eliminar al proveedor "${p.nombre}"? Sus entradas anteriores se conservan sin proveedor.`)) return;
    try {
      await deleteProveedor(p.id);
      await cargarProveedores();
      await cargarMovimientos();
      toast('Proveedor eliminado', '');
    } catch (e) { toast('Error al eliminar: ' + (e.message || ''), 'err'); }
  }

  // ── Datos calculados ──
  const porAcabarse = productos.filter(p => estadoDe(p) !== 'ok');
  const valorInventario = productos.reduce((s, p) => s + p.stock_actual * p.precio, 0);
  const entradasPeriodo = movimientos.filter(m => m.tipo === 'entrada').reduce((s, m) => s + m.cantidad, 0);
  const salidasPeriodo = movimientos.filter(m => m.tipo === 'salida').reduce((s, m) => s + m.cantidad, 0);

  const q = busquedaDebounced.trim().toLowerCase();
  const base = soloBajo ? porAcabarse : productos;
  const filtrados = !q ? base : base.filter(p =>
    p.nombre.toLowerCase().includes(q) ||
    (p.codigo || '').toLowerCase().includes(q) ||
    (p.marca || '').toLowerCase().includes(q) ||
    (p.categoria || '').toLowerCase().includes(q)
  );
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA);

  // Modal de movimiento
  const elegido = productos.find(p => String(p.id) === mov.producto_id);
  const qc = queryDebounced.trim().toLowerCase();
  const opcionesTodas = !qc ? productos : productos.filter(p =>
    p.nombre.toLowerCase().includes(qc) ||
    (p.codigo || '').toLowerCase().includes(qc) ||
    (p.marca || '').toLowerCase().includes(qc)
  );
  const opciones = opcionesTodas.slice(0, LIMITE_COMBO);
  const opcionesRestantes = opcionesTodas.length - opciones.length;
  const cant = parseFloat(mov.cantidad) || 0;
  const esEntrada = mov.tipo === 'entrada';
  const pasaDelStock = !esEntrada && elegido && cant > elegido.stock_actual;
  const existenciaFinal = elegido ? (esEntrada ? elegido.stock_actual + cant : elegido.stock_actual - cant) : 0;
  const destinosPrevios = [...new Set(movimientos.map(m => m.destino).filter(Boolean))];
  const responsablesPrevios = [...new Set(movimientos.map(m => m.responsable).filter(Boolean))];
  const stepCant = elegido && esDecimal(elegido.unidad) ? '0.01' : '1';

  return (
    <div className="page inv-page">
      {/* CABECERA */}
      <div className="header">
        <div className="brand">
          <div className="brand-icon"><i className="ti ti-package"></i></div>
          <div>
            <h1>Inventario</h1>
            <p>Control de existencias del almacén</p>
          </div>
        </div>
      </div>

      {offline && (
        <div className="banner show">
          <i className="ti ti-wifi-off" style={{ fontSize: 15 }}></i>
          No se puede conectar al servidor.
        </div>
      )}

      {/* RESUMEN */}
      <div className="inv-kpis">
        <div className="inv-kpi">
          <div className="inv-kpi-label">Productos</div>
          <div className="inv-kpi-value">{productos.length}</div>
          <div className="inv-kpi-sub">en catálogo</div>
        </div>
        <div className="inv-kpi">
          <div className="inv-kpi-label">Stock bajo</div>
          <div className={`inv-kpi-value${porAcabarse.length ? ' warn' : ''}`}>{porAcabarse.length}</div>
          <div className="inv-kpi-sub">{porAcabarse.length ? 'requieren reposición' : 'sin alertas'}</div>
        </div>
        <div className="inv-kpi">
          <div className="inv-kpi-label">Valor del inventario</div>
          <div className="inv-kpi-value">S/ {valorInventario.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="inv-kpi-sub">existencia × precio</div>
        </div>
      </div>

      {/* ACCIONES PRINCIPALES */}
      <div className="inv-actions">
        <button className="inv-action in" onClick={() => abrirMovimiento('entrada')}>
          <span className="inv-action-ico"><i className="ti ti-arrow-down-circle"></i></span>
          <span><b>Registrar entrada</b><small>Ingreso de mercadería</small></span>
        </button>
        <button className="inv-action out" onClick={() => abrirMovimiento('salida')}>
          <span className="inv-action-ico"><i className="ti ti-arrow-up-circle"></i></span>
          <span><b>Registrar salida</b><small>Despacho o consumo</small></span>
        </button>
        <button className="inv-action new" onClick={() => abrirProducto()}>
          <span className="inv-action-ico"><i className="ti ti-plus"></i></span>
          <span><b>Nuevo producto</b><small>Agregar al catálogo</small></span>
        </button>
      </div>

      {/* PESTAÑAS */}
      <div className="inv-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'productos'} className={`inv-tab${tab === 'productos' ? ' active' : ''}`} onClick={() => setTab('productos')}>
          Productos <span>{productos.length}</span>
        </button>
        <button role="tab" aria-selected={tab === 'movimientos'} className={`inv-tab${tab === 'movimientos' ? ' active' : ''}`} onClick={() => setTab('movimientos')}>
          Movimientos
        </button>
        <button role="tab" aria-selected={tab === 'proveedores'} className={`inv-tab${tab === 'proveedores' ? ' active' : ''}`} onClick={() => setTab('proveedores')}>
          Proveedores <span>{proveedores.length}</span>
        </button>
      </div>

      {/* ───────── PRODUCTOS ───────── */}
      {tab === 'productos' && (
        <div className="inv-card">
          <div className="inv-toolbar">
            <div className="inv-search">
              <i className="ti ti-search"></i>
              <input
                type="text"
                placeholder="Buscar por nombre, código, marca o categoría…"
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
              />
            </div>
            <div className="inv-chips">
              <button className={`inv-chip${!soloBajo ? ' active' : ''}`} onClick={() => setSoloBajo(false)}>Todos</button>
              <button className={`inv-chip${soloBajo ? ' active' : ''}`} onClick={() => setSoloBajo(true)}>
                Stock bajo{porAcabarse.length ? ` (${porAcabarse.length})` : ''}
              </button>
            </div>
          </div>

          {!productos.length ? (
            <div className="inv-empty">
              <i className="ti ti-package"></i>
              <b>Aún no hay productos</b>
              <p>Agrega el primer producto al catálogo. Luego registra una entrada para cargar su stock.</p>
              <button className="inv-btn primary" onClick={() => abrirProducto()}>
                <i className="ti ti-plus"></i> Nuevo producto
              </button>
            </div>
          ) : !visibles.length ? (
            <div className="inv-empty">
              <i className="ti ti-search-off"></i>
              <b>{q ? `Sin resultados para "${busquedaDebounced}"` : 'No hay productos con stock bajo'}</b>
              <p>{q ? 'Prueba con otro término.' : 'Todas las existencias están por encima del mínimo.'}</p>
            </div>
          ) : (
            <>
              <div className="inv-head inv-grid">
                <span>Producto</span><span>Existencia</span><span>Precio</span><span></span>
              </div>
              {visibles.map(p => {
                const estado = estadoDe(p);
                return (
                  <div key={p.id} className="inv-row inv-grid">
                    <div className="inv-c-main">
                      <div className="inv-name">{p.nombre}</div>
                      <div className="inv-meta">{juntar(p.codigo, p.marca, p.categoria)}</div>
                    </div>
                    <div className="inv-c-stock">
                      <span className={`inv-qty ${estado}`}>{qty(p.stock_actual, p.unidad)}</span>
                      {estado === 'agotado' && <span className="inv-flag agotado">Agotado</span>}
                      {estado === 'bajo' && <span className="inv-flag bajo">Stock bajo</span>}
                    </div>
                    <div className="inv-c-price">S/ {p.precio.toFixed(2)}<small> c/u</small></div>
                    <div className="inv-c-actions">
                      <button className="inv-btn small" onClick={() => abrirProducto(p)}>
                        <i className="ti ti-pencil"></i> Editar
                      </button>
                      <button className="inv-icon-btn" onClick={() => eliminarProducto(p)} title="Eliminar" aria-label={`Eliminar ${p.nombre}`}>
                        <i className="ti ti-trash"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {filtrados.length > POR_PAGINA && (
            <div className="inv-pager">
              <button className="inv-icon-btn" onClick={() => setPagina(p => Math.max(1, p - 1))} disabled={paginaSegura <= 1} aria-label="Página anterior">
                <i className="ti ti-chevron-left"></i>
              </button>
              <span>Página {paginaSegura} de {totalPaginas}</span>
              <button className="inv-icon-btn" onClick={() => setPagina(p => Math.min(totalPaginas, p + 1))} disabled={paginaSegura >= totalPaginas} aria-label="Página siguiente">
                <i className="ti ti-chevron-right"></i>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ───────── MOVIMIENTOS ───────── */}
      {tab === 'movimientos' && (
        <>
          <FiltroFecha
            periodo={periodo} setPeriodo={setPeriodo}
            rangoDesde={rangoDesde} setRangoDesde={setRangoDesde}
            rangoHasta={rangoHasta} setRangoHasta={setRangoHasta}
            calcRango={calcRango} labelPeriodo={labelPeriodo}
            onAplicar={cargarMovimientos} toast={toast}
          />
          <div className="inv-card">
            <div className="inv-toolbar">
              <div className="inv-resumen">
                <span className="in">Entradas: {fmt(entradasPeriodo)}</span>
                <span className="out">Salidas: {fmt(salidasPeriodo)}</span>
              </div>
              <span className="inv-count">{movimientos.length} movimiento{movimientos.length !== 1 ? 's' : ''}</span>
            </div>

            {!movimientos.length ? (
              <div className="inv-empty">
                <i className="ti ti-history"></i>
                <b>Sin movimientos en este período</b>
                <p>Cambia el rango de fechas o registra una entrada o salida.</p>
              </div>
            ) : movimientos.map(m => (
              <div key={m.id} className="inv-mov">
                <span className={`inv-mov-ico ${m.tipo}`}>
                  <i className={`ti ${m.tipo === 'entrada' ? 'ti-arrow-down' : 'ti-arrow-up'}`}></i>
                </span>
                <div className="inv-c-main">
                  <div className="inv-name">{m.producto_nombre}</div>
                  <div className="inv-meta">
                    {juntar(
                      fechaDisplay(m.fecha),
                      MOTIVO_LABEL[m.motivo] || m.motivo,
                      m.tipo === 'entrada' ? m.proveedor_nombre : m.destino,
                      m.responsable && `Retira: ${m.responsable}`,
                      m.documento && `Doc. ${m.documento}`,
                    )}
                  </div>
                  {m.nota && <div className="inv-nota">{m.nota}</div>}
                </div>
                <div className={`inv-mov-qty ${m.tipo}`}>
                  {m.tipo === 'entrada' ? '+' : '−'}{fmt(m.cantidad)} {m.producto_unidad}
                  <small>{m.tipo === 'entrada' ? 'Entrada' : 'Salida'}</small>
                </div>
                <button className="inv-icon-btn" onClick={() => eliminarMovimiento(m)} title="Eliminar" aria-label="Eliminar movimiento">
                  <i className="ti ti-trash"></i>
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ───────── PROVEEDORES ───────── */}
      {tab === 'proveedores' && (
        <div className="inv-card">
          <div className="inv-toolbar">
            <span className="inv-count">{proveedores.length} proveedor{proveedores.length !== 1 ? 'es' : ''}</span>
            <button className="inv-btn primary small" onClick={() => abrirProveedor()}>
              <i className="ti ti-plus"></i> Nuevo proveedor
            </button>
          </div>

          {!proveedores.length ? (
            <div className="inv-empty">
              <i className="ti ti-truck-delivery"></i>
              <b>Aún no hay proveedores</b>
              <p>Registra a quienes te venden mercadería para asociarlos a cada entrada.</p>
              <button className="inv-btn primary" onClick={() => abrirProveedor()}>
                <i className="ti ti-plus"></i> Nuevo proveedor
              </button>
            </div>
          ) : (
            <>
              <div className="inv-head inv-grid-prov">
                <span>Proveedor</span><span>RUC</span><span>Teléfono</span><span></span>
              </div>
              {proveedores.map(p => (
                <div key={p.id} className="inv-row inv-grid-prov">
                  <div className="inv-c-main">
                    <div className="inv-name">{p.nombre}</div>
                    {p.email && <div className="inv-meta">{p.email}</div>}
                  </div>
                  <div className="inv-c-ruc">{p.ruc || '—'}</div>
                  <div className="inv-c-tel">{p.telefono || '—'}</div>
                  <div className="inv-c-actions">
                    <button className="inv-btn small" onClick={() => abrirProveedor(p)}>
                      <i className="ti ti-pencil"></i> Editar
                    </button>
                    <button className="inv-icon-btn" onClick={() => eliminarProveedor(p)} title="Eliminar" aria-label={`Eliminar ${p.nombre}`}>
                      <i className="ti ti-trash"></i>
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* ───────── VENTANA: PRODUCTO ───────── */}
      {prodModal && (
        <div className="inv-overlay" onClick={() => setProdModal(null)}>
          <div className="inv-modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="inv-m-head">
              <div>
                <div className="inv-m-title">{prodModal.editar ? 'Editar producto' : 'Nuevo producto'}</div>
                <div className="inv-m-sub">
                  {prodModal.editar
                    ? `Existencia actual: ${qty(prodModal.editar.stock_actual, prodModal.editar.unidad)}. Para modificarla registra una entrada o salida.`
                    : 'Solo el nombre es obligatorio.'}
                </div>
              </div>
              <button className="inv-icon-btn" onClick={() => setProdModal(null)} aria-label="Cerrar"><i className="ti ti-x"></i></button>
            </div>

            <div className="inv-m-body">
              <div className="inv-f">
                <label>Nombre del producto</label>
                <input type="text" autoFocus placeholder="Ej: Cámara bullet 2MP" value={form.nombre}
                  onChange={e => cambiarForm({ nombre: e.target.value })} onKeyDown={enter(guardarProducto)} />
              </div>

              <div className="inv-grid2">
                <div className="inv-f">
                  <label>Código <span className="inv-opt">(opcional)</span></label>
                  <input type="text" placeholder="Ej: CT239" value={form.codigo}
                    onChange={e => cambiarForm({ codigo: e.target.value })} onKeyDown={enter(guardarProducto)} />
                </div>
                <div className="inv-f">
                  <label>Marca <span className="inv-opt">(opcional)</span></label>
                  <input type="text" placeholder="Ej: Hikvision" value={form.marca}
                    onChange={e => cambiarForm({ marca: e.target.value })} onKeyDown={enter(guardarProducto)} />
                </div>
              </div>

              <div className="inv-grid2">
                <div className="inv-f">
                  <label>Modelo <span className="inv-opt">(opcional)</span></label>
                  <input type="text" value={form.modelo}
                    onChange={e => cambiarForm({ modelo: e.target.value })} onKeyDown={enter(guardarProducto)} />
                </div>
                <div className="inv-f">
                  <label>Categoría</label>
                  <input type="text" list="inv-categorias" placeholder="Ej: Cámaras" value={form.categoria}
                    onChange={e => cambiarForm({ categoria: e.target.value })} onKeyDown={enter(guardarProducto)} />
                  <datalist id="inv-categorias">
                    {CATEGORIAS_SUGERIDAS.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
              </div>

              <div className="inv-grid2">
                <div className="inv-f">
                  <label>Unidad de medida</label>
                  <select value={form.unidad} onChange={e => cambiarForm({ unidad: e.target.value })}>
                    {UNIDADES.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div className="inv-f">
                  <label>Precio unitario (S/)</label>
                  <input type="number" placeholder="0.00" min="0" step="0.01" value={form.precio}
                    onChange={e => cambiarForm({ precio: e.target.value })} onKeyDown={enter(guardarProducto)} />
                </div>
              </div>

              <div className="inv-f">
                <label>Stock mínimo</label>
                <input type="number" placeholder="0" min="0" step={esDecimal(form.unidad) ? '0.01' : '1'} value={form.stock_minimo}
                  onChange={e => cambiarForm({ stock_minimo: e.target.value })} onKeyDown={enter(guardarProducto)} />
                <small>El producto se marca como «Stock bajo» cuando la existencia es igual o menor a este valor.</small>
              </div>

              {!prodModal.editar && (
                <div className="inv-tip">
                  <i className="ti ti-info-circle"></i>
                  El producto se crea con existencia 0. Registra una <b>entrada</b> para cargar el stock inicial.
                </div>
              )}
              {formErr && <div className="inv-err">{formErr}</div>}
            </div>

            <div className="inv-m-foot">
              <button className="inv-btn" onClick={() => setProdModal(null)} disabled={guardando}>Cancelar</button>
              <button className="inv-btn primary" onClick={guardarProducto} disabled={guardando}>
                {guardando ? <span className="spinner"></span> : (prodModal.editar ? 'Guardar cambios' : 'Guardar producto')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───────── VENTANA: MOVIMIENTO ───────── */}
      {movModal && (
        <div className="inv-overlay" onClick={() => setMovModal(false)}>
          <div className="inv-modal mv" role="dialog" aria-modal="true" aria-labelledby="mv-title" onClick={e => e.stopPropagation()}>
            <div className="inv-m-head">
              <div>
                <div className="inv-m-title" id="mv-title">{esEntrada ? 'Registrar entrada' : 'Registrar salida'}</div>
                <div className="inv-m-sub">{esEntrada ? 'Ingreso de mercadería al almacén.' : 'Despacho o consumo de mercadería del almacén.'}</div>
              </div>
              <button className="inv-icon-btn" onClick={() => setMovModal(false)} aria-label="Cerrar"><i className="ti ti-x"></i></button>
            </div>

            <div className="inv-m-body">
              <div className="mv-tipo" role="group" aria-label="Tipo de movimiento">
                <button type="button" className={esEntrada ? 'on in' : ''} aria-pressed={esEntrada} onClick={() => cambiarTipo('entrada')}>
                  <i className="ti ti-arrow-down-circle"></i> Entrada
                </button>
                <button type="button" className={!esEntrada ? 'on out' : ''} aria-pressed={!esEntrada} onClick={() => cambiarTipo('salida')}>
                  <i className="ti ti-arrow-up-circle"></i> Salida
                </button>
              </div>

              {/* PRODUCTO */}
              <section className="mv-sec">
                <h3 className="mv-h">Producto</h3>
                {elegido ? (
                  <div className="mv-elegido">
                    <span className="mv-elegido-ico"><i className="ti ti-package"></i></span>
                    <div className="mv-elegido-txt">
                      <b>{elegido.nombre}</b>
                      <small>{juntar(elegido.codigo, elegido.marca) || elegido.categoria}</small>
                    </div>
                    <div className="mv-elegido-stock">
                      <small>Existencia</small>
                      <b>{qty(elegido.stock_actual, elegido.unidad)}</b>
                    </div>
                    <button type="button" className="inv-link" onClick={() => cambiarMov({ producto_id: '', query: '' })}>Cambiar</button>
                  </div>
                ) : !productos.length ? (
                  <div className="inv-tip"><i className="ti ti-info-circle"></i> Primero crea un producto con <b>Nuevo producto</b>.</div>
                ) : (
                  <>
                    <div className="mv-search">
                      <i className="ti ti-search"></i>
                      <input type="text" autoFocus placeholder="Buscar por nombre, código o marca" value={mov.query}
                        onChange={e => cambiarMov({ query: e.target.value })}
                        onKeyDown={e => { if (e.key === 'Enter' && opciones[0]) cambiarMov({ producto_id: String(opciones[0].id), query: '' }); }} />
                    </div>
                    <div className="mv-opts" role="listbox">
                      {opciones.length === 0 ? (
                        <div className="mv-opt-empty">Sin resultados para esa búsqueda</div>
                      ) : opciones.map(p => (
                        <button type="button" role="option" key={p.id} className="mv-opt"
                          onClick={() => cambiarMov({ producto_id: String(p.id), query: '' })}>
                          <span className="mv-opt-main">
                            <b>{p.nombre}</b>
                            <small>{juntar(p.codigo, p.marca)}</small>
                          </span>
                          <span className={`mv-stock ${estadoDe(p)}`}>{qty(p.stock_actual, p.unidad)}</span>
                        </button>
                      ))}
                      {opcionesRestantes > 0 && <div className="mv-opt-empty">+{opcionesRestantes} más. Escribe para filtrar.</div>}
                    </div>
                  </>
                )}
              </section>

              {/* CANTIDAD */}
              <section className="mv-sec">
                <h3 className="mv-h">Cantidad</h3>
                <div className="inv-grid2">
                  <div className="inv-f">
                    <label htmlFor="mv-cant">{elegido ? `Cantidad (${PLURAL[elegido.unidad] || elegido.unidad})` : 'Cantidad'}</label>
                    <div className="mv-stepper">
                      <button type="button" onClick={() => ajustarCantidad(-1)} aria-label="Restar uno" disabled={cant <= 0}><i className="ti ti-minus"></i></button>
                      <input id="mv-cant" type="number" inputMode="decimal" placeholder="0" min="0" step={stepCant} value={mov.cantidad}
                        onChange={e => cambiarMov({ cantidad: e.target.value })} onKeyDown={enter(guardarMovimiento)} />
                      <button type="button" onClick={() => ajustarCantidad(1)} aria-label="Sumar uno"><i className="ti ti-plus"></i></button>
                    </div>
                  </div>
                  <div className="inv-f">
                    <label htmlFor="mv-fecha">Fecha</label>
                    <input id="mv-fecha" type="date" value={mov.fecha} onChange={e => cambiarMov({ fecha: e.target.value })} />
                  </div>
                </div>
                {elegido && cant > 0 && (
                  pasaDelStock ? (
                    <div className="mv-preview bad">
                      <i className="ti ti-alert-triangle"></i>
                      Stock insuficiente: solo hay {qty(elegido.stock_actual, elegido.unidad)}.
                    </div>
                  ) : (
                    <div className={`mv-preview ${mov.tipo}`}>
                      Existencia: <b>{fmt(elegido.stock_actual)}</b> <i className="ti ti-arrow-right"></i> <b>{qty(existenciaFinal, elegido.unidad)}</b>
                    </div>
                  )
                )}
              </section>

              {/* ORIGEN / DESTINO */}
              <section className="mv-sec">
                <h3 className="mv-h">{esEntrada ? 'Origen' : 'Destino'}</h3>
                <div className="inv-grid2">
                  <div className="inv-f">
                    <label htmlFor="mv-motivo">Motivo</label>
                    <select id="mv-motivo" value={mov.motivo} onChange={e => cambiarMov({ motivo: e.target.value })}>
                      {MOTIVOS[mov.tipo].map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                    </select>
                  </div>
                  <div className="inv-f">
                    <label htmlFor="mv-doc">{esEntrada ? 'Factura o guía' : 'Guía de remisión'} <span className="inv-opt">(opcional)</span></label>
                    <input id="mv-doc" type="text" placeholder={esEntrada ? 'Ej: F001-00123' : 'Ej: T001-00045'} value={mov.documento}
                      onChange={e => cambiarMov({ documento: e.target.value })} onKeyDown={enter(guardarMovimiento)} />
                  </div>
                </div>

                {esEntrada ? (
                  <div className="inv-f">
                    <label htmlFor="mv-prov">Proveedor <span className="inv-opt">(opcional)</span></label>
                    {provRapido === null ? (
                      <div className="mv-inline">
                        <select id="mv-prov" value={mov.proveedor_id} onChange={e => cambiarMov({ proveedor_id: e.target.value })}>
                          <option value="">Sin proveedor</option>
                          {proveedores.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                        </select>
                        <button type="button" className="inv-btn" onClick={() => setProvRapido('')}>
                          <i className="ti ti-plus"></i> Nuevo
                        </button>
                      </div>
                    ) : (
                      <div className="mv-inline">
                        <input type="text" autoFocus placeholder="Nombre o razón social del proveedor" value={provRapido}
                          onChange={e => setProvRapido(e.target.value)} onKeyDown={enter(crearProveedorRapido)} />
                        <button type="button" className="inv-btn primary" onClick={crearProveedorRapido} disabled={!provRapido.trim()}>Agregar</button>
                        <button type="button" className="inv-btn" onClick={() => setProvRapido(null)}>Cancelar</button>
                      </div>
                    )}
                    <small>Los datos completos (RUC, teléfono) se editan en la pestaña Proveedores.</small>
                  </div>
                ) : (
                  <div className="inv-grid2">
                    <div className="inv-f">
                      <label htmlFor="mv-destino">Proyecto u obra {mov.motivo !== 'obra' && <span className="inv-opt">(opcional)</span>}</label>
                      <input id="mv-destino" type="text" list="mv-destinos" placeholder="Ej: Proyecto Chanchería" value={mov.destino}
                        onChange={e => cambiarMov({ destino: e.target.value })} onKeyDown={enter(guardarMovimiento)} />
                      <datalist id="mv-destinos">{destinosPrevios.map(d => <option key={d} value={d} />)}</datalist>
                    </div>
                    <div className="inv-f">
                      <label htmlFor="mv-resp">Responsable <span className="inv-opt">(opcional)</span></label>
                      <input id="mv-resp" type="text" list="mv-responsables" placeholder="Quien retira" value={mov.responsable}
                        onChange={e => cambiarMov({ responsable: e.target.value })} onKeyDown={enter(guardarMovimiento)} />
                      <datalist id="mv-responsables">{responsablesPrevios.map(r => <option key={r} value={r} />)}</datalist>
                    </div>
                  </div>
                )}
              </section>

              {/* NOTA */}
              <section className="mv-sec">
                <div className="inv-f">
                  <label htmlFor="mv-nota">Nota <span className="inv-opt">(opcional)</span></label>
                  <textarea id="mv-nota" rows="2" maxLength="500" placeholder="Observaciones del movimiento" value={mov.nota}
                    onChange={e => cambiarMov({ nota: e.target.value })} />
                </div>
              </section>

              {movErr && <div className="inv-err">{movErr}</div>}
            </div>

            <div className="inv-m-foot">
              <button className="inv-btn" onClick={() => setMovModal(false)} disabled={movLoading}>Cancelar</button>
              <button className={`inv-btn ${esEntrada ? 'green' : 'red'}`} onClick={guardarMovimiento} disabled={movLoading || pasaDelStock}>
                {movLoading ? <span className="spinner"></span> : (esEntrada ? 'Registrar entrada' : 'Registrar salida')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───────── VENTANA: PROVEEDOR ───────── */}
      {provModal && (
        <div className="inv-overlay" onClick={() => setProvModal(null)}>
          <div className="inv-modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="inv-m-head">
              <div>
                <div className="inv-m-title">{provModal.editar ? 'Editar proveedor' : 'Nuevo proveedor'}</div>
                <div className="inv-m-sub">Solo el nombre es obligatorio.</div>
              </div>
              <button className="inv-icon-btn" onClick={() => setProvModal(null)} aria-label="Cerrar"><i className="ti ti-x"></i></button>
            </div>

            <div className="inv-m-body">
              <div className="inv-f">
                <label>Nombre o razón social</label>
                <input type="text" autoFocus placeholder="Ej: Waynacom S.A.C." value={formProv.nombre}
                  onChange={e => cambiarProv({ nombre: e.target.value })} onKeyDown={enter(guardarProveedor)} />
              </div>
              <div className="inv-grid2">
                <div className="inv-f">
                  <label>RUC <span className="inv-opt">(opcional)</span></label>
                  <input type="text" inputMode="numeric" maxLength="11" placeholder="11 dígitos" value={formProv.ruc}
                    onChange={e => cambiarProv({ ruc: e.target.value.replace(/\D/g, '') })} onKeyDown={enter(guardarProveedor)} />
                </div>
                <div className="inv-f">
                  <label>Teléfono <span className="inv-opt">(opcional)</span></label>
                  <input type="tel" value={formProv.telefono}
                    onChange={e => cambiarProv({ telefono: e.target.value })} onKeyDown={enter(guardarProveedor)} />
                </div>
              </div>
              <div className="inv-f">
                <label>Correo <span className="inv-opt">(opcional)</span></label>
                <input type="email" value={formProv.email}
                  onChange={e => cambiarProv({ email: e.target.value })} onKeyDown={enter(guardarProveedor)} />
              </div>
              {provErr && <div className="inv-err">{provErr}</div>}
            </div>

            <div className="inv-m-foot">
              <button className="inv-btn" onClick={() => setProvModal(null)} disabled={provGuardando}>Cancelar</button>
              <button className="inv-btn primary" onClick={guardarProveedor} disabled={provGuardando}>
                {provGuardando ? <span className="spinner"></span> : (provModal.editar ? 'Guardar cambios' : 'Guardar proveedor')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}