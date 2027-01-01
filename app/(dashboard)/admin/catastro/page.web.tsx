"use client";

// Catastro del SRI (solo superadmin): se suben los zip/csv por provincia de los
// datos abiertos del SRI y el worker del backend los carga en catastro_ruc
// (app/services/catastro_service.py en kipu-core1). El archivo va en partes al
// backend, que las pasa a R2: el navegador nunca habla con R2.
// "Por provincia" avisa cuando los datos de una provincia pasan de N días (el SRI
// publica cada mes): nuestro catastro es una copia y se queda viejo si no se sube.
// Con la actualización automática encendida (CATASTRO_AUTOMATICO en el backend) el
// worker pregunta al SRI cada día e importa lo nuevo; "Revisar ahora" no espera.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Database, Loader2, RotateCw, Trash2, Upload } from "lucide-react";
import api from "@/lib/api";
import { detalleError } from "@/lib/errores";

interface Importacion {
  id:                          number;
  archivo:                     string;
  tamano_bytes:                number;
  provincia:                   string | null;
  estado:                      "subiendo" | "pendiente" | "procesando" | "terminado" | "error" | "cancelado";
  intentos:                    number;
  archivo_en_r2:               boolean;
  partes_subidas:              number;
  filas_leidas:                number;
  filas_con_error:             number;
  rucs_distintos:              number;
  rucs_nuevos:                 number;
  rucs_actualizados:           number;
  rucs_sin_cambios:            number;
  rucs_sin_establecimiento_1:  number;
  razones_largas:              number;
  razones_con_interrogacion:   number;
  max_fecha_actualizacion_sri: string | null;
  errores_muestra:             { linea: number; motivo: string }[];
  error:                       string | null;
  creado_en:                   string;
  iniciado_en:                 string | null;
  terminado_en:                string | null;
  publicado_sri:               string | null;   // solo las automáticas: cuándo la publicó el SRI
}

/** La revisión diaria del SRI que hace el worker. */
interface Automatico {
  activo: boolean;
  pedida: boolean;               // "Revisar ahora" pulsado y el worker aún no lo hizo
  ultima_revision: { revisado_en: string; nuevas: string[]; sin_respuesta: string[] } | null;
}

/** Qué tan al día está una provincia: su última importación terminada. */
interface Provincia {
  provincia:    string;
  datos_sri_al: string | null;   // AAAA-MM-DD: la actualización más reciente que trae el CSV
  importado_el: string;          // AAAA-MM-DD
  dias:         number;          // desde los datos (o desde la importación si el CSV no trae fecha)
  vieja:        boolean;
}

interface Subida {
  nombre:     string;
  progreso:   number;          // 0 a 100
  estado:     "esperando" | "subiendo" | "lista" | "error";
  error?:     string;
}

const ESTADO: Record<Importacion["estado"], { texto: string; color: string }> = {
  subiendo:   { texto: "Subiendo",          color: "var(--kipu-info)" },
  pendiente:  { texto: "En cola",           color: "var(--kipu-info)" },
  procesando: { texto: "Procesando",        color: "var(--kipu-warning)" },
  terminado:  { texto: "Terminado",         color: "var(--kipu-success)" },
  error:      { texto: "Error",             color: "var(--kipu-danger)" },
  cancelado:  { texto: "Cancelado",         color: "var(--kipu-subtle)" },
};

const EN_CURSO: Importacion["estado"][] = ["subiendo", "pendiente", "procesando"];
const INTENTOS_POR_PARTE = 3;
const ACTUALIZAR_CADA_MS = 5 * 60 * 1000;
const ESPERA_REVISION_MS = 45 * 1000;      // el worker mira cada 30 s si se la pidieron

const numero = (n: number) => n.toLocaleString("es-EC");
const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-EC", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const megas = (b: number) => `${(b / 1024 / 1024).toLocaleString("es-EC", { maximumFractionDigits: 1 })} MB`;
/** "AAAA-MM-DD" como fecha local (new Date() la leería en UTC: un día antes en Ecuador). */
const dia = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
};

type Lectura = {
  lista?: Importacion[]; total?: number; provincias?: Provincia[]; diasViejo?: number;
  automatico?: Automatico;
  error?: string; prohibido?: boolean;
};

async function leer(): Promise<Lectura> {
  try {
    const res = await api.get("/api/v1/admin/catastro/importaciones");
    return { lista: res.data.data ?? [], total: res.data.rucs_en_catastro_aprox ?? 0,
             provincias: res.data.provincias ?? [], diasViejo: res.data.dias_catastro_viejo,
             automatico: res.data.automatico };
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status === 403) return { prohibido: true };
    return { error: status ? `Error ${status} al cargar el historial.` : "Sin conexión con el backend." };
  }
}

/** Sube un archivo en partes: abre la importación, manda cada parte y la completa. */
async function subirArchivo(archivo: File, alAvanzar: (p: number) => void): Promise<void> {
  const res = await api.post("/api/v1/admin/catastro/importaciones", {
    archivo: archivo.name, tamano_bytes: archivo.size,
  });
  const { id, parte_bytes: tam, partes_total: total } = res.data as { id: number; parte_bytes: number; partes_total: number };
  for (let n = 1; n <= total; n++) {
    const trozo = archivo.slice((n - 1) * tam, n * tam);
    for (let intento = 1; ; intento++) {
      try {
        await api.put(`/api/v1/admin/catastro/importaciones/${id}/partes/${n}`, trozo, {
          headers: { "Content-Type": "application/octet-stream" },
          timeout: 120000,
        });
        break;
      } catch (e) {
        const status = (e as { response?: { status?: number } })?.response?.status;
        // Solo se reintenta lo que puede ser pasajero (red, 5xx, 429)
        const pasajero = !status || status >= 500 || status === 429;
        if (!pasajero || intento >= INTENTOS_POR_PARTE) throw e;
        await new Promise((r) => setTimeout(r, 2000 * intento));
      }
    }
    alAvanzar(Math.round((n / total) * 100));
  }
  await api.post(`/api/v1/admin/catastro/importaciones/${id}/completar`);
}

export default function AdminCatastroPage() {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [lista,     setLista]     = useState<Importacion[] | null>(null);
  const [total,     setTotal]     = useState(0);
  const [error,     setError]     = useState<string | null>(null);
  const [cargando,  setCargando]  = useState(true);
  const [subidas,   setSubidas]   = useState<Subida[]>([]);
  const [ocupado,   setOcupado]   = useState<number | null>(null);
  const [provincias, setProvincias] = useState<Provincia[]>([]);
  const [diasViejo,  setDiasViejo]  = useState<number | null>(null);
  const [automatico, setAutomatico] = useState<Automatico | null>(null);
  const [pidiendo,   setPidiendo]   = useState(false);
  const viejas = provincias.filter((p) => p.vieja);

  const subiendo = subidas.some((s) => s.estado === "esperando" || s.estado === "subiendo");
  const hayEnCurso = subiendo || (lista ?? []).some((i) => EN_CURSO.includes(i.estado));

  const aplicar = useCallback((r: Lectura) => {
    if (r.prohibido) { router.replace("/dashboard"); return; }
    if (r.lista) setLista(r.lista);
    if (r.total !== undefined) setTotal(r.total);
    if (r.provincias) setProvincias(r.provincias);
    if (r.diasViejo !== undefined) setDiasViejo(r.diasViejo);
    if (r.automatico) setAutomatico(r.automatico);
    setError(r.error ?? null);
    setCargando(false);
  }, [router]);

  const recargar = useCallback(() => {
    setCargando(true);
    leer().then(aplicar);
  }, [aplicar]);

  useEffect(() => {
    let vivo = true;
    leer().then((r) => { if (vivo) aplicar(r); });
    return () => { vivo = false; };
  }, [aplicar]);

  // Mientras algo se sube o se procesa, el historial se actualiza solo (sin apuro: está el botón)
  useEffect(() => {
    if (!hayEnCurso) return;
    const t = setInterval(() => leer().then(aplicar), ACTUALIZAR_CADA_MS);
    return () => clearInterval(t);
  }, [hayEnCurso, aplicar]);

  // Tras "Revisar ahora", una sola lectura cuando el worker ya debió hacerla
  const pedida = automatico?.pedida ?? false;
  useEffect(() => {
    if (!pedida) return;
    const t = setTimeout(() => leer().then(aplicar), ESPERA_REVISION_MS);
    return () => clearTimeout(t);
  }, [pedida, aplicar]);

  // Cerrar la pestaña corta la subida
  useEffect(() => {
    if (!subiendo) return;
    const avisar = (ev: BeforeUnloadEvent) => { ev.preventDefault(); };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [subiendo]);

  const elegir = async (archivos: FileList | null) => {
    if (!archivos?.length) return;
    const elegidos = Array.from(archivos);
    if (entrada.current) entrada.current.value = "";
    const malos = elegidos.filter((a) => !/\.(zip|csv)$/i.test(a.name));
    if (malos.length) {
      setError(`Solo se suben .zip o .csv del catastro: ${malos.map((a) => a.name).join(", ")}.`);
      return;
    }
    setError(null);
    const inicio = subidas.length;
    setSubidas((s) => [...s, ...elegidos.map((a) => ({ nombre: a.name, progreso: 0, estado: "esperando" as const }))]);
    const cambiar = (i: number, cambio: Partial<Subida>) =>
      setSubidas((s) => s.map((x, j) => (j === inicio + i ? { ...x, ...cambio } : x)));

    // Uno tras otro: cada parte ya ocupa la conexión
    for (const [i, archivo] of elegidos.entries()) {
      cambiar(i, { estado: "subiendo" });
      try {
        await subirArchivo(archivo, (p) => cambiar(i, { progreso: p }));
        cambiar(i, { estado: "lista", progreso: 100 });
      } catch (e) {
        cambiar(i, { estado: "error", error: detalleError(e, "No se pudo subir el archivo.") });
      }
      leer().then(aplicar);
    }
  };

  const revisarAhora = async () => {
    setPidiendo(true);
    setError(null);
    try {
      await api.post("/api/v1/admin/catastro/revisar-ahora");
      setAutomatico((a) => a && { ...a, pedida: true });
    } catch (e) {
      setError(detalleError(e, "No se pudo pedir la revisión."));
    } finally {
      setPidiendo(false);
    }
  };

  const accion = async (imp: Importacion, tipo: "reintentar" | "descartar") => {
    if (tipo === "descartar" &&
        !window.confirm(imp.publicado_sri
          ? `¿Descartar ${imp.archivo}? Esta versión no se importará; la próxima que publique el SRI, sí.`
          : `¿Descartar ${imp.archivo}? Se borra el archivo subido; el catastro no cambia.`)) return;
    setOcupado(imp.id);
    setError(null);
    try {
      if (tipo === "reintentar") await api.post(`/api/v1/admin/catastro/importaciones/${imp.id}/reintentar`);
      else await api.delete(`/api/v1/admin/catastro/importaciones/${imp.id}`);
      recargar();
    } catch (e) {
      setError(detalleError(e, "No se pudo hacer el cambio."));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 md:py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2 text-texto">
            <Database className="text-acento" size={16} /> Catastro del SRI
          </h2>
          <p className="text-xs text-sutil">
            Sube el .zip o .csv de cada provincia (datos abiertos del SRI). Solo se actualiza lo que cambió y
            nunca se borra un RUC. {total > 0 && <>Hay unos <strong>{numero(total)}</strong> RUC cargados.</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={entrada}
            type="file"
            accept=".zip,.csv"
            multiple
            className="hidden"
            onChange={(ev) => elegir(ev.target.files)}
          />
          <button
            type="button"
            onClick={() => entrada.current?.click()}
            disabled={subiendo}
            className="px-3 py-2 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-50 bg-acento"
          >
            {subiendo ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            Subir archivos
          </button>
          <button
            type="button"
            onClick={recargar}
            disabled={cargando}
            aria-label="Actualizar"
            className="p-2 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--kipu-text)_6%,transparent)] text-sutil border border-borde"
          >
            <RotateCw size={14} className={cargando ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {error && (
        <p className="text-xs rounded-lg px-3 py-2 bg-peligro-suave text-peligro">{error}</p>
      )}

      {automatico && (
        <div className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 bg-superficie border border-borde">
          <div className="min-w-0 flex-1 basis-64">
            <h3 className="text-sm font-semibold text-texto">
              Actualización automática{automatico.activo ? "" : " (apagada)"}
            </h3>
            <p className="text-xs text-sutil mt-0.5">
              {!automatico.activo
                ? "Kipu no está revisando si el SRI publicó versiones nuevas. Se enciende en el servidor con CATASTRO_AUTOMATICO=true."
                : automatico.pedida
                  ? "Revisión pedida. Empieza en menos de un minuto o, si se está importando una provincia, al terminarla."
                  : automatico.ultima_revision
                    ? <>
                        Última revisión: {fecha(automatico.ultima_revision.revisado_en)}{" · "}
                        {automatico.ultima_revision.nuevas.length > 0
                          ? `versiones nuevas: ${automatico.ultima_revision.nuevas.join(", ")}.`
                          : "no había versiones nuevas."}
                      </>
                    : "Todavía no se ha hecho ninguna revisión. Se hace cada día desde las 5 de la mañana."}
            </p>
            {automatico.activo && !automatico.pedida && !!automatico.ultima_revision?.sin_respuesta.length && (
              <p className="text-xs text-alerta-texto mt-1">
                El SRI no respondió por: {automatico.ultima_revision.sin_respuesta.join(", ")}. Mañana se intenta otra vez.
              </p>
            )}
          </div>
          {automatico.activo && (
            <button
              type="button"
              onClick={revisarAhora}
              disabled={pidiendo || automatico.pedida}
              className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 text-texto border border-borde hover:bg-[color-mix(in_srgb,var(--kipu-text)_6%,transparent)]"
            >
              {pidiendo || automatico.pedida
                ? <Loader2 size={14} className="animate-spin" /> : <RotateCw size={14} />}
              Revisar ahora
            </button>
          )}
        </div>
      )}

      {/* Catastro viejo: el SRI publica cada mes y nuestra copia envejece si no llega lo nuevo */}
      {viejas.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl px-4 py-3 bg-alerta/10 border border-alerta/20">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-alerta" aria-hidden />
          <p className="text-xs text-alerta-texto">
            <strong>
              {viejas.length === 1 ? `${viejas[0].provincia} tiene` : `${viejas.length} provincias tienen`} datos
              de hace más de {diasViejo} días.
            </strong>{" "}
            {automatico?.activo
              ? "Kipu importará la versión nueva cuando el SRI la publique:"
              : "Descarga el CSV nuevo de los datos abiertos del SRI y súbelo aquí:"}{" "}
            mientras tanto, lo que Kipu sugiere (nombres, RIMPE, establecimientos) puede no estar al día.
          </p>
        </div>
      )}

      {provincias.length > 0 && (
        <div className="rounded-xl overflow-hidden bg-superficie border border-borde">
          <h3 className="px-4 py-3 text-sm font-semibold text-texto border-b border-borde">Por provincia</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-sutil">
                <tr>
                  <th className="px-4 py-2 font-medium">Provincia</th>
                  <th className="px-4 py-2 font-medium">Datos del SRI al</th>
                  <th className="px-4 py-2 font-medium">Importada el</th>
                  <th className="px-4 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {provincias.map((p) => (
                  <tr key={p.provincia} className="border-t border-borde">
                    <td className="px-4 py-2 font-medium text-texto whitespace-nowrap">{p.provincia}</td>
                    <td className="px-4 py-2 text-tenue whitespace-nowrap">
                      {p.datos_sri_al ? dia(p.datos_sri_al) : "Sin fecha en el archivo"}
                    </td>
                    <td className="px-4 py-2 text-tenue whitespace-nowrap">{dia(p.importado_el)}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {p.vieja ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-alerta-texto">
                          <AlertTriangle size={12} aria-hidden /> Vieja · {numero(p.dias)} días
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-exito">
                          <CheckCircle2 size={12} aria-hidden /> Al día · {numero(p.dias)} días
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subidas.length > 0 && (
        <div className="rounded-xl p-4 space-y-2.5 bg-superficie border border-borde">
          {subidas.map((s, i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-texto">{s.nombre}</span>
                <span className="shrink-0 flex items-center gap-1 text-sutil">
                  {s.estado === "esperando" && "En espera"}
                  {s.estado === "subiendo" && <>{s.progreso}%</>}
                  {s.estado === "lista" && <><CheckCircle2 size={12} className="text-exito" /> Subido</>}
                  {s.estado === "error" && <span className="text-peligro">{s.error}</span>}
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden bg-fondo">
                <div className="h-full rounded-full transition-all"
                     style={{ width: `${s.progreso}%`,
                              background: s.estado === "error" ? "var(--kipu-danger)" : "var(--kipu-accent)" }} />
              </div>
            </div>
          ))}
          {subiendo && <p className="text-[11px] text-tenue">No cierres esta pestaña hasta que termine la subida.</p>}
        </div>
      )}

      {lista === null ? (
        <div className="flex justify-center py-16">
          <Loader2 size={20} className="animate-spin text-acento" />
        </div>
      ) : lista.length === 0 ? (
        <div className="rounded-xl p-8 text-center text-sm bg-superficie border border-borde text-sutil">
          Todavía no se ha importado ningún archivo.
        </div>
      ) : (
        <div className="space-y-3">
          {lista.map((imp) => {
            const e = ESTADO[imp.estado] ?? { texto: imp.estado, color: "var(--kipu-subtle)" };
            const conResumen = imp.estado === "terminado";
            return (
              <div key={imp.id} className="rounded-xl p-4 space-y-3 bg-superficie border border-borde">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate text-texto">
                      {imp.provincia ?? imp.archivo}
                    </p>
                    <p className="text-xs text-sutil">
                      {imp.archivo} · {megas(imp.tamano_bytes)} · #{imp.id} · {fecha(imp.creado_en)}
                      {imp.publicado_sri && ` · automática, publicada por el SRI el ${fecha(imp.publicado_sri)}`}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold flex items-center gap-1" style={{ color: e.color }}>
                    {imp.estado === "procesando" && <Loader2 size={12} className="animate-spin" />}
                    {e.texto}
                  </span>
                </div>

                {imp.estado === "procesando" && (
                  <p className="text-xs text-sutil">
                    {imp.filas_leidas > 0 ? `${numero(imp.filas_leidas)} filas leídas…` : "Descargando el archivo…"}
                    {imp.intentos > 1 && ` (intento ${imp.intentos})`}
                  </p>
                )}

                {conResumen && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    {[
                      { t: "RUC en el archivo", v: imp.rucs_distintos },
                      { t: "Nuevos",            v: imp.rucs_nuevos },
                      { t: "Actualizados",      v: imp.rucs_actualizados },
                      { t: "Sin cambios",       v: imp.rucs_sin_cambios },
                    ].map(({ t, v }) => (
                      <div key={t} className="rounded-lg px-3 py-2 bg-fondo">
                        <p className="text-sutil">{t}</p>
                        <p className="text-base font-bold tabular-nums text-texto">{numero(v)}</p>
                      </div>
                    ))}
                  </div>
                )}

                {conResumen && (
                  <p className="text-xs text-tenue">
                    {numero(imp.filas_leidas)} filas (una por establecimiento)
                    {" · "}{numero(imp.filas_con_error)} con error
                    {imp.rucs_sin_establecimiento_1 > 0 && ` · ${numero(imp.rucs_sin_establecimiento_1)} sin establecimiento 1`}
                    {imp.razones_largas > 0 && ` · ${numero(imp.razones_largas)} razones sociales de más de 300 caracteres`}
                    {imp.razones_con_interrogacion > 0 && ` · ${numero(imp.razones_con_interrogacion)} con "¿" (Ñ dañada en el SRI)`}
                    {imp.max_fecha_actualizacion_sri && ` · datos del SRI hasta el ${fecha(imp.max_fecha_actualizacion_sri)}`}
                  </p>
                )}

                {imp.error && (
                  <p className="text-[11px] rounded-md px-2.5 py-1.5 flex items-start gap-1.5"
                     style={{ background: "color-mix(in srgb, var(--kipu-warning) 10%, transparent)", color: "var(--kipu-text)" }}>
                    <AlertTriangle size={12} className="shrink-0 mt-0.5" style={{ color: "var(--kipu-warning)" }} />
                    {imp.error}
                  </p>
                )}

                {imp.errores_muestra?.length > 0 && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-sutil">
                      Ver las primeras {imp.errores_muestra.length} filas con error
                    </summary>
                    <ul className="mt-2 space-y-0.5 text-tenue">
                      {imp.errores_muestra.map((m, i) => (
                        <li key={i}>Línea {numero(m.linea)}: {m.motivo}</li>
                      ))}
                    </ul>
                  </details>
                )}

                {(imp.estado === "error" || imp.estado === "pendiente" ||
                  (imp.estado === "subiendo" && !subiendo)) && (
                  <div className="flex gap-2 pt-1 border-t border-borde">
                    {imp.estado === "error" && (imp.archivo_en_r2 || imp.publicado_sri) && (
                      <button
                        type="button"
                        onClick={() => accion(imp, "reintentar")}
                        disabled={ocupado === imp.id}
                        className="mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-50 bg-acento"
                      >
                        {ocupado === imp.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCw size={12} />}
                        Reintentar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => accion(imp, "descartar")}
                      disabled={ocupado === imp.id}
                      className="mt-2 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 text-sutil border border-borde hover:text-peligro"
                    >
                      <Trash2 size={12} /> Descartar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
