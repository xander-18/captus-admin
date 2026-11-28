import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, CalendarDays, Check, CircleDot, ClipboardList, MessageSquare, Pencil, Search, Trash2, Users, X,
} from 'lucide-react';

/* ── Constantes y utilidades compartidas con pages/Asignaciones.jsx ──
   (Se mantienen TODOS los exports de antes para no romper imports existentes.) */

/* ESTADOS: color = punto / borde · bg = fondo suave · fg = texto sobre ese fondo */
export const ESTADOS = [
  { id: 'pendiente',   label: 'Pendiente',   color: '#6b7280', bg: '#f3f4f6', fg: '#4b5563' },
  { id: 'en_proceso',  label: 'En proceso',  color: '#1a56db', bg: '#dbeafe', fg: '#1e40af' },
  { id: 'en_revision', label: 'En revisión', color: '#d97706', bg: '#fef3c7', fg: '#92400e' },
  { id: 'completada',  label: 'Completada',  color: '#059669', bg: '#d1fae5', fg: '#065f46' },
];

export const estadoDe = (id) => ESTADOS.find((s) => s.id === id) || ESTADOS[0];

/* Colores por persona: la misma persona siempre tiene el mismo color. */
const PALETA_PERSONAS = [
  { bg: '#dbeafe', fg: '#1e40af' }, // azul
  { bg: '#fce7f3', fg: '#9d174d' }, // rosa
  { bg: '#d1fae5', fg: '#065f46' }, // verde
  { bg: '#fef3c7', fg: '#92400e' }, // ámbar
  { bg: '#ede9fe', fg: '#5b21b6' }, // violeta
  { bg: '#cffafe', fg: '#155e75' }, // cian
  { bg: '#ffedd5', fg: '#9a3412' }, // naranja
  { bg: '#ecfccb', fg: '#3f6212' }, // lima
];

export const colorPersona = (id) => {
  const s = String(id ?? '');
  const n = Number(s);
  const h = Number.isInteger(n)
    ? Math.abs(n)
    : [...s].reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
  return PALETA_PERSONAS[Math.abs(h) % PALETA_PERSONAS.length];
};

// El usuario puede tener el nombre en distintos campos según tu tabla
export const nombreDe = (u) => u?.nombre || u?.name || u?.username || u?.email || (u ? `Usuario ${u.id}` : '');

export const iniciales = (nombre = '') =>
  nombre.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

/* Avatar con el color de la persona.
   <Avatar usuario={u} />  ·  <Avatar usuario={u} small /> */
export function Avatar({ usuario, small = false }) {
  const c = colorPersona(usuario?.id);
  return (
    <span
      className={`as-avatar${small ? ' sm' : ''}`}
      style={{ background: c.bg, color: c.fg }}
      title={nombreDe(usuario)}
    >
      {iniciales(nombreDe(usuario))}
    </span>
  );
}

/* Etiqueta de estado con su color. <EstadoBadge estado={a.estado} /> */
export function EstadoBadge({ estado }) {
  const e = estadoDe(estado);
  return (
    <span className="tk-estado-badge" style={{ background: e.bg, color: e.fg }}>
      <span className="tk-dot" style={{ background: e.color }} />
      {e.label}
    </span>
  );
}

/* ── Fechas (AAAA-MM-DD, hora local) ──
   fecha_fin vacía = servicio de un solo día (termina el mismo día que empieza). */
export const iso = (d) => d.toLocaleDateString('en-CA');
export const hoyISO = () => iso(new Date());
export const enDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const aFecha = (f) => new Date(`${f}T00:00:00`);
export const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 864e5);
export const fmtDia = (f) => aFecha(f).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
const sumaDias = (f, n) => { const d = aFecha(f); d.setDate(d.getDate() + n); return iso(d); };
const plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`;

export const finDe = (a) => a.fecha_fin || a.fecha_inicio;

// "19 sep" · "19 sep → 22 sep"
export const rangoTexto = (a) => {
  const f = finDe(a);
  return a.fecha_inicio === f ? fmtDia(a.fecha_inicio) : `${fmtDia(a.fecha_inicio)} → ${fmtDia(f)}`;
};

// En qué punto está la asignación respecto a hoy
export const estadoPlan = (a, hoy) => {
  if (a.estado === 'completada') return { tipo: 'done', texto: 'Completada' };
  const i = a.fecha_inicio;
  const f = finDe(a);
  if (f < hoy) return { tipo: 'late', texto: `Atrasada ${plural(diasEntre(f, hoy), 'día')}` };
  if (i > hoy) {
    const n = diasEntre(hoy, i);
    return { tipo: 'soon', texto: n === 1 ? 'Mañana' : `En ${n} días` };
  }
  if (i === f) return { tipo: 'today', texto: 'Hoy' };
  return { tipo: 'active', texto: `En curso · día ${diasEntre(i, hoy) + 1} de ${diasEntre(i, f) + 1}` };
};

// Normaliza user_ids a partir de la asignación, con compatibilidad hacia atrás
// por si algún registro aún trae user_id (singular) de antes de la migración.
const idsIniciales = (a) => {
  if (Array.isArray(a.user_ids)) return a.user_ids.map(String);
  if (a.user_id != null) return [String(a.user_id)];
  return [];
};

/* ───────────────────────────── MODAL ───────────────────────────── */
export default function AsignacionModal({ asignacion, usuarios = [], onSave, onDelete, onClose }) {
  const esNueva = !asignacion.id;

  const [f, setF] = useState({
    nombre: asignacion.nombre ?? '',
    descripcion: asignacion.descripcion ?? '',
    fecha_inicio: asignacion.fecha_inicio ?? hoyISO(),
    fecha_fin: asignacion.fecha_fin ?? '',
    estado: asignacion.estado ?? 'pendiente',
    user_ids: idsIniciales(asignacion),
    comentarios: asignacion.comentarios ?? '',
  });
  // ¿Dura varios días? Si ya tenía fecha_fin distinta al inicio, abre en "Varios días".
  const [multi, setMulti] = useState(!!asignacion.fecha_fin && asignacion.fecha_fin !== asignacion.fecha_inicio);
  const [busca, setBusca] = useState('');
  const [error, setError] = useState(null); // { campo, msg }
  const [guardando, setGuardando] = useState(false);
  const nombreRef = useRef(null);

  const set = (k, v) => {
    setF((p) => ({ ...p, [k]: v }));
    if (error?.campo === k) setError(null);
  };

  // Esc cierra · el fondo no hace scroll mientras el modal está abierto
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !guardando) onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [guardando, onClose]);

  useEffect(() => { nombreRef.current?.focus(); }, []);

  const toggleUsuario = (id) => {
    const sid = String(id);
    setF((p) => ({
      ...p,
      user_ids: p.user_ids.includes(sid) ? p.user_ids.filter((x) => x !== sid) : [...p.user_ids, sid],
    }));
    if (error?.campo === 'personas') setError(null);
  };

  const cambiarInicio = (v) => {
    setF((p) => ({
      ...p,
      fecha_inicio: v,
      fecha_fin: multi && p.fecha_fin && v && p.fecha_fin < v ? v : p.fecha_fin,
    }));
    if (error?.campo === 'inicio' || error?.campo === 'fin') setError(null);
  };

  const elegirModo = (varios) => {
    setMulti(varios);
    if (varios && (!f.fecha_fin || f.fecha_fin <= f.fecha_inicio)) {
      set('fecha_fin', sumaDias(f.fecha_inicio || hoyISO(), 1));
    }
    if (!varios) set('fecha_fin', '');
  };

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return q ? usuarios.filter((u) => nombreDe(u).toLowerCase().includes(q)) : usuarios;
  }, [usuarios, busca]);

  // Resumen de duración
  const finEfectivo = multi && f.fecha_fin ? f.fecha_fin : f.fecha_inicio;
  const dias = f.fecha_inicio && finEfectivo >= f.fecha_inicio ? diasEntre(f.fecha_inicio, finEfectivo) + 1 : 0;

  const guardar = async () => {
    const falla = (campo, msg) => setError({ campo, msg });
    if (!f.nombre.trim()) { nombreRef.current?.focus(); return falla('nombre', 'Escribe el nombre del servicio o proyecto.'); }
    if (!f.user_ids.length) return falla('personas', 'Elige al menos una persona.');
    if (!f.fecha_inicio) return falla('inicio', 'Indica la fecha de inicio.');
    if (multi && f.fecha_fin && f.fecha_fin < f.fecha_inicio) return falla('fin', 'La fecha de fin no puede ser anterior al inicio.');

    setError(null);
    setGuardando(true);
    try {
      const fin = multi && f.fecha_fin && f.fecha_fin !== f.fecha_inicio ? f.fecha_fin : null;
      await onSave({
        ...f,
        nombre: f.nombre.trim(),
        descripcion: f.descripcion.trim(),
        comentarios: f.comentarios.trim(),
        fecha_fin: fin,
      });
    } catch (e) {
      setError({ campo: 'general', msg: e.message || 'No se pudo guardar. Inténtalo de nuevo.' });
      setGuardando(false);
    }
  };

  const err = (campo) => error?.campo === campo;

  return (
    <div className="as-overlay" onMouseDown={(e) => e.target === e.currentTarget && !guardando && onClose()}>
      <div className="as-modal" role="dialog" aria-modal="true" aria-labelledby="as-modal-title">
        {/* ── Cabecera ── */}
        <header className="as-m-head">
          <span className="as-m-ico">{esNueva ? <ClipboardList size={20} /> : <Pencil size={19} />}</span>
          <div>
            <h2 id="as-modal-title" className="as-m-title">{esNueva ? 'Nueva asignación' : 'Editar asignación'}</h2>
            <p className="as-m-sub">
              {esNueva ? 'Asigna un servicio o proyecto a tu equipo' : 'Actualiza los datos y guarda los cambios'}
            </p>
          </div>
          <button className="as-m-x" onClick={onClose} aria-label="Cerrar" type="button"><X size={18} /></button>
        </header>

        {/* ── Cuerpo (es lo único que hace scroll) ── */}
        <div className="as-m-body">
          {/* Servicio */}
          <section className="as-sec">
            <div className="as-field">
              <label htmlFor="as-nombre">Servicio o proyecto</label>
              <input
                id="as-nombre"
                ref={nombreRef}
                className={`as-input as-input-lg${err('nombre') ? ' err' : ''}`}
                value={f.nombre}
                onChange={(e) => set('nombre', e.target.value)}
                placeholder="Ej: Instalar cámaras en Los Olivos"
                maxLength={150}
              />
              {err('nombre') && <span className="as-field-err">{error.msg}</span>}
            </div>
            <div className="as-field">
              <label htmlFor="as-desc">Descripción <span className="as-opt">(opcional)</span></label>
              <textarea
                id="as-desc"
                className="as-textarea"
                rows={2}
                value={f.descripcion}
                onChange={(e) => set('descripcion', e.target.value)}
                placeholder="Dirección, materiales, detalles del trabajo…"
              />
            </div>
          </section>

          {/* Personas */}
          <section className="as-sec">
            <div className="as-sec-title">
              <Users size={15} /> Personas asignadas
              <span className="as-sec-meta">
                {f.user_ids.length > 0 ? (
                  <>
                    {plural(f.user_ids.length, 'seleccionada')}
                    <button type="button" className="as-link" onClick={() => set('user_ids', [])}>Limpiar</button>
                  </>
                ) : 'Ninguna aún'}
              </span>
            </div>

            {usuarios.length === 0 ? (
              <p className="as-hint">No hay personas disponibles.</p>
            ) : (
              <>
                {usuarios.length > 6 && (
                  <div className="as-search as-search-sm">
                    <Search size={15} className="lupa" />
                    <input
                      className="as-input"
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar persona…"
                    />
                  </div>
                )}
                <div className={`as-people${err('personas') ? ' err' : ''}`}>
                  {filtrados.map((u) => {
                    const sid = String(u.id);
                    const activo = f.user_ids.includes(sid);
                    const c = colorPersona(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        className={`as-person${activo ? ' on' : ''}`}
                        style={{ '--pc-bg': c.bg, '--pc-fg': c.fg }}
                        onClick={() => toggleUsuario(u.id)}
                        aria-pressed={activo}
                      >
                        <Avatar usuario={u} />
                        <span className="as-person-name">{nombreDe(u)}</span>
                        <span className="as-check">{activo && <Check size={12} strokeWidth={3.2} />}</span>
                      </button>
                    );
                  })}
                  {filtrados.length === 0 && <p className="as-hint as-span">Nadie coincide con “{busca}”.</p>}
                </div>
                {err('personas') && <span className="as-field-err">{error.msg}</span>}
              </>
            )}
          </section>

          {/* Fechas */}
          <section className="as-sec">
            <div className="as-sec-title"><CalendarDays size={15} /> Programación</div>

            <div className="as-seg" role="group" aria-label="Duración">
              <button type="button" className={!multi ? 'on' : ''} onClick={() => elegirModo(false)}>Un solo día</button>
              <button type="button" className={multi ? 'on' : ''} onClick={() => elegirModo(true)}>Varios días</button>
            </div>

            <div className={`as-dates${multi ? '' : ' single'}`}>
              <div>
                <span className="as-sublabel">{multi ? 'Empieza' : 'Fecha'}</span>
                <input
                  type="date"
                  className={`as-input${err('inicio') ? ' err' : ''}`}
                  value={f.fecha_inicio}
                  onChange={(e) => cambiarInicio(e.target.value)}
                />
              </div>
              {multi && (
                <>
                  <ArrowRight size={16} className="as-date-arrow" />
                  <div>
                    <span className="as-sublabel">Termina</span>
                    <input
                      type="date"
                      className={`as-input${err('fin') ? ' err' : ''}`}
                      min={f.fecha_inicio || undefined}
                      value={f.fecha_fin}
                      onChange={(e) => set('fecha_fin', e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
            {(err('inicio') || err('fin')) && <span className="as-field-err">{error.msg}</span>}

            <div className="as-quick">
              {[['Hoy', 0], ['Mañana', 1], ['En 2 días', 2]].map(([txt, n]) => (
                <button
                  key={txt}
                  type="button"
                  className={f.fecha_inicio === enDias(n) ? 'on' : ''}
                  onClick={() => cambiarInicio(enDias(n))}
                >
                  {txt}
                </button>
              ))}
              {dias > 0 && (
                <span className="as-dur">
                  {plural(dias, 'día')} · {fmtDia(f.fecha_inicio)}{dias > 1 ? ` → ${fmtDia(finEfectivo)}` : ''}
                </span>
              )}
            </div>
          </section>

          {/* Estado */}
          <section className="as-sec">
            <div className="as-sec-title"><CircleDot size={15} /> Estado</div>
            <div className="as-estados" role="group" aria-label="Estado">
              {ESTADOS.map((s) => {
                const activo = f.estado === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`as-estado-opt${activo ? ' on' : ''}`}
                    style={{ '--c': s.color, '--bg': s.bg, '--fg': s.fg }}
                    onClick={() => set('estado', s.id)}
                    aria-pressed={activo}
                  >
                    <span className="as-dot" />
                    {s.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Comentarios */}
          <section className="as-sec">
            <div className="as-sec-title"><MessageSquare size={15} /> Seguimiento <span className="as-opt">(opcional)</span></div>
            <textarea
              className="as-textarea"
              rows={3}
              value={f.comentarios}
              onChange={(e) => set('comentarios', e.target.value)}
              placeholder="Notas, avances o pendientes del trabajo…"
              aria-label="Comentarios"
            />
          </section>

          {err('general') && <div className="as-alert" role="alert">{error.msg}</div>}
        </div>

        {/* ── Pie fijo: siempre visible ── */}
        <footer className="as-m-foot">
          {!esNueva && (
            <button type="button" className="as-btn danger" onClick={() => onDelete(asignacion.id)} disabled={guardando}>
              <Trash2 size={15} /> <span className="as-btn-txt">Eliminar</span>
            </button>
          )}
          <button type="button" className="as-btn spacer" onClick={onClose} disabled={guardando}>Cancelar</button>
          <button type="button" className="as-btn primary" onClick={guardar} disabled={guardando}>
            {guardando ? 'Guardando…' : esNueva ? 'Crear asignación' : 'Guardar cambios'}
          </button>
        </footer>
      </div>
    </div>
  );
}