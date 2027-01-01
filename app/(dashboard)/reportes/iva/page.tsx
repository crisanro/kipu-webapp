"use client";
import { useConfirmar } from "@/components/ui/Confirmar";
import { useState, useEffect, useCallback } from "react";
import { notFound, useRouter, useSearchParams } from "next/navigation";
import api from "@/lib/api";
import { ES_APP_NATIVA } from "@/lib/plataforma";
import { rutas } from "@/lib/rutas";
import {
  ArrowLeft, RefreshCw, CheckCircle2, AlertTriangle, Info, Calendar,
} from "lucide-react";

import PreguntasSRI        from "../_components/PreguntasSRI";
import SeccionVentas       from "../_components/SeccionVentas";
import SeccionCompras      from "../_components/SeccionCompras";
import SeccionRetenciones  from "../_components/SeccionRetenciones";
import ResumenImpositivo   from "../_components/ResumenImpositivo";
import DocumentosIncluidos from "../_components/DocumentosIncluidos";
import EstadoBadge, { EstadoReporte } from "../_components/EstadoBadge";
import PantallaDePago      from "../_components/PantallaDePago";
import ElegirPeriodo       from "../_components/ElegirPeriodo";
import Alertas104          from "../_components/Alertas104";
import AyudaAlDia          from "../_components/AyudaAlDia";
import RevisionIa          from "../_components/RevisionIa";
import CeldaCasillero      from "../_components/CeldaCasillero";
import { detalleError } from "@/lib/errores";
import { montoEC } from "@/lib/dinero";
import { ModalConfirmar } from "@/components/DeclaracionWidget";
import { MESES } from "@/lib/fecha";
import { Girando } from "@/components/ui/Esqueleto";

// Desde diciembre de 2026 (o el 2do semestre) el SRI separa en dos declaraciones el IVA y las
// retenciones de IVA (Res. NAC-DGERCGC26-00000049). null = el período va en una sola.
interface DosDeclaraciones {
  iva:         { codigo: string; requiere_informar: boolean; a_pagar: number };
  retenciones: { codigo: string; requiere_informar: boolean; a_pagar: number; casilleros: Record<string, number> };
}

// Mismo texto y orden que el formulario de retenciones de IVA (2042 / 2043) en el portal del SRI
const CASILLEROS_RETENCIONES: [string, string][] = [
  ["721", "Retención del 10%"], ["723", "Retención del 20%"], ["725", "Retención del 30%"],
  ["727", "Retención del 50%"], ["729", "Retención del 70%"], ["731", "Retención del 100%"],
];

// Solo si retuviste: sin retenciones, el SRI no te pide esta declaración
function DeclaracionRetenciones({ datos, cada }: { datos: DosDeclaraciones["retenciones"]; cada: string }) {
  return (
    <section className="overflow-hidden rounded-xl border border-borde bg-superficie">
      <div className="border-b border-borde px-4 py-3">
        <h2 className="text-sm font-semibold text-texto">Declaración {datos.codigo}: Retenciones de IVA {cada}</h2>
        <p className="text-xs text-sutil">El IVA que tú retuviste a tus proveedores</p>
      </div>
      <div className="flex items-start gap-3 border-b border-borde px-4 py-3">
        <p className="flex-1 text-xs font-medium text-texto">¿Requiere informar valores en su declaración de este período?</p>
        <span className="shrink-0 rounded bg-exito/10 px-2 py-0.5 text-xs font-bold text-exito">SÍ</span>
      </div>
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CASILLEROS_RETENCIONES.map(([num, label]) => (
            <CeldaCasillero key={num} tono="alerta" num={num} label={label}
                            value={datos.casilleros[num] ?? 0} warning={(datos.casilleros[num] ?? 0) > 0} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <CeldaCasillero tono="alerta" num="799" label="Total impuesto retenido" value={datos.casilleros["799"] ?? 0} />
          <CeldaCasillero tono="alerta" num="801" label="Total impuesto a pagar por retención" value={datos.a_pagar} highlight />
        </div>
        <p className="text-xs text-sutil">
          Kipu no calcula el 733 (servicios digitales pagados al exterior) ni el 734 (retención de IVA en
          ventas, diferentes porcentajes). Si tienes valores ahí, complétalos en el SRI.
        </p>
      </div>
    </section>
  );
}

/** "2026-10-26" → "26 de octubre de 2026" sin pasar por Date */
function fechaLarga(ymd?: string) {
  if (!ymd) return "";
  const [a, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return a && m && d ? `${d} de ${MESES[m - 1]} de ${a}` : ymd;
}

/** Nombre del periodo según lo que dice el backend (MENSUAL | SEMESTRAL) */
function nombrePeriodo(periodo: string, tipo?: string) {
  const [a, m] = periodo.split("-").map(Number);
  if (!a || !m) return periodo;
  if (tipo === "SEMESTRAL") return m <= 6 ? `1er semestre ${a}` : `2do semestre ${a}`;
  return `${MESES[m - 1]} de ${a}`;
}

// Lo que devuelve /declaraciones/periodo
interface DeclaracionPeriodo {
  declarado:      boolean;
  en_curso:       boolean;
  estado:         EstadoReporte;
  dias_restantes: number;
  vencimiento:    string;
  periodo_fmt:    string;
}

// /reportes/iva?periodo=2026-08 (antes /reportes/iva/[periodo]; ver lib/rutas.ts)
export default function ReporteIVAPage() {
  const periodo = useSearchParams().get("periodo");
  if (!periodo) notFound();
  return <ReporteIVA key={periodo} periodo={periodo} />;
}

// periodo: "2026-08" (o "2026-07" para el 2do semestre)
function ReporteIVA({ periodo }: { periodo: string }) {
  const confirmar = useConfirmar();
  const router  = useRouter();
  const busqueda   = useSearchParams();
  // "Ver un ejemplo del 104 completo" desde Reportes: datos inventados, sin tocar los reales
  const pedirDemo  = busqueda.get("demo") === "1";

  const [data,        setData]        = useState<any>(null);
  const [decl,        setDecl]        = useState<DeclaracionPeriodo | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [regenerando, setRegenerando] = useState(false);
  const [marcando,    setMarcando]    = useState(false);
  const [error,       setError]       = useState("");

  const cargar = useCallback(async (regen = false) => {
    setError("");
    if (regen) setRegenerando(true);
    else setLoading(true);
    try {
      // El backend decide mensual/semestral según la configuración de la empresa
      const url = `/api/v1/app/declaraciones/iva?periodo=${periodo}${regen ? "&regenerar=true" : ""}${pedirDemo ? "&demo=true" : ""}`;
      const res = await api.get(url);
      setData(res.data);
      if (pedirDemo) return;

      // Estado de la declaración (vencimiento, declarado). Si no aplica, no rompe la página.
      try {
        const [a, m] = periodo.split("-");
        const resDecl = await api.get(`/api/v1/app/declaraciones/periodo/${a}/${parseInt(m)}?tipo=104`);
        setDecl(resDecl.data.data ?? null);
      } catch {
        setDecl(null);
      }
    } catch (e: any) {
      setError(detalleError(e, "Error al cargar el reporte."));
    } finally {
      setLoading(false);
      setRegenerando(false);
    }
  }, [periodo, pedirDemo]);

  useEffect(() => { cargar(); }, [cargar]);

  const guardarCamposManuales = async (valores: Record<string, number | null>) => {
    await api.patch(
      `/api/v1/app/declaraciones/iva/campos-manuales?periodo=${periodo}`,
      valores
    );
    await cargar();   // los saldos 605/606 cambian el cálculo: se recalcula en el backend
  };

  const [confirmando, setConfirmando] = useState(false);
  const marcarDeclarado = async () => {
    setMarcando(true);
    setError("");
    try {
      // Siempre con el periodo que se está viendo (antes marcaba "el que toca ahora")
      await api.post("/api/v1/app/declaraciones/declarar", null, { params: { tipo: "104", periodo } });
      setDecl(d => d ? { ...d, declarado: true, estado: "DECLARADO" } : d);
      setConfirmando(false);
    } catch (e: any) {
      setError(detalleError(e, "Error al marcar como declarado."));
      setConfirmando(false);
    } finally {
      setMarcando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-3">
          <Girando tamano="w-7 h-7" color="var(--kipu-accent)" className="mx-auto" />
          <p className="text-sm text-sutil">Calculando casilleros...</p>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div
          className="flex items-start gap-3 rounded-xl px-4 py-3 bg-peligro-suave border border-peligro/20"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-peligro" />
          <p className="text-sm text-peligro">{error}</p>
        </div>
      </div>
    );
  }

  // Pro mensual sin este periodo habilitado: elegir el periodo del ciclo. Como el
  // plan gratis, ve solo el total y cuántas alertas hay; el 104 completo, al confirmar
  // (se abre el de ese periodo; si es este mismo, se recarga).
  if (data?.bloqueado && data?.elegir) {
    return (
      <ElegirPeriodo
        periodoVisto={periodo}
        periodoVistoFmt={nombrePeriodo(periodo, data?.data?.periodo?.tipo)}
        totalVisto={data.total ?? null}
        alertasVisto={data.alertas_cantidad ?? 0}
        avisoVisto={data.aviso ?? null}
        onElegido={(p) => (p === periodo ? cargar() : router.push(rutas.reporteIva(p)))}
        onVolver={() => router.push("/reportes")}
      />
    );
  }

  // Plan gratis sin el periodo habilitado: el total ya calculado y cómo tener el 104
  if (data?.bloqueado) {
    return (
      <PantallaDePago
        periodoFmt={nombrePeriodo(periodo, data?.data?.periodo?.tipo)}
        enCurso={data.en_curso ?? false}
        total={data.total}
        alertasCantidad={data.alertas_cantidad ?? 0}
        aviso={data.aviso ?? null}
        onVolver={() => router.push("/reportes")}
      />
    );
  }

  const reporte       = data?.data;
  const esDemo        = data?.demo ?? false;
  const cached        = data?.cached ?? false;
  const enCurso       = decl?.en_curso ?? data?.en_curso ?? false;
  const declarado     = decl?.declarado ?? false;
  const totalEmit     = data?.total_doc_emitidos  ?? 0;
  const totalRecib    = data?.total_doc_recibidos ?? 0;
  const generadoAt    = data?.generado_at;
  const regeneradoAt  = data?.regenerado_at;
  const periodoFmt    = nombrePeriodo(periodo, reporte?.periodo?.tipo);

  const casVentas  = reporte?.ventas?.casilleros  ?? {};
  const casCompras = reporte?.compras?.casilleros ?? {};
  const casResumen = reporte?.resumen?.casilleros ?? {};

  const dos: DosDeclaraciones | null = reporte?.dos_declaraciones ?? null;
  const semestral = reporte?.periodo?.tipo === "SEMESTRAL";
  const cada      = semestral ? "semestral" : "mensual";
  // Sin retenciones, el SRI solo pide la del IVA (así sale en "próximas obligaciones")
  const conRetenciones = !!dos?.retenciones.requiere_informar;

  // 859 = total consolidado (IVA en ventas + retenciones que efectuaste): con dos
  // declaraciones, lo que se paga entre las dos
  const ivaAPagar  = casResumen["859"] ?? 0;
  const saldoFavor = (casResumen["615"] ?? 0) + (casResumen["617"] ?? 0);   // pasa al próximo periodo

  // Estado real (antes: siempre "Pendiente" si no estaba declarado)
  const estadoBadge: EstadoReporte = declarado ? "DECLARADO"
                                   : enCurso   ? "EN_CURSO"
                                   : decl?.estado ?? "PENDIENTE";

  return (
    <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-5">

      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => router.push("/reportes")}
            aria-label="Volver a reportes"
            className="hidden p-2 rounded-lg transition-colors mt-0.5 lg:inline-flex"
            style={{
              border: "1px solid var(--kipu-border)",
              color: "var(--kipu-subtle)",
              background: "transparent",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.color = "var(--kipu-text)";
              e.currentTarget.style.background = "color-mix(in srgb, var(--kipu-text) 5%, transparent)";
            }}
            onMouseLeave={e => {
              e.currentTarget.style.color = "var(--kipu-subtle)";
              e.currentTarget.style.background = "transparent";
            }}
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span
                className="text-xs font-bold px-2 py-0.5 rounded-full bg-acento/20 text-acento border border-acento/20"
              >
                IVA 104
              </span>
              <h1 className="text-xl font-bold capitalize text-texto">{periodoFmt}</h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {!esDemo && (
                <EstadoBadge
                  estado={estadoBadge}
                  diasRestantes={declarado || enCurso ? null : decl?.dias_restantes}
                  size="sm"
                />
              )}
              {cached && (
                <span className="text-[10px]" style={{ color: "var(--kipu-subtle)" }}>
                  · Reporte guardado
                </span>
              )}
              {enCurso && (
                <span className="text-[10px]" style={{ color: "var(--kipu-warning)" }}>
                  · Periodo en curso — valores preliminares
                </span>
              )}
              {decl?.vencimiento && !declarado && !esDemo && (
                <span className="flex items-center gap-1 text-[10px]" style={{ color: "var(--kipu-subtle)" }}>
                  <Calendar size={10} /> Vence el {fechaLarga(decl.vencimiento)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Regenerar */}
        {!esDemo && (
          <button
            type="button"
            onClick={async () => {
              if (declarado && !(await confirmar({
                titulo: "¿Regenerar un período ya declarado?",
                mensaje: "Reemplaza los valores guardados y puede cambiar el saldo a favor de los meses " +
                         "siguientes. Hazlo solo si vas a presentar una declaración sustitutiva.",
                textoConfirmar: "Regenerar", peligro: true,
              }))) return;
              cargar(true);
            }}
            disabled={regenerando}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs transition-colors disabled:opacity-40 shrink-0 font-medium"
            style={{
              border: "1px solid var(--kipu-border)",
              color: "var(--kipu-muted)",
              background: "transparent",
            }}
            onMouseEnter={e => {
              if (!regenerando) e.currentTarget.style.color = "var(--kipu-text)";
            }}
            onMouseLeave={e => {
              if (!regenerando) e.currentTarget.style.color = "var(--kipu-muted)";
            }}
          >
            {regenerando ? (
              <Girando tamano="w-3.5 h-3.5" />
            ) : (
              <RefreshCw size={13} />
            )}
            {regenerando ? "Calculando..." : "Regenerar"}
          </button>
        )}
      </div>

      {/* Datos de ejemplo */}
      {esDemo && (
        <div
          className="flex items-start gap-3 rounded-xl px-4 py-3 bg-acento/10 border border-acento/20"
        >
          <Info size={15} className="shrink-0 mt-0.5 text-acento" />
          <p className="text-xs text-tenue">
            <span className="font-semibold text-texto">Estos son datos de ejemplo: </span>
            así se ve el formulario 104 completo. El de tus meses se calcula con tus comprobantes
            reales{ES_APP_NATIVA ? "." : " y se desbloquea con Kipu Pro."}
          </p>
        </div>
      )}

      {/* Alerta error */}
      {error && (
        <div
          className="flex items-start gap-2 rounded-lg px-3 py-2.5 bg-peligro-suave border border-peligro/20"
        >
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-peligro" />
          <p className="text-sm text-peligro">{error}</p>
        </div>
      )}

      {/* Alertas de errores (con el periodo habilitado) */}
      {!esDemo && <Alertas104 alertas={data?.alertas ?? []} />}

      {/* Se está enredando (vencida sin declarar o varias alertas importantes): Kipu Al Día */}
      {!esDemo && !declarado && (
        decl?.estado === "VENCIDO"
        || (data?.alertas ?? []).filter((a: { nivel: string }) => a.nivel === "importante").length >= 2
      ) && <AyudaAlDia vencida={decl?.estado === "VENCIDO"} />}

      {/* Resumen rápido top */}
      <div className="grid grid-cols-3 gap-3">
        <div
          className="rounded-xl p-3 text-center bg-superficie border border-borde"
        >
          <p className="text-xs mb-1 text-sutil">Ventas netas</p>
          <p className="text-base font-bold text-texto">${montoEC(casVentas["419"] ?? 0)}</p>
        </div>
        <div
          className="rounded-xl p-3 text-center bg-superficie border border-borde"
        >
          <p className="text-xs mb-1 text-sutil">Compras netas</p>
          <p className="text-base font-bold text-texto">${montoEC(casCompras["519"] ?? 0)}</p>
        </div>
        <div
          className="rounded-xl p-3 text-center"
          style={{
            background: ivaAPagar > 0
              ? "color-mix(in srgb, var(--kipu-danger) 10%, transparent)"
              : saldoFavor > 0
                ? "color-mix(in srgb, var(--kipu-success) 10%, transparent)"
                : "var(--kipu-surface)",
            border: ivaAPagar > 0
              ? "1px solid color-mix(in srgb, var(--kipu-danger) 20%, transparent)"
              : saldoFavor > 0
                ? "1px solid color-mix(in srgb, var(--kipu-success) 20%, transparent)"
                : "1px solid var(--kipu-border)",
          }}
        >
          <p className="text-xs mb-1 text-sutil">
            {ivaAPagar > 0 ? "A pagar" : saldoFavor > 0 ? "Saldo a favor" : "IVA neto"}
          </p>
          <p
            className="text-base font-bold"
            style={{
              color: ivaAPagar > 0
                ? "var(--kipu-danger)"
                : saldoFavor > 0
                  ? "var(--kipu-success)"
                  : "var(--kipu-text)",
            }}
          >
            ${montoEC(ivaAPagar > 0 ? ivaAPagar : saldoFavor > 0 ? saldoFavor : 0)}
          </p>
        </div>
      </div>

      {/* Qué declaraciones pide el SRI y cuánto se paga en cada una */}
      {dos && (
        <div className="rounded-xl border border-acento/20 bg-acento/10 px-4 py-3">
          <p className="text-sm font-semibold text-texto">
            {semestral ? "Este semestre" : "Este mes"} {conRetenciones ? "te tocan dos declaraciones" : `te toca la declaración ${dos.iva.codigo}`} en el SRI
          </p>
          <p className="mt-0.5 text-xs text-tenue">
            {conRetenciones ? "Preséntalas y págalas juntas" : "Preséntala y págala"}
            {decl?.vencimiento ? `, hasta el ${fechaLarga(decl.vencimiento)}` : conRetenciones ? ", con el mismo vencimiento" : ""}.
          </p>
          <dl className="mt-2 space-y-1 text-xs text-texto">
            <div className="flex justify-between gap-3">
              <dt>{dos.iva.codigo} · IVA {cada}</dt>
              <dd className="font-semibold tabular-nums">${montoEC(dos.iva.a_pagar)}</dd>
            </div>
            {conRetenciones && (
              <div className="flex justify-between gap-3">
                <dt>{dos.retenciones.codigo} · Retenciones de IVA {cada}</dt>
                <dd className="font-semibold tabular-nums">${montoEC(dos.retenciones.a_pagar)}</dd>
              </div>
            )}
          </dl>
          {!conRetenciones && (
            <p className="mt-2 text-xs text-tenue">
              No emitiste retenciones de IVA en Kipu. Si retuviste con otro sistema, o la {dos.retenciones.codigo} sale
              en tus obligaciones del SRI, preséntala también.
            </p>
          )}
        </div>
      )}

      {/* Revisión con IA: Kipu calcula, la IA solo explica y señala (a pedido) */}
      {!esDemo && <RevisionIa tipo="IVA" periodo={periodo} />}

      {/* Preguntas SRI */}
      {reporte?.preguntas && (
        <PreguntasSRI
          tipo="IVA"
          // Con dos declaraciones, las retenciones que hiciste no cuentan en la del IVA. La 2021
          // no pregunta por exportaciones ni financiamiento; la 2011 de un mes sin tarifa de
          // turismo (diciembre de 2026) no la pregunta: en el mensual solo sale si hubo.
          preguntas={dos
            ? { ...reporte.preguntas, requiere_informar: dos.iva.requiere_informar, ha_realizado_retenciones: undefined,
                ...(semestral
                  ? { exportaciones: undefined, financiamiento_directo: undefined }
                  : { tarifa_turismo: reporte.preguntas.tarifa_turismo || undefined }) }
            : reporte.preguntas}
        />
      )}

      {/* Ventas */}
      {reporte?.ventas && (
        <SeccionVentas
          desglose={reporte.ventas.desglose ?? []}
          casilleros={reporte.ventas.casilleros ?? {}}
        />
      )}

      {/* Compras */}
      {reporte?.compras && (
        <SeccionCompras
          desglose={reporte.compras.desglose ?? []}
          casilleros={reporte.compras.casilleros ?? {}}
        />
      )}

      {/* Retenciones. Con dos declaraciones, las que tú hiciste van en la suya, más abajo */}
      {(!dos || (reporte?.retenciones_recibidas?.casilleros?.["609"] ?? 0) > 0) && (
        <SeccionRetenciones
          modo="IVA"
          retEmitidas={dos ? undefined : {
            desglose:   reporte?.retenciones_emitidas?.desglose   ?? [],
            casilleros: reporte?.retenciones_emitidas?.casilleros ?? {},
          }}
          retRecibidas={{
            casilleros: reporte?.retenciones_recibidas?.casilleros ?? {},
          }}
        />
      )}

      {/* Resumen impositivo */}
      {reporte?.resumen && (
        <ResumenImpositivo
          tipo="IVA"
          formulario={dos ? `Declaración ${dos.iva.codigo}` : undefined}
          casilleros={dos ? { ...casResumen, "801": 0, "859": dos.iva.a_pagar } : casResumen}
          camposManuales={reporte.resumen.campos_manuales ?? []}
          valoresGuardados={data?.campos_manuales_valores ?? reporte?.campos_manuales_valores ?? {}}
          onGuardar={esDemo ? undefined : guardarCamposManuales}
          saldos={reporte.resumen.saldos}
        />
      )}

      {dos && conRetenciones && <DeclaracionRetenciones datos={dos.retenciones} cada={cada} />}

      {/* Documentos incluidos */}
      {!esDemo && (
        <DocumentosIncluidos
          totalEmitidos={totalEmit}
          totalRecibidos={totalRecib}
          periodo={periodo}
          tipo="IVA"
          generadoAt={generadoAt}
          regeneradoAt={regeneradoAt}
        />
      )}

      {/* Notas */}
      {reporte?.notas?.length > 0 && (
        <div
          className="rounded-xl p-4 space-y-1.5 bg-superficie border border-borde"
        >
          <p className="text-xs font-semibold uppercase tracking-wider mb-2 text-sutil">
            Notas
          </p>
          {reporte.notas.map((nota: string, i: number) => (
            <p key={i} className="text-xs text-sutil">· {nota}</p>
          ))}
        </div>
      )}

      {/* Botón marcar declarado */}
      {!esDemo && decl && !declarado && !enCurso && (
        <div
          className="rounded-xl p-4 bg-superficie border border-borde"
        >
          <p className="text-sm font-medium mb-1 text-texto">¿Ya declaraste en el SRI?</p>
          <p className="text-xs mb-3 text-sutil">
            {dos && conRetenciones ? `Cuando hayas presentado las dos (${dos.iva.codigo} y ${dos.retenciones.codigo}), marca` : "Marca"} {periodoFmt} como
            declarado para mantener tu historial al día.
            Esto no declara por ti: solo registra que ya lo hiciste en el portal del SRI.
          </p>
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            disabled={marcando}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-medium transition-colors disabled:opacity-50 bg-exito"
          >
            {marcando ? (
              <>
                <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
                Marcando...
              </>
            ) : (
              <>
                <CheckCircle2 size={14} /> Marcar {periodoFmt} como declarado
              </>
            )}
          </button>
        </div>
      )}

      {/* Mismo aviso que el dashboard y "Declarar el mes anterior" */}
      {confirmando && (
        <ModalConfirmar onConfirm={marcarDeclarado} onCancel={() => setConfirmando(false)} loading={marcando} />
      )}

      {/* Ya declarado */}
      {declarado && (
        <div
          className="flex items-center gap-3 rounded-xl px-4 py-3 bg-exito/10 border border-exito/20"
        >
          <CheckCircle2 size={16} className="shrink-0 text-exito" />
          <p className="text-sm font-medium text-exito">
            IVA de {periodoFmt} declarado ante el SRI ✓
          </p>
        </div>
      )}

    </div>
  );
}
