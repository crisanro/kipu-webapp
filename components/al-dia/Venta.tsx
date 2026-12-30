"use client";
// components/al-dia/Venta.tsx — página de venta de Kipu Al Día (/al-dia sin contratar).
// La demo usa la fecha real del SRI según el RUC y, si la empresa ya factura en
// Kipu, sus ventas reales del mes pasado. Lo demás es ejemplo y se marca así.
// Los extras y la garantía repiten app/legal/kipu_al_dia_v1.md: mantenerlos iguales
// (la garantía la aprobó el dueño el 2026-11-25).
// En la app (reglas de las tiendas) Al Día se vende como el servicio de un
// contador (Apple 3.1.3(e)): con su precio y el pago en Stripe, pero sin nombrar
// Kipu Pro ni Kipu Renta ni listar funciones digitales del sistema.
import { useEffect, useState, type ReactNode } from "react";
import {
  CalendarCheck, CheckCircle2, Clock, FileCheck2, MessageCircle, ShieldCheck, Users, XCircle,
} from "lucide-react";
import api from "@/lib/api";
import { hoyEC, MESES } from "@/lib/fecha";
import { diaVencimiento } from "@/content/datos-tributarios";
import { EtiquetaEjemplo } from "@/components/EjemploPro";
import { ES_APP_NATIVA } from "@/lib/plataforma";
import { dolares } from "@/lib/dinero";
import {
  AL_DIA_COMPRAS_EXTRA, AL_DIA_COMPRAS_MES, AL_DIA_COMPRAS_SEMESTRE, AL_DIA_FISICOS_MES, AL_DIA_FISICOS_SEMESTRE,
  AL_DIA_FISICO_EXTRA,
} from "@/lib/planes";
import { CADA_PERIODO, NOMBRE_PERIODO, type Periodo as PeriodoPago } from "@/components/SelectorPeriodo";

const caja  = { background: "var(--kipu-surface)", border: "1px solid var(--kipu-border)" };
const fechaCorta = (d: Date) => d.toLocaleDateString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric" });

// ── Piezas de la venta: también las usa Kipu Renta (app/(dashboard)/renta/page.web.tsx) ──

/** Recuadro de arriba, con degradado: ícono y nombre del servicio, y lo demás adentro. */
export function CajaHero({ icono, nombre, children }: { icono: ReactNode; nombre: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-2xl p-6 md:p-8 space-y-4"
         style={{
           background: "linear-gradient(135deg, color-mix(in srgb, var(--kipu-accent) 14%, var(--kipu-surface)), var(--kipu-surface))",
           border: "1px solid color-mix(in srgb, var(--kipu-accent) 30%, transparent)",
         }}>
      <div className="flex items-center gap-2 text-acento">
        {icono}
        <span className="text-sm font-semibold">{nombre}</span>
      </div>
      {children}
    </div>
  );
}

/** "Cómo funciona": los pasos, numerados. */
export function PasosNumerados({ pasos }: { pasos: { titulo: string; texto: string }[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-texto">Cómo funciona</h2>
      <ol className="grid sm:grid-cols-2 gap-3">
        {pasos.map((p, i) => (
          <li key={p.titulo} className="rounded-xl p-4 flex gap-3" style={caja}>
            <span className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold text-acento bg-acento-suave">
              {i + 1}
            </span>
            <div>
              <p className="text-sm font-semibold text-texto">{p.titulo}</p>
              <p className="text-xs mt-0.5 text-tenue">{p.texto}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Lista con ✓ (incluido) o ✗ (no incluido). */
export function ListaConMarca({ items, incluido }: { items: string[]; incluido: boolean }) {
  const Marca = incluido ? CheckCircle2 : XCircle;
  return (
    <ul className="space-y-2">
      {items.map((t) => (
        <li key={t} className="flex gap-2 text-sm text-texto">
          <Marca size={15} className="shrink-0 mt-0.5"
                 style={{ color: incluido ? "var(--kipu-success)" : "var(--kipu-subtle)" }} /> {t}
        </li>
      ))}
    </ul>
  );
}

/** Tarjeta de confianza: garantía, quién lo hace, la clave… */
export function TarjetaInfo({ icono, titulo, children }: { icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <div className="rounded-xl p-5 space-y-2" style={caja}>
      <p className="flex items-center gap-2 text-base font-bold text-texto">
        <span className="inline-flex text-acento">{icono}</span> {titulo}
      </p>
      <p className="text-sm text-tenue">{children}</p>
    </div>
  );
}

/** Preguntas frecuentes, desplegables. */
export function ListaPreguntas({ preguntas }: { preguntas: [string, string][] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-texto">Preguntas frecuentes</h2>
      <div className="rounded-xl overflow-hidden" style={caja}>
        {preguntas.map(([p, r], i) => (
          <details key={p} className="group px-4 py-3" style={{ borderTop: i ? "1px solid var(--kipu-border)" : "none" }}>
            <summary className="text-sm font-medium list-none flex items-center justify-between gap-3 text-texto">
              {p}
              <span className="text-lg leading-none transition-transform group-open:rotate-45 text-sutil">+</span>
            </summary>
            <p className="text-sm mt-2 text-tenue">{r}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

// ── Calendario del SRI: el día de vencimiento sale del noveno dígito del RUC ──
// (la tabla está en content/datos-tributarios). Se muestra el día exacto aunque caiga
// en fin de semana: el SRI lo corre al lunes, pero preferimos que declaren antes.

interface Periodo { nombre: string; vence: Date; cerrado: boolean }

/** GET /al-dia/estado → primera_declaracion: la que entra si contrata hoy el plan semestral. */
export interface PrimeraDeclaracion { nombre: string; vencimiento: string }

/** Próxima declaración de IVA y las dos anteriores. */
function calendario(ruc: string | null | undefined, semestral: boolean, primera: PrimeraDeclaracion | null) {
  const [y, m, d] = hoyEC().split("-").map(Number);
  const hoy = new Date(y, m - 1, d);
  const dia = diaVencimiento(ruc ?? "") ?? 28;
  const lista: Periodo[] = [];
  if (semestral) {
    // 1.er semestre se declara en julio; el 2.º, en enero del año siguiente
    for (let a = y - 2; a <= y + 1; a++) {
      lista.push({ nombre: `IVA del primer semestre ${a}`,  vence: new Date(a, 6, dia),     cerrado: true });
      lista.push({ nombre: `IVA del segundo semestre ${a}`, vence: new Date(a + 1, 0, dia), cerrado: true });
    }
  } else {
    for (let k = -4; k <= 1; k++) {
      const p = new Date(y, m - 1 + k, 1);              // mes declarado
      lista.push({ nombre: `IVA de ${MESES[p.getMonth()]}`, vence: new Date(p.getFullYear(), p.getMonth() + 1, dia), cerrado: true });
    }
  }
  lista.sort((a, b) => a.vence.getTime() - b.vence.getTime());
  // La primera incluida es la del periodo en curso (se declara al mes siguiente).
  // El periodo termina el último día del mes anterior a su vencimiento.
  const fin = (p: Periodo) => new Date(p.vence.getFullYear(), p.vence.getMonth(), 0);
  // En el plan semestral la decide el backend: hasta el 5 de enero o julio entra la que vence ese mes.
  const vence = primera ? new Date(`${primera.vencimiento}T00:00:00`) : null;
  const i = Math.max(0, lista.findIndex((p) => vence
    ? p.vence.getFullYear() === vence.getFullYear() && p.vence.getMonth() === vence.getMonth()
    : fin(p) >= hoy));
  const proxima = primera && vence
    ? { nombre: `IVA del ${primera.nombre}`, vence, cerrado: fin({ ...lista[i], vence }) < hoy }
    : { ...lista[i], cerrado: false };
  const anteriores = lista.slice(Math.max(0, i - 2), i).reverse();
  return { proxima, anteriores, hoy, anioRenta: m > 3 ? y - 1 : y - 2 };
}

interface Ventas { mes: string; total: number; iva: number; docs: number }

/** Ventas reales del mes pasado (si la empresa ya factura en producción). */
function useVentasMesPasado(enProduccion: boolean): Ventas | null {
  const [ventas, setVentas] = useState<Ventas | null>(null);
  useEffect(() => {
    if (!enProduccion) return;
    const [y, m] = hoyEC().split("-").map(Number);
    const ini = new Date(y, m - 2, 1), fin = new Date(y, m - 1, 0);
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    let vivo = true;
    api.get(`/api/v1/app/dashboard?fecha_inicio=${iso(ini)}&fecha_fin=${iso(fin)}&sandbox=false`)
      .then((r) => {
        const res = r.data?.data?.resumen;
        if (vivo && res && res.total_documentos > 0) {
          setVentas({ mes: MESES[ini.getMonth()], total: res.importe_total, iva: res.valor_iva, docs: res.total_documentos });
        }
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [enProduccion]);
  return ventas;
}

// ── Encabezado ────────────────────────────────────────────────────────────────
export function HeroAlDia({ precio, base = null, periodo = "MENSUAL", onContratar, antes = null, aviso = null, sinPrecio = false, semestral = false }: {
  precio: number | null; base?: number | null; periodo?: PeriodoPago; onContratar: () => void;
  antes?: number | null;     // precio normal, tachado, si se cobra el de fundador
  aviso?: ReactNode;         // "Precio de fundador: quedan N de 20 cupos"
  sinPrecio?: boolean;       // declara cada semestre y su plan no está a la venta: sin precio ni límites
  semestral?: boolean;       // el plan de quien declara cada semestre: sus límites son por semestre
}) {
  return (
    <CajaHero icono={<CalendarCheck size={18} />} nombre={ES_APP_NATIVA ? "Kipu Al Día · Tu contador" : "Kipu Al Día"}>
      {/* En la app se vende como el servicio de un contador (Apple 3.1.3(e));
          la web conserva su texto */}
      {ES_APP_NATIVA ? (
        <>
          <h1 className="text-2xl md:text-3xl font-extrabold leading-tight text-texto">
            Tú facturas.<br />Tu contador declara.
          </h1>
          <p className="text-sm md:text-base max-w-xl text-tenue">
            Un contador del equipo de Kipu revisa cada mes tus ventas y compras, presenta tus
            declaraciones de IVA y renta en el SRI, revisa tu buzón del SRI y te responde por WhatsApp.
            Tú sigues con tu negocio.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-2xl md:text-3xl font-extrabold leading-tight text-texto">
            Tú facturas.<br />Nosotros declaramos.
          </h1>
          <p className="text-sm md:text-base max-w-xl text-tenue">
            {semestral
              ? "Cada mes revisamos tus ventas y compras. En enero y julio te mandamos el resumen por WhatsApp y presentamos tu declaración semestral de IVA al SRI. Tú sigues con tu negocio."
              : "Cada mes revisamos tus ventas y compras, te mandamos el resumen por WhatsApp y presentamos tus declaraciones de IVA y renta al SRI. Tú sigues con tu negocio."}
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-4 pt-1">
        {sinPrecio ? null : precio !== null ? (
          <div>
            {antes !== null && antes > precio && (
              <s className="text-lg font-semibold mr-2 text-sutil">${antes.toFixed(2)}</s>
            )}
            <span className="text-3xl font-extrabold text-texto">${precio.toFixed(2)}</span>
            <span className="text-sm ml-1.5 text-tenue">
              {CADA_PERIODO[periodo]}, IVA incluido
            </span>
            {/* La base sin IVA, como en /planes */}
            {base !== null && (
              <p className="text-xs mt-0.5 text-sutil">${base.toFixed(2)} + IVA</p>
            )}
            {aviso}
          </div>
        ) : (
          <span className="text-sm text-sutil">
            {NOMBRE_PERIODO[periodo]} · el precio lo ves al pagar
          </span>
        )}
        <button type="button" onClick={onContratar}
                className="px-5 py-2.5 rounded-xl text-white font-semibold text-sm shadow-md transition-all
                           bg-[var(--kipu-accent)] hover:bg-[var(--kipu-accent-h)] active:scale-[0.97]">
          Quiero que declaren por mí
        </button>
      </div>
      {/* Los límites a la vista, junto al precio (lib/planes.ts) */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-texto">
        {[
          // Cada 6 meses, la renta va desde el segundo semestre seguido: no se promete aquí
          `${semestral && periodo !== "ANUAL" ? "IVA semestral presentado" : "IVA y renta presentados"} por ${ES_APP_NATIVA ? "tu contador" : "nosotros"}`,
          ...(sinPrecio ? [] : semestral ? [
            `Hasta ${AL_DIA_COMPRAS_SEMESTRE} compras electrónicas por semestre`,
            `${AL_DIA_FISICOS_SEMESTRE} comprobantes en papel por semestre`,
          ] : [
            `Hasta ${AL_DIA_COMPRAS_MES} compras electrónicas al mes`,
            `${AL_DIA_FISICOS_MES} comprobantes en papel al mes`,
          ]),
        ].map((t) => (
          <li key={t} className="flex items-center gap-1.5">
            <CheckCircle2 size={14} className="shrink-0 text-exito" /> {t}
          </li>
        ))}
      </ul>
      <p className="text-xs text-sutil">
        {/* En la app: el servicio del contador (Apple/Google: servicio profesional,
            no contenido digital), sin nombrar Kipu Pro */}
        {ES_APP_NATIVA ? "Servicio de contadores del equipo de Kipu" : "Incluye todo Kipu Pro"}
        {" · Tu precio no sube mientras sigas suscrito · Cancelas cuando quieras"}
      </p>
    </CajaHero>
  );
}

// ── Demo: así se ve tu Kipu Al Día ────────────────────────────────────────────
export function DemoAlDia({ ruc, semestral, enProduccion, primera = null }: {
  ruc?: string | null; semestral: boolean; enProduccion: boolean;
  primera?: PrimeraDeclaracion | null;   // plan semestral: la calcula el backend (regla del día 5)
}) {
  // Las ventas de un mes no sirven de ejemplo para el resumen de un semestre
  const ventas = useVentasMesPasado(enProduccion && !semestral);
  const { proxima, anteriores, hoy, anioRenta } = calendario(ruc, semestral, primera);
  const diasFaltan = Math.round((proxima.vence.getTime() - hoy.getTime()) / 86400000);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-texto">Así se ve tu Kipu Al Día</h2>
        <EtiquetaEjemplo />
      </div>
      <p className="text-xs -mt-2 text-sutil">
        {ventas
          ? "Con tu fecha de vencimiento del SRI y tus ventas reales del mes pasado. El historial es de ejemplo."
          : "Con tu fecha de vencimiento del SRI. Los valores y el historial son de ejemplo."}
      </p>

      <div className="grid md:grid-cols-2 gap-3">
        {/* Próxima declaración */}
        <div className="rounded-xl p-4 space-y-2" style={caja}>
          <p className="text-xs font-semibold uppercase tracking-wider text-sutil">
            Tu primera declaración si contratas hoy
          </p>
          <p className="text-base font-bold text-texto">{proxima.nombre}</p>
          <p className="text-sm text-tenue">
            Vence el {proxima.vence.getDate()} de {MESES[proxima.vence.getMonth()]}
            {diasFaltan >= 0 && ` · en ${diasFaltan} día${diasFaltan !== 1 ? "s" : ""}`}
          </p>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full"
                style={{
                  color: proxima.cerrado ? "var(--kipu-info)" : "var(--kipu-subtle)",
                  background: proxima.cerrado
                    ? "color-mix(in srgb, var(--kipu-info) 12%, transparent)"
                    : "color-mix(in srgb, var(--kipu-text) 6%, transparent)",
                }}>
            <Clock size={11} />
            {proxima.cerrado ? "En revisión por el equipo de Kipu" : "Lo vamos revisando; al cerrar el periodo te mandamos el resumen"}
          </span>
          <p className="text-xs text-sutil">
            Las de meses anteriores no están incluidas: las presentas tú o, si nos avisas con tiempo,
            las hacemos como extra ($10 por periodo).
          </p>
        </div>

        {/* Resumen por WhatsApp */}
        <div className="rounded-xl p-4 space-y-2" style={caja}>
          <p className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 text-sutil">
            <MessageCircle size={12} /> Resumen que te llega por WhatsApp
          </p>
          <div className="rounded-xl rounded-tl-sm px-3 py-2.5 text-sm leading-relaxed"
               style={{ background: "color-mix(in srgb, #25D366 12%, var(--kipu-surface))", color: "var(--kipu-text)" }}>
            {ventas ? (
              <>
                Hola 👋, te escribe el equipo de Kipu. Revisamos tu {ventas.mes}: emitiste{" "}
                <b>{ventas.docs} comprobante{ventas.docs !== 1 ? "s" : ""}</b> por <b>{dolares(ventas.total)}</b>{" "}
                (IVA cobrado {dolares(ventas.iva)}). Ya restamos el IVA de tus compras y te pasamos el valor
                a pagar. Si está bien, no hagas nada: lo presentamos antes de la fecha límite.
              </>
            ) : (
              <>
                Hola 👋, te escribe el equipo de Kipu. Revisamos tu {semestral ? "semestre" : MESES[(Number(hoyEC().slice(5, 7)) + 10) % 12]}: vendiste <b>{dolares(3240.5)}</b> y
                compraste <b>{dolares(890)}</b>. IVA cobrado {dolares(486.08)} − IVA de tus compras {dolares(133.5)} ={" "}
                <b>{dolares(352.58)} a pagar</b>. Si está bien, no hagas nada: lo presentamos antes de la fecha límite.
                Si algo no cuadra, respóndenos aquí.
              </>
            )}
          </div>
        </div>
      </div>

      {/* Historial */}
      <div className="rounded-xl overflow-hidden" style={caja}>
        <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-3 pb-2 text-sutil">
          Historial
        </p>
        {[
          ...anteriores.map((p) => ({ nombre: p.nombre, fecha: new Date(p.vence.getTime() - 2 * 86400000) })),
          { nombre: `Impuesto a la renta ${anioRenta}`, fecha: new Date(anioRenta + 1, 2, 15) },
        ].map((h) => (
          <div key={h.nombre} className="flex items-center gap-3 px-4 py-2.5 border-t border-borde">
            <CheckCircle2 className="text-exito" size={16} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate text-texto">{h.nombre}</p>
              <p className="text-xs text-sutil">Presentada el {fechaCorta(h.fecha)}</p>
            </div>
            <span className="text-xs font-medium flex items-center gap-1 text-acento">
              <FileCheck2 size={13} /> Comprobante
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Cómo funciona ─────────────────────────────────────────────────────────────
const PASOS = [
  { titulo: "Contratas y guardas tu clave del SRI",
    texto: "Queda cifrada y solo se usa para tus declaraciones. Ves cada vez que alguien la usa." },
  { titulo: "Tú facturas como siempre",
    // En la app sin "sin límite": sería prometer una función digital (reglas de las tiendas)
    texto: `Con Kipu, ${ES_APP_NATIVA ? "como siempre" : "sin límite"}. Tus compras las tomamos de los comprobantes que el SRI tiene a tu nombre.` },
  { titulo: "Te mandamos el resumen por WhatsApp",
    texto: "Lo que vendiste, lo que compraste y cuánto pagar. Tienes 48 horas para revisarlo." },
  { titulo: "Presentamos y te llega el comprobante",
    texto: "Dentro del plazo del SRI. Tú solo pagas el valor que te indicamos, antes de la fecha límite." },
];

export function ComoFunciona() {
  return <PasosNumerados pasos={PASOS} />;
}

// ── Qué incluye y qué no ─────────────────────────────────────────────────────
const INCLUYE = [
  "Declaración de IVA mensual o semestral, dentro del plazo del SRI",
  "Declaración anual de renta, con gastos personales (si estuviste 6 meses o más en el año)",
  `Revisión de tus compras cada mes: hasta ${AL_DIA_COMPRAS_MES} electrónicas (las tomamos del SRI) y ${AL_DIA_FISICOS_MES} en papel`,
  "Revisión de tu RUC: si el SRI te cambia de régimen, te avisamos y ajustamos",
  "Aviso por WhatsApp de cuánto pagar y hasta cuándo",
  "Respuesta a notificaciones del SRI de los periodos que presentamos",
  "Comprobante de cada declaración presentada",
];
const INCLUYE_SEMESTRAL = [
  "Declaración semestral de IVA, dentro del plazo del SRI: una con el pago de 6 meses, dos con el anual",
  "Declaración anual de renta, con gastos personales: con el pago anual, o desde tu segundo semestre seguido si pagas cada 6 meses",
  `Revisión de tus compras cada mes: hasta ${AL_DIA_COMPRAS_SEMESTRE} electrónicas (las tomamos del SRI) y ${AL_DIA_FISICOS_SEMESTRE} en papel por semestre`,
  ...INCLUYE.slice(3),
];
const SISTEMA = [
  "Facturas, notas y retenciones sin límite",
  "Registro de compras y reportes de IVA, renta y ATS",
  "Cuentas por cobrar y pagar, y proformas",
  "Hasta 5 usuarios",
];
// Servicios aparte que se cotizan caso por caso (no son cobros automáticos ni
// Prices de Stripe): sus rangos viven solo aquí. El de papel sale de lib/planes.ts.
const EXTRAS_MENSUAL: [string, string][] = [
  [`Comprobantes de compra en papel, después de los ${AL_DIA_FISICOS_MES} del mes`, `$${AL_DIA_FISICO_EXTRA} cada uno`],
];
const EXTRAS_SEMESTRAL: [string, string][] = [
  [`Compras electrónicas, después de las ${AL_DIA_COMPRAS_SEMESTRE} del semestre`, `$${AL_DIA_COMPRAS_EXTRA} por cada 100 más`],
  [`Comprobantes de compra en papel, después de los ${AL_DIA_FISICOS_SEMESTRE} del semestre`, `$${AL_DIA_FISICO_EXTRA} cada uno`],
];
const EXTRAS_COTIZADOS: [string, string][] = [
  ["Declaraciones de meses anteriores a contratar", "$10 por periodo"],
  ["Sustitutivas de declaraciones que no hicimos nosotros", "$15 cada una"],
  ["Devolución de IVA o de renta", "$40 a $60"],
  ["Actualizar el RUC o ayuda con la firma electrónica", "$10 a $20"],
];

// precioRenta: el de Kipu Renta, del Price de Stripe (GET /al-dia/estado → precio_renta)
export function QueIncluye({ precioRenta = null, semestral = false }: { precioRenta?: number | null; semestral?: boolean }) {
  // En la app sin nombrar Kipu Renta, que la app no vende (la web no pide su precio ahí)
  const extras: [string, string][] = [
    [semestral ? "Renta anual en tu primer semestre, si pagas cada 6 meses"
               : "Renta anual si estuviste menos de 6 meses en el plan",
     precioRenta !== null ? `$${precioRenta.toFixed(2)}` : ES_APP_NATIVA ? "Se cotiza" : "Precio de Kipu Renta"],
    ...(semestral ? EXTRAS_SEMESTRAL : EXTRAS_MENSUAL),
    ...EXTRAS_COTIZADOS,
  ];
  return (
    <section className="grid md:grid-cols-2 gap-3">
      <div className="rounded-xl p-5 space-y-3" style={caja}>
        <h2 className="text-base font-bold text-texto">
          {ES_APP_NATIVA ? "Qué hace tu contador" : "Qué incluye"}
        </h2>
        <ListaConMarca items={semestral ? INCLUYE_SEMESTRAL : INCLUYE} incluido />
        {/* En la app Al Día se vende solo como el servicio del contador (Apple
            3.1.3(e)): sin la lista de funciones digitales que trae, que un
            revisor leería como una compra de funciones fuera de la tienda */}
        {!ES_APP_NATIVA && (
          <>
            <p className="text-xs font-semibold pt-1 text-acento">
              Y además, todo Kipu Pro:
            </p>
            <ul className="space-y-1.5">
              {SISTEMA.map((t) => (
                <li key={t} className="flex gap-2 text-xs text-tenue">
                  <CheckCircle2 size={13} className="shrink-0 mt-0.5 text-acento" /> {t}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="rounded-xl p-5 space-y-3" style={caja}>
        <h2 className="text-base font-bold text-texto">Aparte, solo si lo pides</h2>
        <p className="text-xs text-tenue">
          Antes de empezar te confirmamos el precio y esperamos tu visto bueno. IVA incluido.
        </p>
        <ul className="space-y-2">
          {extras.map(([t, p]) => (
            <li key={t} className="flex items-start justify-between gap-3 text-sm text-texto">
              <span className="flex gap-2">
                <XCircle size={15} className="shrink-0 mt-0.5 text-sutil" /> {t}
              </span>
              <span className="shrink-0 font-medium text-tenue">{p}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs pt-1 text-sutil">
          Para personas naturales no obligadas a llevar contabilidad (régimen general o RIMPE Emprendedor).
        </p>
      </div>
    </section>
  );
}

// ── Garantía y quién lo hace ─────────────────────────────────────────────────
// Garantía aprobada por el dueño el 2026-11-25, igual a la sección 7 de
// app/legal/kipu_al_dia_v1.md (con sus exclusiones y el tope de 12 meses).
export function Confianza() {
  return (
    <section className="grid md:grid-cols-2 gap-3">
      <TarjetaInfo icono={<ShieldCheck size={18} />} titulo="Nuestra garantía">
        Si una declaración que presentamos necesita corregirse, la sustitutiva va por nuestra cuenta. Y si
        por esa corrección el SRI te cobra multa o intereses, te los compensamos con meses gratis de
        Kipu Al Día (hasta 3 al año).
      </TarjetaInfo>
      <TarjetaInfo icono={<Users size={18} />} titulo="Quién lo hace">
        El equipo de Kipu, con experiencia en declaraciones de emprendedores. Una persona revisa cada
        declaración antes de presentarla, y siempre puedes escribirnos por WhatsApp de lunes a viernes,
        de 8:00 a 17:00.
      </TarjetaInfo>
    </section>
  );
}

// ── Garantía de devolución ───────────────────────────────────────────────────
// La sección 9 de los términos de Al Día v3 (app/legal/kipu_al_dia_v3.md en el
// backend) y el recuadro de /planes: mantenerlos iguales.
const VERDE_SUAVE = "color-mix(in srgb, var(--kipu-success) 10%, transparent)";
const VERDE_BORDE = "color-mix(in srgb, var(--kipu-success) 40%, transparent)";

export function GarantiaAlDia() {
  return (
    <section className="rounded-2xl p-6 md:p-8 text-center"
             style={{ background: VERDE_SUAVE, border: `2px solid ${VERDE_BORDE}` }}>
      <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-exito">
        <ShieldCheck size={30} color="white" aria-hidden />
      </div>
      <h2 className="text-xl md:text-2xl font-bold text-texto">
        Te devolvemos el 100%. Sin preguntas.
      </h2>
      <p className="mx-auto mt-2 max-w-xl text-sm md:text-base text-tenue">
        Si no te convence, mientras no te enviemos el primer resumen de tu declaración, la pides en
        app.kipu.ec, en Planes, y te devolvemos todo tu dinero a la misma tarjeta. Sin trámites ni
        explicaciones.
      </p>
      <p className="mx-auto mt-3 max-w-xl text-xs text-sutil">
        Aplica a tu primera compra en Kipu (si ya pagaste Kipu Pro, no aplica), una sola vez por RUC; el
        detalle está en la sección 9 de los términos.
      </p>
    </section>
  );
}

// ── Preguntas frecuentes ─────────────────────────────────────────────────────
const PREGUNTAS: [string, string][] = [
  ["Si contrato hoy, ¿cuál es la primera declaración que hacen?",
   "La del mes en que contratas, que se presenta el mes siguiente. Las de meses anteriores no están incluidas: las presentas tú o, si nos avisas con tiempo, las hacemos como extra ($10 por periodo)."],
  ["¿Cuántas compras incluye?",
   `Hasta ${AL_DIA_COMPRAS_MES} compras electrónicas al mes, que tomamos de los comprobantes que el SRI tiene a tu nombre, y ${AL_DIA_FISICOS_MES} comprobantes de compra en papel, que registramos nosotros. Cada comprobante en papel adicional cuesta $${AL_DIA_FISICO_EXTRA}: mejor pide factura electrónica. Si pasas de ${AL_DIA_COMPRAS_MES} compras electrónicas dos meses seguidos, te escribimos y, con 30 días de aviso, el plan sube $${AL_DIA_COMPRAS_EXTRA} al mes por cada ${AL_DIA_COMPRAS_MES} compras más. Si no estás de acuerdo, cancelas sin costo.`],
  ["¿Y si no estoy de acuerdo con el resumen?",
   "Respóndenos el WhatsApp dentro de las 48 horas y lo corregimos antes de presentar. Si no nos dices nada, lo presentamos con esa información."],
  ["¿El IVA se los pago a ustedes?",
   "No. El impuesto lo pagas tú al SRI; nosotros te avisamos el valor exacto y la fecha límite. A Kipu solo le pagas la mensualidad."],
  ["¿Qué pasa con mi clave del SRI?",
   "Se guarda cifrada y solo se usa para tus declaraciones, descargar tus comprobantes y consultas. Ves cada vez que alguien la usa, y la borramos 30 días después de que termina el servicio, o antes si lo pides."],
  ["¿Puedo cancelar cuando quiera?",
   "Sí, desde Kipu o escribiéndonos. No hay permanencia ni penalidad; el servicio sigue hasta el final del mes que ya pagaste."],
  ["¿Y si me arrepiento?",
   "Mientras no te enviemos el primer resumen de tu declaración, te devolvemos el 100% a la misma tarjeta, sin preguntas. La pides en app.kipu.ec, en Planes. Aplica a tu primera compra en Kipu: si ya pagaste Kipu Pro, no aplica."],
  ["¿Y si un mes no se pudo cobrar?",
   "Te avisamos por WhatsApp y correo. Si al día 5 sigue sin pagarse, ese mes no presentamos y te lo decimos para que lo hagas tú o pagues y lo presentemos."],
  ["¿Para quién es?",
   "Para personas naturales no obligadas a llevar contabilidad, en régimen general o RIMPE Emprendedor. Las sociedades no pueden contratarlo. Si eres obligado a llevar contabilidad o RIMPE Negocio Popular, escríbenos."],
];

// Las que cambian en el plan semestral (términos 6.0, sección 6): mantenerlas iguales
const SEMESTRAL: Record<string, string> = {
  "Si contrato hoy, ¿cuál es la primera declaración que hacen?":
    "Si pagas hasta el 5 de enero o de julio, la que vence ese mes. Si pagas después, la siguiente. Antes de pagar te mostramos cuál es. Las anteriores no están incluidas: las presentas tú o, si nos avisas con tiempo, las hacemos como extra ($10 por periodo).",
  "¿Cuántas compras incluye?":
    `Hasta ${AL_DIA_COMPRAS_SEMESTRE} compras electrónicas por semestre, que tomamos de los comprobantes que el SRI tiene a tu nombre, y ${AL_DIA_FISICOS_SEMESTRE} comprobantes de compra en papel, que registramos nosotros. Si pasas, no te cortamos el servicio: cada 100 electrónicas más, o fracción, cuesta $${AL_DIA_COMPRAS_EXTRA} una sola vez por ese semestre, y cada comprobante en papel adicional, $${AL_DIA_FISICO_EXTRA}. Te avisamos el valor antes y esperamos tu aprobación.`,
  "¿El IVA se los pago a ustedes?":
    "No. El impuesto lo pagas tú al SRI; nosotros te avisamos el valor exacto y la fecha límite. A Kipu solo le pagas tu plan.",
  "¿Puedo cancelar cuando quiera?":
    "Sí, desde Kipu o escribiéndonos. No hay permanencia ni penalidad; el servicio sigue hasta el final del semestre o del año que ya pagaste.",
};
const COBRO_MENSUAL = "¿Y si un mes no se pudo cobrar?";
const COBRO_SEMESTRAL: [string, string] = ["¿Y si no se pudo cobrar la renovación?",
  "Te avisamos por WhatsApp y correo. Si al 5 de enero o de julio sigue sin pagarse, no presentamos la declaración que vence ese mes y te lo decimos para que la hagas tú o pagues y la presentemos."];

// En la app la tarjeta y la cancelación se gestionan por WhatsApp (sin el portal de Stripe)
const EN_LA_APP: Record<string, string> = {
  "¿Puedo cancelar cuando quiera?":
    "Sí, escribiéndonos por WhatsApp. No hay permanencia ni penalidad; el servicio sigue hasta el final del periodo que ya pagaste.",
};

export function Preguntas({ semestral = false }: { semestral?: boolean }) {
  const preguntas = PREGUNTAS.map(([p, r]): [string, string] => {
    if (semestral && p === COBRO_MENSUAL) return COBRO_SEMESTRAL;
    return [p, (ES_APP_NATIVA ? EN_LA_APP[p] : undefined) ?? (semestral ? SEMESTRAL[p] : undefined) ?? r];
  });
  return <ListaPreguntas preguntas={preguntas} />;
}
