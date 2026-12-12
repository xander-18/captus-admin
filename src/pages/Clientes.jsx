import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ThemeProvider, createTheme,
  TextField, Select, MenuItem, Dialog, DialogTitle, DialogContent, DialogActions, Button, Alert,
} from '@mui/material';
import { getLeads, postLead, putLead, deleteLead, getUsuarios } from '../api';
import { useToast } from '../components/Toast';

/* ============================================================================
   Contactos (leads) — CAPTUSTEC
   ============================================================================
   Persiste en la API (/api/leads), tabla `leads`. Nada en localStorage.
   Los catálogos (ORIGENES y ESTADOS) viven SOLO aquí: el backend y la base de
   datos guardan el texto tal cual (VARCHAR).

   Misma estructura de siempre (KPIs, tabla, panel). Lo único que cambia es que
   los selects e inputs son los estándar de Material UI.
   ============================================================================ */

const ORIGENES = [
  { key: 'whatsapp', label: 'WhatsApp', icon: 'ti-brand-whatsapp' },
  { key: 'facebook', label: 'Facebook', icon: 'ti-brand-facebook' },
  { key: 'instagram', label: 'Instagram', icon: 'ti-brand-instagram' },
  { key: 'tiktok', label: 'TikTok', icon: 'ti-brand-tiktok' },
  { key: 'llamada', label: 'Llamada', icon: 'ti-phone' },
  { key: 'recomendado', label: 'Recomendado', icon: 'ti-thumb-up' },
  { key: 'referido', label: 'Referido', icon: 'ti-users' },
  { key: 'cliente_recurrente', label: 'Cliente recurrente', icon: 'ti-repeat' },
  { key: 'cliente_contrato', label: 'Cliente con contrato', icon: 'ti-file-certificate' },
  { key: 'otro', label: 'Otro', icon: 'ti-dots' },
  // { key: 'sin_definir', label: 'Sin definir', icon: 'ti-help-circle', legacy: true },

];

const ORIGENES_ELEGIBLES = ORIGENES.filter(o => !o.legacy);
// prueba de nuevo cambio que no funciono

const ESTADOS = [
  { key: 'nuevo', label: 'Nuevo', color: '#3b82f6', bg: '#eff6ff' },
  { key: 'contactado', label: 'Contactado', color: '#0ea5e9', bg: '#f0f9ff' },
  { key: 'seguimiento', label: 'En seguimiento', color: '#8b5cf6', bg: '#f5f3ff' },
  { key: 'cotizado', label: 'Cotizado', color: '#f59e0b', bg: '#fffbeb' },
  { key: 'no_respondio', label: 'No respondió', color: '#6b7280', bg: '#f3f4f6' },
  { key: 'ganado', label: 'Ganado', color: '#10b981', bg: '#ecfdf5' },
  { key: 'perdido', label: 'Perdido', color: '#dc2626', bg: '#fef2f2' },
];
const ESTADOS_ACTIVOS = ['nuevo', 'contactado', 'seguimiento', 'cotizado'];

const bonito = (k) => String(k || '—').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const origenDe = (key) => ORIGENES.find(o => o.key === key) || { key, label: bonito(key), icon: 'ti-point' };
const estadoDe = (key) => ESTADOS.find(e => e.key === key) || { key, label: bonito(key), color: '#6b7280', bg: '#f3f4f6' };

// Si un registro trae un origen que ya no está en el catálogo, se agrega a sus opciones.
const opcionesOrigen = (actual) => {
  if (!actual || ORIGENES_ELEGIBLES.some(o => o.key === actual)) return ORIGENES_ELEGIBLES;
  return [...ORIGENES_ELEGIBLES, origenDe(actual)];
};

const FORM_INICIAL = {
  fecha_contacto: '', nombre: '', documento: '', telefono: '',
  origen: '', origen_detalle: '', proyecto: '',
  responsable_id: '', estado: 'nuevo', motivo_perdida: '',
  cotizacion_numero: '', notas: '',
};

const FILTROS_INICIALES = { origen: '', estado: '', responsable: '', desde: '', hasta: '' };

/* ── Fechas: 'YYYY-MM-DD' como texto, sin pasar por UTC ── */
const pad = (n) => String(n).padStart(2, '0');
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const soloFecha = (v) => (v ? String(v).slice(0, 10) : '');
const formatearFecha = (v) => {
  const f = soloFecha(v);
  if (!f) return '—';
  const [y, m, d] = f.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
};

function nombreDeUsuario(u) {
  return u?.nombre || u?.nombre_completo || u?.nombreCompleto || u?.name || u?.username
    || u?.correo || u?.email || (u?.id != null ? `Usuario #${u.id}` : null);
}

/* ── Conversión entre el formulario (todo texto) y lo que recibe la API ── */
const textoONull = (v) => {
  const s = String(v ?? '').trim();
  return s || null;
};

function formDesdeLead(l) {
  return {
    fecha_contacto: soloFecha(l.fecha_contacto),
    nombre: l.nombre ?? '',
    documento: l.documento ?? '',
    telefono: l.telefono ?? '',
    origen: l.origen || 'sin_definir',
    origen_detalle: l.origen_detalle ?? '',
    proyecto: l.proyecto ?? '',
    responsable_id: l.responsable_id ?? '',
    estado: l.estado || 'nuevo',
    motivo_perdida: l.motivo_perdida ?? '',
    cotizacion_numero: l.cotizacion_numero ?? '',
    notas: l.notas ?? '',
  };
}

function payloadDeForm(f) {
  return {
    fecha_contacto: textoONull(f.fecha_contacto),
    nombre: f.nombre.trim(),
    documento: textoONull(f.documento),
    telefono: textoONull(f.telefono),
    origen: f.origen || 'sin_definir',
    origen_detalle: textoONull(f.origen_detalle),
    proyecto: textoONull(f.proyecto),
    responsable_id: f.responsable_id === '' ? null : Number(f.responsable_id),
    estado: f.estado,
    motivo_perdida: f.estado === 'perdido' ? textoONull(f.motivo_perdida) : null,
    cotizacion_numero: textoONull(f.cotizacion_numero),
    notas: textoONull(f.notas),
  };
}

function validar(f) {
  if (!f.nombre.trim()) return 'El nombre o razón social es obligatorio.';
  const doc = f.documento.trim();
  if (doc && !/^(\d{8}|\d{11})$/.test(doc)) return 'El documento debe ser un DNI (8 dígitos) o un RUC (11 dígitos).';
  if (!f.origen) return 'Elige de dónde llegó el contacto.';
  if (f.origen === 'otro' && !f.origen_detalle.trim()) return 'Escribe cómo llegó el contacto.';
  if (f.estado === 'perdido' && !f.motivo_perdida.trim()) return 'Indica por qué se perdió el contacto.';
  return '';
}

/* ── Filtros y cálculos ── */
function enPeriodo(l, f) {
  if (!f.desde && !f.hasta) return true;
  const d = soloFecha(l.fecha_contacto);
  if (!d) return false;
  if (f.desde && d < f.desde) return false;
  if (f.hasta && d > f.hasta) return false;
  return true;
}

function ordenar(a, b) {
  const fa = soloFecha(a.fecha_contacto);
  const fb = soloFecha(b.fecha_contacto);
  if (fa && fb && fa !== fb) return fa < fb ? 1 : -1;
  if (fa && !fb) return -1;
  if (!fa && fb) return 1;
  return b.id - a.id;
}

// Conversión = ganados / (ganados + perdidos). "No respondió" no cuenta como cerrado.
function resumir(lista) {
  const ganados = lista.filter(l => l.estado === 'ganado').length;
  const perdidos = lista.filter(l => l.estado === 'perdido').length;
  const cerrados = ganados + perdidos;
  return {
    total: lista.length,
    activos: lista.filter(l => ESTADOS_ACTIVOS.includes(l.estado)).length,
    ganados,
    perdidos,
    noRespondio: lista.filter(l => l.estado === 'no_respondio').length,
    conversion: cerrados ? Math.round((ganados / cerrados) * 100) : 0,
    sinOrigen: lista.filter(l => !l.origen || l.origen === 'sin_definir').length,
  };
}

/* ── Tema mínimo: solo para que los campos de MUI usen la fuente de la app ── */
const tema = createTheme({
  palette: { primary: { main: '#3b82f6' } },
  shape: { borderRadius: 8 },
  typography: { fontFamily: 'inherit', fontSize: 13, button: { textTransform: 'none', fontWeight: 600 } },
  components: {
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiButton: { defaultProps: { disableElevation: true } },
  },
});

// Campo de texto normal con etiqueta arriba
const Campo = (props) => <TextField InputLabelProps={{ shrink: true }} {...props} />;

// Lista desplegable normal (para formulario y filtros)
const Lista = ({ children, ...props }) => (
  <TextField select InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }} {...props}>
    {children}
  </TextField>
);

// Lista desplegable compacta para usar dentro de la tabla
function ListaTabla({ value, onChange, opciones, color, bg, borde }) {
  return (
    <Select size="small" value={value} onChange={e => onChange(e.target.value)}
      sx={{
        minWidth: 150, fontSize: 12.5, bgcolor: bg || '#fff', color: color || '#374151',
        fontWeight: color ? 600 : 400,
        '& .MuiSelect-select': { py: '6px' },
        '& .MuiSelect-icon': { color: 'inherit' },
        '& fieldset': { borderColor: borde || '#e5e7eb' },
      }}>
      {opciones.map(o => <MenuItem key={o.key} value={o.key} sx={{ fontSize: 13 }}>{o.label}</MenuItem>)}
    </Select>
  );
}

function ContactosInner() {
  const toast = useToast();

  const [leads, setLeads] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const [vista, setVista] = useState('lista'); // lista | panel
  const [busqueda, setBusqueda] = useState('');
  const [filtros, setFiltros] = useState(FILTROS_INICIALES);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const filtrosActivos = Object.values(filtros).some(Boolean);

  const [modal, setModal] = useState(null); // null | { modo: 'nuevo' } | { modo: 'editar', id }
  const [form, setForm] = useState(FORM_INICIAL);
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);

  const [motivoModal, setMotivoModal] = useState(null); // null | { lead, texto }

  const cargar = useCallback(async () => {
    try {
      const data = await getLeads();
      setLeads(Array.isArray(data) ? data : []);
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
    getUsuarios().then(l => setUsuarios(l || [])).catch(() => setUsuarios([]));
  }, [cargar]);

  const nombreResponsable = useMemo(
    () => Object.fromEntries(usuarios.map(u => [String(u.id), nombreDeUsuario(u)])),
    [usuarios]
  );

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return leads
      .filter(l => {
        if (q) {
          const coincide = [l.nombre, l.documento, l.telefono, l.proyecto, l.cotizacion_numero, l.origen_detalle]
            .some(v => String(v ?? '').toLowerCase().includes(q));
          if (!coincide) return false;
        }
        if (filtros.origen && (l.origen || 'sin_definir') !== filtros.origen) return false;
        if (filtros.estado && l.estado !== filtros.estado) return false;
        if (filtros.responsable && String(l.responsable_id ?? '') !== filtros.responsable) return false;
        return enPeriodo(l, filtros);
      })
      .sort(ordenar);
  }, [leads, busqueda, filtros]);

  const global = useMemo(() => resumir(leads), [leads]);

  /* ── Crear / editar ── */
  function abrirNuevo() {
    setForm({ ...FORM_INICIAL, fecha_contacto: hoyLocal() });
    setFormErr('');
    setModal({ modo: 'nuevo' });
  }

  function abrirEditar(lead) {
    setForm(formDesdeLead(lead));
    setFormErr('');
    setModal({ modo: 'editar', id: lead.id });
  }

  const setCampo = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }));

  async function handleGuardar() {
    setFormErr('');
    const error = validar(form);
    if (error) { setFormErr(error); return; }

    const payload = payloadDeForm(form);
    if (modal.modo === 'nuevo' && payload.documento) {
      const repetido = leads.find(l => l.documento === payload.documento);
      if (repetido && !window.confirm(`Ya existe "${repetido.nombre}" con el documento ${payload.documento}. ¿Registrarlo de todos modos?`)) return;
    }

    setSaving(true);
    try {
      if (modal.modo === 'nuevo') await postLead(payload);
      else await putLead(modal.id, payload);
      await cargar();
      setModal(null);
      toast(modal.modo === 'nuevo' ? `Registrado: ${payload.nombre}` : 'Contacto actualizado', 'success');
    } catch (e) {
      setFormErr(e.message || 'No se pudo guardar. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  /* ── Cambios rápidos desde la tabla (origen, estado) ── */
  async function aplicarCambio(lead, cambios, mensaje) {
    try {
      const payload = payloadDeForm(formDesdeLead({ ...lead, ...cambios }));
      await putLead(lead.id, payload);
      setLeads(prev => prev.map(x => (x.id === lead.id ? { ...x, ...payload } : x)));
      if (mensaje) toast(mensaje, 'success');
      return true;
    } catch (e) {
      toast('Error al guardar: ' + (e.message || 'intenta de nuevo'), 'err');
      return false;
    }
  }

  function cambiarOrigen(lead, origen) {
    if (origen === lead.origen) return;
    if (origen === 'otro') {
      // "Otro" necesita que escribas cómo llegó: abre la ficha con ese origen ya elegido
      setForm({ ...formDesdeLead(lead), origen: 'otro' });
      setFormErr('');
      setModal({ modo: 'editar', id: lead.id });
      return;
    }
    aplicarCambio(lead, { origen });
  }

  function cambiarEstado(lead, estado) {
    if (estado === lead.estado) return;
    if (estado === 'perdido') {
      setMotivoModal({ lead, texto: lead.motivo_perdida || '' });
      return;
    }
    aplicarCambio(lead, { estado, motivo_perdida: null });
  }

  async function confirmarPerdido() {
    const texto = motivoModal.texto.trim();
    if (!texto) { toast('Escribe el motivo', 'warn'); return; }
    const ok = await aplicarCambio(motivoModal.lead, { estado: 'perdido', motivo_perdida: texto }, 'Marcado como perdido');
    if (ok) setMotivoModal(null);
  }

  async function eliminar(lead) {
    if (!window.confirm(`¿Eliminar a ${lead.nombre}? Esta acción no se puede deshacer.`)) return;
    try {
      await deleteLead(lead.id);
      setLeads(prev => prev.filter(x => x.id !== lead.id));
      toast('Contacto eliminado', '');
    } catch {
      toast('Error al eliminar', 'err');
    }
  }

  function verSinOrigen() {
    setFiltros({ ...FILTROS_INICIALES, origen: 'sin_definir' });
    setMostrarFiltros(true);
    setVista('lista');
  }

  /* ── Panel: se calcula solo con el rango de fechas ── */
  const periodo = useMemo(() => leads.filter(l => enPeriodo(l, filtros)), [leads, filtros]);
  const stats = useMemo(() => resumir(periodo), [periodo]);
  const sinFecha = useMemo(() => leads.filter(l => !soloFecha(l.fecha_contacto)).length, [leads]);

  const porOrigen = useMemo(() => {
    const keys = [...new Set(periodo.map(l => l.origen || 'sin_definir'))];
    return keys.map(key => {
      const del = periodo.filter(l => (l.origen || 'sin_definir') === key);
      const ganados = del.filter(l => l.estado === 'ganado').length;
      const perdidos = del.filter(l => l.estado === 'perdido').length;
      return { ...origenDe(key), total: del.length, ganados, cerrados: ganados + perdidos };
    }).sort((a, b) => b.total - a.total);
  }, [periodo]);

  const porEstado = useMemo(
    () => ESTADOS.map(e => ({ ...e, total: periodo.filter(l => l.estado === e.key).length })),
    [periodo]
  );
  const maxOrigen = Math.max(1, ...porOrigen.map(o => o.total));
  const maxEstado = Math.max(1, ...porEstado.map(e => e.total));
  const conversionPorOrigen = porOrigen.filter(o => o.key !== 'sin_definir');

  /* ── Render ── */
  return (
    <div className="page">
      <style>{ESTILOS}</style>

      <div className="header">
        <div className="brand">
          <div className="brand-icon" style={{ background: '#3b82f618', color: '#3b82f6' }}>
            <i className="ti ti-address-book"></i>
          </div>
          <div>
            <h1>Contactos</h1>
            <p>Quién nos escribe, por dónde llega y cuántos se convierten · CAPTUSTEC</p>
          </div>
        </div>
        <button className="btn-add" onClick={abrirNuevo}>
          <i className="ti ti-user-plus" style={{ fontSize: 15 }}></i> Nuevo contacto
        </button>
      </div>

      {offline && (
        <div className="banner show">
          <i className="ti ti-wifi-off" style={{ fontSize: 15 }}></i>
          No se puede conectar al servidor.
        </div>
      )}

      <div className="ct-tabs">
        <button className={`ct-tab${vista === 'lista' ? ' active' : ''}`} onClick={() => setVista('lista')}>
          <i className="ti ti-list"></i> Lista
        </button>
        <button className={`ct-tab${vista === 'panel' ? ' active' : ''}`} onClick={() => setVista('panel')}>
          <i className="ti ti-chart-bar"></i> Panel
        </button>
      </div>

      {/* ── LISTA ── */}
      {vista === 'lista' && (
        <>
          <div className="kpi-row tres">
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-users" style={{ fontSize: 13, color: '#6b7280' }}></i> Contactos</div>
              <div className="kpi-value">{global.total}</div>
              <div className="kpi-sub">{global.ganados} ganados</div>
            </div>
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-hourglass" style={{ fontSize: 13, color: '#0ea5e9' }}></i> En proceso</div>
              <div className="kpi-value" style={{ color: '#0ea5e9' }}>{global.activos}</div>
              <div className="kpi-sub">Nuevos, contactados, en seguimiento y cotizados</div>
            </div>
            <div className="kpi" style={{ cursor: global.sinOrigen ? 'pointer' : 'default' }} onClick={global.sinOrigen ? verSinOrigen : undefined}>
              <div className="kpi-label"><i className="ti ti-help-circle" style={{ fontSize: 13, color: '#f59e0b' }}></i> Sin origen definido</div>
              <div className="kpi-value" style={{ color: global.sinOrigen ? '#f59e0b' : '#10b981' }}>{global.sinOrigen}</div>
              <div className="kpi-sub">{global.sinOrigen ? 'Toca para completarlos' : 'Todos tienen origen'}</div>
            </div>
          </div>

          <div className="form-card" style={{ padding: '12px 20px', marginBottom: 20 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="filtro-row" style={{ padding: 0, margin: 0, border: 'none', flex: 1, minWidth: 220 }}>
                <i className="ti ti-search" style={{ fontSize: 16, color: '#9ca3af', marginLeft: 5 }}></i>
                <input type="text" placeholder="Buscar por nombre, documento, teléfono, proyecto o cotización..." value={busqueda}
                  onChange={e => setBusqueda(e.target.value)}
                  style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', padding: '8px' }} />
              </div>
              <button className="btn-edit" style={{ width: 'auto', padding: '0 12px', gap: 6, display: 'flex', alignItems: 'center' }}
                onClick={() => setMostrarFiltros(m => !m)}>
                <i className="ti ti-filter"></i> Filtros{filtrosActivos ? ' ●' : ''}
              </button>
            </div>

            {mostrarFiltros && (
              <div className="ct-filtros">
                <div className="ct-filtro-campo">
                  <Lista label="Origen" value={filtros.origen} onChange={e => setFiltros(f => ({ ...f, origen: e.target.value }))}>
                    <MenuItem value="">Todos</MenuItem>
                    {ORIGENES.map(o => <MenuItem key={o.key} value={o.key}>{o.label}</MenuItem>)}
                  </Lista>
                </div>
                <div className="ct-filtro-campo">
                  <Lista label="Estado" value={filtros.estado} onChange={e => setFiltros(f => ({ ...f, estado: e.target.value }))}>
                    <MenuItem value="">Todos</MenuItem>
                    {ESTADOS.map(e => <MenuItem key={e.key} value={e.key}>{e.label}</MenuItem>)}
                  </Lista>
                </div>
                <div className="ct-filtro-campo">
                  <Lista label="Responsable" value={filtros.responsable} onChange={e => setFiltros(f => ({ ...f, responsable: e.target.value }))}>
                    <MenuItem value="">Todos</MenuItem>
                    {usuarios.map(u => <MenuItem key={u.id} value={String(u.id)}>{nombreDeUsuario(u)}</MenuItem>)}
                  </Lista>
                </div>
                <div className="ct-filtro-campo">
                  <Campo type="date" label="Desde" value={filtros.desde} onChange={e => setFiltros(f => ({ ...f, desde: e.target.value }))} />
                </div>
                <div className="ct-filtro-campo">
                  <Campo type="date" label="Hasta" value={filtros.hasta} onChange={e => setFiltros(f => ({ ...f, hasta: e.target.value }))} />
                </div>
                {filtrosActivos && (
                  <Button variant="outlined" color="error" onClick={() => setFiltros(FILTROS_INICIALES)} sx={{ alignSelf: 'flex-end', height: 40 }}>
                    Limpiar
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="table-card">
            <div className="table-head">
              <div className="table-title"><i className="ti ti-list-details"></i> Lista de contactos</div>
              <div className="table-actions"><span className="badge">{filtrados.length} registro(s)</span></div>
            </div>

            {loading ? (
              <div className="empty"><i className="ti ti-loader-2"></i><p>Cargando contactos...</p></div>
            ) : !filtrados.length ? (
              <div className="empty">
                <i className="ti ti-address-book"></i>
                <p>{leads.length ? 'Ningún contacto coincide con los filtros' : 'Todavía no hay contactos. Registra el primero con "Nuevo contacto".'}</p>
              </div>
            ) : (
              <div className="ct-scroll">
                <table>
                  <thead>
                    <tr><th>Fecha</th><th>Contacto</th><th>Proyecto</th><th>Origen</th><th>Estado</th><th>Responsable</th><th>Cotización</th><th></th></tr>
                  </thead>
                  <tbody>
                    {filtrados.map(l => {
                      const est = estadoDe(l.estado);
                      const origenActual = l.origen || 'sin_definir';
                      const sinOrigen = origenActual === 'sin_definir';
                      return (
                        <tr key={l.id} className="row-in">
                          <td className="ct-nowrap" style={{ fontSize: 12, color: '#6b7280' }}>{formatearFecha(l.fecha_contacto)}</td>
                          <td style={{ cursor: 'pointer' }} onClick={() => abrirEditar(l)}>
                            <div style={{ fontWeight: 500, color: '#111827' }}>{l.nombre}</div>
                            <div className="ct-sub">
                              {l.documento || 'Sin documento'}{l.telefono ? ` · ${l.telefono}` : ''}
                            </div>
                          </td>
                          <td style={{ maxWidth: 240, fontSize: 13 }} title={l.proyecto || ''}>
                            {l.proyecto || <span style={{ color: '#d1d5db' }}>—</span>}
                          </td>
                          <td>
                            <ListaTabla value={origenActual} opciones={opcionesOrigen(origenActual)}
                              onChange={v => cambiarOrigen(l, v)}
                              bg={sinOrigen ? '#fffbeb' : undefined} color={sinOrigen ? '#b45309' : undefined}
                              borde={sinOrigen ? '#fde68a' : undefined} />
                            {l.origen_detalle && <div className="ct-sub" title={l.origen_detalle}>{l.origen_detalle}</div>}
                          </td>
                          <td>
                            <ListaTabla value={l.estado} opciones={ESTADOS}
                              onChange={v => cambiarEstado(l, v)}
                              bg={est.bg} color={est.color} borde={est.bg} />
                            {l.estado === 'perdido' && l.motivo_perdida && (
                              <div className="ct-sub" style={{ color: '#dc2626' }} title={l.motivo_perdida}>{l.motivo_perdida}</div>
                            )}
                          </td>
                          <td style={{ fontSize: 13 }}>
                            {l.responsable_id != null && nombreResponsable[String(l.responsable_id)]
                              ? nombreResponsable[String(l.responsable_id)]
                              : <span style={{ color: '#d1d5db' }}>—</span>}
                          </td>
                          <td className="ct-nowrap" style={{ fontSize: 13 }}>
                            {l.cotizacion_numero || <span style={{ color: '#d1d5db' }}>—</span>}
                          </td>
                          <td style={{ display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'flex-end' }}>
                            <button className="btn-edit" onClick={() => abrirEditar(l)} title="Editar"><i className="ti ti-pencil"></i></button>
                            <button className="btn-del" onClick={() => eliminar(l)} title="Eliminar"><i className="ti ti-trash"></i></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── PANEL ── */}
      {vista === 'panel' && (
        <div>
          <div className="form-card" style={{ padding: '12px 20px', marginBottom: 20, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ width: 170 }}>
              <Campo type="date" label="Desde" value={filtros.desde} onChange={e => setFiltros(f => ({ ...f, desde: e.target.value }))} />
            </div>
            <div style={{ width: 170 }}>
              <Campo type="date" label="Hasta" value={filtros.hasta} onChange={e => setFiltros(f => ({ ...f, hasta: e.target.value }))} />
            </div>
            {(filtros.desde || filtros.hasta) && (
              <Button variant="outlined" color="error" onClick={() => setFiltros(f => ({ ...f, desde: '', hasta: '' }))} sx={{ height: 40 }}>
                Ver todo el periodo
              </Button>
            )}
            {(filtros.desde || filtros.hasta) && sinFecha > 0 && (
              <span style={{ fontSize: 12, color: '#9ca3af' }}>
                {sinFecha} contacto(s) sin fecha no entran en este rango.
              </span>
            )}
          </div>

          <div className="kpi-row tres">
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-users"></i> Contactos</div>
              <div className="kpi-value">{stats.total}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-hourglass"></i> En proceso</div>
              <div className="kpi-value" style={{ color: '#0ea5e9' }}>{stats.activos}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-briefcase"></i> Ganados</div>
              <div className="kpi-value" style={{ color: '#10b981' }}>{stats.ganados}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-x"></i> Perdidos</div>
              <div className="kpi-value" style={{ color: '#dc2626' }}>{stats.perdidos}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-message-off"></i> No respondieron</div>
              <div className="kpi-value" style={{ color: '#6b7280' }}>{stats.noRespondio}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label"><i className="ti ti-percentage"></i> Conversión</div>
              <div className="kpi-value">{stats.conversion}%</div>
              <div className="kpi-sub">Ganados sobre cerrados (ganados + perdidos)</div>
            </div>
            <div className="kpi" style={{ cursor: stats.sinOrigen ? 'pointer' : 'default' }} onClick={stats.sinOrigen ? verSinOrigen : undefined}>
              <div className="kpi-label"><i className="ti ti-help-circle"></i> Sin origen definido</div>
              <div className="kpi-value" style={{ color: stats.sinOrigen ? '#f59e0b' : '#10b981' }}>{stats.sinOrigen}</div>
              <div className="kpi-sub">{stats.sinOrigen ? 'Toca para completarlos' : 'Todos tienen origen'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            <div className="table-card">
              <div className="table-head"><div className="table-title"><i className="ti ti-share"></i> Contactos por origen</div></div>
              <div style={{ padding: 16 }}>
                {!porOrigen.length && <div className="ct-vacio">Sin datos en este periodo</div>}
                {porOrigen.map(o => (
                  <div key={o.key} className="ct-bar-row">
                    <span className="ct-bar-label"><i className={`ti ${o.icon}`}></i> {o.label}</span>
                    <div className="ct-bar-track"><div className="ct-bar-fill" style={{ width: `${(o.total / maxOrigen) * 100}%` }}></div></div>
                    <span className="ct-bar-total">{o.total}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="table-card">
              <div className="table-head"><div className="table-title"><i className="ti ti-filter"></i> Contactos por estado</div></div>
              <div style={{ padding: 16 }}>
                {porEstado.map(e => (
                  <div key={e.key} className="ct-bar-row">
                    <span className="ct-bar-label">{e.label}</span>
                    <div className="ct-bar-track"><div className="ct-bar-fill" style={{ width: `${(e.total / maxEstado) * 100}%`, background: e.color }}></div></div>
                    <span className="ct-bar-total">{e.total}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="table-card">
              <div className="table-head"><div className="table-title"><i className="ti ti-percentage"></i> Conversión por origen</div></div>
              <div style={{ padding: 16 }}>
                {!conversionPorOrigen.length ? (
                  <div className="ct-vacio">Completa el origen de los contactos para ver cuál convierte mejor.</div>
                ) : (
                  <table>
                    <thead><tr><th>Origen</th><th>Contactos</th><th>Ganados</th><th>Conversión</th></tr></thead>
                    <tbody>
                      {conversionPorOrigen.map(o => (
                        <tr key={o.key}>
                          <td><i className={`ti ${o.icon}`} style={{ color: '#9ca3af', marginRight: 6 }}></i>{o.label}</td>
                          <td>{o.total}</td>
                          <td>{o.ganados}</td>
                          <td>{o.cerrados ? `${Math.round((o.ganados / o.cerrados) * 100)}%` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {porOrigen.some(o => o.key === 'sin_definir') && conversionPorOrigen.length > 0 && (
                  <div className="ct-vacio" style={{ textAlign: 'left', paddingBottom: 0 }}>
                    Los contactos sin origen definido no se cuentan aquí.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── DIÁLOGO: CREAR / EDITAR ── */}
      <Dialog open={!!modal} onClose={() => !saving && setModal(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 700 }}>
          {modal?.modo === 'nuevo' ? 'Nuevo contacto' : 'Editar contacto'}
        </DialogTitle>
        <DialogContent dividers>
          <div className="ct-form">
            <div className="ct-full">
              <Campo label="Nombre o razón social *" autoFocus placeholder="Ej: Empresa ABC S.A.C. / Juan Pérez"
                value={form.nombre} onChange={e => setCampo('nombre', e.target.value)} />
            </div>
            <Campo label="DNI / RUC" placeholder="8 u 11 dígitos" value={form.documento}
              inputProps={{ inputMode: 'numeric', maxLength: 11 }}
              onChange={e => setCampo('documento', e.target.value.replace(/\D/g, ''))} />
            <Campo label="Teléfono / WhatsApp" placeholder="999 999 999" value={form.telefono}
              onChange={e => setCampo('telefono', e.target.value)} />
            <Campo type="date" label="Fecha de contacto" value={form.fecha_contacto}
              onChange={e => setCampo('fecha_contacto', e.target.value)} />
            <Lista label="Responsable" value={form.responsable_id} onChange={e => setCampo('responsable_id', e.target.value)}>
              <MenuItem value="">Sin asignar</MenuItem>
              {usuarios.map(u => <MenuItem key={u.id} value={u.id}>{nombreDeUsuario(u)}</MenuItem>)}
            </Lista>
            <Lista label="¿Por dónde llegó? *" value={form.origen} onChange={e => setCampo('origen', e.target.value)}>
              {!form.origen && <MenuItem value="" disabled>Elige una opción...</MenuItem>}
              {opcionesOrigen(form.origen).map(o => <MenuItem key={o.key} value={o.key}>{o.label}</MenuItem>)}
            </Lista>
            <Campo label={form.origen === 'otro' ? '¿Cómo llegó? *' : 'Detalle del origen'}
              placeholder={form.origen === 'otro' ? 'Escríbelo: ej. feria, letrero, vecino...' : 'Ej: anuncio de marzo, lo recomendó Pedro'}
              value={form.origen_detalle} onChange={e => setCampo('origen_detalle', e.target.value)} />
            <div className="ct-full">
              <Campo label="Proyecto o consulta" placeholder="Ej: Cámaras para su tienda" value={form.proyecto}
                onChange={e => setCampo('proyecto', e.target.value)} />
            </div>
            <Lista label="Estado" value={form.estado} onChange={e => setCampo('estado', e.target.value)}>
              {ESTADOS.map(e => <MenuItem key={e.key} value={e.key}>{e.label}</MenuItem>)}
            </Lista>
            <Campo label="N.º de cotización" placeholder="Si ya se le envió una" value={form.cotizacion_numero}
              inputProps={{ maxLength: 50 }} onChange={e => setCampo('cotizacion_numero', e.target.value)} />
            {form.estado === 'perdido' && (
              <div className="ct-full">
                <Campo label="Motivo por el que se perdió *" placeholder="Ej: precio, ya contrató a otro" value={form.motivo_perdida}
                  onChange={e => setCampo('motivo_perdida', e.target.value)} />
              </div>
            )}
            <div className="ct-full">
              <Campo label="Notas" multiline minRows={3} value={form.notas} onChange={e => setCampo('notas', e.target.value)} />
            </div>
          </div>
          {formErr && <Alert severity="error" sx={{ mt: 2 }}>{formErr}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setModal(null)} disabled={saving}>Cancelar</Button>
          <Button variant="contained" onClick={handleGuardar} disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── DIÁLOGO: MOTIVO DE PÉRDIDA ── */}
      <Dialog open={!!motivoModal} onClose={() => setMotivoModal(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>¿Por qué se perdió?</DialogTitle>
        <DialogContent>
          <Campo autoFocus sx={{ mt: 2 }} label={motivoModal?.lead.nombre} placeholder="Ej: precio, ya contrató a otro"
            value={motivoModal?.texto || ''}
            onChange={e => setMotivoModal(m => ({ ...m, texto: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && confirmarPerdido()} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button color="inherit" onClick={() => setMotivoModal(null)}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={confirmarPerdido}>Marcar como perdido</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}

export default function Contactos() {
  return (
    <ThemeProvider theme={tema}>
      <ContactosInner />
    </ThemeProvider>
  );
}

// Estilos propios (prefijo ct-) que se suman a los globales sin reemplazarlos.
const ESTILOS = `
.ct-tabs { display: flex; gap: 4px; margin-bottom: 16px; background: #f3f4f6; padding: 4px; border-radius: 10px; width: fit-content; }
.ct-tab { display: flex; align-items: center; gap: 6px; padding: 7px 14px; border: none; background: transparent; border-radius: 8px; font-size: 13px; font-weight: 500; color: #6b7280; cursor: pointer; }
.ct-tab.active { background: #fff; color: #111827; box-shadow: 0 1px 2px rgba(0,0,0,.08); }

.ct-filtros { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 16px; padding-top: 16px; border-top: 1px solid #f3f4f6; }
.ct-filtro-campo { width: 170px; }

.ct-form { display: grid; grid-template-columns: 1fr 1fr; gap: 20px 16px; padding-top: 6px; }
.ct-full { grid-column: 1 / -1; }
@media (max-width: 600px) { .ct-form { grid-template-columns: 1fr; } }

.ct-scroll { overflow-x: auto; }
.ct-nowrap { white-space: nowrap; }
.ct-sub { font-size: 11px; color: #9ca3af; margin-top: 2px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ct-bar-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.ct-bar-label { font-size: 12px; color: #4b5563; width: 150px; flex-shrink: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ct-bar-track { flex: 1; height: 8px; background: #f3f4f6; border-radius: 4px; overflow: hidden; }
.ct-bar-fill { height: 100%; background: #3b82f6; border-radius: 4px; }
.ct-bar-total { font-size: 12px; color: #9ca3af; width: 24px; text-align: right; flex-shrink: 0; }
.ct-vacio { font-size: 12px; color: #9ca3af; text-align: center; padding: 14px 6px; }
`;