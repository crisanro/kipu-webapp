// lib/consultar-ruc.ts
//
// Pre-llenado del registro con los datos del RUC (catastro del SRI, vía backend).
// Límite en el backend (10/hora por usuario): es para el propio RUC del cliente,
// no una búsqueda masiva. Todos los campos quedan editables. El nombre comercial
// sale del establecimiento con el que nace la empresa (`matriz`); la calle no la
// publica el SRI: la dirección vuelve vacía y se escribe a mano.

import api from "@/lib/api";

/** Un establecimiento abierto según el SRI (sin calle: el SRI no la publica). */
export interface EstablecimientoSri {
  numero:     number;
  provincia?: string;
  canton?:    string;
  parroquia?: string;
}

export interface DatosRuc {
  ruc:                       string;
  razon_social:              string;
  nombre_comercial:          string;             // "": el SRI no lo tiene
  direccion_matriz:          string;             // siempre ""
  clase:                     string | null;      // RMP = RIMPE (no dice si emprendedor o negocio popular)
  /** Con el que nace la empresa: el abierto de número más bajo. null: el SRI no lo dice. */
  matriz:                    EstablecimientoSri | null;
  /** Abiertos en el SRI. null: el catastro no lo sabe. */
  establecimientos_abiertos: number | null;
  obligado_contabilidad:     "SI" | "NO" | "";   // "": el catastro no lo dice
  contribuyente_especial:    string;             // siempre "": la resolución la escribe el usuario
  es_contribuyente_especial: boolean;            // el SRI lo registra como especial
  agente_retencion:          boolean;
  estado:                    string;             // ACTIVO, SUSPENDIDO, PASIVO
  tipo_contribuyente:        string | null;      // PERSONA NATURAL, SOCIEDAD
  requiere_revision:         boolean;
  motivo_revision:           "interrogacion" | "largo" | null;
}

export interface ConsultaRucResult {
  found:       boolean;
  datos:       DatosRuc | null;
  error:       string | null;
  /** El RUC no está en el catastro y no cumple el dígito verificador. */
  advertencia: string | null;
}

export async function consultarRuc(ruc: string): Promise<ConsultaRucResult> {
  const id = (ruc || "").replace(/\D/g, "");
  if (id.length !== 13) {
    return { found: false, datos: null, error: "RUC incompleto.", advertencia: null };
  }
  try {
    const res = await api.get(`/api/v1/app/emisor/consultar-ruc?ruc=${id}`);
    if (res.data?.found) {
      return { found: true, datos: res.data.data, error: null, advertencia: null };
    }
    return { found: false, datos: null, error: res.data?.error ?? null, advertencia: res.data?.advertencia ?? null };
  } catch {
    return { found: false, datos: null, error: "Error al consultar.", advertencia: null };
  }
}
