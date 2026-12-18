// src/api.js
export const API_URL = import.meta.env.VITE_API_URL || '??';

// Token de acceso en memoria, lo gestiona AuthContext
let accessToken = null;
// Función que renueva la sesión (la define AuthContext)
let refreshHandler = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function setRefreshHandler(fn) {
  refreshHandler = fn;
}

export async function apiFetch(path, opts = {}, retry = true) {
  const headers = {
    // ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...opts.headers,
  };

  const res = await fetch(API_URL + path, {
    ...opts,
    headers,
    credentials: 'include',
  });

  // Access token vencido: renovar una vez y repetir la petición
  if (res.status === 401 && retry && refreshHandler) {
    const ok = await refreshHandler();
    if (ok) return apiFetch(path, opts, false);
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Error ' + res.status }));
    const error = new Error(err.error || 'Error');
    error.status = res.status;
    throw error;
  }
  return res.json();
}

// Ventas
export const getVentas     = (desde, hasta) => apiFetch(`/api/ventas?desde=${desde}&hasta=${hasta}`);
export const postVenta     = (data)         => apiFetch('/api/ventas', { method: 'POST', body: JSON.stringify(data) });
export const putVenta      = (id, data)     => apiFetch(`/api/ventas/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteVenta   = (id)           => apiFetch(`/api/ventas/${id}`, { method: 'DELETE' });
export const getMeta       = ()             => apiFetch('/api/meta');
export const putMeta       = (meta)         => apiFetch('/api/meta', { method: 'PUT', body: JSON.stringify({ meta }) });

// Clientes
export const getClientes   = ()         => apiFetch('/api/clientes');
export const postCliente   = (data)     => apiFetch('/api/clientes', { method: 'POST', body: JSON.stringify(data) });
export const putCliente    = (id, data) => apiFetch(`/api/clientes/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteCliente = (id)       => apiFetch(`/api/clientes/${id}`, { method: 'DELETE' });


// CRM de clientes
export const getCrmCompleto   = ()               => apiFetch('/api/clientes/crm');
export const postCanal        = (label)          => apiFetch('/api/clientes/canales',   { method: 'POST',  body: JSON.stringify({ label }) });
export const postInteres      = (label)          => apiFetch('/api/clientes/intereses', { method: 'POST',  body: JSON.stringify({ label }) });
export const postOportunidad  = (clienteId, data) => apiFetch(`/api/clientes/${clienteId}/oportunidades`, { method: 'POST',  body: JSON.stringify(data) });
export const patchOportunidad = (id, data)       => apiFetch(`/api/clientes/oportunidades/${id}`,         { method: 'PATCH', body: JSON.stringify(data) });
export const postActividad    = (clienteId, data) => apiFetch(`/api/clientes/${clienteId}/actividades`,   { method: 'POST',  body: JSON.stringify(data) });
// Egresos
export const getEgresosResumen = (desde, hasta, proyecto) => {
  const q = proyecto && proyecto !== '__todos__' ? `&proyecto=${encodeURIComponent(proyecto)}` : '';
  return apiFetch(`/api/egresos/resumen?desde=${desde}&hasta=${hasta}${q}`);
};
export const getEgresos   = (desde, hasta, proyecto) => {
  const q = proyecto && proyecto !== '__todos__' ? `&proyecto=${encodeURIComponent(proyecto)}` : '';
  return apiFetch(`/api/egresos?desde=${desde}&hasta=${hasta}${q}`);
};
export const getBalance   = (desde, hasta) => apiFetch(`/api/balance?desde=${desde}&hasta=${hasta}`);
export const postEgreso   = (data)         => apiFetch('/api/egresos', { method: 'POST', body: JSON.stringify(data) });
export const putEgreso    = (id, data)     => apiFetch(`/api/egresos/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteEgreso = (id)           => apiFetch(`/api/egresos/${id}`, { method: 'DELETE' });

// Resumen por proyecto
export const getResumenProyectos = (desde, hasta) =>
  apiFetch(`/api/resumen/proyectos?desde=${desde}&hasta=${hasta}`);

// Proyectos
export const getProyectos   = ()       => apiFetch('/api/proyectos');
export const postProyecto   = (nombre) => apiFetch('/api/proyectos', { method: 'POST', body: JSON.stringify({ nombre }) });
export const deleteProyecto = (id)     => apiFetch(`/api/proyectos/${id}`, { method: 'DELETE' });

// Productos / Inventario
export const getProductos   = ()         => apiFetch('/api/inventario/productos');
export const postProducto   = (data)     => apiFetch('/api/inventario/productos', { method: 'POST', body: JSON.stringify(data) });
export const putProducto    = (id, data) => apiFetch(`/api/inventario/productos/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteProducto = (id)       => apiFetch(`/api/inventario/productos/${id}`, { method: 'DELETE' });

export const getMovimientos   = (desde, hasta) => apiFetch(`/api/inventario/movimientos?desde=${desde}&hasta=${hasta}`);
export const postMovimiento   = (data)         => apiFetch('/api/inventario/movimientos', { method: 'POST', body: JSON.stringify(data) });
export const deleteMovimiento = (id)           => apiFetch(`/api/inventario/movimientos/${id}`, { method: 'DELETE' });


// Proveedores (inventario)
export const getProveedores   = ()         => apiFetch('/api/inventario/proveedores');
export const postProveedor    = (data)     => apiFetch('/api/inventario/proveedores', { method: 'POST', body: JSON.stringify(data) });
export const putProveedor     = (id, data) => apiFetch(`/api/inventario/proveedores/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteProveedor  = (id)       => apiFetch(`/api/inventario/proveedores/${id}`, { method: 'DELETE' });

// Cotizaciones
export const getCotizaciones = ()  => apiFetch('/api/cotizaciones');
export const putCotizacion   = (q) => apiFetch(`/api/cotizaciones/${q.id}`, { method: 'PUT', body: JSON.stringify(q) });

// Usuarios
export const getUsuarios   = ()         => apiFetch('/api/usuarios');
export const postUsuario   = (data)     => apiFetch('/api/usuarios', { method: 'POST', body: JSON.stringify(data) });
export const putUsuario    = (id, data) => apiFetch(`/api/usuarios/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteUsuario = (id)       => apiFetch(`/api/usuarios/${id}`, { method: 'DELETE' });

// Módulos
export const getModulos   = ()         => apiFetch('/api/modulos');
export const postModulo   = (data)     => apiFetch('/api/modulos', { method: 'POST', body: JSON.stringify(data) });
export const putModulo    = (id, data) => apiFetch(`/api/modulos/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteModulo = (id)       => apiFetch(`/api/modulos/${id}`, { method: 'DELETE' });

// Roles
export const getRoles   = ()         => apiFetch('/api/roles');
export const postRol    = (data)     => apiFetch('/api/roles', { method: 'POST', body: JSON.stringify(data) });
export const putRol     = (id, data) => apiFetch(`/api/roles/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteRol  = (id)       => apiFetch(`/api/roles/${id}`, { method: 'DELETE' });

// Privilegios
export const getPrivilegios   = ()         => apiFetch('/api/privilegios');
export const postPrivilegio   = (data)     => apiFetch('/api/privilegios', { method: 'POST', body: JSON.stringify(data) });
export const putPrivilegio    = (id, data) => apiFetch(`/api/privilegios/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deletePrivilegio = (id)       => apiFetch(`/api/privilegios/${id}`, { method: 'DELETE' });

// Asignaciones (devuelven y reciben un array de ids)
export const getRolPrivilegios = (rolId)      => apiFetch(`/api/roles/${rolId}/privilegios`);
export const setRolPrivilegios = (rolId, ids) => apiFetch(`/api/roles/${rolId}/privilegios`, { method: 'PUT', body: JSON.stringify({ ids }) });
export const getUsuarioRoles   = (userId)      => apiFetch(`/api/usuarios/${userId}/roles`);
export const setUsuarioRoles   = (userId, ids) => apiFetch(`/api/usuarios/${userId}/roles`, { method: 'PUT', body: JSON.stringify({ ids }) });



// ── Ventas y Cobros ── (pegar al final de src/api.js, antes del bloque suelto de asignarRol/quitarRol)
const qsVC = (f = {}) =>
  new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v != null)).toString();

export const getVentasCobros        = (f)             => apiFetch(`/api/ventas-cobros?${qsVC(f)}`);
export const getVentasCobrosResumen = (f)             => apiFetch(`/api/ventas-cobros/resumen?${qsVC(f)}`);
export const getComisionesVentas    = (f)             => apiFetch(`/api/ventas-cobros/comisiones?${qsVC(f)}`);
export const getCotizacionesUsadas  = ()              => apiFetch('/api/ventas-cobros/cotizaciones-usadas');
export const getVentaCobro          = (id)            => apiFetch(`/api/ventas-cobros/${id}`);
export const postVentaCobro         = (data)          => apiFetch('/api/ventas-cobros', { method: 'POST', body: JSON.stringify(data) });
export const putVentaCobro          = (id, data)      => apiFetch(`/api/ventas-cobros/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const anularVentaCobro       = (id)            => apiFetch(`/api/ventas-cobros/${id}/anular`, { method: 'POST' });
export const postCobro              = (ventaId, data) => apiFetch(`/api/ventas-cobros/${ventaId}/cobros`, { method: 'POST', body: JSON.stringify(data) });
export const deleteCobro            = (cobroId)       => apiFetch(`/api/ventas-cobros/cobros/${cobroId}`, { method: 'DELETE' });
// Herramientas
export const getHerramientas   = ()         => apiFetch('/api/herramientas');
// export const postHerramienta   = (nombre)   => apiFetch('/api/herramientas', { method: 'POST', body: JSON.stringify({ nombre }) });
export const postHerramienta = (data) => apiFetch('/api/herramientas', { method: 'POST', body: JSON.stringify(data) });export const deleteHerramienta = (id)       => apiFetch(`/api/herramientas/${id}`, { method: 'DELETE' });
export const getSalidas        = (solo)     => apiFetch(`/api/herramientas/salidas${solo ? '?solo_faltantes=1' : ''}`);
export const getSalida         = (id)       => apiFetch(`/api/herramientas/salidas/${id}`);
export const postSalida        = (data)     => apiFetch('/api/herramientas/salidas', { method: 'POST', body: JSON.stringify(data) });
export const postDevolucion    = (id, data) => apiFetch(`/api/herramientas/salidas/${id}/devolucion`, { method: 'POST', body: JSON.stringify(data) });
export const postSalidaItems = (id, data) => /* igual que postDevolucion */ (`/salidas/${id}/items`, data);
// getUsuarios, postUsuario, etc. Si ya tienes getUsuario(id), omite esa).

export const getUsuario = (id) => request(`/usuarios/${id}`);


// Asignaciones
export const getAsignaciones       = (f)         => apiFetch(`/api/asignaciones?${qsVC(f)}`);
export const postAsignacion        = (data)      => apiFetch('/api/asignaciones', { method: 'POST', body: JSON.stringify(data) });
export const putAsignacion         = (id, data)  => apiFetch(`/api/asignaciones/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const patchAsignacionEstado = (id, estado) => apiFetch(`/api/asignaciones/${id}/estado`, { method: 'PATCH', body: JSON.stringify({ estado }) });
export const deleteAsignacion      = (id)        => apiFetch(`/api/asignaciones/${id}`, { method: 'DELETE' });


// Catálogo
export const getCatalogo = () => apiFetch('/api/catalogo');
export const putCatalogoProducto = (tipo, id, data) =>
  apiFetch(`/api/catalogo/productos/${tipo}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteCatalogoProducto = (tipo, id) =>
  apiFetch(`/api/catalogo/productos/${tipo}/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const putCatalogoKit = (id, data) =>
  apiFetch(`/api/catalogo/kits/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteCatalogoKit = (id) =>
  apiFetch(`/api/catalogo/kits/${encodeURIComponent(id)}`, { method: 'DELETE' });


// Recibos internos
export const getRecibos  = ()                 => apiFetch('/api/recibos');
export const postRecibo  = (data)             => apiFetch('/api/recibos', { method: 'POST', body: JSON.stringify(data) });
export const postAbono   = (reciboId, data)   => apiFetch(`/api/recibos/${reciboId}/abonos`, { method: 'POST', body: JSON.stringify(data) });
export const deleteAbono = (reciboId, abonoId) => apiFetch(`/api/recibos/${reciboId}/abonos/${abonoId}`, { method: 'DELETE' });
// export const getUsuarioRoles = (userId) => request(`/usuarios/${userId}/roles`);
export const postLinea   = (reciboId, data)  => apiFetch(`/api/recibos/${reciboId}/lineas`, { method: 'POST', body: JSON.stringify(data) });
export const deleteLinea = (reciboId, cid)   => apiFetch(`/api/recibos/${reciboId}/lineas/${cid}`, { method: 'DELETE' });
// Contactos (leads)
export const getLeadsCatalogos = ()         => apiFetch('/api/leads/catalogos');
export const getLeadsResumen   = (f)        => apiFetch(`/api/leads/resumen?${qsVC(f)}`);
export const getLeads          = (f)        => apiFetch(`/api/leads?${qsVC(f)}`);
export const getLead           = (id)       => apiFetch(`/api/leads/${id}`);
export const postLead          = (data)     => apiFetch('/api/leads', { method: 'POST', body: JSON.stringify(data) });
export const putLead           = (id, data) => apiFetch(`/api/leads/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteLead        = (id)       => apiFetch(`/api/leads/${id}`, { method: 'DELETE' });

export const getVersiones = (id)    => apiFetch(`/api/cotizaciones/${encodeURIComponent(id)}/versiones`);
export const getVersion   = (id, n) => apiFetch(`/api/cotizaciones/${encodeURIComponent(id)}/versiones/${n}`);


export const syncReciboDeCotizacion = (cotizacionId, data) =>
  apiFetch(`/api/recibos/cotizacion/${encodeURIComponent(cotizacionId)}`, { method: 'PUT', body: JSON.stringify(data) });
export const putRecibo = (id, data) => apiFetch(`/api/recibos/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const putDetalleRecibo = (id, lineas) =>
  apiFetch(`/api/recibos/${id}/detalle`, { method: 'PUT', body: JSON.stringify({ lineas }) });

export const subirImagenProducto = (tipo, id, archivo) => {
  const fd = new FormData();
  fd.append('imagen', archivo, 'foto.jpg');
  return apiFetch(`/api/catalogo/productos/${tipo}/${encodeURIComponent(id)}/imagen`, {
    method: 'POST',
    body: fd,
  });
};


export const asignarRol = (userId, rolId) =>
  request(`/usuarios/${userId}/roles`, {
    method: 'POST',
    body: JSON.stringify({ rol_id: rolId }),
  });

export const quitarRol = (userId, rolId) =>
  request(`/usuarios/${userId}/roles/${rolId}`, { method: 'DELETE' });