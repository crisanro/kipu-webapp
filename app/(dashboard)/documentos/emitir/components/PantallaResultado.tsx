"use client";

// Pantalla después de emitir (FAC, NCR, NDB, LIQ, RET, GUI).
//
// La emisión es asíncrona: el backend responde FIRMADO, RECIBIDO (en cola para
// firmar) o SANDBOX, y el worker la lleva al SRI. Esta pantalla NO se queda
// preguntando (con muchas empresas emitiendo a la vez cargaría el servidor): si el
// SRI la rechaza o tarda, el backend manda una notificación. "Ver estado" consulta
// una vez, cuando la persona lo toca:
//   POR_FIRMAR, FIRMADO, RECIBIDA   en proceso
//   EN_REVISION                     falla técnica que el sistema resuelve solo
//   ERROR_FIRMA                     no se pudo firmar; el backend reintenta
//   AUTORIZADO, DEVUELTA,           finales
//   RECHAZADO, ANULADO
// Los de sandbox también pasan por el SRI (ambiente de pruebas).

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Ban, CheckCircle2, Clock, FileText, FlaskConical, RefreshCw, Send, XCircle,
  type LucideIcon,
} from "lucide-react";
import api from "@/lib/api";
import { rutas } from "@/lib/rutas";
import { vibrar } from "@/lib/nativo";
import AvisoColchon, { type AvisoUsoJusto } from "@/components/uso-justo/AvisoColchon";
import ContadorGratis from "@/components/uso-justo/ContadorGratis";
import ErroresSRI from "../../ver/components/detalle/ErroresSRI";
import { noSeEnvio } from "../../ver/components/detalle/utils";

export type TipoEmision = "FAC" | "NCR" | "NDB" | "LIQ" | "RET" | "GUI";

/** Respuesta de POST /documentos/emit/{tipo}. */
export interface ResultadoEmision {
  id?:              string;
  claveAcceso?:     string;
  estado?:          string;
  es_sandbox?:      boolean;
  mensaje?:         string;
  /** El SRI está caído: el comprobante espera en cola y se envía solo. */
  sri_intermitente?: boolean;
  aviso_uso_justo?: AvisoUsoJusto;
  /** Guía: número de su factura, si todavía espera al SRI (la guía se envía después). */
  espera_factura?:  string;
}

const NOMBRE: Record<TipoEmision, string> = {
  FAC: "Factura",
  NCR: "Nota de crédito",
  NDB: "Nota de débito",
  LIQ: "Liquidación de compra",
  RET: "Retención",
  GUI: "Guía de remisión",
};

const FINALES = new Set(["AUTORIZADO", "DEVUELTA", "RECHAZADO", "ANULADO"]);

type Tono = "success" | "info" | "warning" | "danger" | "muted";

interface Vista {
  tono:    Tono;
  icono:   LucideIcon;
  titulo:  string;
  detalle: string;
}

/** Qué mostrar según el estado del documento (todos los tipos son femeninos). */
function vistaDe(nombre: string, estado: string, consultado: boolean, sriCaido?: boolean, esperaFactura?: string): Vista {
  switch (estado) {
    case "AUTORIZADO":
      return { tono: "success", icono: CheckCircle2, titulo: `¡${nombre} autorizada!`,
               detalle: "El SRI la autorizó. Ya tiene validez tributaria." };
    case "DEVUELTA":
      return { tono: "warning", icono: AlertTriangle, titulo: `${nombre} devuelta por el SRI`,
               detalle: "El SRI no la aceptó. Revisa los motivos, corrígela y emite una nueva." };
    case "RECHAZADO":
      return { tono: "danger", icono: XCircle, titulo: `${nombre} no autorizada`,
               detalle: "El SRI no la autorizó. Revisa los motivos, corrígela y emite una nueva." };
    case "ANULADO":
      return { tono: "muted", icono: Ban, titulo: `${nombre} anulada`, detalle: "" };
    case "ERROR_FIRMA":
      return { tono: "danger", icono: AlertTriangle, titulo: "No pudimos firmarla",
               detalle: "Kipu lo seguirá intentando. Si no se resuelve, revisa tu firma electrónica en Configuración." };
    case "EN_REVISION":
      return { tono: "info", icono: Clock, titulo: `${nombre} emitida`,
               detalle: "El SRI está tardando en responder. La seguimos verificando automáticamente." };
  }
  // POR_FIRMAR, FIRMADO, RECIBIDA (o RECIBIDO / SANDBOX de la respuesta de emisión)
  if (esperaFactura && estado !== "RECIBIDA") {
    return { tono: "warning", icono: Clock, titulo: `${nombre} emitida`,
             detalle: `La enviaremos al SRI cuando autorice la factura ${esperaFactura}. No la emitas de nuevo.` };
  }
  if (sriCaido) {
    return { tono: "warning", icono: Clock, titulo: `${nombre} emitida`,
             detalle: "El SRI tiene intermitencias. Ya quedó guardada y se enviará sola cuando responda; no la emitas de nuevo." };
  }
  if (consultado) {
    return { tono: "info", icono: Clock, titulo: `${nombre} emitida`,
             detalle: "El SRI todavía no la autoriza. Si hay algún problema, te avisamos." };
  }
  return { tono: "info", icono: Send, titulo: `${nombre} emitida`,
           detalle: "La estamos enviando al SRI. Si hay algún problema, te avisamos." };
}

const color = (t: Tono) => `var(--kipu-${t === "muted" ? "subtle" : t})`;
const fondo = (t: Tono) => `color-mix(in srgb, ${color(t)} 15%, transparent)`;

/** Estado del documento; `consultar` lo pide una sola vez. */
function useEstadoDocumento(id: string | undefined, estadoInicial: string) {
  const [estado,      setEstado]      = useState(estadoInicial);
  const [mensajes,    setMensajes]    = useState<unknown>(null);
  const [consultado,  setConsultado]  = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [error,       setError]       = useState(false);

  const consultar = async () => {
    if (!id || consultando) return;
    setConsultando(true);
    setError(false);
    try {
      const doc = (await api.get(`/api/v1/app/documentos/${id}`)).data?.data;
      if (doc?.estado_sri) setEstado(doc.estado_sri);
      setMensajes(doc?.mensajes_sri ?? null);
      setConsultado(true);
      // En el teléfono se siente el resultado del SRI (lib/nativo.ts; en la web no hace nada)
      if (doc?.estado_sri === "AUTORIZADO") void vibrar("exito");
      else if (doc?.estado_sri === "DEVUELTA" || doc?.estado_sri === "RECHAZADO") void vibrar("error");
    } catch {
      setError(true);
    } finally {
      setConsultando(false);
    }
  };

  return { estado, mensajes, consultado, consultando, error, consultar };
}

export default function PantallaResultado({
  tipo, resultado, onNueva, children,
}: {
  tipo:      TipoEmision;
  resultado: ResultadoEmision;
  onNueva:   () => void;
  /** Lo propio de cada comprobante (p. ej. el link de pago de la factura). */
  children?: ReactNode;
}) {
  const router = useRouter();
  const nombre = NOMBRE[tipo];
  const { estado, mensajes, consultado, consultando, error, consultar } =
    useEstadoDocumento(resultado.id, resultado.estado ?? "");
  const vista  = estado === "DEVUELTA" && noSeEnvio(mensajes)
    ? { tono: "warning" as const, icono: AlertTriangle, titulo: `${nombre} sin enviar`, detalle: "" }
    : vistaDe(nombre, estado, consultado, resultado.sri_intermitente, resultado.espera_factura);
  const Icono  = vista.icono;
  const esFinalConError = estado === "DEVUELTA" || estado === "RECHAZADO";

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-fondo">
      <div className="w-full max-w-sm text-center" aria-live="polite">
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
          style={{ background: fondo(vista.tono) }}
        >
          <Icono size={32} style={{ color: color(vista.tono) }} />
        </div>

        <h2 className="text-xl font-bold mb-1 text-texto">{vista.titulo}</h2>
        {vista.detalle && (
          <p className="text-sm mb-3 text-tenue">{vista.detalle}</p>
        )}

        {resultado.id && !FINALES.has(estado) && (
          <div className="mb-3">
            <button
              onClick={consultar}
              disabled={consultando}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-acento transition-opacity hover:opacity-80 disabled:opacity-50"
            >
              <RefreshCw size={14} className={consultando ? "animate-spin" : undefined} aria-hidden />
              {consultando ? "Consultando…" : "Ver estado"}
            </button>
            {error && <p className="text-xs text-peligro">No pudimos consultar el estado. Inténtalo de nuevo.</p>}
          </div>
        )}

        {resultado.es_sandbox && (
          <p
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium mb-3 bg-sandbox/15 text-sandbox"
          >
            <FlaskConical size={13} /> Prueba · sin validez tributaria
          </p>
        )}

        {resultado.claveAcceso && (
          <p className="text-xs font-mono break-all mb-4 text-sutil">
            {resultado.claveAcceso}
          </p>
        )}

        {esFinalConError && (
          <div className="text-left mb-4">
            <ErroresSRI mensajesSri={mensajes} />
          </div>
        )}

        {/* Plan gratis: en la cortesía, el aviso del backend; desde la 20, el contador.
            Las de prueba, las notas de crédito y las guías no cuentan. */}
        {resultado.aviso_uso_justo
          ? <AvisoColchon aviso={resultado.aviso_uso_justo} />
          : !resultado.es_sandbox && !["NCR", "GUI"].includes(tipo) && <ContadorGratis variante="resultado" />}

        {children}

        <div className="space-y-2 mt-2">
          {resultado.id && (
            <button
              onClick={() => router.push(rutas.documento(resultado.id!))}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg text-white text-sm font-medium transition-opacity hover:opacity-90 active:opacity-80 bg-acento"
            >
              <FileText size={16} /> Ver {nombre.toLowerCase()}
            </button>
          )}
          <div className="flex gap-2">
            <button
              onClick={onNueva}
              className="flex-1 py-3 rounded-lg text-sm transition-opacity active:opacity-70 border border-borde text-texto"
            >
              Nueva {nombre.toLowerCase()}
            </button>
            <button
              onClick={() => router.push("/documentos")}
              className="flex-1 py-3 rounded-lg text-sm transition-opacity active:opacity-70 border border-borde text-texto"
            >
              Ver historial
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
