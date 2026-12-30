"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarCheck, CheckCircle2, Info, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import api from "@/lib/api";
import { abrirExterno, esNativo } from "@/lib/nativo";
import { useAuthStore } from "@/store/auth.store";
import ClaveSri from "@/components/al-dia/ClaveSri";
import PanelCliente from "@/components/al-dia/PanelCliente";
import TextoTerminos from "@/components/al-dia/TextoTerminos";
import OfertaRenta from "@/components/renta/OfertaRenta";
import {
  HeroAlDia, DemoAlDia, ComoFunciona, QueIncluye, Confianza, GarantiaAlDia, Preguntas, type PrimeraDeclaracion,
} from "@/components/al-dia/Venta";
import SoloWeb from "@/components/SoloWeb";
import SelectorPeriodo, {
  AvisoFundador, CADA_PERIODO, conFundador, equivaleAlMes, periodoDisponible, type OfertaFundador, type Periodo, type PreciosPlan,
} from "@/components/SelectorPeriodo";
import { ES_APP_NATIVA } from "@/lib/plataforma";
import { alDiaNoAplica } from "@/lib/planes";
import { refrescarEmpresaActual } from "@/lib/empresa";

// Contacto de ventas (transferencia, cambio de plan): el mismo número configurado
import { enlaceWhatsAppAlDia, enlaceWhatsAppSemestral, enlaceWhatsAppSoporte } from "@/lib/soporte";
import { detalleError } from "@/lib/errores";

interface Estado {
  disponible:           boolean;
  precios:              PreciosPlan;   // mensual y anual, de Stripe (null = no se ofrece)
  fundador:             OfertaFundador | null;   // precio de fundador mientras queden cupos
  es_fundador:          boolean;                 // ya paga con el precio de fundador
  precio_renta:         { total: number } | null;   // Kipu Renta (Stripe), para quien no llega a 6 meses
  motivo_no_elegible:   string | null;
  semestral_en_preparacion?: boolean;            // declara cada semestre: aún no puede contratar
  semestral?:                boolean;            // su plan semestral está a la venta: precios SEMESTRAL y ANUAL
  primera_declaracion?:      PrimeraDeclaracion | null;   // la que entra si paga hoy (solo plan semestral)
  confirmar_periodo_iva?:    boolean;            // RIMPE Emprendedor marcado como mensual: se le pregunta
  version_terminos:     string;
  aceptado:             boolean;
  contratado:           boolean;
  otra_suscripcion:     string | null;
  // Tiene Kipu Pro: al pagar Al Día se cancela el Pro y se devuelve lo no usado
  cambio_desde_pro: {
    metodo:         "TARJETA" | "TRANSFERENCIA";
    dias_no_usados: number | null;
    monto_estimado: number | null;
    sin_devolucion: boolean;
    minimo:         number;
  } | null;
  period_end:           string | null;
  cancel_at_period_end: boolean;
  // Terminó Al Día (términos 2.0): la clave espera su borrado y el cliente puede borrarla antes
  clave_se_borra_el:    string | null;
}
interface Terminos { version: string; texto: string; hash: string }

export default function KipuAlDiaPage() {
  // Contratar y gestionar el pago es solo del administrador (igual que en el backend)
  const esAdmin = useAuthStore((s) => s.empresa?.rol === "admin");
  const empresa = useAuthStore((s) => s.empresa);
  const enProduccion = empresa?.ambiente === 2;
  const [estado,    setEstado]    = useState<Estado | null>(null);
  const [terminos,  setTerminos]  = useState<Terminos | null>(null);
  const [cargando,  setCargando]  = useState(true);
  const [acepta,    setAcepta]    = useState(false);
  const [autoriza,  setAutoriza]  = useState(false);
  // "¿Cada cuánto declaras el IVA?" (solo si el backend pide confirmarlo)
  const [declara,   setDeclara]   = useState<"MENSUAL" | "SEMESTRAL" | null>(null);
  const [guardandoIva, setGuardandoIva] = useState(false);
  const [enviando,  setEnviando]  = useState(false);
  const [error,     setError]     = useState("");
  // Mensual (o cada 6 meses, según cada cuánto declare) / Anual (anual por defecto). Desde /planes llega con ?periodo= (lo que eligió allá).
  // Leerlo aquí no descuadra la hidratación: el primer render es el de "cargando".
  const [periodoElegido, setPeriodo] = useState<Periodo>(() =>
    typeof window !== "undefined"
    && ["MENSUAL", "SEMESTRAL"].includes(new URLSearchParams(window.location.search).get("periodo") ?? "")
      ? "MENSUAL" : "ANUAL");

  const traer = () => Promise.all([
    api.get("/api/v1/app/al-dia/estado"),
    api.get("/api/v1/app/al-dia/terminos"),
  ]);

  // Recarga tras un error al contratar (p. ej. los términos cambiaron)
  const cargar = useCallback(async () => {
    try {
      const [e, t] = await traer();
      setEstado(e.data.data);
      setTerminos(t.data.data);
    } catch (err: unknown) {
      setError(detalleError(err, "No pudimos cargar Kipu Al Día. Intenta de nuevo."));
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    traer()
      .then(([e, t]) => {
        if (!vivo) return;
        setEstado(e.data.data);
        setTerminos(t.data.data);
      })
      .catch((err: unknown) => { if (vivo) setError(detalleError(err, "No pudimos cargar Kipu Al Día. Intenta de nuevo.")); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, []);

  // Desde "pago exitoso" se llega con #clave-sri: bajar al recuadro cuando ya cargó
  const contratado = !!estado?.contratado;
  useEffect(() => {
    if (cargando || !contratado || window.location.hash !== "#clave-sri") return;
    const t = setTimeout(() => document.getElementById("clave-sri")?.scrollIntoView({ behavior: "smooth" }), 100);
    return () => clearTimeout(t);
  }, [cargando, contratado]);

  // Desde "Quiero que declaren por mí" en /planes se llega con #contratar
  useEffect(() => {
    if (cargando || contratado || window.location.hash !== "#contratar") return;
    const t = setTimeout(() => document.getElementById("contratar")?.scrollIntoView({ behavior: "smooth" }), 100);
    return () => clearTimeout(t);
  }, [cargando, contratado]);

  // Respondió que declara cada semestre: se guarda en la empresa y, al recargar, ve el aviso de su plan
  const guardarSemestral = async () => {
    setGuardandoIva(true);
    setError("");
    try {
      await api.patch("/api/v1/app/emisor/config", { periodo_iva: "SEMESTRAL" });
      await Promise.all([refrescarEmpresaActual(), cargar()]);
      setDeclara(null);   // la pregunta ya no sale: sigue con los términos y el precio de su plan
    } catch (err: unknown) {
      setError(detalleError(err, "No pudimos guardar cada cuánto declaras. Intenta de nuevo."));
    } finally {
      setGuardandoIva(false);
    }
  };

  const faltaPeriodoIva = !!estado?.confirmar_periodo_iva && declara !== "MENSUAL";

  const contratar = async () => {
    if (faltaPeriodoIva) return;
    // Quien ya aceptó (y volvió tras cancelar el pago) pasa directo al pago
    if (!terminos || !(estado?.aceptado || (acepta && autoriza))) return;
    setEnviando(true);
    setError("");
    try {
      if (!estado?.aceptado) {
        await api.post("/api/v1/app/al-dia/aceptar", {
          version: terminos.version, hash: terminos.hash, acepta_terminos: true, autoriza_clave_sri: true,
        });
      }
      // Siempre con el periodo explícito (sin cuerpo el backend asume mensual).
      // Desde la app, Stripe vuelve a /volver-a-la-app: el navegador interno
      // muestra la web, y las páginas web ofrecen planes (reglas de las tiendas)
      const r = await api.post("/api/v1/app/al-dia/checkout", {
        periodo, desde_app: ES_APP_NATIVA, declara_cada_mes: declara === "MENSUAL",
      });
      // Web: el pago en esta pestaña (Stripe vuelve aquí). App: navegador dentro de
      // la app; al cerrarlo se vuelve a consultar si el pago entró
      await abrirExterno(r.data.checkout_url, { mismaPestana: true, alCerrar: () => void cargar() });
      if (esNativo()) setEnviando(false);
    } catch (err: unknown) {
      setError(detalleError(err, "No pudimos continuar al pago. Intenta de nuevo."));
      setEnviando(false);
      void cargar();
    }
  };

  const gestionarPago = async () => {
    try {
      const r = await api.post(`/api/v1/app/suscripcion/portal?volver=al-dia${ES_APP_NATIVA ? "&desde_app=true" : ""}`);
      await abrirExterno(r.data.portal_url, { mismaPestana: true, alCerrar: () => void cargar() });
    } catch (err: unknown) {
      setError(detalleError(err, "No pudimos abrir la gestión del pago."));
    }
  };

  const caja = { background: "var(--kipu-surface)", border: "1px solid var(--kipu-border)" };
  // Si el elegido no se ofrece, el otro. Sin el precio de Stripe no se muestra un monto (se ve al pagar).
  const planSemestral = !!estado?.semestral;
  const corto   = planSemestral ? "SEMESTRAL" : "MENSUAL";
  const periodo = periodoDisponible(estado?.precios, periodoElegido === "ANUAL" ? "ANUAL" : corto);
  // Lo que se cobra hoy: el de fundador mientras queden cupos (el backend elige el Price)
  const preciosHoy = conFundador(estado?.precios, estado?.fundador);
  const precio  = preciosHoy?.[periodo]?.total ?? null;
  const base    = preciosHoy?.[periodo]?.base  ?? null;   // sin IVA (IVA_RATE del .env del backend)
  const precioNormal = estado?.precios?.[periodo]?.total ?? null;
  const avisoFundador = <AvisoFundador fundador={estado?.fundador} normal={estado?.precios} periodo={periodo}
                                       className="mt-1" />;
  const unidad  = CADA_PERIODO[periodo];

  if (cargando) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 size={22} className="animate-spin text-sutil" />
      </div>
    );
  }

  // Sociedad u obligado a llevar contabilidad: no puede contratarlo, se avisa arriba
  // y otra vez al final (antes que lo de producción, que para él no cambia nada)
  const noAplica = alDiaNoAplica(empresa);
  const motivoNoAplica = estado?.motivo_no_elegible
    ?? "Kipu Al Día es solo para personas naturales no obligadas a llevar contabilidad.";

  // Declara el IVA cada semestre: su plan está en preparación, se le lleva a WhatsApp
  const semestral = !!estado?.semestral_en_preparacion;
  const avisoSemestral = (
    <div className="rounded-xl p-4 text-sm space-y-2 bg-superficie border border-borde text-tenue">
      <p>{estado?.motivo_no_elegible}</p>
      <a href={enlaceWhatsAppSemestral(empresa?.ruc)} target="_blank" rel="noopener noreferrer"
         className="inline-flex items-center gap-1.5 font-medium text-acento">
        <MessageCircle size={14} /> Escribir por WhatsApp
      </a>
    </div>
  );

  // Elegibilidad, términos y pago (al final de la página de venta)
  const contratarBloque = (
    noAplica ? (
      <div className="rounded-xl p-4 text-sm" style={{ ...caja, color: "var(--kipu-muted)" }}>
        {motivoNoAplica}
      </div>
    ) : semestral ? avisoSemestral : !enProduccion ? (
      <div className="rounded-xl p-4 text-sm" style={{ ...caja, color: "var(--kipu-muted)" }}>
        Podrás contratarlo cuando tu empresa esté en producción. Mientras tanto, revisa cómo funciona
        o escríbenos por WhatsApp si tienes dudas.
      </div>
    ) : estado?.motivo_no_elegible ? (
      <div className="rounded-xl p-4 text-sm" style={{ ...caja, color: "var(--kipu-muted)" }}>
        {estado.motivo_no_elegible}
      </div>
    ) : estado?.otra_suscripcion && !estado?.cambio_desde_pro ? (
      <div className="rounded-xl p-4 text-sm space-y-2" style={{ ...caja, color: "var(--kipu-muted)" }}>
        <p>Ya tienes {ES_APP_NATIVA ? "un plan activo" : "Kipu Pro activo"}. Escríbenos y te pasamos a Kipu Al Día sin perder lo que ya pagaste.</p>
        <a href={enlaceWhatsAppSoporte(`Hola, tengo ${ES_APP_NATIVA ? "un plan activo" : "Kipu Pro"} y quiero pasarme a Kipu Al Día.`)}
           target="_blank" rel="noopener noreferrer"
           className="inline-flex items-center gap-1.5 font-medium text-acento">
          <MessageCircle size={14} /> Escribir por WhatsApp
        </a>
      </div>
    ) : !estado?.disponible ? (
      <div className="rounded-xl p-4 text-sm" style={{ ...caja, color: "var(--kipu-muted)" }}>
        Kipu Al Día estará disponible muy pronto.
      </div>
    ) : !esAdmin ? (
      <div className="rounded-xl p-4 text-sm" style={{ ...caja, color: "var(--kipu-muted)" }}>
        Solo el administrador de la empresa puede contratar Kipu Al Día.
      </div>
    ) : terminos && (
      <div className="rounded-xl p-5 space-y-4" style={caja}>
        {estado?.confirmar_periodo_iva && (
          <fieldset className="space-y-2">
            <legend className="font-semibold text-texto">¿Declaras el IVA cada mes o cada semestre?</legend>
            <p className="text-xs text-tenue">
              Eres RIMPE Emprendedor y tu empresa está marcada como mensual. Si no estás seguro, revísalo en tu RUC.
            </p>
            {([["MENSUAL", "Cada mes"], ["SEMESTRAL", "Cada semestre (en enero y julio)"]] as const).map(([valor, texto]) => (
              <label key={valor} className="flex items-center gap-2.5 text-sm cursor-pointer text-texto">
                <input type="radio" name="declara-iva" checked={declara === valor} disabled={guardandoIva}
                       onChange={() => setDeclara(valor)} className="w-4 h-4 accent-acento" />
                {texto}
              </label>
            ))}
            {declara === "SEMESTRAL" && (
              <div className="space-y-2 pt-1">
                <p className="text-xs text-tenue">
                  Lo guardaremos en tu empresa: tus reportes y recordatorios de IVA serán semestrales.
                </p>
                <button type="button" onClick={guardarSemestral} disabled={guardandoIva}
                        className="px-4 py-2 rounded-lg text-white font-semibold text-sm inline-flex items-center gap-2 disabled:opacity-50 bg-acento">
                  {guardandoIva && <Loader2 size={14} className="animate-spin" />} Guardar y continuar
                </button>
              </div>
            )}
          </fieldset>
        )}
        {declara !== "SEMESTRAL" && <>
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-acento" size={18} />
          <p className="font-semibold text-texto">Términos del servicio</p>
          <span className="text-xs text-sutil">versión {terminos.version}</span>
        </div>
        <div className="max-h-96 overflow-y-auto rounded-lg p-4 bg-fondo border border-borde">
          <TextoTerminos texto={terminos.texto} />
        </div>

        <label className="flex items-start gap-2.5 text-sm cursor-pointer text-texto">
          <input type="checkbox" checked={acepta || !!estado?.aceptado} disabled={!!estado?.aceptado}
                 onChange={e => setAcepta(e.target.checked)} className="mt-0.5 w-4 h-4 accent-acento" />
          Leí y acepto los términos de Kipu Al Día.
        </label>
        <label className="flex items-start gap-2.5 text-sm cursor-pointer text-texto">
          <input type="checkbox" checked={autoriza || !!estado?.aceptado} disabled={!!estado?.aceptado}
                 onChange={e => setAutoriza(e.target.checked)} className="mt-0.5 w-4 h-4 accent-acento" />
          Autorizo a Kipu a usar mi clave del SRI solo para lo que dice la sección 5
          (declaraciones, descarga de comprobantes y consultas).
        </label>

        <div className="flex flex-col items-center gap-1.5 pt-1">
          <SelectorPeriodo valor={periodo} onCambio={setPeriodo} precios={preciosHoy} corto={corto} />
          {avisoFundador}
          {precio !== null && (
            <p className="text-xs text-sutil">
              {[base !== null ? `$${base.toFixed(2)} + IVA` : null, equivaleAlMes(precio, periodo)]
                .filter(Boolean).join(" · ")}
            </p>
          )}
          {planSemestral && (
            <p className="text-xs text-center text-tenue">
              {periodo === "ANUAL"
                ? "Cubre dos declaraciones semestrales de IVA y tu declaración de renta."
                : "Cubre una declaración semestral de IVA. La renta va incluida desde tu segundo semestre seguido."}
            </p>
          )}
        </div>

        {/* Términos 6.0, sección 6: "Antes de pagar te mostramos cuál es la primera" */}
        {estado?.primera_declaracion && (
          <p className="rounded-lg px-4 py-3 text-sm bg-acento/8 border border-acento/25 text-texto">
            Si pagas hoy, la primera declaración que presentamos es la de{" "}
            <b>IVA del {estado.primera_declaracion.nombre}</b>, que vence el{" "}
            {new Date(`${estado.primera_declaracion.vencimiento}T12:00:00`)
              .toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" })}.
          </p>
        )}

        {/* Tiene Pro: qué pasa con lo que ya pagó */}
        {estado?.cambio_desde_pro && (() => {
          const c = estado.cambio_desde_pro;
          const dias = c.dias_no_usados ?? 0;
          // En la app no se nombra Kipu Pro (reglas de las tiendas): "tu plan actual"
          const tuPlan = ES_APP_NATIVA ? "tu plan actual" : "tu Kipu Pro";
          return (
            <div className="rounded-lg px-4 py-3 text-sm space-y-1 bg-acento/8 border border-acento/25 text-texto">
              <p className="font-semibold">
                {ES_APP_NATIVA ? "Ya tienes un plan activo" : "Tienes Kipu Pro"}: no pierdes lo que ya pagaste
              </p>
              <p className="text-xs text-tenue">
                {c.sin_devolucion
                  ? `A ${tuPlan} le quedan ${dias} día${dias === 1 ? "" : "s"}: es menos de $${c.minimo.toFixed(2)}, así que no hay devolución.`
                  : c.monto_estimado !== null
                    ? <>Cuando se confirme el pago de Al Día cancelamos {tuPlan} y te devolvemos <b>unos ${c.monto_estimado.toFixed(2)}</b> por
                        los {dias} días que no vas a usar{c.metodo === "TARJETA"
                          ? ", a la tarjeta con la que pagaste (se ve en 5 a 10 días hábiles)."
                          : ": te pediremos tu cuenta bancaria y te lo transferimos."}</>
                    : `Cuando se confirme el pago de Al Día cancelamos ${tuPlan} y te devolvemos los días que no vas a usar; te confirmamos el monto por correo.`}
                {ES_APP_NATIVA ? "" : " Kipu Al Día incluye todo lo de Kipu Pro."}
              </p>
            </div>
          );
        })()}

        <button
          type="button"
          onClick={contratar}
          disabled={enviando || faltaPeriodoIva || !(estado?.aceptado || (acepta && autoriza))}
          className="w-full py-3 rounded-lg text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 bg-acento"
        >
          {enviando
            ? <><Loader2 size={16} className="animate-spin" /> Abriendo el pago...</>
            : faltaPeriodoIva ? "Primero dinos cada cuánto declaras el IVA"
            : precio !== null ? `Contratar por $${precio.toFixed(2)} ${unidad}` : "Continuar al pago"}
        </button>
        <p className="text-xs text-center text-sutil">
          Pagas con tarjeta en Stripe. Te enviamos por correo una copia de los términos que aceptaste.
          ¿Prefieres transferencia?{" "}
          <a href={enlaceWhatsAppSoporte("Hola, quiero contratar Kipu Al Día pagando por transferencia.")}
             target="_blank" rel="noopener noreferrer" className="underline text-acento">
            Escríbenos
          </a>.
        </p>
        </>}
      </div>
    )
  );

  const irAContratar = () =>
    document.getElementById("contratar")?.scrollIntoView({ behavior: "smooth", block: "start" });

  // App: Al Día se contrata y se paga como en la web (servicio de un contador,
  // Apple 3.1.3(e)): Stripe se abre en el navegador de la app y vuelve a
  // /volver-a-la-app. La tarjeta y la cancelación siguen por WhatsApp (sin el
  // portal de Stripe, que podría ofrecer otros planes).
  const whatsappPago = enlaceWhatsAppAlDia(empresa?.razon_social);

  // Sin contratar: página de venta (la demo muestra lo que verá después)
  if (!estado?.contratado) {
    return (
      <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-8">
        {error && (
          <p className="text-sm px-3 py-2 rounded-lg text-peligro bg-peligro-suave">
            {error}
          </p>
        )}
        {/* Si tuvo el servicio, su historial se sigue viendo */}
        <PanelCliente soloHistorial />
        {/* Terminó el servicio y la clave espera su borrado: puede borrarla antes */}
        {estado?.clave_se_borra_el && esAdmin && <ClaveSri contratado={false} />}
        {noAplica && (
          <div className="rounded-xl p-4 space-y-2 bg-superficie border border-borde">
            <p className="flex items-center gap-2 font-semibold text-texto">
              <Info size={16} className="shrink-0 text-acento" />
              Kipu Al Día no está disponible para tu empresa
            </p>
            <p className="text-sm text-tenue">{motivoNoAplica}</p>
            {/* En la app no se ofrecen planes (reglas de las tiendas) */}
            <SoloWeb>
              <Link href="/planes" className="inline-flex items-center gap-1.5 text-sm font-medium text-acento">
                Ver Kipu Pro <ArrowRight size={14} />
              </Link>
            </SoloWeb>
          </div>
        )}
        {semestral && avisoSemestral}
        <HeroAlDia sinPrecio={semestral} semestral={planSemestral} precio={precio} base={base} periodo={periodo} onContratar={irAContratar}
                   antes={estado?.fundador?.precios?.[periodo] ? precioNormal : null} aviso={avisoFundador} />
        <DemoAlDia ruc={empresa?.ruc} semestral={planSemestral || empresa?.periodo_iva === "SEMESTRAL"} enProduccion={enProduccion}
                   primera={estado?.primera_declaracion} />
        <ComoFunciona />
        <QueIncluye precioRenta={estado?.precio_renta?.total ?? null} semestral={planSemestral} />
        <Confianza />
        <GarantiaAlDia />
        <Preguntas semestral={planSemestral} />

        <section id="contratar" className="space-y-3 scroll-mt-4">
          <h2 className="text-lg font-bold text-texto">Contratar Kipu Al Día</h2>
          {contratarBloque}
        </section>

        {/* ¿Solo la renta? Kipu Renta (pago único) */}
        <OfertaRenta variante="al-dia" />

        <SoloWeb>
          <p className="text-xs text-center text-sutil">
            <Link href="/planes" className="underline">Ver todos los planes</Link>
          </p>
        </SoloWeb>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-5">
      {/* Encabezado */}
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-acento/15">
          <CalendarCheck className="text-acento" size={20} />
        </div>
        <div>
          <h1 className="text-xl font-bold text-texto">Kipu Al Día</h1>
          <p className="text-sm text-tenue">
            Tú facturas. Nosotros declaramos.
          </p>
        </div>
      </div>

      {error && (
        <p className="text-sm px-3 py-2 rounded-lg text-peligro bg-peligro-suave">
          {error}
        </p>
      )}

      {/* Ya contratado */}
      {estado?.contratado && (
        <div className="rounded-xl p-5 space-y-2" style={caja}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="text-exito" size={18} />
            <p className="font-semibold text-texto">Tienes Kipu Al Día activo</p>
          </div>
          <p className="text-sm text-tenue">
            {estado.cancel_at_period_end ? "Cancelado: el servicio sigue hasta " : "Próximo cobro: "}
            {estado.period_end ? new Date(estado.period_end).toLocaleDateString("es-EC") : "—"}.
            Cualquier duda, escríbenos por WhatsApp de lunes a viernes, de 8:00 a 17:00.
          </p>
          {/* El portal de Stripe ofrece solo los precios normales (términos 5.0) */}
          {estado.es_fundador && (
            <p className="text-sm text-tenue">
              Tienes el <b className="text-texto">precio de fundador</b>: lo mantienes mientras sigas suscrito.
              Para pasar de mensual a anual, o al revés, sin perderlo,{" "}
              <a href={enlaceWhatsAppSoporte("Hola, tengo el precio de fundador de Kipu Al Día y quiero cambiar entre mensual y anual.")}
                 target="_blank" rel="noopener noreferrer" className="underline text-acento">escríbenos</a>.
            </p>
          )}
          {esAdmin && (ES_APP_NATIVA ? (
            // App: sin enlaces de pago; tarjeta, cancelación o pagos, por WhatsApp
            <a href={whatsappPago} target="_blank" rel="noopener noreferrer"
               className="inline-flex items-center gap-1.5 text-sm font-medium text-acento">
              <MessageCircle size={14} /> Escríbenos por WhatsApp para cambiar la tarjeta o cancelar
            </a>
          ) : (
            <button type="button" onClick={gestionarPago} className="text-sm underline text-acento">
              Cambiar tarjeta o cancelar
            </button>
          ))}
        </div>
      )}

      {/* Lo que el equipo de Kipu hace por él: lo que viene y el historial */}
      {estado?.contratado && <PanelCliente />}

      {/* Clave del SRI: con el servicio contratado o mientras espera su borrado, y para el administrador */}
      {(estado?.contratado || estado?.clave_se_borra_el) && esAdmin && <ClaveSri contratado={!!estado?.contratado} />}

      <SoloWeb>
        <p className="text-xs text-center text-sutil">
          <Link href="/planes" className="underline">Volver a Plan y créditos</Link>
        </p>
      </SoloWeb>
    </div>
  );
}
