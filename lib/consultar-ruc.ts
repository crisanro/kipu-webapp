// lib/consultar-ruc.ts
//
// Pre-llenado del registro con los datos del RUC (catastro del SRI, vía backend).
// Límite en el backend (10/hora por usuario): es para el propio RUC del cliente,
// no una búsqueda masiva. Todos los campos quedan editables. El catastro no trae
// dirección ni nombre comercial: vuelven vacíos y se escriben a mano.

import api from "@/lib/api";

export interface DatosRuc {
  razon_social:              string;
  nombre_comercial:          string;
  direccion_matriz:          string;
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
