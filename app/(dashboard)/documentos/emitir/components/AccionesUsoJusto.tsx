"use client";

// Se acabaron las facturas gratis del mes (25 + 5 de cortesía): cómo seguir
// (nunca en silencio). Emitir por el panel nunca gasta créditos, así que las
// salidas son esperar al día 1 o Kipu Pro. En la app de las tiendas queda solo
// la fecha en que se renuevan (sin invitar a comprar: SoloWeb).

import Link from "next/link";
import { CalendarClock, Sparkles } from "lucide-react";
import SoloWeb from "@/components/SoloWeb";
import { useFacturasGratis } from "@/components/uso-justo/ContadorGratis";

export default function AccionesUsoJusto() {
  const contador = useFacturasGratis();
  return (
    <>
      {contador && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-sutil">
          <CalendarClock size={13} className="mt-0.5 shrink-0" />
          Tus facturas gratis se renuevan el {contador.reinicia_texto}. Las notas de crédito no cuentan: esas sí puedes emitirlas.
        </p>
      )}
      <SoloWeb>
        <Link
          href="/planes"
          className="mt-2 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-90 active:scale-[0.98] bg-acento"
        >
          <Sparkles size={13} /> Pásate a Kipu Pro: facturas sin límite
        </Link>
      </SoloWeb>
    </>
  );
}
