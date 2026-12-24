"use client";
import dynamic from "next/dynamic";
import useSWR from "swr";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { useSandboxStore } from "@/store/sandbox.store";
import { Loader2, AlertTriangle, Sparkles } from "lucide-react";
import Link from "next/link";
import Checklist, { HealthData } from "@/components/Checklist";
import DeclaracionWidget from "@/components/DeclaracionWidget";
import StatsGrid from "./components/StatsGrid";
import UltimosDocumentos from "./components/UltimosDocumentos";
import DocumentosRecibidos from "./components/DocumentosRecibidos";
import AccesosRapidos from "./components/AccesosRapidos";
import OfertaRenta from "@/components/renta/OfertaRenta";
import ContadorGratis from "@/components/uso-justo/ContadorGratis";
import { TarjetaVersion } from "@/components/shell/AvisoVersion";
import { ES_APP_NATIVA, rutaFueraDelPlan } from "@/lib/plataforma";
import { alDiaNoAplica } from "@/lib/planes";
import { usePermiso } from "@/hooks/usePermiso";
import { hoyEC, inicioMesEC } from "@/lib/fecha";

// El gráfico usa recharts (~370 KB): se baja aparte, después de pintar el panel.
// Mientras tanto, un esqueleto del mismo tamaño para que la pantalla no salte.
const GraficoFacturacion = dynamic(() => import("./components/GraficoFacturacion"), {
  ssr: false,
  loading: () => (
    <div
      className="rounded-xl p-5 h-full bg-superficie border border-borde"
      aria-busy="true"
      aria-label="Cargando gráfico"
    >
      <div className="mb-4 space-y-2">
        <div className="h-4 w-40 rounded animate-pulse bg-borde" />
        <div className="h-3 w-28 rounded animate-pulse bg-borde" />
      </div>
      <div className="h-[200px] rounded-lg animate-pulse bg-borde/50" />
    </div>
  ),
});

interface DashboardData {
  health?: HealthData;
  resumen?: any;
  documentos?: any[];
  recibidos_recientes?: any[];
  declaracion?: any;
  periodo?: { desde: string; hasta: string };
}

const fetcher = ([url]: [string, number]) => api.get(url).then((r) => r.data.data ?? r.data);

export default function DashboardPage() {
  const empresa = useAuthStore((s) => s.empresa);
  const { activo: sandbox } = useSandboxStore();

  const hoyStr    = hoyEC();
  const primerDia = inicioMesEC();

  // La clave incluye la empresa: nunca se muestran cifras de otra empresa
  const { data, isLoading, error, mutate } = useSWR<DashboardData>(
    empresa?.id
      ? [`/api/v1/app/dashboard?fecha_inicio=${primerDia}&fecha_fin=${hoyStr}&sandbox=${sandbox}`, empresa.id]
      : null,
    fetcher,
    {
      revalidateOnFocus:     true,
      revalidateOnReconnect: true,
      revalidateOnMount:     true,
      dedupingInterval:      5000,
      errorRetryCount:       2,
      errorRetryInterval:    3000,
      onErrorRetry: (err, _key, _cfg, revalidate, { retryCount }) => {
        if (retryCount >= 2) return;
        setTimeout(() => revalidate({ retryCount }), 3000);
      },
    }
  );
  // sandbox va en la clave: al cambiarlo SWR recarga solo (un mutate() aquí
  // duplicaba la petición al abrir el dashboard)

  // Lo mismo que entrega la API (dashboard.py): cada parte, con el permiso de su pantalla
  const verDocumentos = usePermiso("descargar");
  const verRecibidos  = usePermiso("documentos_recibidos") && !rutaFueraDelPlan("/documentos/recibidos", empresa);

  const nombre      = empresa?.nombre_comercial || empresa?.razon_social || "tu empresa";
  const esProduccion = empresa?.ambiente === 2;
  const declaracion  = data?.declaracion;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-6xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-texto">
            Hola 👋
          </h1>
          <p className="text-sm mt-0.5 truncate max-w-xs text-tenue">
            {nombre} ·{" "}
            <span style={{
              color: sandbox
                ? "var(--kipu-sandbox)"
                : esProduccion
                  ? "var(--kipu-success)"
                  : "var(--kipu-warning)"
            }}>
              {sandbox ? "🧪 Sandbox" : esProduccion ? "🟢 Producción" : "🟡 Pruebas"}
            </span>
          </p>
        </div>
        <Link
          href="/documentos/emitir/fac"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold transition-colors bg-acento hover:bg-acento-hover"
        >
          <span className="text-base">+</span>
          <span className="hidden sm:inline">Nueva Factura</span>
        </Link>
      </div>

      {/* App de las tiendas: hay una versión nueva (solo en la app) */}
      <TarjetaVersion />

      {/* Checklist onboarding (incluye paso 6: activar producción) */}
      {data?.health && !data.health.en_produccion && (
        <Checklist health={data.health} compact onUpdate={() => mutate()} />
      )}

      {/* Widget declaraciones */}
      {declaracion && (
        <DeclaracionWidget data={declaracion} onDeclarado={() => mutate()} />
      )}

      {/* Temporada de renta (enero a inicios de marzo): Kipu Renta */}
      <OfertaRenta variante="dashboard" />

      {/* Plan gratis: no necesita un plan para facturar (ofrece planes: solo web) */}
      {!ES_APP_NATIVA && empresa && !empresa.suscripcion_activa && empresa.emision_gratis && (
        <div
          className="flex items-start gap-3 rounded-xl px-4 py-3 bg-acento/8 border border-acento/25"
        >
          <Sparkles size={16} className="shrink-0 mt-0.5 text-acento" />
          <div>
            <p className="text-sm font-semibold text-texto">
              Estás en el plan gratis: 25 facturas cada mes sin pagar
            </p>
            <p className="text-xs mt-0.5 text-sutil">
              Emites tus facturas desde el panel sin costo y cargas tus compras. Cuando quieras más:
              con <b>Kipu Pro</b> emites sin límite, ves el formulario 104 completo con alertas y sumas usuarios
              {alDiaNoAplica(empresa)
                ? "."   // Kipu Al Día es solo para personas naturales no obligadas
                : <>; con <b>Kipu Al Día</b>, el equipo de Kipu presenta tus declaraciones.</>}{" "}
              <Link href="/planes" className="underline font-medium text-acento">
                Ver planes
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* Plan gratis: cuántas facturas le quedan del mes (web y app) */}
      <ContadorGratis variante="inicio" />

      {/* Alerta suscripción inactiva (sin el plan gratis) */}
      {empresa && !empresa.suscripcion_activa && !empresa.emision_gratis && (
        <div
          className="flex items-start gap-3 rounded-xl px-4 py-3 bg-peligro-suave border border-peligro/20"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-peligro" />
          <div>
            <p className="text-sm font-semibold text-peligro">
              {ES_APP_NATIVA ? "Sin comprobantes disponibles" : "Suscripción inactiva"}
            </p>
            <p className="text-xs mt-0.5 text-peligro/70">
              {ES_APP_NATIVA ? (
                "Tu plan actual no tiene comprobantes disponibles para emitir."
              ) : (
                <>
                  Activa tu plan para emitir comprobantes.{" "}
                  <Link
                    href="/planes"
                    className="underline text-peligro"
                  >
                    Ver planes
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Contenido */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={28} className="animate-spin text-acento" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <AlertTriangle className="text-peligro" size={28} />
          <p className="text-sm text-tenue">
            Error al cargar el dashboard.
          </p>
          <button
            onClick={() => mutate()}
            className="text-xs underline text-acento"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <StatsGrid resumen={data?.resumen} empresa={empresa} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {verDocumentos && (
              <div className="lg:col-span-2">
                <GraficoFacturacion documentos={data?.documentos ?? []} />
              </div>
            )}
            <AccesosRapidos />
          </div>
          {/* App de las tiendas: Recibidos solo si el plan lo incluye (lib/plataforma.ts) */}
          {verDocumentos && verRecibidos ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <UltimosDocumentos documentos={data?.documentos ?? []} />
              <DocumentosRecibidos docs={data?.recibidos_recientes ?? []} />
            </div>
          ) : verDocumentos ? (
            <UltimosDocumentos documentos={data?.documentos ?? []} />
          ) : verRecibidos ? (
            <DocumentosRecibidos docs={data?.recibidos_recientes ?? []} />
          ) : null}
        </div>
      )}

    </div>
  );
}