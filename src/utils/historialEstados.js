'use strict';

// Campos que los pone SOLO el servidor. Si el navegador los manda, se ignoran.
const CAMPOS_SERVIDOR = ['fechas', 'historial', 'responsableId', 'actualizadoEn', 'creadoEn'];

const quitarCamposServidor = (q) => {
  const limpio = { ...q };
  for (const c of CAMPOS_SERVIDOR) delete limpio[c];
  return limpio;
};

// Devuelve la cotización lista para guardar, con:
//  - fechas.creada / fechas.<estado>: cuándo entró a cada estado (ISO, UTC)
//  - historial: un registro por cada cambio de estado
//  - responsableId: vendedor que la creó
// `prev` es lo guardado antes (null si es nueva).
function sellarEstado(q, prev, usuarioId, ahora = new Date().toISOString()) {
  const limpio = quitarCamposServidor(q);
  const fechas = { ...(prev?.fechas || {}) };
  const historial = [...(prev?.historial || [])];
  const antes = prev ? prev.status ?? null : null;
  const despues = limpio.status ?? null;

  if (!prev) fechas.creada = ahora;

  if (despues && despues !== antes) {
    historial.push({ de: antes, a: despues, fecha: ahora, usuarioId: usuarioId ?? null });
    fechas[despues] = ahora;
    // Si deja de estar ganada, ya no tiene fecha de cierre vigente (queda en el historial).
    if (antes === 'ganada' && despues !== 'ganada') delete fechas.ganada;
  }

  return {
    ...limpio,
    fechas,
    historial,
    responsableId: prev?.responsableId ?? usuarioId ?? null,
  };
}

module.exports = { sellarEstado, quitarCamposServidor, CAMPOS_SERVIDOR };