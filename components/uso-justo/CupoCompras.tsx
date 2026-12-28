"use client";

// Tope de compras del plan gratis (backend: recibidas.cupo_compras, GET
// /api/v1/app/recibidos/cupo):
//   - sin firma electrónica: 25 en total, una sola vez (para probar Kipu);
//   - con firma: 50 al mes, contadas por la fecha en que se registran.
// Pro y Al Día no tienen tope (el backend responde cupo: null).
//
//   <CupoCompras variante="lista" />      en Documentos recibidos, solo cuando quedan pocas
//   <CupoCompras variante="registrar" />  en Registrar compra, siempre
//
// Al llegar al tope, el backend rechaza las nuevas con 402 TOPE_COMPRAS y un
// mensaje sin nombrar planes (llega también a la app de las tiendas); aquí se
// agrega "Cargar mi firma" y, solo en la web, la invitación a Kipu Pro.

import Link from "next/link";
import useSWR, { mutate } from "swr";
import { AlertTriangle, PenLine, ShoppingBag, Sparkles } from "lucide-react";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import SoloWeb from "@/components/SoloWeb";

export interface Cupo {
  con_firma: boolean;
  por_mes:   boolean;   // sin firma no se renuevan
  tope:      number;    // 25 sin firma · 50 al mes con firma
  usadas:    number;
  quedan:    number;
}

interface RespuestaCupo {
  cupo:    Cupo | null;
  mensaje: string | null;   // el del backend, cuando ya no quedan
}

const URL = "/api/v1/app/recibidos/cupo";

/** Cupo de compras del plan gratis de la empresa abierta; null si no tiene tope o no cargó. */
export function useCupoCompras(): (Cupo & { mensaje: string | null }) | null {
  const empresaId = useAuthStore((s) => s.empresa?.id ?? null);
  const aplica    = useAuthStore((s) => !!s.empresa && !s.empresa.suscripcion_activa && !!s.empresa.emision_gratis);
  const { data } = useSWR(
    aplica && empresaId ? [URL, empresaId] : null,
    ([url]: [string, number]) => api.get(url).then((r) => r.data as RespuestaCupo).catch(() => null),
  );
  if (!data?.cupo) return null;
  return { ...data.cupo, mensaje: data.mensaje };
}

/** Vuelve a pedir el cupo (después de registrar una compra o de un 402). */
export function refrescarCupoCompras(): void {
  void mutate((clave) => Array.isArray(clave) && clave[0] === URL);
}

const n = (x: number) => x.toLocaleString("es-EC");

/** "1 de enero": cuándo se renuevan las del mes. */
function inicioMesSiguiente(): string {
  const hoy = new Date();
  return new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1)
    .toLocaleDateString("es-EC", { day: "numeric", month: "long" });
}

function frase(c: Cupo): string {
  const quedan = c.quedan === 1 ? "Te queda 1" : `Te quedan ${n(c.quedan)}`;
  if (c.por_mes) return `${quedan} de tus ${n(c.tope)} compras de este mes. Se renuevan el ${inicioMesSiguiente()}.`;
  return `${quedan} de tus ${n(c.tope)} compras de prueba. Carga tu firma electrónica para registrar más cada mes.`;
}

function Botones({ cupo }: { cupo: Cupo }) {
  return (
    <div className="mt-2 flex flex-col sm:flex-row gap-2">
      {!cupo.con_firma && (
        <Link
          href="/configuracion?sec=firma"
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors border border-borde bg-superficie text-texto hover:bg-texto/5"
        >
          <PenLine size={13} /> Cargar mi firma
        </Link>
      )}
      <SoloWeb>
        <Link
          href="/planes"
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-90 active:scale-[0.98] bg-acento"
        >
          <Sparkles size={13} /> Pásate a Kipu Pro: compras sin límite
        </Link>
      </SoloWeb>
    </div>
  );
}

export default function CupoCompras({ variante }: { variante: "lista" | "registrar" }) {
  const c = useCupoCompras();
  if (!c) return null;

  if (c.quedan <= 0) {
    return (
      <div className="rounded-xl p-3 border border-peligro/20 bg-peligro-suave">
        <p className="flex items-start gap-1.5 text-sm font-medium text-peligro">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {c.mensaje ?? `Llegaste a tus ${n(c.tope)} compras.`} Las que ya registraste las sigues viendo y editando.
          </span>
        </p>
        <Botones cupo={c} />
      </div>
    );
  }

  // En la lista solo cuando ya usó buena parte (desde el 60 %)
  const pocas = c.quedan <= Math.ceil(c.tope * 0.4);
  if (variante === "lista" && !pocas) return null;

  return (
    <div className={`rounded-xl px-3 py-2.5 border ${pocas ? "border-alerta/40 bg-alerta/8" : "border-borde bg-superficie"}`}>
      <p className={`flex items-start gap-1.5 text-xs ${pocas ? "font-medium text-alerta" : "text-sutil"}`}>
        <ShoppingBag size={13} className="mt-0.5 shrink-0" />
        <span>Plan gratis · {frase(c)}</span>
      </p>
      {pocas && <Botones cupo={c} />}
    </div>
  );
}
