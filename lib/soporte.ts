// lib/soporte.ts
//
// Política de soporte:
//   - El soporte humano (WhatsApp) es solo para Kipu Pro y Kipu Al Día.
//   - Para todos, el primer paso es el Centro de Ayuda (/ayuda): el botón
//     "Ayuda" del panel nunca abre WhatsApp directo.
//   - Excepción: las fallas que bloquean a la persona antes de entrar al panel
//     (no le llega el correo de verificación, no puede crear su empresa) se
//     atienden a todos, con o sin plan: enlaceWhatsAppFalla(). Solo va en esas
//     pantallas y con el problema ya escrito; las dudas de uso van al Centro
//     de Ayuda.
//
// El plan es POR EMPRESA (la activa del store), no por persona: quien tiene
// varias empresas tiene soporte según la que tenga abierta.
//
// Ojo: el número va en el paquete del navegador (NEXT_PUBLIC_). Ocultarlo a los
// usuarios gratis es solo en pantalla; para que de verdad no lo tengan, el
// enlace lo tendría que dar el backend.

import type { Empresa } from "@/store/auth.store";

// Sin la variable (p. ej. en desarrollo) se usa el número de siempre
const NUMERO_POR_DEFECTO = "593960585581";

/** Número de WhatsApp de soporte, solo dígitos (formato wa.me: 593…). */
export const WHATSAPP_SOPORTE =
  (process.env.NEXT_PUBLIC_WHATSAPP_SOPORTE || NUMERO_POR_DEFECTO).replace(/\D/g, "");

export type PlanSoporte = "PRO" | "AL_DIA" | "GRATIS";

export const NOMBRE_PLAN: Record<PlanSoporte, string> = {
  PRO:    "Kipu Pro",
  AL_DIA: "Kipu Al Día",
  GRATIS: "Gratis",
};

/**
 * Plan de la empresa para el soporte. Igual que el backend
 * (GET /usuarios/empresas → suscripcion_vigente): sin suscripción vigente es
 * GRATIS, aunque tenga créditos. Con suscripción vigente: AL_DIA si es Al Día;
 * cualquier otra (hoy "PRO"; las filas antiguas pueden decir otra cosa) es Pro.
 * La prueba (TRIAL) cuenta como vigente.
 */
export function planDeSoporte(empresa: Pick<Empresa, "suscripcion_activa" | "suscripcion"> | null | undefined): PlanSoporte {
  if (!empresa?.suscripcion_activa) return "GRATIS";
  return empresa.suscripcion?.plan === "AL_DIA" ? "AL_DIA" : "PRO";
}

/** Enlace de WhatsApp con el mensaje prellenado: RUC, empresa, plan y correo. */
export function enlaceWhatsApp(
  empresa: Pick<Empresa, "ruc" | "razon_social" | "suscripcion_activa" | "suscripcion"> | null | undefined,
  email?: string | null,
): string {
  const lineas = [
    "Hola, necesito ayuda con Kipu.",
    empresa?.ruc          && `RUC: ${empresa.ruc}`,
    empresa?.razon_social && `Empresa: ${empresa.razon_social}`,
    `Plan: ${NOMBRE_PLAN[planDeSoporte(empresa)]}`,
    email                 && `Correo: ${email}`,
  ].filter(Boolean);
  return `https://wa.me/${WHATSAPP_SOPORTE}?text=${encodeURIComponent(lineas.join("\n"))}`;
}

/** 0991234567 → 593991234567: WhatsApp pide el número con código de país. */
export function numeroWhatsApp(telefono: string | null | undefined): string {
  const d = (telefono ?? "").replace(/\D/g, "");
  return d.startsWith("0") ? `593${d.slice(1)}` : d;
}

/**
 * Enlace a un chat de WhatsApp con el mensaje prellenado. Sin número, WhatsApp
 * pide elegir a quién mandarlo (compartir un link con el cliente).
 */
export function enlaceWhatsAppA(telefono: string | null | undefined, texto?: string): string {
  return `https://wa.me/${numeroWhatsApp(telefono)}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
}

/** Enlace al WhatsApp de soporte con el mensaje ya escrito. */
export const enlaceWhatsAppSoporte = (texto: string): string => enlaceWhatsAppA(WHATSAPP_SOPORTE, texto);

/** Declara el IVA cada semestre: su plan de Kipu Al Día está en preparación (/al-dia y /planes). */
export function enlaceWhatsAppSemestral(ruc: string | null | undefined): string {
  return enlaceWhatsAppSoporte(
    `Hola, declaro el IVA cada semestre y me interesa Kipu Al Día.${ruc ? `\nRUC: ${ruc}` : ""}`);
}

/**
 * WhatsApp para una falla que bloquea (para todos, sin importar el plan).
 * `problema` es el mensaje ya escrito; se le agrega el correo si se conoce.
 */
export function enlaceWhatsAppFalla(problema: string, email?: string | null): string {
  return enlaceWhatsAppSoporte(email ? `${problema}\nCorreo: ${email}` : problema);
}

/**
 * Kipu Al Día en la app: se contrata y se paga en Stripe como en la web, pero la
 * tarjeta, la cancelación y los pagos fallidos van por WhatsApp (sin el portal de
 * Stripe, que podría ofrecer otros planes: reglas de las tiendas).
 */
export function enlaceWhatsAppAlDia(razonSocial: string | null | undefined): string {
  const empresa = razonSocial?.trim();
  const texto = `Hola, tengo Kipu Al Día${empresa ? ` en mi empresa ${empresa}` : ""} y quiero cambiar la tarjeta, cancelar o resolver un pago.`;
  return `https://wa.me/${WHATSAPP_SOPORTE}?text=${encodeURIComponent(texto)}`;
}
