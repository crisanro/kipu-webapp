// lib/identificacion-lookup.ts
//
// Busca el nombre de un cliente por cédula (10) o RUC (13), para todos los planes.
// Todo ocurre en el backend: base de nombres (sujetos_global) y catastro del SRI,
// con límites anti-scraping por cuenta y por IP. El navegador no llama a ningún
// servicio de terceros ni escribe nombres en la base.

import api from "@/lib/api";

/** Lo que el backend sabe de una cédula/RUC (del catastro del SRI). */
export interface DatosIdentificacion {
  razon_social:           string;
  fuente:                 "base" | "catastro";
  tipo:                   "04" | "05";          // como se escribió: una cédula sigue siendo cédula
  estado:                 string | null;        // ACTIVO, SUSPENDIDO, PASIVO (null: no está en el catastro)
  tipo_contribuyente:     string | null;        // PERSONA NATURAL, SOCIEDAD
  clase:                  string | null;
  obligado_contabilidad:  boolean | null;
  agente_retencion:       boolean | null;
  contribuyente_especial: boolean | null;
  requiere_revision:      boolean;
  motivo_revision:        "interrogacion" | "largo" | null;
  /** Solo al buscar una cédula: la persona tiene RUC activo (se ofrece, nunca se cambia solo). */
  tiene_ruc?:             boolean;
  ruc?:                   string | null;
}

export interface LookupResult {
  found:       boolean;
  nombre:      string | null;
  datos:       DatosIdentificacion | null;
  error:       string | null;
  /** RUC que no está en el catastro y no cumple el dígito verificador. */
  advertencia: string | null;
}

/** Largo máximo del nombre del comprador en el XML del SRI. */
export const LARGO_MAX_NOMBRE = 300;

/** Aviso sobre el nombre escrito o encontrado, o null si está bien. */
export function avisoNombre(nombre: string): string | null {
  if (nombre.includes("¿"))
    return "El SRI trae este nombre con un signo dañado (¿), casi siempre una Ñ. Corrígelo antes de guardar.";
  if (nombre.length > LARGO_MAX_NOMBRE)
    return `El nombre tiene ${nombre.length} caracteres y el SRI acepta ${LARGO_MAX_NOMBRE}. Acórtalo antes de guardar.`;
  return null;
}

/** Aviso por el estado del RUC buscado (no aplica a una cédula). */
export function avisoEstado(datos: DatosIdentificacion | null): string | null {
  if (!datos || datos.tipo !== "04" || !datos.estado || datos.estado === "ACTIVO") return null;
  return `Este RUC está ${datos.estado.toLowerCase()} en el SRI.`;
}

export async function lookupIdentificacion(
  identificacion: string
): Promise<LookupResult> {
  const id = (identificacion || "").replace(/\D/g, "");
  const vacio = { found: false, nombre: null, datos: null, advertencia: null };

  if (id.length !== 10 && id.length !== 13) {
    return { ...vacio, error: "Identificación incompleta." };
  }

  try {
    const res = await api.get(
      `/api/v1/app/clientes/identificaciones/lookup?id=${id}`
    );
    if (res.data?.found) {
      const datos = res.data.data as DatosIdentificacion;
      return { found: true, nombre: datos.razon_social, datos, error: null, advertencia: null };
    }
    // Un error (límite alcanzado, identificación inválida) o, para un RUC que no
    // está, una advertencia de revisar el número
    return { ...vacio, error: res.data?.error ?? null, advertencia: res.data?.advertencia ?? null };
  } catch {
    return { ...vacio, error: "Error al consultar." };
  }
}
