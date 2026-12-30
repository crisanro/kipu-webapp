"use client";
import { useConfirmar } from "@/components/ui/Confirmar";
import { useAvisos } from "@/components/ui/Avisos";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { detalleError } from "@/lib/errores";
import SelectorPeriodo, {
  AvisoFundador, NOMBRE_PERIODO, PrecioAntes, ahorroAnual, conFundador, equivaleAlMes, periodoDisponible,
  type OfertaFundador, type Periodo, type PreciosPlan,
} from "@/components/SelectorPeriodo";
import {
  CreditCard, Zap, RefreshCw,
  CheckCircle2, AlertTriangle, TrendingDown, Star, ArrowRight, Info, CalendarCheck, MessageCircle, MinusCircle, ShieldCheck
} from "lucide-react";
import { dosDecimales } from "@/lib/dinero";
import { URL_TERMINOS } from "@/lib/config";
import { enlaceWhatsAppSemestral } from "@/lib/soporte";
import { INCLUYE_PRO, INCLUYE_AL_DIA, incluyeAlDiaSemestral, SISTEMA_AL_DIA, GRATIS_INCLUYE, GRATIS_NO_INCLUYE, alDiaNoAplica } from "@/lib/planes";
import { Girando } from "@/components/ui/Esqueleto";

interface EstadoSub {
  plan:                 string;
  periodo:              string;
  estado:               string;
  activa:               boolean;
  period_end:           string | null;
  cancel_at_period_end: boolean;
  dias_restantes:       number | null;
}
interface PlanCredito {
  id:                 number;
  nombre:             string;
  descripcion:        string;
  cantidad:           number;
  precio:             number;
  precio_por_credito: number;
}
interface Transaccion {
  id:           string;
  tipo:         string;
  cantidad:     number;
  precio_total: number;
  metodo_pago:  string;
  notas:        string;
  created_at:   string;
}

// Los precios salen de Stripe vía backend (GET /suscripcion/precios): para
// cambiarlos basta con cambiar los STRIPE_PRICE_* en el .env del backend.
interface Precios {
  PRO:    PreciosPlan;
  AL_DIA: PreciosPlan;
}

interface EstadoAlDia {
  disponible:         boolean;
  motivo_no_elegible: string | null;
  semestral_en_preparacion?: boolean;   // declara cada semestre: aún no puede contratar
  semestral?: boolean;                  // su plan semestral está a la venta: `precios` son los suyos
  precios?:   PreciosPlan;
}

// GET /suscripcion/garantia: si puede pedir la devolución del 100% (primera compra en Kipu)
interface Garantia {
  puede:          boolean;
  motivo_no:      string | null;
  nombre_plan?:   string;
  dias_restantes?: number | null;   // Pro: días que le quedan; Al Día: null (va por el resumen)
  monto?:         number | null;
  metodo?:        "TARJETA" | "TRANSFERENCIA";
}

const ESTADO_COLOR: Record<string, { color: string; bg: string; border: string }> = {
  ACTIVO:    { color: "var(--kipu-success)", bg: "color-mix(in srgb, var(--kipu-success) 10%, transparent)", border: "color-mix(in srgb, var(--kipu-success) 20%, transparent)" },
  TRIAL:     { color: "var(--kipu-info)",            bg: "color-mix(in srgb, var(--kipu-info) 10%, transparent)",            border: "color-mix(in srgb, var(--kipu-info) 20%, transparent)" },
  CANCELADO: { color: "var(--kipu-warning)", bg: "color-mix(in srgb, var(--kipu-warning) 10%, transparent)", border: "color-mix(in srgb, var(--kipu-warning) 20%, transparent)" },
  VENCIDO:   { color: "var(--kipu-danger)",  bg: "color-mix(in srgb, var(--kipu-danger) 10%, transparent)",  border: "color-mix(in srgb, var(--kipu-danger) 20%, transparent)" },
};

export default function PlanesPage() {
  const confirmar = useConfirmar();
  const avisos    = useAvisos();
  const empresa = useAuthStore((s) => s.empresa);

  const [sub,        setSub]        = useState<EstadoSub | null>(null);
  const [balance,    setBalance]    = useState(0);
  const [planes,     setPlanes]     = useState<PlanCredito[]>([]);
  const [historial,  setHistorial]  = useState<Transaccion[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [pagando,    setPagando]    = useState<string | null>(null);
  const [abriendo,   setAbriendo]   = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [tab,        setTab]        = useState<"suscripcion" | "creditos">("suscripcion");

  const cargar = useCallback(() =>
    Promise.all([
      api.get("/api/v1/app/suscripcion/estado"),
      api.get("/api/v1/app/creditos/balance"),
      api.get("/api/v1/app/creditos/planes"),
      api.get("/api/v1/app/creditos/historial?limit=10"),
    ])
      .then(([resSub, resBal, resPlanes, resHist]) => {
        setSub(resSub.data.data ?? null);
        setBalance(resBal.data.balance ?? 0);
        setPlanes(resPlanes.data.data ?? []);
        setHistorial(resHist.data.data ?? []);
      })
      .catch((e) => console.error(e))
      .finally(() => setLoading(false)),
  []);

  const recargar = () => { setLoading(true); cargar(); };

  useEffect(() => {
    // Las notificaciones de créditos llegan con ?tab=creditos
    cargar().then(() => {
      if (new URLSearchParams(window.location.search).get("tab") === "creditos") setTab("creditos");
    });
  }, [cargar]);

  // Aparte del resto: si Stripe no responde, la página sigue funcionando
  const [precios, setPrecios] = useState<Precios | null>(null);
  const [fundador, setFundador] = useState<OfertaFundador | null>(null);   // Al Día, mientras queden cupos
  const [precioFallo, setPrecioFallo] = useState(false);
  useEffect(() => {
    api.get("/api/v1/app/suscripcion/precios")
      .then((r) => { setPrecios(r.data.data ?? null); setFundador(r.data.fundador ?? null); })
      .catch(() => setPrecioFallo(true));
  }, []);

  // Un solo Mensual / Anual para las dos tarjetas (el periodo efectivo se calcula abajo)
  const [periodoElegido, setPeriodo] = useState<Periodo>("ANUAL");

  // "desde $10,99 al mes" en los avisos (el mensual si existe; si no, el anual)
  const proMes  = precios?.PRO?.MENSUAL;
  const proAnio = precios?.PRO?.ANUAL;
  const textoPrecio = proMes ? `$${proMes.total.toFixed(2)} al mes`
                    : proAnio ? `$${proAnio.total.toFixed(2)} al año`
                    : "un pago mensual o anual";

  // Kipu Al Día: precio y si esta empresa puede contratarlo (mismo criterio que /al-dia)
  const [alDia, setAlDia] = useState<EstadoAlDia | null>(null);
  useEffect(() => {
    api.get("/api/v1/app/al-dia/estado")
      .then((r) => setAlDia(r.data.data ?? null))
      .catch(() => setAlDia(null));
  }, []);

  const iniciarCheckout = async () => {
    setPagando("pro");
    try {
      // Siempre con el periodo explícito (sin cuerpo el backend asume anual)
      const res = await api.post("/api/v1/app/suscripcion/checkout", { periodo });
      window.location.assign(res.data.checkout_url);
    } catch (err) {
      avisos.error(detalleError(err, "No se pudo iniciar el pago."));
      setPagando(null);
    }
  };

  const iniciarCheckoutCreditos = async (plan_id: number) => {
    setPagando(`cred_${plan_id}`);
    try {
      const res = await api.post("/api/v1/app/creditos/checkout", { plan_id });
      window.location.assign(res.data.checkout_url);
    } catch (err) {
      avisos.error(detalleError(err, "No se pudo iniciar el pago."));
      setPagando(null);
    }
  };

  const abrirPortal = async () => {
    setAbriendo(true);
    try {
      const res = await api.post("/api/v1/app/suscripcion/portal");
      window.location.assign(res.data.portal_url);
    } catch (err) {
      avisos.error(detalleError(err, "Error al abrir el portal."));
    } finally { setAbriendo(false); }
  };

  const cancelar = async () => {
    if (!(await confirmar({
      titulo: "¿Cancelar tu suscripción?",
      mensaje: "Sigues con tu plan hasta el final del período actual.",
      textoConfirmar: "Cancelar suscripción", textoCancelar: "Mantener", peligro: true,
    }))) return;
    setCancelando(true);
    try {
      await api.post("/api/v1/app/suscripcion/cancelar");
      recargar();
    } catch (err) {
      avisos.error(detalleError(err, "No se pudo cancelar la suscripción."));
    } finally { setCancelando(false); }
  };

  // Garantía: solo el administrador, con un plan activo (el backend decide si aplica)
  const [garantia,    setGarantia]    = useState<Garantia | null>(null);
  const [devolviendo, setDevolviendo] = useState(false);
  const planActivo = sub?.activa ? sub.plan : null;
  const adminEmpresa = empresa?.rol === "admin";
  useEffect(() => {
    if (!planActivo || !adminEmpresa) return;   // el recuadro solo se ve con un plan activo
    api.get("/api/v1/app/suscripcion/garantia")
      .then((r) => setGarantia(r.data.data ?? null))
      .catch(() => setGarantia(null));
  }, [planActivo, adminEmpresa]);

  const pedirDevolucion = async () => {
    if (!garantia?.puede) return;
    const monto = garantia.monto != null ? `$${dosDecimales(garantia.monto)}` : "todo lo que pagaste";
    const adonde = garantia.metodo === "TARJETA" ? "a tu tarjeta" : "por transferencia";
    if (!(await confirmar({
      titulo: `¿Pedir la devolución de ${garantia.nombre_plan}?`,
      mensaje: `Tu plan termina hoy y te devolvemos ${monto} ${adonde}. Tu empresa vuelve al plan gratis `
             + "con todos sus comprobantes. La garantía se usa una sola vez.",
      textoConfirmar: "Sí, devolver mi dinero", textoCancelar: "Mantener mi plan", peligro: true,
    }))) return;
    setDevolviendo(true);
    try {
      const r = await api.post("/api/v1/app/suscripcion/garantia");
      avisos.exito(r.data.mensaje ?? "Listo: pediste tu devolución.", { duracion: 0 });
      setGarantia(null);
      recargar();
    } catch (err) {
      avisos.error(detalleError(err, "No se pudo pedir la devolución."));
    } finally { setDevolviendo(false); }
  };

  const reactivar = async () => {
    try {
      await api.post("/api/v1/app/suscripcion/reactivar");
      recargar();
    } catch (err) {
      avisos.error(detalleError(err, "No se pudo reactivar la suscripción."));
    }
  };

  const enProduccion  = empresa?.ambiente === 2;
  const esAdmin       = empresa?.rol === "admin";      // contratar y cambiar el plan es solo del administrador
  const esFree       = !sub?.activa;
  const planGratis    = !!empresa?.emision_gratis;   // interruptor del plan gratis en el backend
  const esAlDia       = !!sub?.activa && sub.plan === "AL_DIA";
  const verPro        = !sub?.activa || sub.cancel_at_period_end;
  const verAlDia      = !esAlDia;
  // Sociedad u obligado a llevar contabilidad: Al Día se ve, pero como no disponible y después de Pro
  const alDiaNoVa     = !esAlDia && alDiaNoAplica(empresa);

  // Mensual / Anual: el selector apaga una opción solo si ninguna tarjeta visible la
  // ofrece; cada tarjeta usa su propio periodo (si el Pro no tiene mensual, la suya
  // queda en anual con "Solo anual por ahora" y Al Día sigue en mensual).
  // Quien declara el IVA cada semestre tiene otro Al Día, cada 6 meses o anual. Mientras
  // /al-dia/estado no responde no se muestra un monto: los de /suscripcion/precios no son los suyos.
  const alDiaSemestral = alDia ? !!alDia.semestral : empresa?.periodo_iva === "SEMESTRAL";
  const preciosAlDia: PreciosPlan | null = (alDiaSemestral ? alDia?.precios : precios?.AL_DIA) ?? null;
  const corto: "MENSUAL" | "SEMESTRAL" = alDiaSemestral && verAlDia && !verPro ? "SEMESTRAL" : "MENSUAL";
  const visibles: PreciosPlan[] = [verPro ? precios?.PRO : null, verAlDia ? preciosAlDia : null]
    .filter((p): p is PreciosPlan => !!p);
  const conocidos   = visibles.some((p) => p.MENSUAL || p.SEMESTRAL || p.ANUAL);   // Stripe caído: las dos opciones
  const hayCorto    = !conocidos || visibles.some((p) => !!(p.MENSUAL || p.SEMESTRAL));
  const hayAnual    = !conocidos || visibles.some((p) => !!p.ANUAL);
  const disponibles = { [corto]: hayCorto, ANUAL: hayAnual };
  // Aquí adentro solo hay dos: MENSUAL (la opción corta) y ANUAL; cada tarjeta la traduce a la suya
  const quiereAnual = periodoElegido === "ANUAL";
  const periodoSel: Periodo = (quiereAnual ? hayAnual : !hayCorto) ? "ANUAL" : "MENSUAL";

  const periodo      = periodoDisponible(precios?.PRO, periodoSel);       // el de la tarjeta del Pro
  const soloAnualPro = periodoSel === "MENSUAL" && periodo === "ANUAL";
  const precio    = precios?.PRO?.[periodo] ?? null;
  const sinPrecio = precioFallo || (precios !== null && !precio);   // se ve al pagar

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-5">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-acento/20"
          >
            <CreditCard className="text-acento" size={18} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-texto">Plan y créditos</h1>
            <p className="text-sm text-sutil">Gestiona tu suscripción y créditos de emisión</p>
          </div>
        </div>
        <button
          type="button"
          onClick={recargar}
          disabled={loading}
          className="p-2 rounded-lg transition-colors disabled:opacity-40 border border-borde text-sutil enabled:hover:text-texto enabled:hover:bg-texto/5"
        >
          {loading ? (
            <Girando />
          ) : (
            <RefreshCw size={16} />
          )}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Girando tamano="w-8 h-8" color="var(--kipu-accent)" />
        </div>
      ) : (
        <>
          {/* ── Resumen rápido ─────────────────────────────────────────────── */}
          <div className="grid grid-cols-2 gap-3">

            {/* Card plan */}
            <div
              className="rounded-xl p-4 cursor-pointer transition-colors"
              style={{
                background: "var(--kipu-surface)",
                border: tab === "suscripcion"
                  ? "1px solid var(--kipu-accent)"
                  : "1px solid var(--kipu-border)",
              }}
              onClick={() => setTab("suscripcion")}
              onMouseEnter={e => {
                if (tab !== "suscripcion") e.currentTarget.style.borderColor = "color-mix(in srgb, var(--kipu-text) 30%, transparent)";
              }}
              onMouseLeave={e => {
                if (tab !== "suscripcion") e.currentTarget.style.borderColor = "var(--kipu-border)";
              }}
            >
              <div className="flex items-center justify-between mb-2">
                <CreditCard className="text-acento" size={16} />
                {sub?.activa ? (
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                    style={{
                      color: (ESTADO_COLOR[sub.estado] ?? ESTADO_COLOR.ACTIVO).color,
                      background: (ESTADO_COLOR[sub.estado] ?? ESTADO_COLOR.ACTIVO).bg,
                      border: `1px solid ${(ESTADO_COLOR[sub.estado] ?? ESTADO_COLOR.ACTIVO).border}`,
                    }}
                  >
                    {sub.estado}
                  </span>
                ) : (
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                    style={{
                      border: "1px solid var(--kipu-border)",
                      color: "var(--kipu-subtle)",
                    }}
                  >
                    FREE
                  </span>
                )}
              </div>
              <p className="text-lg font-bold text-texto">
                {sub?.activa ? (sub.plan === "AL_DIA" ? "Kipu Al Día" : "Plan Pro") : "Plan Free"}
              </p>
              <p className="text-xs mt-0.5 text-sutil">
                {sub?.activa
                  ? `${sub.periodo === "MENSUAL" ? "Mensual" : "Anual"} · ${sub.dias_restantes ?? 0} días restantes`
                  : balance > 0
                    ? "Emitiendo con créditos"
                    : "Sin créditos disponibles"
                }
              </p>
            </div>

            {/* Card créditos */}
            <div
              className="rounded-xl p-4 cursor-pointer transition-colors"
              style={{
                background: "var(--kipu-surface)",
                border: tab === "creditos"
                  ? "1px solid var(--kipu-accent)"
                  : "1px solid var(--kipu-border)",
              }}
              onClick={() => setTab("creditos")}
              onMouseEnter={e => {
                if (tab !== "creditos") e.currentTarget.style.borderColor = "color-mix(in srgb, var(--kipu-text) 30%, transparent)";
              }}
              onMouseLeave={e => {
                if (tab !== "creditos") e.currentTarget.style.borderColor = "var(--kipu-border)";
              }}
            >
              <div className="flex items-center justify-between mb-2">
                <Zap className="text-alerta" size={16} />
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                  style={{
                    color: "var(--kipu-warning)",
                    background: "color-mix(in srgb, var(--kipu-warning) 10%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--kipu-warning) 20%, transparent)",
                  }}
                >
                  CRÉDITOS
                </span>
              </div>
              <p className="text-lg font-bold text-texto">{balance} créditos</p>
              <p className="text-xs mt-0.5 text-sutil">
                {balance === 0
                  ? (esFree ? "La API es de Kipu Pro" : "Para cuando te pasas de tus 300 por API")
                  : esFree
                    ? `${balance} comprobante${balance !== 1 ? "s" : ""} disponible${balance !== 1 ? "s" : ""}`
                    : "Complementan tu plan Pro"
                }
              </p>
            </div>
          </div>

          {/* Aviso pruebas */}
          {!enProduccion && (
            <div
              className="flex items-start gap-3 rounded-xl px-4 py-3 bg-alerta/10 border border-alerta/20"
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-alerta" />
              <p className="text-sm text-alerta">
                Estás en ambiente de pruebas. Solo puedes suscribirte en producción.
              </p>
            </div>
          )}

          {/* ── Tab: Suscripción ───────────────────────────────────────────── */}
          {tab === "suscripcion" && (
            <div className="space-y-4">

              {/* Banner explicativo — solo en Free */}
              {esFree && (
                <div
                  className="flex items-start gap-3 rounded-xl px-4 py-3 bg-acento/10 border border-acento/20"
                >
                  <Info size={15} className="shrink-0 mt-0.5 text-acento" />
                  <div className="text-sm">
                    <p className="font-medium mb-0.5 text-acento">
                      {planGratis ? "Estás en el plan gratis" : "Estás en Plan Free"}
                    </p>
                    <p className="text-xs text-sutil">
                      {planGratis
                        ? `15 facturas gratis cada mes. Con Kipu Pro, por ${textoPrecio}, emites sin límite y tienes el formulario 104 completo con sus alertas; con Kipu Al Día, el equipo de Kipu presenta tus declaraciones.`
                        : balance > 0
                        ? `Tienes ${balance} crédito${balance !== 1 ? "s" : ""} para emitir comprobantes. Con Plan Pro, por ${textoPrecio}, emites sin límite y llevas tus compras, declaraciones y cuentas; con Kipu Al Día, el equipo de Kipu las lleva por ti.`
                        : `Sin créditos disponibles. Con Plan Pro, por ${textoPrecio}, emites sin límite y llevas tus compras, declaraciones y cuentas; con Kipu Al Día, el equipo de Kipu las lleva por ti.`
                      }
                    </p>
                  </div>
                </div>
              )}

              {/* Suscripción activa */}
              {sub?.activa && (
                <div
                  className="rounded-xl p-5 bg-superficie border border-borde"
                >
                  <h2 className="text-xs font-semibold uppercase tracking-wider mb-4 text-sutil">
                    Suscripción activa
                  </h2>
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <p className="text-2xl font-bold text-texto">
                        {esAlDia ? "Kipu Al Día" : "Plan Pro"}
                      </p>
                      <p className="text-sm text-sutil">
                        {sub.periodo === "MENSUAL" ? "Mensual" : "Anual"} · IVA incluido
                        {sub.cancel_at_period_end && " · Cancela al vencer"}
                      </p>
                      {esAlDia && (
                        <Link href="/al-dia" className="text-xs font-medium text-acento">
                          Ver mi Kipu Al Día y mi clave del SRI →
                        </Link>
                      )}
                    </div>
                    <span
                      className="text-xs px-3 py-1 rounded-full font-semibold"
                      style={{
                        color: (ESTADO_COLOR[sub.estado] ?? ESTADO_COLOR.ACTIVO).color,
                        background: (ESTADO_COLOR[sub.estado] ?? ESTADO_COLOR.ACTIVO).bg,
                        border: `1px solid ${(ESTADO_COLOR[sub.estado] ?? ESTADO_COLOR.ACTIVO).border}`,
                      }}
                    >
                      {sub.estado}
                    </span>
                  </div>
                  {sub.period_end && (
                    <div
                      className="rounded-lg px-4 py-3 mb-4 flex justify-between text-sm bg-texto/5"
                    >
                      <span className="text-sutil">
                        {sub.cancel_at_period_end ? "Acceso hasta" : "Próximo cobro"}
                      </span>
                      <span className="font-medium text-texto">
                        {new Date(sub.period_end).toLocaleDateString("es-EC")}
                        <span className="ml-2 text-xs text-sutil">({sub.dias_restantes} días)</span>
                      </span>
                    </div>
                  )}
                  {!esAdmin ? (
                    <p className="text-xs text-sutil">
                      Solo el administrador de la empresa puede cambiar la tarjeta o cancelar el plan.
                    </p>
                  ) : (
                  <div className="flex gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={abrirPortal}
                      disabled={abriendo}
                      className="flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium transition-colors disabled:opacity-50 bg-acento enabled:hover:bg-acento-hover"
                    >
                      {abriendo ? (
                        <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
                      ) : (
                        <CreditCard size={14} />
                      )}
                      Gestionar facturación
                    </button>
                    {!sub.cancel_at_period_end ? (
                      <button
                        type="button"
                        onClick={cancelar}
                        disabled={cancelando}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
                        style={{
                          border: "1px solid color-mix(in srgb, var(--kipu-danger) 30%, transparent)",
                          color: "var(--kipu-danger)",
                          background: "transparent",
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.background = "color-mix(in srgb, var(--kipu-danger) 10%, transparent)";
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.background = "transparent";
                        }}
                      >
                        {cancelando ? (
                          <Girando tamano="w-3.5 h-3.5" />
                        ) : null}
                        Cancelar al vencer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={reactivar}
                        className="px-4 py-2 rounded-lg text-white text-sm font-medium transition-colors bg-exito"
                      >
                        Reactivar plan
                      </button>
                    )}
                  </div>
                  )}

                  {/* Garantía (solo esta pantalla web: la app no muestra pagos ni devoluciones) */}
                  {esAdmin && garantia?.puede && (
                    <div className="mt-4 flex items-start gap-3 rounded-xl p-3"
                         style={{ background: VERDE_SUAVE, border: `1px solid ${VERDE_BORDE}` }}>
                      <ShieldCheck size={22} className="shrink-0 text-exito" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-texto">¿No te convence? Te devolvemos el 100%</p>
                        <p className="text-xs text-tenue">
                          {garantia.dias_restantes != null
                            ? `Te ${garantia.dias_restantes === 1 ? "queda 1 día" : `quedan ${garantia.dias_restantes} días`} de garantía. Sin preguntas.`
                            : "Mientras no te enviemos el primer resumen de tu declaración. Sin preguntas."}
                        </p>
                        <button
                          type="button"
                          onClick={pedirDevolucion}
                          disabled={devolviendo}
                          className="mt-2 flex items-center gap-2 text-sm font-medium underline underline-offset-2 text-texto disabled:opacity-50"
                        >
                          {devolviendo && <Girando tamano="w-3.5 h-3.5" />}
                          Pedir mi devolución
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Opciones: Kipu Al Día (recomendado) y Kipu Pro, lado a lado. A quien no
                  puede contratar Al Día no se le pregunta quién declara: su opción es Pro */}
              {verPro && verAlDia && !alDiaNoVa && (
                <div className="text-center pt-2">
                  <p className="text-base font-bold text-texto">¿Quién presenta tus declaraciones?</p>
                  <p className="text-sm text-tenue">
                    <b className="text-acento">Nosotros</b>, con Kipu Al Día ·{" "}
                    <b className="text-texto">Tú</b>, con Kipu Pro
                  </p>
                </div>
              )}
              {(verPro || verAlDia) && (
                <div className="flex justify-center pt-1">
                  {/* Sin "ahorras $X": cada tarjeta muestra el suyo en la vista anual */}
                  <SelectorPeriodo valor={periodoSel === "ANUAL" ? "ANUAL" : corto} onCambio={setPeriodo} precios={null}
                                   disponibles={disponibles} corto={corto} />
                </div>
              )}
              {(verPro || verAlDia) && (
              <div className={`grid gap-5 pt-3 ${verPro && verAlDia ? "md:grid-cols-2" : ""}`}>
              {verAlDia && (
                <TarjetaAlDia
                  estado={alDia}
                  precios={preciosAlDia}
                  fundador={alDiaSemestral ? null : fundador}
                  periodo={periodoSel !== "ANUAL" && alDiaSemestral ? "SEMESTRAL" : periodoSel}
                  planSemestral={alDiaSemestral}
                  enProduccion={enProduccion}
                  esAdmin={esAdmin}
                  tienePro={!!sub?.activa && !esAlDia}
                  noAplica={alDiaNoVa}
                  ruc={empresa?.ruc}
                />
              )}
              {verPro && (
                <div
                  className="relative rounded-xl p-6 flex flex-col bg-superficie border border-borde"
                >
                  <div className="absolute -top-3 left-5">
                    <span
                      className="flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-semibold bg-superficie text-texto border border-borde"
                    >
                      <CreditCard size={11} />
                      Kipu Pro · {soloAnualPro ? "Solo anual por ahora" : periodo === "ANUAL" ? "Anual" : "Mensual"}
                    </span>
                  </div>

                  <div className="mt-3 mb-5">
                    {precio?.etiqueta && (
                      <span
                        className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md mb-2"
                        style={{
                          color: "var(--kipu-accent)",
                          background: "color-mix(in srgb, var(--kipu-accent) 12%, transparent)",
                        }}
                      >
                        {precio.etiqueta}
                      </span>
                    )}
                    <p className="text-sm font-medium mb-2 text-texto">
                      Hazlo tú: el sistema completo para facturar y preparar tus impuestos.
                    </p>
                    <div className="flex items-baseline gap-2">
                      {precio ? (
                        <span className="text-4xl font-extrabold text-texto">${precio.total.toFixed(2)}</span>
                      ) : sinPrecio ? (
                        <span className="text-sm text-sutil">
                          No pudimos cargar el precio; lo verás al pagar
                        </span>
                      ) : (
                        <span className="inline-block h-9 w-28 rounded-lg animate-pulse bg-texto/8" />
                      )}
                      {!sinPrecio && (
                        <span className="text-sm text-sutil">
                          IVA incluido / {periodo === "ANUAL" ? "año" : "mes"}
                        </span>
                      )}
                    </div>
                    {precio && (
                      <p className="text-xs mt-1 text-sutil">
                        ${precio.base.toFixed(2)} + IVA
                        {periodo === "ANUAL" && ` · equivale a $${(precio.total / 12).toFixed(2)}/mes`}
                      </p>
                    )}
                    {periodo === "ANUAL" && <AhorroAnual precios={precios?.PRO} />}
                    <p className="text-xs mt-1 text-sutil">
                      Se renueva cada {periodo === "ANUAL" ? "año" : "mes"} con el mismo precio. Cancela cuando quieras.
                      {periodo === "MENSUAL" && " Cada mes pagado incluye una declaración."}
                    </p>
                  </div>

                  <div className="space-y-2.5 mb-6 flex-1">
                    {INCLUYE_PRO.map((t) => (
                      <div key={t} className="flex items-start gap-2.5">
                        <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-exito" />
                        <p className="text-sm text-texto">{t}</p>
                      </div>
                    ))}
                    <p className="text-xs pt-1 text-sutil">
                      Las declaraciones las presentas tú.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={iniciarCheckout}
                    disabled={!!pagando || !enProduccion || !esAdmin}
                    className="w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2
                               border border-[var(--kipu-accent)] text-[var(--kipu-accent)] bg-transparent
                               hover:bg-[color-mix(in_srgb,var(--kipu-accent)_10%,transparent)] active:scale-[0.98]
                               disabled:opacity-50 disabled:hover:bg-transparent disabled:active:scale-100"
                  >
                    {pagando === "pro" ? (
                      <Girando color="var(--kipu-accent)" />
                    ) : (
                      <CreditCard size={16} />
                    )}
                    {pagando === "pro" ? "Redirigiendo..." : "Contratar Kipu Pro"}
                  </button>

                  {/* Política de devolución (términos, sección 7): solo la primera compra */}
                  <SelloGarantia titulo={`Garantía de ${periodo === "ANUAL" ? 15 : 7} días`}>
                    Si no te convence, te devolvemos el 100%. Sin preguntas.
                  </SelloGarantia>

                  {(!enProduccion || !esAdmin) && (
                    <p className="text-center text-xs mt-2 text-sutil">
                      {!enProduccion ? "Disponible solo en producción" : "Solo el administrador de la empresa puede contratarlo"}
                    </p>
                  )}
                </div>
              )}

              </div>
              )}

              {(verPro || verAlDia) && <GarantiaDevolucion verPro={verPro} verAlDia={verAlDia} />}

              {/* Plan gratis: solo para quien está en él. Planes muestra el actual y los
                  de arriba, nunca uno inferior (al Pro o Al Día no se le ofrece bajar) */}
              {planGratis && esFree && <TarjetaGratis actual />}
            </div>
          )}

          {/* ── Tab: Créditos ──────────────────────────────────────────────── */}
          {tab === "creditos" && (
            <div className="space-y-4">

              {/* Banner Pro — recordatorio en tab créditos */}
              {esFree && (
                <button
                  type="button"
                  onClick={() => setTab("suscripcion")}
                  className="w-full flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors group bg-acento/10 border border-acento/20 hover:bg-acento/15"
                >
                  <div className="flex items-start gap-3">
                    <Star size={15} className="shrink-0 mt-0.5 text-acento" />
                    <div>
                      <p className="text-sm font-medium mb-0.5 text-acento">La API es de Kipu Pro</p>
                      <p className="text-xs text-sutil">
                        Con Kipu Pro ({textoPrecio}) tienes 300 comprobantes al mes por API incluidos, para
                        WooCommerce o tu sistema. Los créditos son para cuando te pasas de ese cupo.
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={15} className="shrink-0 group-hover:translate-x-0.5 transition-transform text-acento" />
                </button>
              )}

              {/* Balance */}
              <div
                className="rounded-xl p-5 bg-superficie border border-borde"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs mb-1 text-sutil">Balance actual</p>
                    <p className="text-4xl font-bold text-texto">{balance}</p>
                    <p className="text-sm mt-1 text-sutil">créditos disponibles</p>
                  </div>
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 bg-alerta/10"
                  >
                    <Zap className="text-alerta" size={28} />
                  </div>
                </div>
                <div
                  className="mt-4 pt-4 text-xs space-y-1 border-t border-borde text-sutil"
                >
                  <p>· 1 crédito = 1 comprobante emitido (FAC, LIQ, NCR, NDB, RET)</p>
                  <p>· No vencen nunca</p>
                  <p>· {planGratis
                    ? "Son para emitir por API o WooCommerce: desde el panel emites gratis"
                    : esFree ? "Con créditos solo emites: compras, declaraciones, cuentas y proformas son del Plan Pro"
                             : "Complementan tu suscripción Pro activa"}</p>
                </div>
              </div>

              {/* Planes de créditos */}
              <div
                className="rounded-xl p-5 bg-superficie border border-borde"
              >
                <h2 className="text-sm font-semibold mb-1 text-texto">Comprar créditos</h2>
                <p className="text-xs mb-4 text-sutil">
                  Pago único · No vencen · IVA incluido
                  {!esAdmin && " · Solo el administrador de la empresa puede comprarlos"}
                </p>

                {planes.length === 0 ? (
                  <p className="text-sm text-center py-4 text-sutil">
                    {esFree
                      ? "Los créditos son para empresas con Kipu Pro, cuando se pasan de sus 300 comprobantes al mes por API."
                      : "No hay planes disponibles."}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {planes.map((p) => {
                      const esMejorValor = p.precio_por_credito === Math.min(...planes.map(x => x.precio_por_credito));
                      return (
                        <div
                          key={p.id}
                          className="relative rounded-xl p-4 transition-colors"
                          style={{
                            background: "var(--kipu-surface)",
                            border: esMejorValor
                              ? "1px solid color-mix(in srgb, var(--kipu-warning) 40%, transparent)"
                              : "1px solid var(--kipu-border)",
                          }}
                        >
                          {esMejorValor && (
                            <span
                              className="absolute -top-2.5 left-3 text-[10px] px-2 py-0.5 rounded-full font-bold"
                              style={{
                                background: "var(--kipu-warning)",
                                color: "var(--kipu-surface)",
                              }}
                            >
                              Mejor valor
                            </span>
                          )}
                          <div className="flex justify-between items-start mb-3">
                            <div>
                              <p className="text-base font-bold text-texto">{p.cantidad} créditos</p>
                              <p className="text-xs text-sutil">{p.nombre}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xl font-bold text-texto">${dosDecimales(p.precio)}</p>
                              <p className="text-xs text-sutil">${p.precio_por_credito.toFixed(3)}/crédito · IVA inc.</p>
                            </div>
                          </div>
                          {p.descripcion && (
                            <p className="text-xs mb-3 text-sutil">{p.descripcion}</p>
                          )}
                          <button
                            type="button"
                            onClick={() => iniciarCheckoutCreditos(p.id)}
                            disabled={!!pagando || !enProduccion || !esAdmin}
                            className="w-full py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 bg-alerta text-superficie"
                          >
                            {pagando === `cred_${p.id}` ? (
                              <Girando tamano="w-3 h-3" />
                            ) : (
                              <Zap size={12} />
                            )}
                            Comprar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Historial */}
              {historial.length > 0 && (
                <div
                  className="rounded-xl overflow-hidden bg-superficie border border-borde"
                >
                  <div
                    className="px-4 py-3 border-b border-borde"
                  >
                    <h2 className="text-sm font-semibold text-texto">Historial de créditos</h2>
                  </div>
                  <div>
                    {historial.map((t, idx) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between px-4 py-3"
                        style={{ borderTop: idx > 0 ? "1px solid var(--kipu-border)" : "none" }}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              background: t.tipo === "BONO" || t.tipo === "RECARGA"
                                ? "color-mix(in srgb, var(--kipu-success) 10%, transparent)"
                                : "color-mix(in srgb, var(--kipu-danger) 10%, transparent)",
                            }}
                          >
                            {t.tipo === "BONO" || t.tipo === "RECARGA"
                              ? <Zap className="text-exito" size={14} />
                              : <TrendingDown className="text-peligro" size={14} />
                            }
                          </div>
                          <div>
                            <p className="text-sm font-medium text-texto">
                              {t.tipo === "BONO" ? "Bono" : t.tipo === "RECARGA" ? "Recarga" : "Consumo"}
                            </p>
                            <p className="text-xs text-sutil">
                              {t.notas || t.metodo_pago} · {new Date(t.created_at).toLocaleDateString("es-EC")}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p
                            className="text-sm font-bold"
                            style={{ color: t.cantidad > 0 ? "var(--kipu-success)" : "var(--kipu-danger)" }}
                          >
                            {t.cantidad > 0 ? "+" : ""}{t.cantidad}
                          </p>
                          {t.precio_total > 0 && (
                            <p className="text-xs text-sutil">${dosDecimales(t.precio_total)}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Ahorro del anual frente a 12 meses, de un solo plan ──────────────────────
// Sin los dos precios de ese plan (p. ej. el Pro sin mensual), no se muestra nada.
function AhorroAnual({ precios }: { precios: PreciosPlan | null | undefined }) {
  const ahorro = ahorroAnual(precios);
  if (ahorro === null) return null;
  return (
    <p className="text-xs font-semibold mt-1 text-acento">
      Ahorras ${ahorro.toFixed(2)} al año frente al pago {precios?.SEMESTRAL ? "cada 6 meses" : "mensual"}
    </p>
  );
}

// ── Tarjeta Kipu Al Día (la recomendada) ─────────────────────────────────────
// Los términos y el pago están en /al-dia: aquí se presenta y se lleva allá.
function TarjetaAlDia({ estado, precios: normales, fundador, periodo: pedido, planSemestral, enProduccion, esAdmin, tienePro, noAplica, ruc }: {
  estado: EstadoAlDia | null; precios: PreciosPlan | null; fundador: OfertaFundador | null; periodo: Periodo;
  planSemestral: boolean;   // declara cada semestre: sus precios y límites son otros
  enProduccion: boolean; esAdmin: boolean; tienePro: boolean;
  noAplica: boolean;   // sociedad u obligado a llevar contabilidad (lib/planes.ts: alDiaNoAplica)
  ruc: string | null | undefined;
}) {
  // El mismo Mensual / Anual de arriba; si Al Día no se ofrece en ese, el otro
  const periodo = periodoDisponible(normales, pedido);
  // Lo que se cobra hoy: el de fundador mientras queden cupos
  const precios = conFundador(normales, fundador);
  const total = precios?.[periodo]?.total ?? null;   // sin Stripe no se inventa un monto
  const base  = precios?.[periodo]?.base  ?? null;   // sin IVA (el backend lo saca con IVA_RATE del .env)

  // Declara el IVA cada semestre y su plan no está a la venta: se le lleva a WhatsApp
  const semestral = !noAplica && !!estado?.semestral_en_preparacion;

  // Por qué no se puede contratar (quien no aplica lo sabe primero; después, la producción, como en Pro)
  const bloqueo = noAplica
    ? estado?.motivo_no_elegible ?? "Kipu Al Día es solo para personas naturales no obligadas a llevar contabilidad."
    : semestral
    ? estado?.motivo_no_elegible ?? null
    : !enProduccion
    ? "Disponible solo en producción"
    : !esAdmin
    ? "Solo el administrador de la empresa puede contratarlo"
    : estado?.motivo_no_elegible
      ?? (estado && !estado.disponible ? "Disponible muy pronto" : null);

  return (
    <div
      className={noAplica
        ? "relative rounded-xl p-6 flex flex-col bg-superficie border border-borde opacity-75 order-last"
        : "relative rounded-xl p-6 flex flex-col"}
      style={noAplica ? undefined : {
        background: "linear-gradient(180deg, color-mix(in srgb, var(--kipu-accent) 7%, var(--kipu-surface)), var(--kipu-surface) 45%)",
        border: "2px solid var(--kipu-accent)",
        boxShadow: "0 12px 28px -12px color-mix(in srgb, var(--kipu-accent) 35%, transparent)",
      }}
    >
      <div className="absolute -top-3 left-5">
        {noAplica ? (
          <span
            className="flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-semibold bg-superficie text-tenue border border-borde"
          >
            <MinusCircle size={11} />
            Solo para personas naturales · Kipu Al Día
          </span>
        ) : (
          <span
            className="flex items-center gap-1.5 text-white text-xs px-3 py-1 rounded-full font-semibold shadow-lg bg-acento"
          >
            <Star size={11} className="fill-white" />
            Recomendado · Kipu Al Día
          </span>
        )}
      </div>

      <div className="mt-3 mb-5">
        <p className="text-sm font-semibold mb-2 text-texto">
          Tú facturas. Nosotros declaramos.
        </p>
        {!semestral && <>
        {total !== null ? (
          <div className="flex items-baseline gap-2">
            {fundador?.precios?.[periodo] && <PrecioAntes antes={normales?.[periodo]?.total} ahora={total} />}
            <span className="text-4xl font-extrabold text-texto">${total.toFixed(2)}</span>
            <span className="text-sm text-sutil">IVA incluido / {periodo === "MENSUAL" ? "mes" : periodo === "ANUAL" ? "año" : "6 meses"}</span>
          </div>
        ) : (
          <p className="text-sm text-sutil">
            {NOMBRE_PERIODO[periodo]} · el precio lo ves al pagar
          </p>
        )}
        {/* Como en Pro: la base sin IVA, para que los dos se lean igual */}
        {total !== null && base !== null && (
          <p className="text-xs mt-1 text-sutil">
            {[`$${base.toFixed(2)} + IVA`, equivaleAlMes(total, periodo)].filter(Boolean).join(" · ")}
          </p>
        )}
        {periodo === "ANUAL" && <AhorroAnual precios={precios} />}
        {planSemestral && (
          <p className="text-xs mt-1 text-tenue">Para quien declara el IVA cada semestre: se paga cada 6 meses o al año.</p>
        )}
        <AvisoFundador fundador={fundador} normal={normales} periodo={periodo} className="mt-1" />
        <p className="text-xs mt-1 text-sutil">
          Tu precio no sube mientras sigas suscrito. Sin permanencia.
        </p>
        </>}
      </div>

      <div className="space-y-2.5 mb-5 flex-1">
        {(planSemestral ? incluyeAlDiaSemestral(periodo === "ANUAL") : INCLUYE_AL_DIA).map((t) => (
          <div key={t} className="flex items-start gap-2.5">
            <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-exito" />
            <p className="text-sm font-medium text-texto">{t}</p>
          </div>
        ))}
        <p className="text-xs font-semibold pt-2 text-acento">
          Y además, todo Kipu Pro:
        </p>
        {SISTEMA_AL_DIA.map((t) => (
          <div key={t} className="flex items-start gap-2.5">
            <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-acento" />
            <p className="text-sm text-tenue">{t}</p>
          </div>
        ))}
        <p className="text-xs pt-2 text-sutil">
          Para personas naturales no obligadas a llevar contabilidad (régimen general o RIMPE Emprendedor).
        </p>
      </div>

      {semestral ? (
        <>
          <a
            href={enlaceWhatsAppSemestral(ruc)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all
                       bg-[var(--kipu-accent)] hover:bg-[var(--kipu-accent-h)] active:scale-[0.98]"
          >
            <MessageCircle size={16} />
            Escribir por WhatsApp
          </a>
          <p className="text-center text-xs mt-2 text-sutil">{bloqueo}</p>
        </>
      ) : bloqueo ? (
        <>
          <button
            type="button"
            disabled
            className="w-full py-3 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 opacity-50 bg-acento"
          >
            <CalendarCheck size={16} />
            Contratar Kipu Al Día
          </button>
          <p className="text-center text-xs mt-2 text-sutil">{bloqueo}</p>
        </>
      ) : (
        <Link
          href={`/al-dia?periodo=${periodo}#contratar`}
          className="w-full py-3 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all
                     bg-[var(--kipu-accent)] hover:bg-[var(--kipu-accent-h)] active:scale-[0.98]"
        >
          <CalendarCheck size={16} />
          {tienePro ? "Pasarme a Kipu Al Día" : "Quiero que declaren por mí"}
        </Link>
      )}
      {tienePro && !bloqueo && (
        <p className="text-center text-xs mt-2 text-sutil">
          Te devolvemos los días de Kipu Pro que no uses.
        </p>
      )}
      {/* Términos de Al Día, sección 9: solo la primera compra en Kipu. Quien ya
          tiene Kipu Pro no la tiene al pasar a Al Día (una sola garantía por RUC) */}
      {!tienePro && (
        <SelloGarantia titulo="Garantía de devolución">
          Mientras no te enviemos el primer resumen de tu declaración, te devolvemos el 100%. Sin preguntas.
        </SelloGarantia>
      )}
      <Link
        href="/al-dia"
        className="mt-3 text-center text-sm font-medium flex items-center justify-center gap-1 hover:underline underline-offset-2 text-acento"
      >
        Ver cómo funciona <ArrowRight size={14} />
      </Link>
    </div>
  );
}

// ── Plan gratis ───────────────────────────────────────────────────────────────
function TarjetaGratis({ actual }: { actual: boolean }) {
  return (
    <div
      className="rounded-xl p-5"
      style={{ background: "var(--kipu-surface)", border: "1px dashed var(--kipu-border)" }}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div>
          <p className="text-base font-bold text-texto">
            Gratis <span className="text-sm font-normal text-sutil">· $0</span>
          </p>
          <p className="text-xs text-sutil">
            Para empezar a facturar. Tus facturas llevan «Facturado con Kipu».
          </p>
        </div>
        {actual && (
          <span
            className="text-[11px] font-semibold px-2.5 py-1 rounded-full"
            style={{
              color: "var(--kipu-text)",
              background: "color-mix(in srgb, var(--kipu-text) 6%, transparent)",
              border: "1px solid var(--kipu-border)",
            }}
          >
            Tu plan actual
          </span>
        )}
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
        {GRATIS_INCLUYE.map((t) => (
          <p key={t} className="flex items-start gap-2 text-sm text-texto">
            <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-exito" />{t}
          </p>
        ))}
        {GRATIS_NO_INCLUYE.map((t) => (
          <p key={t} className="flex items-start gap-2 text-sm text-sutil">
            <MinusCircle size={14} className="shrink-0 mt-0.5" />{t}
          </p>
        ))}
      </div>
    </div>
  );
}

// ── Garantía de devolución ───────────────────────────────────────────────────
// Política de kipu.ec/terminos (sección 7) y términos de Al Día (sección 9):
// 100% sin preguntas, solo la primera compra en Kipu (de cualquier plan): una
// sola garantía por RUC. Quien ya pagó Pro no la tiene al pasar a Al Día.
// Pro: 7 días (mensual) o 15 (anual) desde el pago. Al Día: mientras no le
// enviemos el primer resumen de una declaración. Se pide con el botón de la
// suscripción activa (devolucion_service.garantia en el backend).
const VERDE_SUAVE  = "color-mix(in srgb, var(--kipu-success) 10%, transparent)";
const VERDE_BORDE  = "color-mix(in srgb, var(--kipu-success) 40%, transparent)";

/** Sello dentro de cada tarjeta, junto al botón de contratar. */
function SelloGarantia({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 flex items-start gap-3 rounded-xl p-3"
         style={{ background: VERDE_SUAVE, border: `1px solid ${VERDE_BORDE}` }}>
      <ShieldCheck size={22} className="shrink-0 text-exito" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-bold text-texto">{titulo}</p>
        <p className="text-xs text-tenue">{children}</p>
      </div>
    </div>
  );
}

/** Recuadro grande debajo de las tarjetas: la garantía como promesa principal. */
function GarantiaDevolucion({ verPro, verAlDia }: { verPro: boolean; verAlDia: boolean }) {
  return (
    <section className="mt-6 rounded-2xl p-6 md:p-8 text-center"
             style={{ background: VERDE_SUAVE, border: `2px solid ${VERDE_BORDE}` }}>
      <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-exito">
        <ShieldCheck size={30} color="white" aria-hidden />
      </div>
      <h2 className="text-xl md:text-2xl font-bold text-texto">
        Te devolvemos el 100%. Sin preguntas.
      </h2>
      <p className="mx-auto mt-2 max-w-xl text-sm md:text-base text-tenue">
        Queremos que contrates tranquilo. Si no te convence, la pides aquí mismo, en Planes, y te
        devolvemos todo tu dinero a la misma tarjeta. Sin trámites ni explicaciones.
      </p>

      <div className={`mx-auto mt-5 grid max-w-2xl gap-3 text-left ${verPro && verAlDia ? "md:grid-cols-2" : ""}`}>
        {verAlDia && (
          <div className="rounded-xl p-4 bg-superficie border border-borde">
            <p className="text-sm font-bold text-texto">Kipu Al Día</p>
            <p className="text-sm text-tenue">
              Mientras no te enviemos el primer resumen de tu declaración.
            </p>
          </div>
        )}
        {verPro && (
          <div className="rounded-xl p-4 bg-superficie border border-borde">
            <p className="text-sm font-bold text-texto">Kipu Pro</p>
            <p className="text-sm text-tenue">
              Dentro de los 7 días después de pagar (mensual) o de los 15 días (anual).
            </p>
          </div>
        )}
      </div>

      <p className="mt-4 text-xs text-sutil">
        Aplica a tu primera compra en Kipu, una sola vez por RUC.{" "}
        <a href={URL_TERMINOS} target="_blank" rel="noopener noreferrer"
           className="underline underline-offset-2 text-acento">
          Ver términos
        </a>
      </p>
    </section>
  );
}
