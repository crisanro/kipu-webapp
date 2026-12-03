"use client";

// Revisión con IA de una declaración, a pedido (backend:
// app/services/declaraciones/revision_ia.py). La usan el reporte del 104 y el del ATS.
//
// Kipu calcula, la IA solo explica y señala. Los montos, cantidades, códigos y
// porcentajes que se ven aquí los puso Kipu (del cálculo o del catálogo del SRI),
// nunca la IA: la IA solo escribe texto y nombra la cifra, el comprobante o el
// código (de una lista cerrada) del que habla. Los textos no nombran planes.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import api from "@/lib/api";
import { rutas } from "@/lib/rutas";
import { detalleError } from "@/lib/errores";
import { montoEC, numeroEC } from "@/lib/dinero";
import Boton from "@/components/ui/Boton";

interface Cifra {
  clave:    string;
  etiqueta: string;
  formato?: "dinero" | "cantidad";
  actual:   number;
  anterior: number | null;
}
interface Venta { descripcion: string; tarifa_texto: string; base: number; cantidad: number; documentos: string[] }
interface Compra { id: string; proveedor: string; numero: string; total: number }
interface Retencion {
  id:       string;
  numero:   string;
  sujeto:   string;
  sustento: { origen: "RECIBIDO" | "EMITIDO"; id: string; texto: string; total: number };
  renta:    { codigo: string; descripcion: string; porcentaje: number }[];
  iva:      { porcentaje: number; tratada: string | null }[];
}
interface Observacion {
  tipo:         string;
  titulo:       string;
  detalle:      string;
  ventas?:      Venta[];
  compras?:     Compra[];
  retenciones?: Retencion[];
  sugerido?:    { codigo: string; descripcion: string; porcentaje_texto: string | null } | null;
  naturaleza?:  string | null;
}
interface Revision {
  anterior_nombre: string | null;
  explicacion:     { texto: string; cifras: Cifra[] }[];
  observaciones:   Observacion[];
  creada:          string | null;
  sin_cambios?:    boolean;   // se pidió otra vez y nada cambió: es la misma (no se volvió a pagar)
}
// Abrir el reporte no recalcula nada en el backend: si los datos cambiaron se sabe al
// pedirla otra vez ("Volver a revisar" está siempre que haya una guardada).
interface Estado { disponible: boolean; motivo?: string | null; revision?: Revision | null }

const TEXTOS = {
  IVA: { ruta: "iva", intro: "La IA explica tu mes y señala qué conviene revisar antes de declarar." },
  ATS: { ruta: "ats", intro: "La IA explica qué lleva tu anexo y revisa las retenciones que hiciste antes de presentarlo." },
} as const;

const enlace = "inline-flex items-center gap-1 font-medium text-acento hover:underline";

function valor(c: Cifra, v: number) {
  return c.formato === "cantidad" ? numeroEC(v) : `$${montoEC(v)}`;
}

function pct(p: number) {
  return `${String(p).replace(".", ",")} %`;
}

export default function RevisionIa({ tipo, periodo }: { tipo: "IVA" | "ATS"; periodo: string }) {
  const { ruta, intro } = TEXTOS[tipo];
  const url = `/api/v1/app/declaraciones/${ruta}/revision-ia`;
  const [estado,    setEstado]    = useState<Estado | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [error,     setError]     = useState("");

  useEffect(() => {
    let vigente = true;
    api.get(url, { params: { periodo } })
      .then((r) => { if (vigente) setEstado(r.data); })
      .catch(() => { if (vigente) setEstado(null); });
    return () => { vigente = false; };
  }, [url, periodo]);

  if (!estado || (!estado.disponible && !estado.revision)) return null;
  const rev = estado.revision ?? null;

  const revisar = async () => {
    setRevisando(true);
    setError("");
    try {
      const r = await api.post(url, null, { params: { periodo } });
      setEstado({ disponible: true, revision: r.data.revision });
    } catch (e: unknown) {
      setError(detalleError(e, "No se pudo hacer la revisión. Intenta de nuevo."));
    } finally {
      setRevisando(false);
    }
  };

  const puedePedir = estado.disponible;

  return (
    <section className="space-y-3 rounded-xl border border-info/20 bg-info-suave p-4" aria-label="Revisión con IA">
      <div className="flex flex-wrap items-start gap-3">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-info" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-texto">Revisión con IA</h2>
          <p className="mt-0.5 text-xs text-sutil">{intro} Los valores los calcula Kipu.</p>
        </div>
        {puedePedir && (
          <Boton tamano="sm" variante={rev ? "secundario" : undefined} onClick={() => void revisar()}
                 cargando={revisando} icono={<Sparkles size={14} />}>
            {rev ? "Volver a revisar" : "Revisar con IA"}
          </Boton>
        )}
      </div>

      {error && <p className="text-xs text-peligro" role="alert">{error}</p>}
      {estado.motivo && <p className="text-xs text-sutil">{estado.motivo}</p>}
      {rev?.sin_cambios && (
        <p className="text-xs font-medium text-texto">
          Tus datos no cambiaron desde la última revisión: es la misma.
        </p>
      )}

      {rev && (
        <div className="space-y-3">
          {rev.explicacion.length > 0 && (
            <div className="space-y-2 rounded-lg bg-superficie p-3">
              {rev.explicacion.map((f, i) => (
                <div key={i}>
                  <p className="text-sm text-texto">{f.texto}</p>
                  {f.cifras.length > 0 && (
                    <p className="mt-0.5 text-xs text-sutil">
                      {f.cifras.map((c) => `${c.etiqueta}: ${valor(c, c.actual)}`
                        + (c.anterior != null && rev.anterior_nombre ? ` (${rev.anterior_nombre}: ${valor(c, c.anterior)})` : ""))
                        .join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {rev.observaciones.length === 0 ? (
            <p className="flex items-center gap-1.5 text-xs text-texto">
              <CheckCircle2 size={14} className="shrink-0 text-exito" aria-hidden /> La IA no encontró nada que revisar.
            </p>
          ) : rev.observaciones.map((o, i) => (
            <div key={i} className="space-y-1.5 rounded-lg border border-borde bg-superficie p-3">
              <p className="text-sm font-semibold text-texto">{o.titulo}</p>
              <p className="text-xs leading-relaxed text-texto">{o.detalle}</p>
              {o.sugerido && (
                <p className="text-xs text-texto">
                  <span className="font-semibold">Código que parece corresponder: {o.sugerido.codigo}</span>
                  {" · "}{o.sugerido.descripcion}
                  {o.sugerido.porcentaje_texto ? ` (${o.sugerido.porcentaje_texto})` : ""}
                  <span className="block text-sutil">Es una sugerencia: confírmala con tu contador.</span>
                </p>
              )}
              {o.naturaleza && (
                <p className="text-xs text-texto">Lo comprado parece un {o.naturaleza}.</p>
              )}
              <ul className="space-y-1 text-xs text-sutil">
                {(o.ventas ?? []).map((v) => (
                  <li key={`${v.descripcion}-${v.tarifa_texto}`} className="flex flex-wrap items-center gap-x-2">
                    <span className="min-w-0">
                      Venta: {v.descripcion} · {v.tarifa_texto} · ${montoEC(v.base)} en {v.cantidad} factura{v.cantidad === 1 ? "" : "s"}
                    </span>
                    {v.documentos[0] && (
                      <Link href={rutas.documento(v.documentos[0])} className={enlace}>
                        Ver factura <ArrowRight size={12} aria-hidden />
                      </Link>
                    )}
                  </li>
                ))}
                {(o.compras ?? []).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-2">
                    <span className="min-w-0">Compra: {c.proveedor} · {c.numero} · ${montoEC(c.total)}</span>
                    <Link href={rutas.recibido(c.id)} className={enlace}>
                      Abrir compra <ArrowRight size={12} aria-hidden />
                    </Link>
                  </li>
                ))}
                {(o.retenciones ?? []).map((r) => (
                  <li key={r.id} className="space-y-0.5">
                    <span className="block">
                      Retención {r.numero} a {r.sujeto} · sobre una {r.sustento.texto} de ${montoEC(r.sustento.total)}
                    </span>
                    {r.renta.map((x) => (
                      <span key={`r-${x.codigo}`} className="block">
                        Renta: código {x.codigo}{x.descripcion ? ` · ${x.descripcion}` : ""} ({pct(x.porcentaje)})
                      </span>
                    ))}
                    {r.iva.map((x, j) => (
                      <span key={`i-${j}`} className="block">
                        IVA: {pct(x.porcentaje)}{x.tratada ? ` (tratado como ${x.tratada})` : ""}
                      </span>
                    ))}
                    <span className="flex flex-wrap gap-x-3">
                      <Link href={rutas.documento(r.id)} className={enlace}>
                        Ver retención <ArrowRight size={12} aria-hidden />
                      </Link>
                      <Link href={r.sustento.origen === "RECIBIDO" ? rutas.recibido(r.sustento.id) : rutas.documento(r.sustento.id)}
                            className={enlace}>
                        {r.sustento.origen === "RECIBIDO" ? "Abrir compra" : "Ver liquidación"} <ArrowRight size={12} aria-hidden />
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <p className="text-[11px] text-sutil">
            Son sugerencias de la IA: revisa cada caso antes de cambiar algo. La IA no cambia tus compras,
            tus ventas, tus retenciones ni tu declaración.
          </p>
        </div>
      )}
    </section>
  );
}
