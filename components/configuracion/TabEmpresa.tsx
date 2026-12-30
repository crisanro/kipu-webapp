"use client";
// Secciones de la empresa en Configuración (app/(dashboard)/configuracion):
//   - DatosEmpresa:      datos registrados en el SRI. Cada fila se toca y se edita
//                        en una hoja (antes el lápiz solo aparecía con el mouse).
//   - ImpuestosEmpresa:  régimen y leyendas del RIDE, retenciones (#retenciones)
//                        y frecuencia de la declaración de IVA.
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, ShieldCheck } from "lucide-react";
import api from "@/lib/api";
import { detalleError } from "@/lib/errores";
import Checklist, { HealthData } from "@/components/Checklist";
import { refrescarEmpresaActual } from "@/lib/empresa";
import { ES_APP_NATIVA } from "@/lib/plataforma";
import { useAuthStore } from "@/store/auth.store";
import Boton from "@/components/ui/Boton";
import Hoja from "@/components/ui/Hoja";
import ChipsFiltro, { type OpcionChip } from "@/components/ui/ChipsFiltro";
import { AreaTexto, Campo, Entrada } from "@/components/ui/Campo";
import { useAvisos } from "@/components/ui/Avisos";
import { cn } from "@/components/ui/cn";
import Interruptor from "@/components/ui/Interruptor";
import { AYUDA_NEGOCIO } from "@/components/auth/FormularioEmpresa";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- forma de /emisor/config
type Legal = Record<string, any>;

interface CampoFiscal {
  key:       string;
  label:     string;
  editable:  boolean;
  opciones?: { valor: string; etiqueta: string }[];
  render?:   (v: unknown) => string;
  maxLength?:   number;
  placeholder?: string;
  ayuda?:       string;   // texto chico debajo del valor y del campo al editar
}

// "¿A qué se dedica tu negocio?" (AYUDA_NEGOCIO, la misma del registro). Con la IA
// clasificando sus compras (GET /emisor/config → clasificacion_ia) se explica para qué la usa.
const AYUDA_NEGOCIO_IA = "La IA de Kipu lo usa para clasificar tus compras: si son gasto deducible de renta, "
                       + "si te dan crédito de IVA o si son un activo fijo. Cuéntale qué vendes o qué servicio "
                       + "das y cómo trabajas.";

// Se edita en su propia hoja: la descripción (hasta 500) y las preguntas rápidas
// (emisores.perfil_negocio; backend: schemas/emisor.py PerfilNegocio). Todo opcional.
const LARGO_DESCRIPCION = 500;
const LARGO_COMPRAS     = 200;

type ClavePregunta = "vehiculo" | "viaja" | "trabaja_en_casa" | "empleados";
const SI_NO: OpcionChip[] = [{ valor: "SI", etiqueta: "Sí" }, { valor: "NO", etiqueta: "No" }];
const PREGUNTAS: { key: ClavePregunta; pregunta: string; opciones: OpcionChip[] }[] = [
  { key: "vehiculo", pregunta: "¿Usas un vehículo para trabajar?", opciones: [
    { valor: "SOLO_TRABAJO",     etiqueta: "Solo para el trabajo" },
    { valor: "TAMBIEN_PERSONAL", etiqueta: "También para uso personal" },
    { valor: "NO",               etiqueta: "No" },
  ] },
  { key: "viaja",     pregunta: "¿Viajas a otras ciudades por trabajo?", opciones: SI_NO },
  { key: "trabaja_en_casa", pregunta: "¿Trabajas desde tu casa?", opciones: [
    { valor: "TODO",     etiqueta: "Sí, todo mi trabajo" },
    { valor: "EN_PARTE", etiqueta: "En parte" },
    { valor: "NO",       etiqueta: "No" },
  ] },
  { key: "empleados", pregunta: "¿Tienes empleados?", opciones: SI_NO },
];
const BOOLEANAS = new Set<ClavePregunta>(["viaja", "empleados"]);
const TOTAL_PREGUNTAS = PREGUNTAS.length + 1;   // + "¿Qué compras normalmente?"

function perfilDe(legal: Legal): Record<string, unknown> {
  const p = legal.perfil_negocio;
  return p && typeof p === "object" ? p : {};
}

/** Cuántas preguntas rápidas respondió (la fila de la lista lo muestra). */
function respondidas(legal: Legal): number {
  const p = perfilDe(legal);
  return [...PREGUNTAS.map((q) => q.key), "compras_habituales"]
    .filter((k) => p[k] !== undefined && p[k] !== null && p[k] !== "").length;
}

/** true/false → "SI"/"NO" para los chips; lo demás tal cual; sin responder = "". */
function aChip(v: unknown): string {
  return v === true ? "SI" : v === false ? "NO" : typeof v === "string" ? v : "";
}

function HojaNegocio({ legal, abierta, conIa, onCerrar, onGuardado }: {
  legal:      Legal;
  abierta:    boolean;
  conIa:      boolean;
  onCerrar:   () => void;
  onGuardado: () => void;
}) {
  const avisos = useAvisos();
  const perfil = perfilDe(legal);
  const [descripcion, setDescripcion] = useState<string>(legal.descripcion_negocio ?? "");
  const [respuestas,  setRespuestas]  = useState<Record<ClavePregunta, string>>(() => ({
    vehiculo:        aChip(perfil.vehiculo),
    viaja:           aChip(perfil.viaja),
    trabaja_en_casa: aChip(perfil.trabaja_en_casa),
    empleados:       aChip(perfil.empleados),
  }));
  const [compras,   setCompras]   = useState<string>(aChip(perfil.compras_habituales));
  const [guardando, setGuardando] = useState(false);
  const [error,     setError]     = useState("");

  // Tocar la opción elegida la quita (la pregunta queda sin responder)
  const responder = (k: ClavePregunta, v: string) =>
    setRespuestas((r) => ({ ...r, [k]: r[k] === v ? "" : v }));

  const guardar = async () => {
    setGuardando(true);
    setError("");
    // Se manda el perfil entero: lo que no va queda sin responder
    const perfilNuevo: Record<string, string | boolean> = {};
    for (const { key } of PREGUNTAS) {
      const v = respuestas[key];
      if (v) perfilNuevo[key] = BOOLEANAS.has(key) ? v === "SI" : v;
    }
    if (compras.trim()) perfilNuevo.compras_habituales = compras.trim();
    try {
      await api.patch("/api/v1/app/emisor/config", {
        descripcion_negocio: descripcion.trim() || null,
        perfil_negocio:      perfilNuevo,
      });
      avisos.exito("Guardado");
      onGuardado();
    } catch {
      setError("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={() => !guardando && onCerrar()}
      titulo="Tu negocio"
      pie={<>
        <Boton variante="secundario" onClick={onCerrar} disabled={guardando}>Cancelar</Boton>
        <Boton onClick={guardar} cargando={guardando}>Guardar</Boton>
      </>}
    >
      <div className="space-y-5">
        <Campo
          etiqueta="¿A qué se dedica tu negocio?"
          error={error || null}
          ayuda={<>{conIa ? AYUDA_NEGOCIO_IA : AYUDA_NEGOCIO}{" "}
            <span className="tabular-nums">({descripcion.length}/{LARGO_DESCRIPCION})</span></>}
        >
          <AreaTexto
            value={descripcion}
            maxLength={LARGO_DESCRIPCION}
            rows={4}
            placeholder="Ej.: Taller de motos en Quito. Reparo motos y vendo repuestos; a veces voy en mi moto a la casa del cliente."
            onChange={(e) => setDescripcion(e.target.value)}
            autoFocus
          />
        </Campo>

        <section className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-texto">Preguntas rápidas (opcionales)</h3>
            <p className="mt-0.5 text-xs text-sutil">
              Así Kipu sabe si compras como el combustible o la luz de tu casa son de tu negocio o personales.
            </p>
          </div>
          {PREGUNTAS.map((q) => (
            <div key={q.key} className="space-y-1.5">
              <p className="text-xs font-medium text-tenue tactil:text-sm">{q.pregunta}</p>
              <ChipsFiltro etiqueta={q.pregunta} opciones={q.opciones} valor={respuestas[q.key]}
                           onCambio={(v) => responder(q.key, v)} />
            </div>
          ))}
          <Campo etiqueta="¿Qué compras normalmente para tu negocio?">
            <Entrada
              value={compras}
              maxLength={LARGO_COMPRAS}
              placeholder="Ej.: repuestos, aceite, llantas, herramientas"
              onChange={(e) => setCompras(e.target.value)}
              enterKeyHint="done"
            />
          </Campo>
        </section>
      </div>
    </Hoja>
  );
}

const CAMPOS_FISCALES: CampoFiscal[] = [
  { key: "ruc",                    label: "RUC",                          editable: false },
  { key: "razon_social",           label: "Razón social",                 editable: true },
  { key: "nombre_comercial",       label: "Nombre comercial",             editable: true },
  { key: "direccion_matriz",       label: "Dirección matriz",             editable: true },
  { key: "obligado_contabilidad",  label: "Obligado a llevar contabilidad", editable: true,
    opciones: [{ valor: "SI", etiqueta: "Sí" }, { valor: "NO", etiqueta: "No" }],
    render: (v) => v === "SI" ? "Sí" : v === "NO" ? "No" : "—" },
  { key: "contribuyente_especial", label: "Contribuyente especial (Nro.)", editable: true },
  { key: "ambiente",               label: "Ambiente SRI",                 editable: false,
    render: (v) => v === 2 ? "Producción" : "Pruebas" },
  // Contexto para clasificar las compras (backend: clasificacion_ia_service)
  { key: "actividad_economica",    label: "Actividad económica (SRI)",    editable: false },
  // Se edita en HojaNegocio (con las preguntas rápidas)
  { key: "descripcion_negocio",    label: "¿A qué se dedica tu negocio?", editable: true,
    ayuda: AYUDA_NEGOCIO },
];

const REGIMEN_OPCIONES = [
  { value: "",                                              label: "Régimen General",       desc: "No pertenece al RIMPE" },
  { value: "CONTRIBUYENTE RÉGIMEN RIMPE",                   label: "RIMPE Emprendedor",     desc: "Ingresos anuales hasta $300.000" },
  { value: "CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE", label: "RIMPE Negocio Popular", desc: "Ingresos anuales hasta $20.000" },
];

const PERIODOS = [
  { valor: "MENSUAL",   titulo: "Mensual",   desc: "Declaración cada mes (obligatorio si llevas contabilidad)." },
  { valor: "SEMESTRAL", titulo: "Semestral", desc: "Enero–Jun (vence julio) / Jul–Dic (vence enero)." },
];

/** Tarjeta de opción (radio): régimen y período. */
function Opcion({ activo, titulo, desc, onClick, deshabilitado }: {
  activo: boolean; titulo: string; desc: string; onClick: () => void; deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={activo}
      onClick={onClick}
      disabled={deshabilitado}
      className={cn(
        "flex min-h-14 w-full items-start gap-2 rounded-xl border p-3 text-left transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        activo ? "border-acento bg-acento-suave" : "border-borde hover:bg-presionado active:bg-presionado",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm font-semibold", activo ? "text-acento" : "text-texto")}>{titulo}</span>
        <span className="mt-0.5 block text-xs text-sutil">{desc}</span>
      </span>
      {activo && <ShieldCheck size={16} className="mt-0.5 shrink-0 text-acento" aria-hidden />}
    </button>
  );
}

// ── Datos de la empresa ──────────────────────────────────────────────────────

export function DatosEmpresa({ legal, health, onActualizar, conIa = false }: {
  legal:        Legal | null;
  health:       HealthData | null;
  onActualizar: () => void;
  conIa?:       boolean;   // la IA clasifica sus compras
}) {
  const avisos = useAvisos();
  const campos = CAMPOS_FISCALES.map((c) =>
    c.key === "descripcion_negocio" && conIa ? { ...c, ayuda: AYUDA_NEGOCIO_IA } : c);

  // ?editar=descripcion_negocio (desde el aviso de Compras): llega con ese campo abierto
  const pedido = useSearchParams().get("editar");
  const [editando,  setEditando]  = useState<CampoFiscal | null>(
    () => (legal && campos.find((c) => c.key === pedido && c.editable && c.key !== "descripcion_negocio")) || null);
  const [valor,     setValor]     = useState(() => (editando ? String(legal?.[editando.key] ?? "") : ""));
  const [guardando, setGuardando] = useState(false);
  const [error,     setError]     = useState("");
  // La hoja del negocio se vuelve a montar al abrirla (key): arranca con lo guardado
  const [negocio,   setNegocio]   = useState(() => ({ abierta: !!legal && pedido === "descripcion_negocio", vez: 0 }));

  if (!legal) return null;

  const abrir = (c: CampoFiscal) => {
    if (c.key === "descripcion_negocio") {
      setNegocio((n) => ({ abierta: true, vez: n.vez + 1 }));
      return;
    }
    setEditando(c);
    setValor(String(legal[c.key] ?? ""));
    setError("");
  };

  const guardar = async () => {
    if (!editando) return;
    setGuardando(true);
    setError("");
    try {
      await api.patch("/api/v1/app/emisor/config", { [editando.key]: valor.trim() || null });
      setEditando(null);
      avisos.exito("Guardado");
      onActualizar();
    } catch {
      setError("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Pasos para pasar a producción (incluye el aviso de producción) */}
      {health && !health.en_produccion && <Checklist health={health} onUpdate={onActualizar} />}

      <section>
        <p className="mb-2 px-1 text-xs text-sutil">Información registrada ante el SRI. Toca un dato para corregirlo.</p>
        <div className="divide-y divide-borde overflow-hidden rounded-xl border border-borde bg-superficie">
          {campos.map((c) => {
            const texto = c.render ? c.render(legal[c.key]) : (legal[c.key] || "—");
            const esNegocio = c.key === "descripcion_negocio";
            const n = esNegocio ? respondidas(legal) : 0;
            const contenido = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-sutil">{c.label}</span>
                  <span className={cn("mt-0.5 block break-words text-sm font-medium text-texto", esNegocio && "line-clamp-3")}>
                    {texto}
                  </span>
                  {esNegocio && (
                    <span className="mt-0.5 block text-xs font-medium text-acento">
                      {n ? `Respondiste ${n} de ${TOTAL_PREGUNTAS} preguntas rápidas`
                         : `Responde ${TOTAL_PREGUNTAS} preguntas rápidas`}
                    </span>
                  )}
                  {c.ayuda && <span className="mt-0.5 block text-xs text-sutil">{c.ayuda}</span>}
                </span>
                {c.editable && <ChevronRight size={18} className="shrink-0 text-sutil" aria-hidden />}
              </>
            );
            return c.editable ? (
              <button key={c.key} type="button" onClick={() => abrir(c)}
                      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-presionado active:bg-presionado">
                {contenido}
              </button>
            ) : (
              <div key={c.key} className="flex min-h-14 items-center gap-3 px-4 py-3">{contenido}</div>
            );
          })}
        </div>
      </section>

      <Hoja
        abierta={!!editando}
        onCerrar={() => !guardando && setEditando(null)}
        titulo={editando?.label ?? ""}
        tamano="sm"
        pie={<>
          <Boton variante="secundario" onClick={() => setEditando(null)} disabled={guardando}>Cancelar</Boton>
          <Boton onClick={guardar} cargando={guardando}>Guardar</Boton>
        </>}
      >
        {editando && (editando.opciones ? (
          <ChipsFiltro etiqueta={editando.label} opciones={editando.opciones} valor={valor} onCambio={setValor} />
        ) : (
          <Campo etiqueta={editando.label} error={error || null} ayuda={editando.ayuda}>
            <Entrada
              value={valor}
              maxLength={editando.maxLength}
              placeholder={editando.placeholder}
              onChange={(e) => setValor(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); guardar(); } }}
              enterKeyHint="done"
              autoFocus
            />
          </Campo>
        ))}
        {editando?.opciones && error && <p className="mt-2 text-xs text-peligro-texto" role="alert">{error}</p>}
      </Hoja>

      <HojaNegocio
        key={negocio.vez}
        legal={legal}
        abierta={negocio.abierta}
        conIa={conIa}
        onCerrar={() => setNegocio((n) => ({ ...n, abierta: false }))}
        onGuardado={() => { setNegocio((n) => ({ ...n, abierta: false })); onActualizar(); }}
      />
    </div>
  );
}

// ── Impuestos y leyendas ─────────────────────────────────────────────────────

export function ImpuestosEmpresa({ legal, onActualizar }: {
  legal:        Legal | null;
  onActualizar: () => void;
}) {
  const avisos = useAvisos();
  const [periodoIva,        setPeriodoIva]        = useState<string>(legal?.periodo_iva ?? "MENSUAL");
  const [guardandoPeriodo,  setGuardandoPeriodo]  = useState(false);

  const [agenteRetencion,   setAgenteRetencion]   = useState(legal?.agente_retencion ?? "");
  const [regimenRimpe,      setRegimenRimpe]      = useState(legal?.regimen_rimpe ?? "");
  const [granContribuyente, setGranContribuyente] = useState(legal?.gran_contribuyente_resolucion ?? "");
  const [guardandoLeyenda,  setGuardandoLeyenda]  = useState(false);

  // Interruptor de retenciones: se guarda al tocarlo (PATCH /emisor/config)
  const [emiteRetenciones,  setEmiteRetenciones]  = useState<boolean>(!!legal?.emite_retenciones);
  const [guardandoRet,      setGuardandoRet]      = useState(false);
  const conPlan = useAuthStore((s) => !!s.empresa?.suscripcion_activa);

  if (!legal) return null;

  const esObligado      = legal.obligado_contabilidad === "SI";
  const periodoEfectivo = esObligado ? "MENSUAL" : periodoIva;

  const leyendasModificadas =
    agenteRetencion   !== (legal.agente_retencion ?? "") ||
    regimenRimpe      !== (legal.regimen_rimpe ?? "") ||
    granContribuyente !== (legal.gran_contribuyente_resolucion ?? "");

  const guardarLeyendas = async () => {
    setGuardandoLeyenda(true);
    try {
      await api.patch("/api/v1/app/emisor/config", {
        agente_retencion:              agenteRetencion || null,
        regimen_rimpe:                 regimenRimpe || null,
        gran_contribuyente_resolucion: granContribuyente || null,
      });
      avisos.exito("Leyendas guardadas");
      onActualizar();
    } catch (e: unknown) {
      // 400 (p. ej. negocio popular en una sociedad): el backend dice por qué
      const porDefecto = "No se pudieron guardar las leyendas. Intenta de nuevo.";
      const rechazo = (e as { response?: { status?: number } })?.response?.status === 400;
      avisos.error(rechazo ? detalleError(e, porDefecto) : porDefecto);
    } finally {
      setGuardandoLeyenda(false);
    }
  };

  const cambiarRetenciones = async () => {
    const nuevo = !emiteRetenciones;
    setEmiteRetenciones(nuevo);
    setGuardandoRet(true);
    try {
      await api.patch("/api/v1/app/emisor/config", { emite_retenciones: nuevo });
      // El menú y Nueva RET ven el cambio enseguida (refresca la empresa del store)
      await refrescarEmpresaActual();
    } catch {
      setEmiteRetenciones(!nuevo);
      avisos.error("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardandoRet(false);
    }
  };

  const guardarPeriodo = async (nuevo: string) => {
    if (nuevo === legal.periodo_iva) return;
    const anterior = periodoIva;
    setPeriodoIva(nuevo);
    setGuardandoPeriodo(true);
    try {
      await api.patch("/api/v1/app/emisor/config", { periodo_iva: nuevo });
      avisos.exito("Período guardado");
      onActualizar();
    } catch (e: unknown) {
      setPeriodoIva(anterior);
      // 400: tiene el plan semestral de Al Día y pasa a mensual; el backend dice qué hacer
      const porDefecto = "No se pudo guardar el período. Intenta de nuevo.";
      const rechazo = (e as { response?: { status?: number } })?.response?.status === 400;
      avisos.error(rechazo ? detalleError(e, porDefecto) : porDefecto);
    } finally {
      setGuardandoPeriodo(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Régimen y leyendas del RIDE */}
      <section className="space-y-4 rounded-xl border border-borde bg-superficie p-4">
        <div>
          <h3 className="text-sm font-semibold text-texto">Leyendas tributarias</h3>
          <p className="mt-0.5 text-xs text-sutil">Salen solas en el XML y en el RIDE (Ficha Técnica SRI v2.34).</p>
        </div>

        <div role="radiogroup" aria-label="Régimen tributario" className="space-y-2">
          <p className="text-xs font-medium text-tenue tactil:text-sm">Régimen tributario</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {REGIMEN_OPCIONES.map((op) => (
              <Opcion key={op.value} activo={regimenRimpe === op.value} titulo={op.label} desc={op.desc}
                      onClick={() => setRegimenRimpe(op.value)} />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo etiqueta="Agente de retención" opcional ayuda="Nro. de resolución. Vacío si no lo eres.">
            <Entrada
              teclado="numero"
              value={agenteRetencion}
              onChange={(e) => setAgenteRetencion(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="Ej.: 1"
            />
          </Campo>
          <Campo etiqueta="Gran contribuyente" opcional ayuda="Nro. de resolución. Vacío si no aplica.">
            <Entrada
              value={granContribuyente}
              onChange={(e) => setGranContribuyente(e.target.value.slice(0, 50))}
              placeholder="Ej.: NAC-GCF…"
            />
          </Campo>
        </div>

        <Boton onClick={guardarLeyendas} cargando={guardandoLeyenda} disabled={!leyendasModificadas}>
          {leyendasModificadas ? "Guardar cambios" : "Sin cambios"}
        </Boton>
      </section>

      {/* Retenciones (enlace /configuracion#retenciones) */}
      <section id="retenciones" className="scroll-mt-4 rounded-xl border border-borde bg-superficie p-4">
        <Interruptor
          etiqueta={<span className="font-semibold">Emito comprobantes de retención</span>}
          descripcion={<>
            Muestra «Retención» en Emitir y en el detalle de tus compras. Actívalo si retienes a tus proveedores.
            {!conPlan && !ES_APP_NATIVA && (
              <span className="mt-1 block text-tenue">Emitir retenciones requiere Kipu Pro o Kipu Al Día.</span>
            )}
          </>}
          activo={emiteRetenciones}
          deshabilitado={guardandoRet}
          onCambio={cambiarRetenciones}
        />
      </section>

      {/* Frecuencia del IVA */}
      <section className="space-y-3 rounded-xl border border-borde bg-superficie p-4">
        <div>
          <h3 className="text-sm font-semibold text-texto">Declaración de IVA</h3>
          <p className="mt-0.5 text-xs text-sutil">
            {esObligado
              ? "Los obligados a llevar contabilidad declaran cada mes."
              : "Según lo que dice tu RUC en el SRI."}
          </p>
        </div>
        <div role="radiogroup" aria-label="Frecuencia de la declaración de IVA" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PERIODOS.map(({ valor, titulo, desc }) => (
            <Opcion key={valor} activo={periodoEfectivo === valor} titulo={titulo} desc={desc}
                    deshabilitado={esObligado || guardandoPeriodo}
                    onClick={() => guardarPeriodo(valor)} />
          ))}
        </div>
      </section>
    </div>
  );
}
