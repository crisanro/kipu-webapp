"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { rutas } from "@/lib/rutas";
import Link from "next/link";
import { useLista, useFiltrosUrl, useBusquedaUrl } from "@/lib/useLista";
import { SegmentosDocumentos } from "@/components/shell/BarraPestanas";
import { usePermiso } from "@/hooks/usePermiso";
import SinAcceso from "@/components/SinAcceso";
import { useAuthStore } from "@/store/auth.store";
import { demoRecibidos, resumenRecibidos } from "@/lib/demos";
import { BannerEjemplo, EtiquetaEjemplo } from "@/components/EjemploPro";
import CupoCompras from "@/components/uso-justo/CupoCompras";
import { ES_APP_NATIVA } from "@/lib/plataforma";
import {
  Plus, FileText, Search,
  ChevronDown, ChevronUp, TrendingUp, ArrowUpRight,
  Receipt, ExternalLink, AlertTriangle, CreditCard, Sparkles, CheckCircle2,
} from "lucide-react";
import { useConfirmar } from "@/components/ui/Confirmar";
import Paginacion, { type InfoPaginacion } from "@/components/ui/Paginacion";
import { AvisoRango, AyudaAtajos, BotonActualizar, enPanel, useNavegacionLista, usePeriodo } from "../_comun";
import FilaLista, { GrupoFilas } from "@/components/ui/FilaLista";
import { InsigniaEstado, InsigniaPago } from "@/components/ui/InsigniaEstado";
import { EsqueletoFilas } from "@/components/ui/Esqueleto";
import Vacio, { VacioError } from "@/components/ui/Vacio";
import BotonFlotante from "@/components/ui/BotonFlotante";
import PeriodoFechas, { etiquetaPeriodo } from "@/components/ui/PeriodoFechas";
import TirarParaRefrescar from "@/components/ui/TirarParaRefrescar";
import { Entrada } from "@/components/ui/Campo";
import Boton from "@/components/ui/Boton";
import { tipoComprobante } from "@/lib/estados";
import PanelDetalle from "@/components/ui/PanelDetalle";
import { cn } from "@/components/ui/cn";
import DetalleRecibido, {
  InsigniaIa, RUTA_DESCRIBIR_NEGOCIO, estadoIaVisible, type ClasificacionIa, type EstadoIa,
} from "./ver/components/DetalleRecibido";
import { dosDecimales, montoEC, numeroEC } from "@/lib/dinero";

// "Confirmar las sugeridas" (GET /recibidos/sugeridas): lo calcula Kipu. corte: solo
// se confirman las que ya estaban sugeridas a esa hora (no las que lleguen después).
interface Sugeridas {
  cantidad: number; deducibles: number; con_credito: number; activo_fijo: number;
  total: number; tope: number; corte: string;
}

function plural(n: number, uno: string, varios: string) {
  return `${numeroEC(n)} ${n === 1 ? uno : varios}`;
}
import api from "@/lib/api";
import { useAvisos } from "@/components/ui/Avisos";
import { detalleError } from "@/lib/errores";

// ── Tipos ──────────────────────────────────────────────────────────────────────
interface DocRecibido {
  id:                     string;
  razon_social_proveedor: string;
  tipo_doc:               string;
  numero_doc:             string;
  fecha_emision:          string;
  subtotal_base:          number;
  valor_iva_total:        number;
  importe_total:          number;
  deducible_renta:        boolean;
  credito_tributario_iva: boolean;
  estado_pago:            string | null;
  notas:                  string | null;
  fuente:                 string;
  estado_ia?:             EstadoIa | null;   // solo con la IA clasificando las compras
  fuente_clasificacion?:  string | null;     // IA o REGLA: el texto de "Sugerida por…"
}

/** La insignia de la IA de una fila (las de ejemplo no traen estado_ia). */
function InsigniaIaDe({ doc, ia }: { doc: object; ia: ClasificacionIa | null }) {
  const d = doc as Pick<DocRecibido, "estado_ia" | "fuente_clasificacion">;
  return <InsigniaIa estado={estadoIaVisible(d.estado_ia, ia)} fuente={d.fuente_clasificacion} />;
}

interface Bloque { cantidad?: number; subtotal: number; iva: number; total: number }

interface Resumen {
  total_documentos:       number;
  importe_total:          number;   // neto: compras − notas de crédito
  total_deducible:        number;
  iva_credito_tributario: number;
  // El backend los manda desde 2026-11-19 (el ejemplo sin datos no los trae)
  compras?:       Bloque;
  notas_credito?: Bloque;
  neto?:          Bloque;
  retenciones?:   { cantidad: number; total: number; iva: number; renta: number; otros: number };
}

const UMBRAL_BANCARIZACION = 500.00;

const TIPO_COLOR: Record<string, { color: string; bg: string }> = {
  FAC: { color: "var(--kipu-muted)", bg: "color-mix(in srgb, var(--kipu-muted) 10%, transparent)" },
  NVE: { color: "var(--kipu-muted)", bg: "color-mix(in srgb, var(--kipu-muted) 10%, transparent)" },
  LIQ: { color: "#22d3ee", bg: "color-mix(in srgb, #22d3ee 10%, transparent)" },
  NCR: { color: "var(--kipu-muted)", bg: "color-mix(in srgb, var(--kipu-muted) 10%, transparent)" },
  NDB: { color: "#fb923c", bg: "color-mix(in srgb, #fb923c 10%, transparent)" },
  RET: { color: "var(--kipu-info)", bg: "color-mix(in srgb, var(--kipu-info) 10%, transparent)" },
};

const FUENTE_COLOR: Record<string, { color: string; bg: string }> = {
  XML:    { color: "var(--kipu-accent)", bg: "color-mix(in srgb, var(--kipu-accent) 10%, transparent)" },
  FISICO: { color: "var(--kipu-warning)", bg: "color-mix(in srgb, var(--kipu-warning) 10%, transparent)" },
  API:    { color: "#22d3ee", bg: "color-mix(in srgb, #22d3ee 10%, transparent)" },
};

// ── Componente Insignia de Bancarización ────────────────────────────────────────
function BadgeBancarizacion({ doc }: { doc: DocRecibido }) {
  const requiereBancarizacion = 
    ["FAC", "NDB"].includes(doc.tipo_doc) && 
    doc.importe_total > UMBRAL_BANCARIZACION;

  if (!requiereBancarizacion) return null;

  return (
    <div className="relative group inline-block">
      <span
        className="text-[10px] px-1.5 py-0.5 rounded font-semibold flex items-center gap-1 cursor-help"
        style={{
          color: "var(--kipu-warning)",
          background: "color-mix(in srgb, var(--kipu-warning) 12%, transparent)",
          border: "1px solid color-mix(in srgb, var(--kipu-warning) 30%, transparent)",
        }}
      >
        <CreditCard size={10} /> {">"} $500 Bancarizable
      </span>

      {/* Tooltip explicativo al pasar el mouse */}
      <div 
        className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2.5 rounded-lg text-[11px] leading-tight shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity z-50 text-left"
        style={{
          background: "var(--kipu-surface)",
          border: "1px solid color-mix(in srgb, var(--kipu-warning) 40%, transparent)",
          color: "var(--kipu-text)",
        }}
      >
        <p className="font-bold flex items-center gap-1 mb-1 text-alerta">
          <AlertTriangle size={12} /> Requiere Bancarización (Art. 103 LRTI)
        </p>
        <p className="text-sutil">
          Al superar $500.00, debe pagarse mediante el sistema financiero (transferencia, tarjeta o cheque) para ser deducible de Renta y conservar el Crédito Tributario de IVA.
        </p>
        {/* Triángulo indicador del tooltip */}
        <div 
          className="absolute top-full left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent border-t-4"
          style={{ borderTopColor: "var(--kipu-surface)" }}
        />
      </div>
    </div>
  );
}

// ── Box expandido ──────────────────────────────────────────────────────────────
function DocExpandido({ doc, onVerDetalle }: { doc: DocRecibido; onVerDetalle: () => void }) {
  const requiereBanc = ["FAC", "NDB"].includes(doc.tipo_doc) && doc.importe_total > UMBRAL_BANCARIZACION;
  // Esperando a la IA (o a que la revises): sin marcas todavía, no es que "no aplique"
  const sinMarca = doc.estado_ia && doc.estado_ia !== "SUGERIDA" ? "Pendiente" : "No aplica";

  return (
    <div className="border-t border-borde bg-texto/2"
    >
      <div className="px-4 py-3 grid grid-cols-3 gap-2">
        <div
          className="rounded-lg p-2.5 text-center bg-texto/4"
        >
          <p className="text-[10px] mb-1" style={{ color: "var(--kipu-subtle)" }}>Base sin IVA</p>
          <p className="text-sm font-bold text-texto">${dosDecimales(doc.subtotal_base)}</p>
        </div>
        <div
          className="rounded-lg p-2.5 text-center bg-texto/4"
        >
          <p className="text-[10px] mb-1" style={{ color: "var(--kipu-subtle)" }}>IVA</p>
          <p className="text-sm font-bold text-texto">${dosDecimales(doc.valor_iva_total)}</p>
        </div>
        <div
          className="rounded-lg p-2.5 text-center bg-texto/4"
        >
          <p className="text-[10px] mb-1" style={{ color: "var(--kipu-subtle)" }}>Total</p>
          <p className="text-sm font-bold text-texto">${dosDecimales(doc.importe_total)}</p>
        </div>
      </div>

      <div className="px-4 pb-3 grid grid-cols-2 gap-2">
        <div
          className="rounded-lg p-2.5 text-center"
          style={{
            background: doc.deducible_renta
              ? "color-mix(in srgb, var(--kipu-success) 5%, transparent)"
              : "color-mix(in srgb, var(--kipu-text) 4%, transparent)",
            border: doc.deducible_renta
              ? "1px solid color-mix(in srgb, var(--kipu-success) 20%, transparent)"
              : "1px solid var(--kipu-border)",
          }}
        >
          <p className="text-[10px] mb-1" style={{ color: "var(--kipu-subtle)" }}>Deducible renta</p>
          <p
            className="text-xs font-bold"
            style={{ color: doc.deducible_renta ? "var(--kipu-success)" : "var(--kipu-subtle)" }}
          >
            {doc.deducible_renta ? `$${dosDecimales(doc.subtotal_base)}` : sinMarca}
          </p>
        </div>
        <div
          className="rounded-lg p-2.5 text-center"
          style={{
            background: doc.credito_tributario_iva
              ? "color-mix(in srgb, var(--kipu-info) 5%, transparent)"
              : "color-mix(in srgb, var(--kipu-text) 4%, transparent)",
            border: doc.credito_tributario_iva
              ? "1px solid color-mix(in srgb, var(--kipu-info) 20%, transparent)"
              : "1px solid var(--kipu-border)",
          }}
        >
          <p className="text-[10px] mb-1" style={{ color: "var(--kipu-subtle)" }}>Crédito trib. IVA</p>
          <p
            className="text-xs font-bold"
            style={{ color: doc.credito_tributario_iva ? "var(--kipu-info)" : "var(--kipu-subtle)" }}
          >
            {doc.credito_tributario_iva ? `$${dosDecimales(doc.valor_iva_total)}` : sinMarca}
          </p>
        </div>
      </div>

      {requiereBanc && (
        <div 
          className="mx-4 mb-3 p-2.5 rounded-lg flex items-start gap-2 text-xs bg-alerta/8 border border-alerta/25 text-alerta"
        >
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <p>
            <strong>Atención:</strong> Al superar $500.00, asegúrate de conservar el comprobante bancario (transferencia o cheque) para respaldar la deducibilidad ante el SRI.
          </p>
        </div>
      )}

      {["FAC", "LIQ"].includes(doc.tipo_doc) && doc.estado_pago && (
        <div
          className="mx-4 mb-3 flex items-center justify-between rounded-lg px-3 py-2 bg-texto/4"
        >
          <div className="flex items-center gap-2">
            <Receipt className="text-sutil" size={12} />
            <span className="text-xs text-sutil">Pago proveedor</span>
          </div>
          <InsigniaPago estado={doc.estado_pago} />
        </div>
      )}

      <div className="mx-4 mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0"
            style={{
              color: FUENTE_COLOR[doc.fuente]?.color ?? "var(--kipu-muted)",
              background: FUENTE_COLOR[doc.fuente]?.bg ?? "color-mix(in srgb, var(--kipu-text) 8%, transparent)",
            }}
          >
            {doc.fuente}
          </span>
          {doc.notas && (
            <p className="text-xs italic truncate text-sutil">{doc.notas}</p>
          )}
        </div>
        <button
          onClick={e => { e.stopPropagation(); onVerDetalle(); }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 bg-acento-suave text-acento border border-acento/25"
        >
          Ver ítems y detalle <ExternalLink size={11} />
        </button>
      </div>
    </div>
  );
}

// ── Página principal ───────────────────────────────────────────────────────────
export default function FacturasRecibidasPage() {
  const puedeVer = usePermiso("documentos_recibidos");
  const router = useRouter();

  // Búsqueda y página en la URL: al volver de un comprobante la lista queda igual
  // sel: la compra abierta en el panel de la derecha (compu, 1280 px o más)
  const [filtros, cambiarFiltros] = useFiltrosUrl({ q: "", page: "1", sel: "" });
  const queryActivo = filtros.q;
  const page        = Math.max(1, Number(filtros.page) || 1);
  const irAPagina   = (n: number) => cambiarFiltros({ page: String(n) });
  const [query, cambiarQuery] = useBusquedaUrl("q", { page: "" });   // se busca 400 ms después
  const periodo = usePeriodo("recibidos", () => irAPagina(1));

  // Con Plan Pro, o con el plan gratis encendido (importar recibidas es para todos)
  const tieneSub = useAuthStore((s) => !!(s.empresa?.suscripcion_activa || s.empresa?.emision_gratis));
  const [expandido, setExpandido]     = useState<string | null>(null);
  const [resumenOpen, setResumenOpen] = useState(false);

  // Lista paginada (25) con su resumen: con caché, al volver aparece al instante
  // y se actualiza por detrás (lib/useLista.ts)
  const params = new URLSearchParams();
  if (periodo.inicio) params.append("fecha_inicio", periodo.inicio);
  if (periodo.fin)    params.append("fecha_fin",    periodo.fin);
  if (queryActivo)    params.append("q",            queryActivo);
  params.append("page", String(page));
  params.append("limit", "25");
  // Mientras la IA clasifica al instante, se vuelve a pedir sola hasta que termina
  const lista = useLista<{ data?: DocRecibido[]; resumen?: Resumen | null; pagination?: InfoPaginacion | null;
                           clasificacion_ia?: ClasificacionIa | null }>(
    periodo.valido ? `/api/v1/app/recibidos?${params}` : null,
    { refrescarMientras: (d) => !!d?.clasificacion_ia?.analizando });
  const ia         = lista.datos?.clasificacion_ia ?? null;
  const docs       = lista.datos?.data ?? [];

  // "Clasificar con IA": manda ya las compras por clasificar (lo mismo que al registrar una)
  const avisos = useAvisos();
  const [clasificando, setClasificando] = useState(false);
  const porClasificar = docs.filter(d => d.estado_ia === "POR_CLASIFICAR").length;
  const verClasificar = !!ia?.activa && !ia.sin_contexto && !ia.analizando && porClasificar > 0;
  const clasificarConIa = async () => {
    setClasificando(true);
    try {
      await api.post("/api/v1/app/recibidos/clasificar-ia");
      await lista.recargar();   // llega "analizando" y la lista se refresca sola hasta que termina
    } catch (e) {
      avisos.error(detalleError(e, "No pudimos clasificar tus compras. Intenta de nuevo."));
    } finally {
      setClasificando(false);
    }
  };
  // "Confirmar las sugeridas": las que la IA o una regla clasificaron en el período,
  // de una vez (no crea reglas de proveedor; las sin marcas se siguen revisando una por una)
  const confirmar = useConfirmar();
  const rangoSugeridas = periodo.valido && periodo.inicio && periodo.fin
    ? `/api/v1/app/recibidos/sugeridas?fecha_inicio=${periodo.inicio}&fecha_fin=${periodo.fin}` : null;
  const sugeridas = useLista<Sugeridas>(tieneSub ? rangoSugeridas : null,
    { refrescarMientras: () => !!lista.datos?.clasificacion_ia?.analizando });
  const sug = sugeridas.datos ?? null;
  const [confirmando, setConfirmando] = useState(false);
  const confirmarSugeridas = async () => {
    if (!sug) return;
    const marcas = [plural(sug.deducibles, "deducible", "deducibles"),
                    plural(sug.con_credito, "con crédito de IVA", "con crédito de IVA"),
                    ...(sug.activo_fijo ? [plural(sug.activo_fijo, "activo fijo", "activos fijos")] : [])];
    const ok = await confirmar({
      titulo:  `¿Confirmar ${plural(sug.cantidad, "compra sugerida", "compras sugeridas")}?`,
      mensaje: <>
        {marcas.join(", ")} · ${montoEC(sug.total)} en total. Quedan como revisadas por ti con las
        marcas que tienen: no cambia ninguna. Si tienes dudas con alguna, ábrela y revísala antes.
        {sug.cantidad > sug.tope && <> Se confirman las primeras {numeroEC(sug.tope)}; luego puedes confirmar el resto.</>}
      </>,
      textoConfirmar: "Confirmar",
    });
    if (!ok) return;
    setConfirmando(true);
    try {
      const r = await api.post("/api/v1/app/recibidos/confirmar-sugeridas",
                               { fecha_inicio: periodo.inicio, fecha_fin: periodo.fin, corte: sug.corte });
      avisos.exito(r.data.mensaje);
      await Promise.all([lista.recargar(), sugeridas.recargar()]);
    } catch (e) {
      avisos.error(detalleError(e, "No pudimos confirmar las compras. Intenta de nuevo."));
    } finally {
      setConfirmando(false);
    }
  };

  const resumen    = lista.datos?.resumen ?? null;
  const pagination = lista.datos?.pagination ?? null;
  const loading    = lista.cargando;

  const irARegistrar = () => router.push("/documentos/recibidos/nueva");

  // ── Compu: panel de detalle y atajos de teclado ──────────────────────────────
  // (con los ejemplos del plan no hay panel ni atajos: docs viene vacío)
  const sel = filtros.sel;
  const { buscadorRef, marcada, setMarcada, refFila } = useNavegacionLista({
    ids:        docs.map(d => d.id),
    sel,
    cambiarSel: (id) => cambiarFiltros({ sel: id }),
    rutaDe:     rutas.recibido,
    nuevo:      irARegistrar,
    textoNuevo: "Registrar compra",
    alEscapar:  () => { if (!expandido) return false; setExpandido(null); return true; },
  });

  if (!puedeVer) return <SinAcceso />;

  // Sin Plan Pro y sin compras propias: ejemplos para ver cómo funciona
  const esDemo    = !loading && !lista.fallo && !tieneSub && docs.length === 0 && !queryActivo;
  const filtrados = esDemo ? demoRecibidos() : docs;
  const resumenV: Resumen | null = esDemo ? resumenRecibidos(demoRecibidos()) : resumen;
  const verDetalle = (id: string) => { if (esDemo && ES_APP_NATIVA) return; router.push(esDemo ? "/planes" : rutas.recibido(id)); };

  const docSel = docs.find(d => d.id === sel);

  return (
    <div className={cn(sel && "xl:flex xl:items-start")}>
    <div className="min-w-0 flex-1 space-y-5 p-4 md:p-6">
      <SegmentosDocumentos />
      {/* Encabezado: en el celular el título ya está en la barra superior */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto hidden lg:block">
          <h1 className="text-xl font-bold text-texto">Documentos recibidos</h1>
          <p className="text-sm text-sutil">{resumenV ? `${resumenV.total_documentos} en el período` : "—"}</p>
        </div>
        <PeriodoFechas inicio={periodo.inicio} fin={periodo.fin} onCambio={periodo.cambiar} className="mr-auto lg:mr-0" />
        <BotonActualizar onClick={() => void lista.recargar()} deshabilitado={!periodo.valido}
                         girando={lista.actualizando} />
        <Boton onClick={irARegistrar} icono={<Plus size={16} />} className="hidden lg:inline-flex">Registrar</Boton>
      </div>

      {/* Plan gratis: cuando quedan pocas compras o ya no quedan */}
      {!esDemo && <CupoCompras variante="lista" />}

      <Entrada
        teclado="buscar"
        value={query}
        onChange={e => cambiarQuery(e.target.value)}
        placeholder="Buscar por proveedor o número…"
        aria-label="Buscar compras"
        prefijo={<Search size={16} />}
        ref={buscadorRef}
      />

      <AvisoRango valido={periodo.valido} />

      {/* Con la IA y el negocio descrito: a la vista, y cómo cambiarlo */}
      {ia?.activa && !ia.falta_descripcion && ia.descripcion && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-sutil">
          <Sparkles size={13} className="shrink-0 text-info" aria-hidden />
          <span className="min-w-0 truncate">La IA clasifica tus compras según tu negocio: «{ia.descripcion}»</span>
          <span aria-hidden>·</span>
          <Link href={RUTA_DESCRIBIR_NEGOCIO} className="shrink-0 font-medium text-acento underline">Cambiar</Link>
        </p>
      )}

      {/* Compras esperando a la IA: clasificarlas ya */}
      {verClasificar && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-info/20 bg-info-suave p-3 text-sm">
          <Sparkles size={16} className="shrink-0 text-info" aria-hidden />
          <p className="min-w-0 flex-1 text-texto">
            {porClasificar === 1 ? "1 compra está" : `${porClasificar} compras están`} por clasificar.
          </p>
          <Boton tamano="sm" onClick={() => void clasificarConIa()} cargando={clasificando}
                 icono={<Sparkles size={14} />}>
            Clasificar con IA
          </Boton>
        </div>
      )}

      {/* Sugeridas por la IA o por una regla en el período: confirmarlas de una vez */}
      {!esDemo && sug && sug.cantidad > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-superficie p-3 text-sm">
          <CheckCircle2 size={16} className="shrink-0 text-exito" aria-hidden />
          <p className="min-w-0 flex-1 text-texto">
            {sug.cantidad === 1 ? "1 compra está sugerida" : `${numeroEC(sug.cantidad)} compras están sugeridas`} por
            Kipu en este período. Si las marcas están bien, confírmalas de una vez.
          </p>
          <Boton tamano="sm" variante="secundario" onClick={() => void confirmarSugeridas()} cargando={confirmando}>
            Confirmar sugeridas
          </Boton>
        </div>
      )}

      {/* Con la IA: sin el negocio contado (descripción o qué compra) no se clasifica nada
          (sin_contexto); con solo lo que compra, se pide la descripción para clasificar mejor */}
      {ia?.activa && ia.falta_descripcion && (
        <div className="flex items-start gap-3 rounded-xl border border-info/20 bg-info-suave p-3 text-sm">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-info" aria-hidden />
          <p className="min-w-0 flex-1 text-texto">
            {ia.sin_contexto
              ? "Tus compras no se están clasificando con IA: cuéntanos a qué se dedica tu negocio y Kipu las clasifica."
              : "Cuéntanos a qué se dedica tu negocio: así Kipu clasifica mejor tus compras con IA."}
          </p>
          <Link href={RUTA_DESCRIBIR_NEGOCIO} className="shrink-0 font-medium text-acento underline">Completar</Link>
        </div>
      )}

      {/* La IA está encendida pero la empresa no tiene Pro: solo en la web (la app no vende) */}
      {ia?.sin_plan && !ES_APP_NATIVA && !esDemo && (
        <div className="flex items-start gap-3 rounded-xl border border-borde bg-superficie p-3 text-sm">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-sutil" aria-hidden />
          <p className="min-w-0 flex-1 text-tenue">
            Tus compras no se clasifican solas. Con Kipu Pro, la IA de Kipu las clasifica apenas llegan:
            deducibles, crédito de IVA y activos fijos.
          </p>
          <Link href="/planes" className="shrink-0 font-medium text-acento underline">Ver planes</Link>
        </div>
      )}

      {esDemo && (
        <BannerEjemplo
          texto="Así se ven tus compras con el Plan Pro: las cargas desde el XML o desde el SRI con la extensión, y Kipu separa lo deducible y el IVA que puedes usar como crédito."
          textoApp="Así se ven tus compras: las cargas desde el XML y Kipu separa lo deducible y el IVA que puedes usar como crédito."
        />
      )}

      {/* Resumen Fiscal */}
      {resumenV && resumenV.total_documentos > 0 && (
        <div
          className="rounded-xl overflow-hidden bg-superficie border border-borde"
        >
          <button
            onClick={() => setResumenOpen(!resumenOpen)}
            className="w-full flex items-center justify-between px-4 py-3 transition-colors"
          >
            <div className="flex items-center gap-2">
              <TrendingUp className="text-exito" size={15} />
              <span className="text-sm font-semibold text-texto">Resumen fiscal</span>
              <span className="text-xs text-sutil">{periodo.inicio} → {periodo.fin}</span>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs hidden sm:block text-tenue">
                Compras netas <span className="font-medium text-texto">${dosDecimales(resumenV.importe_total)}</span>
              </span>
              <span className="text-xs hidden sm:block text-tenue">
                Ded. <span className="font-medium text-exito">${dosDecimales(resumenV.total_deducible)}</span>
              </span>
              <span className="text-xs hidden sm:block text-tenue">
                CT IVA <span className="font-medium text-info">${dosDecimales(resumenV.iva_credito_tributario)}</span>
              </span>
              {resumenOpen ? <ChevronUp className="text-sutil" size={16} /> : <ChevronDown className="text-sutil" size={16} />}
            </div>
          </button>

          {resumenOpen && (
            <div className="px-4 pb-4 pt-3 space-y-3 border-t-2 border-borde">
              {resumenV.compras && resumenV.notas_credito && resumenV.neto && (
                <div className="rounded-xl overflow-x-auto border border-borde">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-sutil">
                        <th className="text-left font-medium px-3 py-2"></th>
                        <th className="text-right font-medium px-3 py-2">Subtotal</th>
                        <th className="text-right font-medium px-3 py-2">IVA</th>
                        <th className="text-right font-medium px-3 py-2">Total</th>
                      </tr>
                    </thead>
                    <tbody className="text-texto">
                      <tr className="border-t border-borde">
                        <td className="px-3 py-2">
                          Compras <span className="text-sutil">({resumenV.compras.cantidad})</span>
                        </td>
                        <td className="text-right px-3 py-2">${dosDecimales(resumenV.compras.subtotal)}</td>
                        <td className="text-right px-3 py-2">${dosDecimales(resumenV.compras.iva)}</td>
                        <td className="text-right px-3 py-2">${dosDecimales(resumenV.compras.total)}</td>
                      </tr>
                      <tr className="border-t border-borde text-peligro">
                        <td className="px-3 py-2">
                          Notas de crédito <span className="text-sutil">({resumenV.notas_credito.cantidad}, restan)</span>
                        </td>
                        <td className="text-right px-3 py-2">−${dosDecimales(resumenV.notas_credito.subtotal)}</td>
                        <td className="text-right px-3 py-2">−${dosDecimales(resumenV.notas_credito.iva)}</td>
                        <td className="text-right px-3 py-2">−${dosDecimales(resumenV.notas_credito.total)}</td>
                      </tr>
                      <tr className="font-bold border-t-2 border-borde">
                        <td className="px-3 py-2">Compras netas</td>
                        <td className="text-right px-3 py-2">${dosDecimales(resumenV.neto.subtotal)}</td>
                        <td className="text-right px-3 py-2">${dosDecimales(resumenV.neto.iva)}</td>
                        <td className="text-right px-3 py-2">${dosDecimales(resumenV.neto.total)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              <div className={`grid grid-cols-1 gap-3 ${resumenV.retenciones ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                <div
                  className="rounded-xl p-4 text-center bg-exito/5 border border-exito/10"
                >
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--kipu-subtle)" }}>Deducible renta</p>
                  <p className="text-lg font-bold text-exito">${dosDecimales(resumenV.total_deducible)}</p>
                  <p className="text-[10px] mt-1" style={{ color: "var(--kipu-subtle)" }}>base sin IVA, menos notas de crédito</p>
                </div>
                <div
                  className="rounded-xl p-4 text-center bg-info/5 border border-info/10"
                >
                  <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--kipu-subtle)" }}>Crédito trib. IVA</p>
                  <p className="text-lg font-bold text-info">${dosDecimales(resumenV.iva_credito_tributario)}</p>
                  <p className="text-[10px] mt-1" style={{ color: "var(--kipu-subtle)" }}>IVA recuperable, menos notas de crédito</p>
                </div>
                {resumenV.retenciones && (
                  <div
                    className="rounded-xl p-4 text-center bg-superficie/60 border border-borde"
                  >
                    <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--kipu-subtle)" }}>Te retuvieron</p>
                    <p className="text-lg font-bold text-texto">${dosDecimales(resumenV.retenciones.total)}</p>
                    <p className="text-[10px] mt-1" style={{ color: "var(--kipu-subtle)" }}>
                      {resumenV.retenciones.cantidad} retenciones · IVA ${dosDecimales(resumenV.retenciones.iva)} · renta ${dosDecimales(resumenV.retenciones.renta)}
                    </p>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-center" style={{ color: "var(--kipu-subtle)" }}>
                Es la suma de tus documentos. Tu declaración de IVA (formulario 104) armada casillero por
                casillero y revisada está en{" "}
                <Link href="/reportes" className="underline text-acento">Reportes</Link>.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Lista */}
      {loading ? (
        <EsqueletoFilas filas={8} />
      ) : lista.fallo ? (
        <VacioError que="tus compras" onReintentar={lista.recargar} />
      ) : filtrados.length === 0 ? (
        queryActivo ? (
          <Vacio icono={Search} titulo="Nada coincide con la búsqueda"
                 descripcion="Prueba con otro proveedor, número u otro período." />
        ) : (
          <Vacio icono={FileText} titulo="Sin compras en este período"
                 descripcion="Registra las facturas de tus proveedores para llevar tu IVA y tus gastos."
                 accion={<Boton onClick={irARegistrar} icono={<Plus size={16} />}>Registrar compra</Boton>} />
        )
      ) : (
        <>
        {/* Celular: tocar la fila abre el comprobante; deslizar hacia abajo actualiza */}
        <TirarParaRefrescar alRefrescar={lista.recargar} className="md:hidden">
          <GrupoFilas>
            {filtrados.map(doc => {
              return (
                <FilaLista
                  key={doc.id}
                  onClick={() => verDetalle(doc.id)}
                  titulo={<>{doc.razon_social_proveedor}{esDemo && <> <EtiquetaEjemplo /></>}</>}
                  subtitulo={`${tipoComprobante(doc.tipo_doc).corta} ${doc.numero_doc} · ${etiquetaPeriodo(doc.fecha_emision, doc.fecha_emision)}`}
                  fin={`$${dosDecimales(doc.importe_total)}`}
                  finAbajo={
                    <span className="flex flex-wrap justify-end gap-1">
                      <InsigniaIaDe doc={doc} ia={ia} />
                      {doc.deducible_renta && <InsigniaEstado tono="exito">Deducible</InsigniaEstado>}
                      {doc.credito_tributario_iva && <InsigniaEstado tono="info">Crédito IVA</InsigniaEstado>}
                      {["FAC", "LIQ"].includes(doc.tipo_doc) && <InsigniaPago estado={doc.estado_pago} />}
                    </span>
                  }
                />
              );
            })}
          </GrupoFilas>
        </TirarParaRefrescar>

        {/* Escritorio: desde 1280 px la fila abre la compra en el panel de la derecha;
            más angosto se despliega el resumen. La flecha abre la pantalla completa. */}
        <div className="hidden overflow-hidden rounded-xl border border-borde bg-superficie md:block">
          <div>
            {filtrados.map((doc, index) => {
              const isOpen = expandido === doc.id;
              const tColor = TIPO_COLOR[doc.tipo_doc] ?? TIPO_COLOR.FAC;
              return (
                <div
                  key={doc.id}
                  ref={refFila(doc.id)}
                  style={{
                    borderTop: index > 0 ? "1px solid var(--kipu-border)" : "none",
                  }}
                >
                  <div
                    onClick={() => {
                      setMarcada(index);
                      if (!esDemo && enPanel()) cambiarFiltros({ sel: doc.id });
                      else setExpandido(isOpen ? null : doc.id);
                    }}
                    aria-selected={doc.id === sel || undefined}
                    className={cn(
                      "flex cursor-pointer select-none items-center gap-3 px-4 py-3 transition-colors hover:bg-presionado",
                      doc.id === sel && "bg-acento-suave hover:bg-acento-suave",
                      index === marcada && "outline-2 -outline-offset-2 outline-acento/50",
                    )}
                  >
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0"
                      style={{ color: tColor.color, background: tColor.bg }}
                    >
                      {doc.tipo_doc}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium truncate text-texto">
                          {doc.razon_social_proveedor}
                        </p>
                        {esDemo && <EtiquetaEjemplo />}
                        <div className="flex gap-1 shrink-0 items-center">
                          <InsigniaIaDe doc={doc} ia={ia} />
                          {doc.deducible_renta && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded"
                              style={{
                                color: "var(--kipu-success)",
                                background: "color-mix(in srgb, var(--kipu-success) 10%, transparent)",
                              }}
                            >
                              Ded.
                            </span>
                          )}
                          {doc.credito_tributario_iva && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded"
                              style={{
                                color: "var(--kipu-info)",
                                background: "color-mix(in srgb, var(--kipu-info) 10%, transparent)",
                              }}
                            >
                              CT IVA
                            </span>
                          )}
                          {/* Insignia de Bancarización */}
                          <BadgeBancarizacion doc={doc} />
                        </div>
                      </div>
                      <p className="text-xs font-mono text-sutil">
                        {doc.numero_doc} · {doc.fecha_emision}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold text-texto">${dosDecimales(doc.importe_total)}</p>
                      {["FAC", "LIQ"].includes(doc.tipo_doc) && <InsigniaPago estado={doc.estado_pago} />}
                    </div>
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); verDetalle(doc.id); }}
                      className="p-1.5 rounded-lg transition-colors shrink-0 text-sutil"
                      title="Ver detalle completo"
                      aria-label="Ver detalle completo"
                    >
                      <ArrowUpRight size={15} />
                    </button>
                    {/* Desde 1280 px la fila abre el panel en vez de desplegarse (salvo los ejemplos) */}
                    <div className={`shrink-0 ${esDemo ? "" : "xl:hidden"}`} style={{ color: "var(--kipu-subtle)" }}>
                      {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </div>
                  </div>
                  {isOpen && !sel && (
                    <DocExpandido
                      doc={doc}
                      onVerDetalle={() => verDetalle(doc.id)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        </>
      )}

      {/* Celular: registrar una compra (el + de la barra es para emitir) */}
      {!esDemo && <BotonFlotante onClick={irARegistrar} etiqueta="Registrar compra" />}

      <Paginacion info={pagination} enPantalla={docs.length} cargando={loading} onCambio={irAPagina} />
      <AyudaAtajos nuevo="registrar compra" />
    </div>

    {/* Compu (1280 px o más): la compra elegida, a la derecha */}
    {sel && (
      <PanelDetalle
        titulo={docSel ? `${tipoComprobante(docSel.tipo_doc).etiqueta} ${docSel.numero_doc}` : "Comprobante recibido"}
        hrefCompleto={rutas.recibido(sel)}
        onCerrar={() => cambiarFiltros({ sel: "" })}
      >
        <DetalleRecibido key={sel} id={sel} enPanel />
      </PanelDetalle>
    )}
    </div>
  );
}