// lib/planes.ts
// Qué incluye cada plan, en un solo lugar. Lo usan la página de Planes y la
// pantalla después de pagar (antes cada una tenía su lista y ya no coincidían).
//
// La página de venta de Kipu Al Día (components/al-dia/Venta.tsx) tiene su
// versión detallada, alineada con los términos del servicio: no es esta.
// Las listas son solo web: la app de las tiendas no muestra planes (lib/plataforma.ts).

/** Kipu Pro. */
export const INCLUYE_PRO = [
  "Facturas, liquidaciones, notas y retenciones sin límite",
  "Tus compras del SRI importadas con un clic (extensión para Chrome y Firefox)",
  "Reportes de IVA (104), renta y ATS",
  "Cuentas por cobrar y pagar, y proformas en PDF",
  "Alertas de errores antes de declarar y facturas sin la marca de Kipu",
  "API: 300 comprobantes al mes incluidos",
  "Hasta 5 usuarios · soporte por WhatsApp",
];

/**
 * Límites de Kipu Al Día (decididos el 2026-12-22; deben estar en sus términos).
 * Compras electrónicas: tope suave (si pasa dos meses seguidos, se le avisa con 30
 * días y el plan sube AL_DIA_COMPRAS_EXTRA al mes por cada 100 más). Comprobantes en
 * papel: los registra el equipo; desde el 11 del mes, AL_DIA_FISICO_EXTRA cada uno
 * (para que pidan factura electrónica, no para ganar). Los dos se cobran a mano.
 */
export const AL_DIA_COMPRAS_MES   = 100;
export const AL_DIA_FISICOS_MES   = 10;
export const AL_DIA_FISICO_EXTRA  = 1;    // dólares, IVA incluido
export const AL_DIA_COMPRAS_EXTRA = 10;   // dólares al mes por cada 100 compras más

/** Kipu Al Día: lo que hace el equipo de Kipu. */
export const INCLUYE_AL_DIA = [
  "Declaramos tu IVA, mensual o semestral",
  "Declaramos tu renta anual",
  `Revisamos tus compras cada mes: hasta ${AL_DIA_COMPRAS_MES} electrónicas y ${AL_DIA_FISICOS_MES} en papel`,
  "Te avisamos por WhatsApp cuánto pagar y hasta cuándo",
  "Respondemos al SRI por las declaraciones que presentamos",
];

// Plan semestral (quien declara el IVA cada semestre; términos 6.0, sección 6): los límites son
// por semestre. Pasadas las electrónicas, AL_DIA_COMPRAS_EXTRA por cada 100 más o fracción, una vez.
export const AL_DIA_COMPRAS_SEMESTRE = 300;
export const AL_DIA_FISICOS_SEMESTRE = 30;

/** Kipu Al Día para quien declara cada semestre. La renta va siempre con el pago anual. */
export const incluyeAlDiaSemestral = (anual: boolean) => [
  anual ? "Declaramos tu IVA de los dos semestres del año" : "Declaramos tu IVA del semestre",
  anual ? "Declaramos tu renta anual" : "Declaramos tu renta anual, desde tu segundo semestre seguido",
  `Revisamos tus compras cada mes: hasta ${AL_DIA_COMPRAS_SEMESTRE} electrónicas y ${AL_DIA_FISICOS_SEMESTRE} en papel por semestre`,
  "Te avisamos por WhatsApp cuánto pagar y hasta cuándo",
  "Respondemos al SRI por las declaraciones que presentamos",
];

/** Kipu Al Día: el sistema que viene con el servicio. */
export const SISTEMA_AL_DIA = [
  "Facturas sin límite",
  "Tus compras del SRI importadas con un clic",
  "Reportes de IVA, renta y ATS",
  "Cuentas por cobrar y pagar, y proformas",
  "Hasta 5 usuarios",
];

/** Plan gratis (solo con el interruptor EMISION_GRATIS encendido). */
export const GRATIS_INCLUYE = [
  "15 facturas gratis cada mes (se renuevan el día 1)",
  "Importa hasta 50 compras al mes con tu firma electrónica y mira el IVA a pagar de cada mes",
];
export const GRATIS_NO_INCLUYE = [
  "Formulario 104 casillero por casillero y alertas",
  "API, WooCommerce y varios usuarios",
];

/**
 * Kipu Al Día (y Kipu Renta) son solo para personas naturales no obligadas a llevar
 * contabilidad. Decide el backend (al_dia_service.motivo_no_elegible, que también
 * mira el régimen y el ambiente); esto solo evita ofrecérselo a quien no aplica, sin
 * esperar a /al-dia/estado. Una sociedad se reconoce por tipo_emisor, como en el
 * backend (no por el tercer dígito del RUC: hay personas naturales con 9 o 6).
 * Sirve en la web y en la app.
 */
export function alDiaNoAplica(
  empresa: { tipo_emisor?: string | null; obligado_contabilidad?: string | null } | null | undefined,
): boolean {
  if (!empresa) return false;
  return (empresa.tipo_emisor ?? "NATURAL").toUpperCase() !== "NATURAL"
      || (empresa.obligado_contabilidad ?? "NO").toUpperCase() === "SI";
}
