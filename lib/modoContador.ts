// lib/modoContador.ts
//
// Modo contador de Kipu Al Día: el contador asignado (o el superadmin) abre la
// empresa de su cliente sin ser usuario de ella, desde el panel del equipo.
//   - Solo en esta pestaña: la empresa del cliente vive en sessionStorage y el
//     store no la guarda en el navegador (store/auth.store.ts).
//   - Ve declaraciones, emitidos (sin contacto del comprador) y compras; nada más.
//     El backend decide (RUTAS_CONTADOR_KIPU en kipu-core1 app/core/security.py);
//     aquí va la misma lista para que la web ni siquiera pida lo demás: lo que no
//     está se responde aquí mismo sin llamar al servidor (lib/api.ts).
//   - Si deja de atenderlo (reasignación, el cliente canceló), el backend responde
//     "Ya no tienes acceso a esta empresa." y se vuelve al panel del equipo.
// Este archivo no importa api.ts (api.ts lo importa a él).
import type { Empresa } from "@/store/auth.store";
import { SESSION_EMPRESA_KEY } from "@/lib/cuenta";

/** emisor_rol del backend (ROL_CONTADOR_KIPU): así se reconoce la empresa del cliente. */
export const ROL_CONTADOR_KIPU = "contador_kipu";
const CLAVE = "kipu-modo-contador";

/** Lo que el contador puede hacer (PERMISOS_CONTADOR_KIPU del backend): nunca "admin". */
const PERMISOS: Record<string, boolean> = {
  descargar: true, reportes: true, declaraciones: true, documentos_recibidos: true,
};

export const NO_EN_MODO_CONTADOR = "En modo contador no puedes hacer esto.";

/** Datos del cliente del panel del equipo (GET /admin/al-dia/clientes/{id} → emisor). */
export interface ClienteParaAbrir {
  id: number; ruc: string; razon_social: string; nombre_comercial: string | null;
  periodo_iva: string | null; tipo_emisor: string | null; obligado_contabilidad: string | null;
  ambiente: number | null; emite_retenciones: boolean;
}

interface Guardado { empresa: Empresa; volverA: number | null }

export function esModoContador(empresa: { rol?: string | null } | null | undefined): boolean {
  return empresa?.rol === ROL_CONTADOR_KIPU;
}

/** La empresa del cliente abierta en esta pestaña, o null. */
export function empresaModoContador(): Empresa | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    if (!crudo) return null;
    const g = JSON.parse(crudo) as Guardado;
    return esModoContador(g?.empresa) ? g.empresa : null;
  } catch {
    return null;
  }
}

export function olvidarModoContador(): void {
  try { sessionStorage.removeItem(CLAVE); } catch {}
}

/** Abre la empresa del cliente en esta pestaña (recarga en Reportes). */
export function entrarModoContador(c: ClienteParaAbrir, empresaPropia: number | null): void {
  const empresa: Empresa = {
    id:                    c.id,
    ruc:                   c.ruc,
    razon_social:          c.razon_social,
    nombre_comercial:      c.nombre_comercial ?? "",
    ambiente:              c.ambiente ?? 2,
    rol:                   ROL_CONTADOR_KIPU,
    tipo_emisor:           c.tipo_emisor ?? "NATURAL",
    // Sin "sin firma" ni sandbox: el contador no emite
    firma_ok:              true,
    suscripcion_activa:    true,
    suscripcion:           { activa: true, estado: "ACTIVO", plan: "AL_DIA" },
    balance_api:           0,
    emision_gratis:        false,
    emite_retenciones:     c.emite_retenciones,
    permisos:              { ...PERMISOS },
    obligado_contabilidad: c.obligado_contabilidad,
    periodo_iva:           c.periodo_iva,
  };
  try {
    // Lo demás de la pestaña era de la otra empresa (igual que lib/empresa.ts abrirEmpresa)
    sessionStorage.clear();
    sessionStorage.setItem(CLAVE, JSON.stringify({ empresa, volverA: empresaPropia } satisfies Guardado));
  } catch {}
  window.location.href = "/reportes";
}

/**
 * Vuelve a su propia empresa y al cliente en el panel del equipo (recarga).
 * `aviso` se muestra al cargar (se escribe con avisarAlRecargar después de limpiar).
 */
export function salirModoContador(avisar?: (mensaje: string) => void, aviso?: string): void {
  let cliente: number | null = null;
  try {
    const g = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as Guardado | null;
    cliente = g?.empresa?.id ?? null;
    sessionStorage.clear();
    if (g?.volverA) sessionStorage.setItem(SESSION_EMPRESA_KEY, String(g.volverA));
  } catch {}
  if (aviso && avisar) avisar(aviso);
  window.location.href = cliente ? `/equipo/${cliente}` : "/equipo";
}

// ── Pantallas del panel que se abren en modo contador ──────────────────────────
const PANTALLAS = [
  /^\/reportes(\/.*)?$/,
  /^\/documentos(\/ver)?$/,
  /^\/documentos\/recibidos(\/ver|\/nueva)?$/,
];

export function pantallaDelContador(ruta: string): boolean {
  const r = ruta.replace(/\/+$/, "") || "/";
  return PANTALLAS.some((p) => p.test(r));
}

// ── Llamadas al backend que se mandan en modo contador ─────────────────────────
// Igual que RUTAS_CONTADOR_KIPU del backend (método, ruta completa)
const LLAMADAS: [string, RegExp][] = [
  ["get",   /^\/api\/v1\/app\/documentos(\/resumen|\/[^/]+(\/desglose)?)?$/],
  ["get",   /^\/api\/v1\/app\/recibidos(\/sugeridas|\/[^/]+(\/archivo)?)?$/],
  ["post",  /^\/api\/v1\/app\/recibidos(\/fisico|\/xml|\/clasificar-ia|\/confirmar-sugeridas)?$/],
  ["patch", /^\/api\/v1\/app\/recibidos\/[^/]+$/],
  ["get",   /^\/api\/v1\/app\/declaraciones\/.+$/],
  ["patch", /^\/api\/v1\/app\/declaraciones\/iva\/campos-manuales$/],
  ["post",  /^\/api\/v1\/app\/declaraciones\/(iva\/revision-ia|ats\/revision-ia|ats\/generar)$/],
  ["get",   /^\/api\/v1\/app\/catalogos\/.+$/],
];

/**
 * Qué hacer con una llamada en modo contador:
 *   "cliente" → va con la empresa del cliente (X-Emisor-ID);
 *   "propia"  → no es de la empresa (panel del equipo, "mis empresas", públicas): sin X-Emisor-ID;
 *   "no"      → no se manda.
 */
export function llamadaDelContador(metodo: string | undefined, url: string | undefined): "cliente" | "propia" | "no" {
  let ruta: string;
  try {
    ruta = new URL(url ?? "", "http://kipu.local").pathname.replace(/\/+$/, "");
  } catch {
    return "no";
  }
  // Suyas aunque esté en la empresa de un cliente: sus empresas y aceptar los términos
  if (["/api/v1/app/usuarios/empresas", "/api/v1/app/cuenta/documentos"].includes(ruta)) return "propia";
  if (!ruta.startsWith("/api/v1/app/")) return "propia";
  const m = (metodo ?? "get").toLowerCase();
  return LLAMADAS.some(([lm, re]) => lm === m && re.test(ruta)) ? "cliente" : "no";
}
