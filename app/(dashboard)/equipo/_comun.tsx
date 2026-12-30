// Piezas compartidas del panel del equipo de Kipu Al Día
export interface Yo { es_superadmin: boolean; es_contador: boolean; nombre: string }

export const ESTADOS: Record<string, { texto: string; color: string }> = {
  PENDIENTE:       { texto: "Pendiente",         color: "var(--kipu-warning)" },
  RESUMEN_ENVIADO: { texto: "Resumen enviado",   color: "var(--kipu-info)" },
  PRESENTADO:      { texto: "Presentada",        color: "var(--kipu-success)" },
  NO_PAGADO:       { texto: "Sin pago: no va",   color: "var(--kipu-danger)" },
};

export function fecha(iso: string | null | undefined): string {
  if (!iso) return "—";
  // Las fechas sin hora (2026-11-30) se leen en hora local para no correrse un día
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return d.toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
}

export function Etiqueta({ estado }: { estado: string }) {
  const e = ESTADOS[estado] ?? { texto: estado, color: "var(--kipu-subtle)" };
  return (
    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
          style={{ color: e.color, background: `color-mix(in srgb, ${e.color} 12%, transparent)` }}>
      {e.texto}
    </span>
  );
}

export function Vence({ dias, estado }: { dias: number; estado: string }) {
  if (estado === "PRESENTADO") return null;
  const color = dias < 0 ? "var(--kipu-danger)" : dias <= 3 ? "var(--kipu-warning)" : "var(--kipu-subtle)";
  const texto = dias < 0 ? `venció hace ${-dias} d` : dias === 0 ? "vence hoy" : `vence en ${dias} d`;
  return <span className="text-xs whitespace-nowrap" style={{ color }}>{texto}</span>;
}

// Hasta cuándo mandar el resumen (backend: al_dia_equipo.resumen_hasta): las horas
// que tiene el cliente para revisarlo y un día para presentar antes del vencimiento
export function ResumenHasta({ hasta, dias }: { hasta: string | null; dias: number | null }) {
  if (!hasta || dias === null) return null;
  const dia = new Date(`${hasta}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "short" });
  const color = dias < 0 ? "var(--kipu-danger)" : dias <= 1 ? "var(--kipu-warning)" : "var(--kipu-subtle)";
  const texto = dias < 0 ? `resumen atrasado: era hasta el ${dia}` : dias === 0 ? "manda el resumen hoy" : `resumen hasta el ${dia}`;
  return <span className="text-xs whitespace-nowrap" style={{ color }}>{texto}</span>;
}

// Compras de un mes de un cliente de Al Día y lo que cubre el precio (del backend:
// config.py, sección Plan Al Día; términos v4, sección 6)
export interface CompraMes {
  periodo: string; electronicas: number; papel: number;
  papel_extra: number; cobro_papel: number;          // en papel después de los incluidos, y su valor
  pasa_compras: boolean; segundo_mes: boolean;       // electrónicas sobre el tope (y el mes anterior también)
  ajuste_mes: number;                                // lo que subiría al mes si toca el ajuste
  // Plan semestral: los límites son por semestre (enero-junio, julio-diciembre)
  semestral?: boolean;
  electronicas_semestre?: number; papel_semestre?: number;   // acumulado del semestre hasta ese mes
  cobro_compras?: number;                                    // electrónicas de más que se cobran en ese mes
}
export interface Limites {
  compras: number; papel: number; precio_papel: number; ajuste: number;
  compras_semestre: number; papel_semestre: number;
}

export function nombreMes(periodo: string, largo = false): string {
  const [anio, mes] = periodo.split("-").map(Number);
  return new Date(anio, mes - 1, 15).toLocaleDateString("es-EC", { month: largo ? "long" : "short" });
}

// Canceló el plan semestral y su servicio termina antes del vencimiento (términos 6.0, sección 9)
export function ServicioTermina({ el }: { el: string | null | undefined }) {
  if (!el) return null;
  const dia = new Date(`${el}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "short" });
  return <span className="text-xs font-semibold text-alerta">su servicio termina el {dia}: preséntala antes</span>;
}

// "2.º semestre 2026: 310/300 compras · 33/30 en papel": cada mes trae el acumulado de su semestre
export function ComprasSemestre({ m, limites }: { m: CompraMes; limites: Limites }) {
  const compras = m.electronicas_semestre ?? 0, papel = m.papel_semestre ?? 0;
  const [anio, mes] = m.periodo.split("-").map(Number);
  return (
    <span className="whitespace-nowrap">
      {mes <= 6 ? "1.er" : "2.º"} semestre {anio}:{" "}
      <span className={compras > limites.compras_semestre ? "font-semibold text-alerta" : undefined}>
        {compras}/{limites.compras_semestre} compras
      </span>
      {" · "}
      <span className={papel > limites.papel_semestre ? "font-semibold text-alerta" : undefined}>
        {papel}/{limites.papel_semestre} en papel
      </span>
    </span>
  );
}

// "nov: 134/100 compras · 12/10 en papel ($2.00 aparte)"
export function ComprasCorto({ m, limites }: { m: CompraMes; limites: Limites }) {
  return (
    <span className="whitespace-nowrap">
      <span className="capitalize">{nombreMes(m.periodo)}</span>:{" "}
      <span className={m.pasa_compras ? "font-semibold text-alerta" : undefined}>
        {m.electronicas}/{limites.compras} compras
      </span>
      {" · "}
      <span className={m.papel_extra > 0 ? "font-semibold text-alerta" : undefined}>
        {m.papel}/{limites.papel} en papel
      </span>
      {m.papel_extra > 0 && ` ($${m.cobro_papel.toFixed(2)} aparte)`}
    </span>
  );
}

export const caja = { background: "var(--kipu-surface)", border: "1px solid var(--kipu-border)" };
export const campo = { background: "var(--kipu-bg)", border: "1px solid var(--kipu-border)", color: "var(--kipu-text)" };
