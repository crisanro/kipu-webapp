"use client";
import { dolares } from "@/lib/dinero";

// Mensual / Anual en las pantallas de planes: /planes (solo web: Pro y Al Día)
// y /al-dia (web y app: solo Al Día). Los montos nunca se escriben aquí: salen
// del Price de Stripe vía backend (GET /suscripcion/precios, /al-dia/estado).

// Quien declara el IVA cada semestre tiene su propio Al Día: SEMESTRAL (un pago cada
// 6 meses) en vez de MENSUAL, o ANUAL con otro precio (/al-dia/estado → semestral).
export type Periodo = "MENSUAL" | "SEMESTRAL" | "ANUAL";

/** "$X al mes", "$X cada 6 meses", "$X al año". */
export const CADA_PERIODO: Record<Periodo, string> = {
  MENSUAL: "al mes", SEMESTRAL: "cada 6 meses", ANUAL: "al año",
};
export const NOMBRE_PERIODO: Record<Periodo, string> = {
  MENSUAL: "Mensual", SEMESTRAL: "Cada 6 meses", ANUAL: "Anual",
};
const MESES_PERIODO: Record<Periodo, number> = { MENSUAL: 1, SEMESTRAL: 6, ANUAL: 12 };

/** "equivale a $13.33 al mes" (null en el mensual: ya es al mes). */
export function equivaleAlMes(total: number, periodo: Periodo): string | null {
  return periodo === "MENSUAL" ? null : `equivale a ${dolares(total / MESES_PERIODO[periodo])} al mes`;
}

export interface PrecioStripe {
  total:     number;          // lo que cobra Stripe, IVA incluido
  base:      number;          // sin IVA
  iva:       number;
  intervalo: string | null;   // month | year
  etiqueta:  string | null;   // p. ej. "Precio de lanzamiento" (metadatos del Price en Stripe)
}

export interface PreciosPlan {
  MENSUAL: PrecioStripe | null;
  ANUAL:   PrecioStripe | null;
  SEMESTRAL?: PrecioStripe | null;   // solo en el Al Día de quien declara cada semestre
}

// Precio de fundador de Al Día (términos 5.0): mientras queden cupos, el backend
// cobra estos Price en vez de los normales (null = no hay o se acabaron).
export interface OfertaFundador {
  cupos:   number;
  quedan:  number;
  precios: PreciosPlan;
}

/** Los precios que se cobran hoy: el de fundador donde lo hay; si no, el normal. */
export function conFundador(normal: PreciosPlan | null | undefined,
                            fundador: OfertaFundador | null | undefined): PreciosPlan | null {
  if (!fundador) return normal ?? null;
  return {
    MENSUAL: fundador.precios.MENSUAL ?? normal?.MENSUAL ?? null,
    ANUAL:   fundador.precios.ANUAL   ?? normal?.ANUAL   ?? null,
  };
}

// Con muchos cupos libres, "quedan 25 de 25" parece que nadie compró: se dice
// "para los primeros 25"; desde CUPOS_A_LA_VISTA o menos, cuántos quedan.
const CUPOS_A_LA_VISTA = 10;

/** "Precio de fundador para los primeros 25 clientes" o "…: quedan solo 3 cupos", y el precio después (nada si en ese periodo no hay). */
export function AvisoFundador({ fundador, normal, periodo, className = "" }: {
  fundador: OfertaFundador | null | undefined;
  normal:   PreciosPlan | null | undefined;
  periodo:  Periodo;
  className?: string;
}) {
  const suyo = fundador?.precios?.[periodo];
  if (!fundador || !suyo) return null;
  const despues = normal?.[periodo]?.total ?? null;
  return (
    <p className={`text-xs font-semibold text-acento ${className}`}>
      {fundador.quedan > CUPOS_A_LA_VISTA
        ? `Precio de fundador para los primeros ${fundador.cupos} clientes`
        : fundador.quedan === 1
          ? "Precio de fundador: queda solo 1 cupo"
          : `Precio de fundador: quedan solo ${fundador.quedan} cupos`}
      {despues !== null && despues > suyo.total
        && ` · después ${dolares(despues)} ${CADA_PERIODO[periodo]}`}
      . Lo mantienes mientras sigas suscrito.
    </p>
  );
}

/** El precio normal tachado, cuando el que se cobra es el de fundador. */
export function PrecioAntes({ antes, ahora }: { antes: number | null | undefined; ahora: number | null }) {
  if (antes == null || ahora === null || antes <= ahora) return null;
  return <s className="text-lg font-semibold text-sutil">{dolares(antes)}</s>;
}

/** Cuánto se ahorra en un año pagando anual frente a 12 meses o 2 semestres (null si falta un precio o no hay ahorro). */
export function ahorroAnual(p: PreciosPlan | null | undefined): number | null {
  const porPartes = p?.SEMESTRAL ? p.SEMESTRAL.total * 2 : p?.MENSUAL ? p.MENSUAL.total * 12 : null;
  if (porPartes === null || !p?.ANUAL) return null;
  const ahorro = Math.round((porPartes - p.ANUAL.total) * 100) / 100;
  return ahorro > 0 ? ahorro : null;
}

/** El periodo pedido si se ofrece; si no, el que sí se ofrece. */
export function periodoDisponible(p: PreciosPlan | null | undefined, pedido: Periodo): Periodo {
  if (!p || p[pedido]) return pedido;
  const otro: Periodo = pedido !== "ANUAL" ? "ANUAL" : p.SEMESTRAL ? "SEMESTRAL" : "MENSUAL";
  return p[otro] ? otro : pedido;
}

export default function SelectorPeriodo({ valor, onCambio, precios, disponibles, corto = "MENSUAL" }: {
  valor:    Periodo;
  onCambio: (p: Periodo) => void;
  // Para apagar la opción que no se ofrece y mostrar el ahorro del anual. Si
  // ninguno se pudo leer (Stripe caído), las dos opciones quedan disponibles.
  precios:  PreciosPlan | null | undefined;
  // Con varias tarjetas (/planes): qué opciones ofrece alguna de ellas. Manda
  // sobre `precios` para apagar; `precios` queda solo para el ahorro.
  disponibles?: Partial<Record<Periodo, boolean>>;
  // La opción que no es anual: SEMESTRAL en el Al Día de quien declara cada semestre
  corto?: "MENSUAL" | "SEMESTRAL";
}) {
  const conocidos = !!(precios?.[corto] || precios?.ANUAL);
  const ahorro    = ahorroAnual(precios);
  const opciones: { id: Periodo; texto: string }[] = [
    { id: corto,   texto: NOMBRE_PERIODO[corto] },
    { id: "ANUAL", texto: ahorro !== null ? `Anual · ahorras ${dolares(ahorro)}` : "Anual" },
  ];

  return (
    <div role="radiogroup" aria-label="Forma de pago"
         className="inline-flex p-1 rounded-xl bg-superficie border border-borde">
      {opciones.map(({ id, texto }) => {
        const activo    = valor === id;
        const apagado   = disponibles ? !disponibles[id] : conocidos && !precios?.[id];
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={activo}
            disabled={apagado}
            onClick={() => onCambio(id)}
            className="px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40"
            style={activo
              ? { background: "var(--kipu-accent)", color: "#fff" }
              : { background: "transparent", color: "var(--kipu-muted)" }}
          >
            {texto}
          </button>
        );
      })}
    </div>
  );
}
