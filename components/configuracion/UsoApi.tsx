"use client";
// Medidor del cupo mensual de API: "Llevas 200 de 300 comprobantes por API este mes".
import { useEffect, useState } from "react";
import Link from "next/link";
import { Gauge } from "lucide-react";
import api from "@/lib/api";
import { numeroEC } from "@/lib/dinero";
import { MESES } from "@/lib/fecha";

interface Uso {
  plan_pro:  boolean;
  limite:    number;
  usados:    number;
  restantes: number;
  aviso_en:  number | null;
  creditos:  number;
  cupo_plan_pro: number;
  mes:       string;
  reinicia:  string;
}

export default function UsoApi() {
  const [uso, setUso] = useState<Uso | null>(null);

  useEffect(() => {
    api.get("/api/v1/app/apikeys/uso").then(r => setUso(r.data.data)).catch(() => {});
  }, []);

  if (!uso) return null;

  const [anio, mes] = uso.mes.split("-").map(Number);
  const nombreMes = MESES[mes - 1];
  const reinicia = new Date(`${uso.reinicia}T12:00:00`);
  const fechaReinicio = `${reinicia.getDate()} de ${MESES[reinicia.getMonth()]}`;
  const creditos = `${numeroEC(uso.creditos)} crédito${uso.creditos === 1 ? "" : "s"}`;

  // Sin plan Pro: la API es de Kipu Pro (los créditos que ya tenía los sigue usando)
  if (!uso.plan_pro) {
    return (
      <div className="rounded-xl p-4 space-y-1 bg-superficie border border-borde">
        <div className="flex items-center gap-2">
          <Gauge className="text-sutil" size={15} />
          <h2 className="text-sm font-semibold text-texto">La API es de Kipu Pro</h2>
        </div>
        <p className="text-sm text-tenue">
          Con Kipu Pro tienes <strong className="text-texto">{numeroEC(uso.cupo_plan_pro)} comprobantes al mes</strong>{" "}
          por API incluidos, para WooCommerce o tu propio sistema.
        </p>
        <p className="text-xs text-sutil">
          {uso.creditos > 0
            ? `Mientras tanto usas los ${creditos} que ya tienes: cada comprobante por API usa 1. `
            : "Puedes crear tu key y probar con la de pruebas; para emitir de verdad por API necesitas Kipu Pro. "}
          <Link href="/planes" className="underline text-acento">Ver Kipu Pro</Link>
        </p>
      </div>
    );
  }

  const pct = uso.limite ? Math.min(100, (uso.usados / uso.limite) * 100) : 0;
  const agotado = uso.restantes <= 0;
  const cerca = !agotado && uso.aviso_en !== null && uso.usados >= uso.aviso_en;
  const color = agotado ? "var(--kipu-danger)" : cerca ? "var(--kipu-warning)" : "var(--kipu-accent)";

  return (
    <div className="rounded-xl p-4 space-y-3 bg-superficie border border-borde">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <Gauge className="text-sutil" size={15} />
          <h2 className="text-sm font-semibold text-texto">
            Uso de la API · {nombreMes} {anio}
          </h2>
        </div>
        <span className="text-xs text-sutil">Se renueva el {fechaReinicio}</span>
      </div>

      <div>
        <p className="text-sm text-tenue">
          Llevas <strong className="text-texto">{numeroEC(uso.usados)}</strong> de{" "}
          <strong className="text-texto">{numeroEC(uso.limite)}</strong> comprobantes por API incluidos en tu Plan Pro
        </p>
        <div className="mt-2 h-2 rounded-full overflow-hidden bg-texto/8"
             role="progressbar" aria-valuemin={0} aria-valuemax={uso.limite} aria-valuenow={Math.min(uso.usados, uso.limite)}>
          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
        </div>
      </div>

      <p className="text-xs" style={{ color: agotado || cerca ? color : "var(--kipu-subtle)" }}>
        {agotado ? (
          <>
            Llegaste al cupo del mes: ahora cada comprobante por API usa 1 crédito (te quedan {creditos}).{" "}
            <Link href="/planes" className="underline">Recargar créditos</Link>
          </>
        ) : cerca ? (
          <>Te quedan {numeroEC(uso.restantes)}. Al llegar a {numeroEC(uso.limite)} se usarán tus créditos (tienes {creditos}).</>
        ) : (
          <>Te quedan {numeroEC(uso.restantes)} este mes. Desde el panel web la emisión es ilimitada.</>
        )}
      </p>
    </div>
  );
}
