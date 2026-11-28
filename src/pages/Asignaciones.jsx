import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CalendarDays, Check, CheckCircle2, ChevronDown, ClipboardList, Clock, Plus, Search, SearchX, X,
} from 'lucide-react';
import {
  getAsignaciones, postAsignacion, putAsignacion, patchAsignacionEstado, deleteAsignacion, getUsuarios,
} from '../api';
import AsignacionModal, {
  Avatar, ESTADOS, hoyISO, enDias, finDe, rangoTexto, estadoPlan, nombreDe, estadoDe,
} from '../components/AsignacionModal';

const PLAN_ICONO = {
  late: AlertTriangle,
  done: Check,
  today: Clock,
  active: Clock,
  soon: CalendarDays,
};

const primerNombre = (n) => String(n).split(' ')[0];

/* Avatares apilados + nombres en una sola línea */
function Personas({ personas }) {
  if (!personas.length) return <span className="as-muted">Sin asignar</span>;
  const visibles = personas.slice(0, 4);
  const extra = personas.length - visibles.length;
  const texto = personas.length === 1
    ? nombreDe(personas[0])
    : personas.map((u) => primerNombre(nombreDe(u))).join(', ');
  return (
    <div className="as-personas" title={personas.map(nombreDe).join(', ')}>
      <span className="as-stack">
        {visibles.map((u) => <Avatar key={u.id} usuario={u} />)}
        {extra > 0 && <span className="as-avatar as-more">+{extra}</span>}
      </span>
      <span className="as-personas-txt">{texto}</span>
    </div>
  );
}

export default function Asignaciones() {
  const [items, setItems] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [filtros, setFiltros] = useState({ q: '', user: '', estado: '', fecha: '' });
  const [modal, setModal] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getAsignaciones(), getUsuarios()])
      .then(([a, u]) => {
        setItems(a);
        setUsuarios(Array.isArray(u) ? u : []);
      })
      .catch((e) => setError(e.message || 'No se pudieron cargar las asignaciones.'))
      .finally(() => setCargando(false));
  }, []);

  const hoy = hoyISO();
  const finSemana = enDias(7);
  const atrasada = (a) => finDe(a) < hoy && a.estado !== 'completada';
  const idsDe = (a) => (a.user_ids || []).map(String);
  const personasDe = (a) => idsDe(a)
    .map((id) => usuarios.find((u) => String(u.id) === id))
    .filter(Boolean);
  const setF = (k, v) => setFiltros((p) => ({ ...p, [k]: v }));
  const limpiar = () => setFiltros({ q: '', user: '', estado: '', fecha: '' });

  // Base: todo menos el filtro de estado (así las pestañas muestran su conteo real)
  const base = useMemo(() => {
    const { q, user, fecha } = filtros;
    const texto = q.trim().toLowerCase();
    return items
      .filter((a) => !user || idsDe(a).includes(user))
      .filter((a) => {
        if (!texto) return true;
        const nombres = personasDe(a).map(nombreDe).join(' ');
        return `${a.nombre} ${a.descripcion || ''} ${nombres}`.toLowerCase().includes(texto);
      })
      .filter((a) => {
        if (!fecha) return true;
        if (fecha === 'atrasadas') return atrasada(a);
        if (fecha === 'hoy') return a.fecha_inicio <= hoy && finDe(a) >= hoy;
        if (fecha === 'semana') return a.fecha_inicio <= finSemana && finDe(a) >= hoy;
        return true;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, usuarios, filtros.q, filtros.user, filtros.fecha, hoy]);

  const visibles = useMemo(
    () => base
      .filter((a) => !filtros.estado || a.estado === filtros.estado)
      .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio) || a.id - b.id),
    [base, filtros.estado],
  );

  const conteo = (id) => base.filter((a) => a.estado === id).length;

  const kpi = {
    pendientes: items.filter((a) => a.estado !== 'completada').length,
    atrasadas: items.filter(atrasada).length,
    completadas: items.filter((a) => a.estado === 'completada').length,
  };
  const pct = items.length ? Math.round((kpi.completadas / items.length) * 100) : 0;
  const hayFiltros = !!(filtros.q || filtros.user || filtros.estado || filtros.fecha);

  const guardar = async (data) => {
    const editando = !!modal.id;
    const guardada = editando ? await putAsignacion(modal.id, data) : await postAsignacion(data);
    setItems((prev) => (editando ? prev.map((x) => (x.id === guardada.id ? guardada : x)) : [...prev, guardada]));
    setModal(null);
  };

  const eliminar = async (id) => {
    if (!window.confirm('¿Eliminar esta asignación?')) return;
    try {
      await deleteAsignacion(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      setModal(null);
    } catch (e) {
      setError(e.message || 'No se pudo eliminar.');
    }
  };

  const cambiarEstado = async (a, estado) => {
    try {
      const actualizada = await patchAsignacionEstado(a.id, estado);
      setItems((prev) => prev.map((x) => (x.id === a.id ? actualizada : x)));
    } catch (e) {
      setError(e.message || 'No se pudo cambiar el estado.');
    }
  };

  return (
    <div className="page as-page">
      {/* ── Cabecera ── */}
      <div className="header">
        <div className="brand">
          <div className="brand-icon"><ClipboardList /></div>
          <div><h1>Asignaciones</h1><p>Servicios y proyectos asignados a los operarios</p></div>
        </div>
        <div className="header-right">
          <button className="btn-add" onClick={() => setModal({})}><Plus size={16} /> Nueva asignación</button>
        </div>
      </div>

      {/* ── Indicadores ── */}
      <div className="as-kpis">
        <div className="as-kpi">
          <span className="as-kpi-ico blue"><ClipboardList size={20} /></span>
          <div>
            <div className="as-kpi-label">Pendientes</div>
            <div className="as-kpi-value">{kpi.pendientes}</div>
            <div className="as-kpi-sub">por terminar</div>
          </div>
        </div>
        <div className="as-kpi">
          <span className="as-kpi-ico red"><AlertTriangle size={20} /></span>
          <div>
            <div className="as-kpi-label">Atrasadas</div>
            <div className="as-kpi-value">{kpi.atrasadas}</div>
            <div className="as-kpi-sub">{kpi.atrasadas ? 'requieren atención' : 'todo al día'}</div>
          </div>
        </div>
        <div className="as-kpi">
          <span className="as-kpi-ico green"><CheckCircle2 size={20} /></span>
          <div>
            <div className="as-kpi-label">Completadas</div>
            <div className="as-kpi-value">{kpi.completadas}</div>
            <div className="as-kpi-sub">{items.length ? `${pct}% del total` : 'sin datos'}</div>
          </div>
        </div>
      </div>

      {/* ── Filtros ── */}
      <div className="as-toolbar">
        <div className="as-search">
          <Search size={16} className="lupa" />
          <input
            className="as-input"
            value={filtros.q}
            onChange={(e) => setF('q', e.target.value)}
            placeholder="Buscar servicio o persona…"
            aria-label="Buscar asignaciones"
          />
          {filtros.q && (
            <button className="as-search-clear" onClick={() => setF('q', '')} aria-label="Borrar búsqueda" type="button">
              <X size={14} />
            </button>
          )}
        </div>
        <select className="as-select" value={filtros.user} onChange={(e) => setF('user', e.target.value)} aria-label="Persona">
          <option value="">Todas las personas</option>
          {usuarios.map((u) => <option key={u.id} value={String(u.id)}>{nombreDe(u)}</option>)}
        </select>
        <select className="as-select" value={filtros.fecha} onChange={(e) => setF('fecha', e.target.value)} aria-label="Fecha">
          <option value="">Cualquier fecha</option>
          <option value="atrasadas">Atrasadas</option>
          <option value="hoy">Activas hoy</option>
          <option value="semana">Próximos 7 días</option>
        </select>
        {hayFiltros && (
          <button className="as-clear" onClick={limpiar} type="button"><X size={14} /> Limpiar filtros</button>
        )}
      </div>

      {error && <div className="as-alert" role="alert">{error}</div>}

      {/* ── Lista ── */}
      <div className="as-card">
        <div className="as-tabs" role="tablist" aria-label="Filtrar por estado">
          <button
            role="tab"
            aria-selected={!filtros.estado}
            className={`as-tab${!filtros.estado ? ' active' : ''}`}
            onClick={() => setF('estado', '')}
          >
            Todas <span className="as-tab-n">{base.length}</span>
          </button>
          {ESTADOS.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={filtros.estado === s.id}
              className={`as-tab${filtros.estado === s.id ? ' active' : ''}`}
              onClick={() => setF('estado', filtros.estado === s.id ? '' : s.id)}
            >
              <span className="as-dot" style={{ background: s.color }} />
              {s.label} <span className="as-tab-n">{conteo(s.id)}</span>
            </button>
          ))}
        </div>

        {cargando ? (
          <div aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="as-skel-row">
                <span className="as-skel" style={{ flex: 3 }} />
                <span className="as-skel" style={{ flex: 2 }} />
                <span className="as-skel" style={{ flex: 1 }} />
                <span className="as-skel" style={{ flex: 1 }} />
              </div>
            ))}
          </div>
        ) : visibles.length === 0 ? (
          <div className="as-empty">
            <span className="as-empty-ico">{items.length ? <SearchX size={24} /> : <ClipboardList size={24} />}</span>
            <div className="as-empty-title">{items.length ? 'Sin resultados' : 'Aún no hay asignaciones'}</div>
            <p className="as-empty-text">
              {items.length
                ? 'Ninguna asignación coincide con los filtros elegidos.'
                : 'Crea la primera para asignar un servicio a tu equipo.'}
            </p>
            {items.length ? (
              <button className="as-btn" onClick={limpiar} type="button">Limpiar filtros</button>
            ) : (
              <button className="as-btn primary" onClick={() => setModal({})} type="button"><Plus size={15} /> Nueva asignación</button>
            )}
          </div>
        ) : (
          <div className="as-scroll">
            <table className="as-table">
              <thead>
                <tr>
                  <th>Servicio / proyecto</th>
                  <th className="col-personas">Personas</th>
                  <th className="col-estado">Estado</th>
                  <th className="col-fechas">Fechas</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((a) => {
                  const plan = estadoPlan(a, hoy);
                  const est = estadoDe(a.estado);
                  const Icono = PLAN_ICONO[plan.tipo] || Clock;
                  return (
                    <tr
                      key={a.id}
                      className={`as-row${plan.tipo === 'late' ? ' is-late' : ''}`}
                      onClick={() => setModal(a)}
                      onKeyDown={(e) => { if (e.key === 'Enter') setModal(a); }}
                      tabIndex={0}
                    >
                      <td>
                        <div className="as-title">{a.nombre}</div>
                        {a.descripcion && <div className="as-desc">{a.descripcion}</div>}
                      </td>

                      <td><Personas personas={personasDe(a)} /></td>

                      <td data-label="Estado" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <label className="as-estado" style={{ '--c': est.color, '--bg': est.bg, '--fg': est.fg }}>
                          <span className="as-dot" />
                          <select
                            value={a.estado}
                            onChange={(e) => cambiarEstado(a, e.target.value)}
                            aria-label={`Estado de ${a.nombre}`}
                          >
                            {ESTADOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                          </select>
                          <ChevronDown size={14} className="chev" />
                        </label>
                      </td>

                      <td data-label="Fechas">
                        <div className="as-fechas">
                          <div className="as-fechas-rango">{rangoTexto(a)}</div>
                          <span className={`as-plan ${plan.tipo}`}><Icono size={12} strokeWidth={2.4} />{plan.texto}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!cargando && visibles.length > 0 && (
          <div className="as-card-foot">
            Mostrando {visibles.length} de {items.length} asignaciones
          </div>
        )}
      </div>

      {modal && (
        <AsignacionModal asignacion={modal} usuarios={usuarios} onSave={guardar} onDelete={eliminar} onClose={() => setModal(null)} />
      )}
    </div>
  );
}