import Swal from "sweetalert2";

// Para que la alerta salga por encima de tus modales y del loader
const alFrente = () => { Swal.getContainer().style.zIndex = "20000"; };

// Aviso pequeño que desaparece solo
export function notificationSwal(icon, title) {
  return Swal.fire({
    toast: true,
    position: "top-end",
    icon,
    title,
    showConfirmButton: false,
    timer: 3000,
    didOpen: alFrente,
  });
}

// Reemplaza a alert()
export function alertaSwal(title, text = "", icon = "error") {
  return Swal.fire({ icon, title, text, confirmButtonText: "Entendido", didOpen: alFrente });
}



// Reemplaza a window.confirm(): devuelve true o false
export async function confirmarSwal({ title, text = "", confirmar = "Aceptar", cancelar = "Cancelar" }) {
  const r = await Swal.fire({
    icon: "question",
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmar,
    cancelButtonText: cancelar,
    didOpen: alFrente,
  });
  return r.isConfirmed;
}
// Crear una sesión
export function createSession(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

// Obtener una sesión
export function getSession(key) {
  const sessionData = localStorage.getItem(key);
  if (sessionData) {
    return JSON.parse(sessionData);
  }
  return null;
}

// Actualizar una sesión
export function updateSession(key, value) {
  if (getSession(key)) {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

// Eliminar una sesión
export function deleteSession(key) {
  localStorage.removeItem(key);
}

export function navigateTo(url) {
  window.location.href = URL + '#/admin/' + url;
}

