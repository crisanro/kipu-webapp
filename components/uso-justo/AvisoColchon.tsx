"use client";

// El comprobante salió, pero la empresa ya usó sus 25 facturas gratis del mes y
// está en las de cortesía. El mensaje viene del backend ("Te quedan N de
// cortesía…"; en la app, sin la frase de Kipu Pro: lib/plataforma.ts). Aquí se
// agrega la fecha en que se renuevan y, solo en la web, el botón de Kipu Pro.

import Link from "next/link";
import { AlertTriangle, Sparkles } from "lucide-react";
import SoloWeb from "@/components/SoloWeb";
import { useFacturasGratis } from "./ContadorGratis";

export interface AvisoUsoJusto {
  codigo:               string;
  mensaje:              string;
  restantes:            number;
  /** Siempre false desde el 2026-12-22 (ya no hay ampliaciones). */
  solicitar_ampliacion: boolean;
}

export default function AvisoColchon({ aviso }: { aviso: AvisoUsoJusto }) {
  const contador = useFacturasGratis();
  const ultima   = aviso.restantes <= 0 ? " Esta fue tu última factura gratis del mes." : "";
  return (
    <div className="text-left rounded-xl p-3 mb-4 border border-alerta/40 bg-alerta/8">
      <p className="flex items-start gap-1.5 text-xs font-medium text-alerta">
        <AlertTriangle size={13} className="mt-0.5 shrink-0" />
        <span>
          {aviso.mensaje}{ultima}
          {contador && ` Se renuevan el ${contador.reinicia_texto}.`}{" "}
          <Link href="/uso-justo" className="underline underline-offset-2 whitespace-nowrap">Ver mis facturas gratis</Link>
        </span>
      </p>
      <SoloWeb>
        <Link
          href="/planes"
          className="mt-2 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-90 bg-acento"
        >
          <Sparkles size={13} /> Pásate a Kipu Pro: facturas sin límite
        </Link>
      </SoloWeb>
    </div>
  );
}
