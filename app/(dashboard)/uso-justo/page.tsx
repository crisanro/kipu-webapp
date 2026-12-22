"use client";

// Tus facturas gratis: 25 al mes (se renuevan el día 1) y 5 de cortesía.
// Dirección fija para enlazar desde otros productos (Wappti):
//   https://app.kipu.ec/uso-justo?ruc=<RUC>
// Con ?ruc= se abre esa empresa si el usuario pertenece a ella (si tiene varias);
// si no pertenece, se avisa y no se cambia nada. Sin sesión, después del login
// vuelve aquí (lib/volver.ts).

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Gauge, Loader2, Sparkles } from "lucide-react";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { abrirEmpresa } from "@/lib/empresa";
import { BarraGratis, etapa, type FacturasGratis } from "@/components/uso-justo/ContadorGratis";
import SoloWeb from "@/components/SoloWeb";

const n = (x: number) => x.toLocaleString("es-EC");

export default function UsoJustoPage() {
  const params   = useSearchParams();
  const rucPedido = (params.get("ruc") ?? "").replace(/\D/g, "");
  const empresa  = useAuthStore((s) => s.empresa);
  const empresas = useAuthStore((s) => s.empresas);

  const [datos,  setDatos]  = useState<FacturasGratis | null>(null);
  const [error,  setError]  = useState<string | null>(null);

  // ?ruc= de otra empresa del usuario: se abre esa (misma recarga que el selector de empresas)
  const destino   = rucPedido && empresa && empresa.ruc !== rucPedido
    ? empresas.find((e) => e.ruc === rucPedido) ?? null : null;
  const sinAcceso = !!rucPedido && !!empresa && empresa.ruc !== rucPedido && empresas.length > 0 && !destino;
  const cambiando = !!destino;

  useEffect(() => {
    if (!destino) return;
    abrirEmpresa(destino, "/uso-justo", { reemplazar: true });
  }, [destino]);

  useEffect(() => {
    if (cambiando || sinAcceso || !empresa) return;
    let vivo = true;
    api.get("/api/v1/app/uso-justo")
      .then((r) => { if (vivo) { setDatos(r.data.data); setError(null); } })
      .catch(() => { if (vivo) setError("No pudimos cargar tus facturas gratis. Vuelve a intentar en un momento."); });
    return () => { vivo = false; };
  }, [cambiando, sinAcceso, empresa]);

  const caja = { background: "var(--kipu-surface)", border: "1px solid var(--kipu-border)" };

  if (sinAcceso) {
    return (
      <div className="max-w-2xl mx-auto px-4 md:px-6 py-6">
        <div className="rounded-xl p-5 space-y-3" style={caja}>
          <p className="flex items-start gap-2 text-sm text-texto">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-alerta" />
            Tu usuario no tiene acceso a la empresa con RUC {rucPedido}. Inicia sesión con la cuenta de esa
            empresa o pide a su administrador que te invite.
          </p>
          <Link href="/uso-justo" className="text-xs font-semibold hover:underline text-acento">
            Ver las facturas gratis de {empresa?.razon_social}
          </Link>
        </div>
      </div>
    );
  }

  if (cambiando || (!datos && !error)) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 size={20} className="animate-spin text-acento" />
      </div>
    );
  }

  const e = datos ? etapa(datos) : "normal";

  return (
    <div className="max-w-2xl mx-auto px-4 md:px-6 py-4 md:py-6 space-y-4">
      <div>
        <h2 className="text-base font-semibold flex items-center gap-2 text-texto">
          <Gauge className="text-acento" size={16} /> Tus facturas gratis
        </h2>
        <p className="text-xs text-sutil">
          {empresa?.razon_social} · RUC {empresa?.ruc}
        </p>
      </div>

      {error && (
        <p className="text-xs rounded-lg px-3 py-2 bg-peligro-suave text-peligro">
          {error}
        </p>
      )}

      {datos && datos.plan_pro && (
        <div className="rounded-xl p-5 text-sm" style={{ ...caja, color: "var(--kipu-text)" }}>
          Con tu plan facturas sin límite: el tope del plan gratis no aplica a tu empresa.
        </div>
      )}

      {datos && !datos.plan_pro && (
        <>
          <div className="rounded-xl p-5 space-y-4" style={caja}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-texto">
                {n(datos.limite_mes)} facturas gratis cada mes
              </p>
              <p className="text-xs text-sutil">
                Se renuevan el {datos.reinicia_texto}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-tenue">
                <span>Este mes</span>
                <span className="tabular-nums">{n(datos.usados_mes)} de {n(datos.limite_mes)}</span>
              </div>
              <BarraGratis datos={datos} />
            </div>

            {e === "normal" && (
              <p className="text-xs text-tenue">
                Te {datos.gratis_restantes === 1 ? "queda 1" : `quedan ${n(datos.gratis_restantes)}`} este mes.
              </p>
            )}
            {e === "aviso" && (
              <p className="flex items-start gap-1.5 text-xs rounded-lg px-3 py-2 text-alerta bg-alerta/10">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                Te {datos.gratis_restantes === 1 ? "queda 1" : `quedan ${n(datos.gratis_restantes)}`} de
                tus {n(datos.limite_mes)} facturas gratis de este mes.
              </p>
            )}
            {e === "cortesia" && (
              <p className="flex items-start gap-1.5 text-xs rounded-lg px-3 py-2 text-alerta bg-alerta/10">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                Usaste tus {n(datos.limite_mes)} facturas gratis. Te {datos.restantes_mes === 1 ? "queda 1" : `quedan ${n(datos.restantes_mes)}`} de
                cortesía; después tendrás que esperar al {datos.reinicia_texto}.
              </p>
            )}
            {e === "agotado" && (
              <p className="flex items-start gap-1.5 text-xs rounded-lg px-3 py-2 text-peligro bg-peligro-suave">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                Usaste tus {n(datos.limite_mes)} facturas gratis y las {n(datos.colchon)} de cortesía de este mes.
                Se renuevan el {datos.reinicia_texto}.
              </p>
            )}

            <ul className="text-xs text-sutil space-y-1 list-disc pl-4">
              <li>Cuentan las facturas y notas de débito que emites, desde el panel o desde apps conectadas como Wappti. Las de prueba no cuentan.</li>
              <li>Las notas de crédito no cuentan: puedes emitirlas siempre.</li>
              <li>
                Al llegar a {n(datos.limite_mes)} tienes {n(datos.colchon)} de cortesía, para que no te quedes
                sin facturar de golpe.
              </li>
              <li>Cargar tus compras no tiene límite.</li>
            </ul>
          </div>

          <SoloWeb>
            <div className="rounded-xl p-5 space-y-3 bg-acento/6 border border-acento/20">
              <p className="flex items-start gap-2 text-sm text-texto">
                <Sparkles size={15} className="mt-0.5 shrink-0 text-acento" />
                Con Kipu Pro facturas sin límite desde el panel y por API, tus facturas salen sin la marca
                de Kipu, y tienes el 104 con alertas y el resumen de la renta.
              </p>
              <Link
                href="/planes"
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-90 bg-acento"
              >
                <Sparkles size={13} /> Ver Kipu Pro
              </Link>
            </div>
          </SoloWeb>
        </>
      )}
    </div>
  );
}
