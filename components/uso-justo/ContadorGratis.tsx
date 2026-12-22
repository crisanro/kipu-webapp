"use client";

// Contador del plan gratis: 25 facturas al mes (se renuevan el día 1) y 5 de
// cortesía. Las notas de crédito no cuentan. Lo da GET /api/v1/app/uso-justo.
//
//   <ContadorGratis variante="formulario" />  línea arriba del botón Emitir
//   <ContadorGratis variante="resultado" />   después de emitir, solo desde la 20
//   <ContadorGratis variante="inicio" />      tarjeta en el inicio
//
// Solo se ve con el plan gratis (sin suscripción y con emision_gratis). En la
// app de las tiendas no se invita a Kipu Pro (SoloWeb); el contador sí se ve.

import Link from "next/link";
import useSWR, { mutate } from "swr";
import { AlertTriangle, Gauge, Sparkles } from "lucide-react";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import SoloWeb from "@/components/SoloWeb";

export interface FacturasGratis {
  plan_pro:         boolean;
  emision_gratis:   boolean;
  limite_mes:       number;   // 25
  colchon:          number;   // 5 de cortesía
  usados_mes:       number;
  gratis_restantes: number;   // de las 25
  en_colchon:       boolean;
  restantes_mes:    number;   // incluye la cortesía
  aviso_en:         number;   // 20: desde aquí, en ámbar
  reinicia:         string;   // "2027-01-01"
  reinicia_texto:   string;   // "1 de enero"
}

const URL = "/api/v1/app/uso-justo";

/** Estado del plan gratis de la empresa abierta; null si no aplica o no cargó. */
export function useFacturasGratis(): FacturasGratis | null {
  const empresaId = useAuthStore((s) => s.empresa?.id ?? null);
  const aplica    = useAuthStore((s) => !!s.empresa && !s.empresa.suscripcion_activa && !!s.empresa.emision_gratis);
  const { data } = useSWR(
    aplica && empresaId ? [URL, empresaId] : null,
    ([url]: [string, number]) => api.get(url).then((r) => r.data.data as FacturasGratis).catch(() => null),
  );
  if (!data || data.plan_pro || !data.emision_gratis) return null;
  return data;
}

/** Vuelve a pedir el contador (después de emitir). */
export function refrescarFacturasGratis(): void {
  void mutate((clave) => Array.isArray(clave) && clave[0] === URL);
}

export type Etapa = "normal" | "aviso" | "cortesia" | "agotado";

/** normal (verde) · aviso desde la 20 y cortesía (ámbar) · agotado (rojo). */
export function etapa(d: FacturasGratis): Etapa {
  if (d.usados_mes >= d.limite_mes + d.colchon) return "agotado";
  if (d.en_colchon) return "cortesia";
  if (d.usados_mes >= d.aviso_en) return "aviso";
  return "normal";
}

const n = (x: number) => x.toLocaleString("es-EC");

/** Frase principal según la etapa. */
function frase(d: FacturasGratis, e: Etapa): string {
  if (e === "agotado") return `Usaste tus ${n(d.limite_mes)} facturas gratis y las ${n(d.colchon)} de cortesía de este mes. Se renuevan el ${d.reinicia_texto}.`;
  if (e === "cortesia") return `Usaste tus ${n(d.limite_mes)} facturas gratis de este mes. Te ${d.restantes_mes === 1 ? "queda 1" : `quedan ${n(d.restantes_mes)}`} de cortesía.`;
  return `Te ${d.gratis_restantes === 1 ? "queda 1" : `quedan ${n(d.gratis_restantes)}`} de tus ${n(d.limite_mes)} facturas gratis de este mes.`;
}

export function BarraGratis({ datos }: { datos: FacturasGratis }) {
  const total = datos.limite_mes + datos.colchon;
  const pct   = Math.min(100, Math.round((datos.usados_mes / Math.max(total, 1)) * 100));
  const e     = etapa(datos);
  const color = e === "agotado" ? "var(--kipu-danger)" : e === "normal" ? "var(--kipu-accent)" : "var(--kipu-warning)";
  return (
    <div className="h-2 rounded-full overflow-hidden bg-texto/8">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

function BotonPro({ texto = "Pásate a Kipu Pro: facturas sin límite" }: { texto?: string }) {
  return (
    <SoloWeb>
      <Link
        href="/planes"
        className="mt-2 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-90 active:scale-[0.98] bg-acento"
      >
        <Sparkles size={13} /> {texto}
      </Link>
    </SoloWeb>
  );
}

export default function ContadorGratis({ variante }: { variante: "formulario" | "resultado" | "inicio" }) {
  const d = useFacturasGratis();
  if (!d) {
    // Mientras carga (o si falló), en el formulario queda la línea de siempre
    return variante === "formulario" ? <>Plan gratis · 25 facturas cada mes</> : null;
  }
  const e = etapa(d);

  if (variante === "formulario") {
    // Va dentro del recuadro "Modo de emisión" de ResumenTotales
    return <>{e === "normal" ? `Plan gratis · ${frase(d, e)}` : frase(d, e)}</>;
  }

  if (variante === "resultado") {
    // En la cortesía ya se ve el aviso del backend (AvisoColchon)
    if (e !== "aviso" && e !== "agotado") return null;
    return (
      <div className="text-left rounded-xl p-3 mb-4 border border-alerta/40 bg-alerta/8">
        <p className="flex items-start gap-1.5 text-xs font-medium text-alerta">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>{frase(d, e)} Se renuevan el {d.reinicia_texto}.</span>
        </p>
        <BotonPro />
      </div>
    );
  }

  // Inicio
  const tono = e === "normal" ? "" : e === "agotado" ? "text-peligro" : "text-alerta";
  return (
    <div className="rounded-xl px-4 py-3 space-y-2 bg-superficie border border-borde">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold flex items-center gap-2 text-texto">
          <Gauge size={15} className="text-acento" /> Tus facturas gratis
        </p>
        <p className="text-xs tabular-nums text-tenue">
          {n(Math.min(d.usados_mes, d.limite_mes))} de {n(d.limite_mes)}
        </p>
      </div>
      <BarraGratis datos={d} />
      <p className={`text-xs ${tono || "text-sutil"}`}>
        {frase(d, e)}{e === "agotado" ? "" : ` Se renuevan el ${d.reinicia_texto}.`}{" "}
        <Link href="/uso-justo" className="underline underline-offset-2 whitespace-nowrap">Ver detalle</Link>
      </p>
      {e !== "normal" && <BotonPro />}
    </div>
  );
}
