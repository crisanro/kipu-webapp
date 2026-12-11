// lib/identificacion-lookup.ts
//
// Busca el nombre de un cliente por cédula (10) o RUC (13), para todos los planes.
// Todo ocurre en el backend: base de nombres (sujetos_global) y catastro del SRI,
// con límites anti-scraping por cuenta y por IP. El navegador no llama a ningún
// servicio de terceros ni escribe nombres en la base.
//
// useBuscarNombre: busca solo al completar una cédula/RUC válido (selector de
// clientes y personas). Cada búsqueda gasta del presupuesto del backend, así que
// no repite una identificación ya buscada en la pantalla ni pisa un nombre
// escrito a mano.

import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { validarIdentificacion } from "@/lib/identificacion";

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

// ── Búsqueda automática ──────────────────────────────────────────────────────
/** Pausa antes de buscar: deja terminar de pegar o de corregir un dígito. */
const ESPERA_MS = 400;

interface OpcionesBuscarNombre {
  tipo:           string;                    // tipo del SRI: solo 04 y 05 se buscan
  identificacion: string;
  nombre:         string;                    // el nombre que está en el formulario
  onNombre:       (nombre: string) => void;  // pone el nombre encontrado
}

/**
 * Busca el nombre solo al completar una cédula/RUC válido; la lupa (`buscar`)
 * queda para reintentar. No repite una identificación ya buscada en la pantalla
 * (guarda el resultado) y no pisa un nombre escrito a mano: solo llena el campo
 * si está vacío o tiene el nombre de una búsqueda anterior.
 * `reiniciar` se llama al cambiar la identificación o el tipo a mano.
 */
export function useBuscarNombre({ tipo, identificacion, nombre, onNombre }: OpcionesBuscarNombre) {
  const [cargando, setCargando] = useState(false);
  const [mensaje,  setMensaje]  = useState("");
  const [datos,    setDatos]    = useState<DatosIdentificacion | null>(null);

  // Lo ya buscado en esta pantalla (sin errores: esos se pueden reintentar)
  const buscados     = useRef(new Map<string, LookupResult>());
  const nombrePuesto = useRef("");   // el último nombre que puso una búsqueda
  const actual       = useRef({ identificacion, nombre, onNombre });
  useEffect(() => { actual.current = { identificacion, nombre, onNombre }; });

  const buscable = ["04", "05"].includes(tipo) && validarIdentificacion(tipo, identificacion).ok;

  const aplicar = useCallback((id: string, r: LookupResult) => {
    const a = actual.current;
    if (a.identificacion !== id) return;     // la cambiaron mientras se buscaba
    setDatos(r.datos);
    if (r.error) { setMensaje(r.error); return; }
    if (r.found && r.nombre) {
      const escrito = a.nombre.trim();
      if (!escrito || escrito === nombrePuesto.current) {
        nombrePuesto.current = r.nombre;
        a.onNombre(r.nombre);
        setMensaje(avisoEstado(r.datos) ?? "✓ Encontrado");
      } else {
        setMensaje(`Encontrado: ${r.nombre}. Dejamos el nombre que escribiste.`);
      }
      return;
    }
    setMensaje(r.advertencia ?? "No encontrado — escribe el nombre");
  }, []);

  const buscar = useCallback(async () => {
    const id = actual.current.identificacion;
    const guardado = buscados.current.get(id);
    if (guardado) { aplicar(id, guardado); return; }
    setCargando(true);
    const r = await lookupIdentificacion(id);
    if (!r.error) buscados.current.set(id, r);
    setCargando(false);
    aplicar(id, r);
  }, [aplicar]);

  // Sola, al completar una identificación válida
  useEffect(() => {
    if (!buscable) return;
    const t = setTimeout(() => { void buscar(); }, ESPERA_MS);
    return () => clearTimeout(t);
  }, [buscable, identificacion, buscar]);

  const reiniciar = useCallback(() => { setMensaje(""); setDatos(null); }, []);

  /** Cambia a su RUC (solo si el usuario lo pide). Son los mismos datos: no se vuelve a buscar. */
  const usarRuc = useCallback((cambiar: (ruc: string) => void) => {
    if (!datos?.ruc) return;
    buscados.current.set(datos.ruc, {
      found: true, nombre: datos.razon_social, error: null, advertencia: null,
      datos: { ...datos, tipo: "04", tiene_ruc: undefined, ruc: undefined },
    });
    cambiar(datos.ruc);
  }, [datos]);

  return { cargando, mensaje, datos, puedeBuscar: buscable && !cargando, buscar, reiniciar, usarRuc };
}
