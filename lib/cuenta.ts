// lib/cuenta.ts

/**
 * sessionStorage: después de eliminar la cuenta (components/cuenta/EliminarCuenta.tsx)
 * el login lo avisa. Valor: la fecha en que se borra, o "" si ya se borró.
 */
export const CUENTA_ELIMINADA = "kipu-cuenta-eliminada";

/**
 * sessionStorage: la empresa elegida en esta pestaña. Al recargar, providers.tsx
 * abre esa (lib/empresa.ts abrirEmpresa la deja escrita). Aquí y no en providers
 * para que lib/api.ts la use sin importarlo (este archivo no importa nada).
 */
export const SESSION_EMPRESA_KEY = "kipu-empresa-sesion";

/** sessionStorage: la página que se pidió antes de iniciar sesión (lib/volver.ts). */
export const VOLVER = "kipu-volver";

/** sessionStorage: aviso que se muestra al volver a cargar (components/ui/Avisos.tsx). */
export const AVISO_PENDIENTE = "kipu:aviso-pendiente";

/** localStorage: lo que se estaba escribiendo, por empresa y tipo (lib/borradores.ts). */
export const PREFIJO_BORRADOR = "kipu:borrador:";

function borrarClaves(almacen: Storage, sobra: (clave: string) => boolean): void {
  Object.keys(almacen).filter(sobra).forEach((k) => almacen.removeItem(k));
}

/**
 * Terminó la sesión (cerrada o vencida): en este navegador no quedan los datos de la
 * empresa ni de sus clientes. Se conserva lo que el login necesita y lo de Firebase.
 * Los borradores se quedan si la sesión solo venció (al volver a entrar se recupera lo
 * escrito) y se borran al cerrarla a propósito: olvidarBorradores().
 */
export function olvidarDatosDeSesion(): void {
  try {
    borrarClaves(sessionStorage, (k) =>
      ![CUENTA_ELIMINADA, VOLVER, AVISO_PENDIENTE].includes(k) && !k.startsWith("firebase:"));
    borrarClaves(localStorage, (k) => /^kipu:(clientes|proveedores)-recientes:/.test(k));
  } catch {}
}

export function olvidarBorradores(): void {
  try { borrarClaves(localStorage, (k) => k.startsWith(PREFIJO_BORRADOR)); } catch {}
}
