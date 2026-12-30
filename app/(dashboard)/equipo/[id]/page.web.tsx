"use client";

import { useConfirmar } from "@/components/ui/Confirmar";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Copy, ExternalLink, FileText, KeyRound, Loader2, MessageCircle, Send, Upload } from "lucide-react";
import api from "@/lib/api";
import { entrarModoContador, type ClienteParaAbrir } from "@/lib/modoContador";
import { useAuthStore } from "@/store/auth.store";
import { caja, campo, Etiqueta, fecha, nombreMes, ResumenHasta, ServicioTermina, Vence, type CompraMes, type Limites, type Yo } from "../_comun";
import { detalleError } from "@/lib/errores";
import { enlaceWhatsAppA } from "@/lib/soporte";
import { useCopiar } from "@/lib/useCopiar";
import { useModoSeguro } from "@/components/admin/ModoSeguro";

interface Gestion {
  id: number; tipo: string; nombre: string; estado: string; vencimiento: string; dias: number;
  servicio_termina?: string | null;   // canceló y termina antes del vencimiento
  resumen_hasta: string | null; dias_resumen: number | null;   // solo mientras falta mandar el resumen
  valor_a_pagar: number | null; resumen: string | null; resumen_enviado_at: string | null;
  numero_formulario: string | null; tiene_comprobante: boolean; presentado_at: string | null; contador: string | null;
}
interface Detalle {
  emisor: ClienteParaAbrir & { regimen: string | null; direccion: string };
  contacto: { nombre: string | null; email: string | null; whatsapp: string | null } | null;
  suscripcion: { estado: string; cancela: boolean; pagado_hasta: string | null };
  clave_guardada_at: string | null;
  clave_se_borra_el: string | null;     // terminó Al Día (términos 2.0): ya no se usa
  horas_revision: number;               // 24 (términos 1.0) o 48 (2.0 y Kipu Renta)
  asignaciones: { contador: string; desde: string; hasta: string | null; motivo: string | null; asignado_por: string | null }[];
  gestiones: Gestion[];
  accesos_clave: { accion: string; motivo: string; email: string | null; fecha: string }[];
  compras: CompraMes[] | null;          // últimos 6 meses (null: solo Kipu Renta)
  limites: Limites;
}
interface Contador { id: string; nombre: string; activo: boolean }

// ── Una declaración y sus acciones ────────────────────────────────────────────
function FilaGestion({ g, emisorId, horas, alCambiar }: {
  g: Gestion; emisorId: number; horas: number; alCambiar: () => void;
}) {
  const confirmar = useConfirmar();
  const [modo,     setModo]     = useState<"" | "resumen" | "presentar">("");
  const [resumen,  setResumen]  = useState(g.resumen ?? "");
  const [valor,    setValor]    = useState(g.valor_a_pagar?.toString() ?? "");
  const [numero,   setNumero]   = useState("");
  const [pdf,      setPdf]      = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error,    setError]    = useState("");
  const [ahora]                 = useState(() => Date.now());
  const base = `/api/v1/admin/al-dia/clientes/${emisorId}/gestiones/${g.id}`;
  const abierta = g.estado === "PENDIENTE" || g.estado === "RESUMEN_ENVIADO";

  const accion = async (fn: () => Promise<unknown>) => {
    setEnviando(true);
    setError("");
    try {
      await fn();
      setModo("");
      alCambiar();
    } catch (err: unknown) {
      setError(detalleError(err, "No se pudo guardar."));
    } finally {
      setEnviando(false);
    }
  };

  const enviarResumen = () => accion(() => api.post(`${base}/resumen`, { resumen, valor_a_pagar: Number(valor || 0) }));
  const presentar = () => accion(() => {
    const datos = new FormData();
    datos.append("valor_a_pagar", String(Number(valor || 0)));
    if (numero.trim()) datos.append("numero_formulario", numero.trim());
    if (pdf) datos.append("comprobante", pdf);
    return api.post(`${base}/presentada`, datos, { headers: { "Content-Type": "multipart/form-data" } });
  });
  const verComprobante = async () => {
    try {
      const r = await api.get(`${base}/comprobante`);
      window.open(r.data.url, "_blank", "noopener");
    } catch (err: unknown) {
      setError(detalleError(err, "No se pudo abrir el comprobante."));
    }
  };

  return (
    <div className="py-3 space-y-2 border-t border-borde">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-texto">{g.nombre}</span>
        <Etiqueta estado={g.estado} />
        <Vence dias={g.dias} estado={g.estado} />
        <span className="text-xs text-sutil">vence {fecha(g.vencimiento)}</span>
        <ResumenHasta hasta={g.resumen_hasta} dias={g.dias_resumen} />
        <ServicioTermina el={g.servicio_termina} />
      </div>

      {g.resumen_enviado_at && g.estado !== "PRESENTADO" && (
        <p className="text-xs text-tenue">
          Resumen enviado el {new Date(g.resumen_enviado_at).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" })}
          {g.valor_a_pagar !== null && ` · $${g.valor_a_pagar.toFixed(2)}`}
          {ahora - new Date(g.resumen_enviado_at).getTime() < horas * 36e5 && ` · espera ${horas} h antes de presentar`}
        </p>
      )}
      {g.estado === "PRESENTADO" && (
        <p className="text-xs text-tenue">
          Presentada el {fecha(g.presentado_at)}{g.contador && ` por ${g.contador}`}
          {g.valor_a_pagar !== null && ` · a pagar $${g.valor_a_pagar.toFixed(2)}`}
          {g.numero_formulario && ` · formulario ${g.numero_formulario}`}
        </p>
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        {abierta && (
          <>
            <button type="button" onClick={() => setModo(modo === "resumen" ? "" : "resumen")}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg" style={{ ...caja, color: "var(--kipu-text)" }}>
              <Send size={13} /> {g.resumen_enviado_at ? "Reenviar resumen" : "Enviar resumen"}
            </button>
            <button type="button" onClick={() => setModo(modo === "presentar" ? "" : "presentar")}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-white bg-acento">
              <Upload size={13} /> Marcar presentada
            </button>
            <button type="button" disabled={enviando}
                    onClick={async () => {
                      if (await confirmar({
                        titulo: "¿Marcar que no pagó?",
                        mensaje: "Este período no se presentará porque no pagó el servicio. Se le avisa por WhatsApp.",
                        textoConfirmar: "Marcar no pagó", peligro: true,
                      })) accion(() => api.post(`${base}/no-pagado`));
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-peligro">
              No pagó
            </button>
          </>
        )}
        {g.estado === "NO_PAGADO" && (
          <button type="button" disabled={enviando} onClick={() => accion(() => api.post(`${base}/reabrir`))}
                  className="px-2.5 py-1.5 rounded-lg" style={{ ...caja, color: "var(--kipu-text)" }}>
            Ya pagó: reabrir
          </button>
        )}
        {g.tiene_comprobante && (
          <button type="button" onClick={verComprobante} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg"
                  style={{ ...caja, color: "var(--kipu-text)" }}>
            <FileText size={13} /> Ver comprobante
          </button>
        )}
      </div>

      {modo === "resumen" && (
        <div className="space-y-2 rounded-lg p-3" style={campo}>
          <textarea value={resumen} onChange={e => setResumen(e.target.value)} rows={3} maxLength={1500}
                    placeholder="Ej.: Ventas $1.200,00 · Compras con IVA $300,00 · Retenciones $12,00"
                    className="w-full text-sm bg-transparent focus:outline-none" />
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-tenue">Valor a pagar $</label>
            <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal"
                   className="w-28 px-2 py-1.5 rounded text-sm" style={campo} />
            <button type="button" onClick={enviarResumen} disabled={enviando || resumen.trim().length < 5}
                    className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-50 bg-acento">
              {enviando ? "Enviando..." : "Enviar por WhatsApp y correo"}
            </button>
          </div>
          <p className="text-[11px]" style={{ color: "var(--kipu-subtle)" }}>
            El cliente recibe el resumen, el valor y la fecha límite, y tiene {horas} horas para avisar si algo no está bien.
          </p>
        </div>
      )}

      {modo === "presentar" && (
        <div className="space-y-2 rounded-lg p-3" style={campo}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-tenue">Valor a pagar $</label>
            <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal"
                   className="w-28 px-2 py-1.5 rounded text-sm" style={campo} />
            <label className="text-xs text-tenue">N.º formulario</label>
            <input value={numero} onChange={e => setNumero(e.target.value)} inputMode="numeric" maxLength={40}
                   className="w-40 px-2 py-1.5 rounded text-sm" style={campo} />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer text-tenue">
            <input type="file" accept="application/pdf" onChange={e => setPdf(e.target.files?.[0] ?? null)} className="text-xs" />
            Comprobante del SRI (PDF)
          </label>
          <button type="button" onClick={presentar} disabled={enviando}
                  className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-50 bg-acento">
            {enviando ? "Guardando..." : "Guardar y avisar al cliente"}
          </button>
          <p className="text-[11px]" style={{ color: "var(--kipu-subtle)" }}>
            Al cliente le llega el comprobante por correo y un WhatsApp con el valor y la fecha límite. En su Kipu queda declarada.
          </p>
        </div>
      )}
      {error && <p className="text-xs text-peligro">{error}</p>}
    </div>
  );
}

// ── Ver la clave del SRI (con motivo) ─────────────────────────────────────────
function VerClave({ emisorId, alVer, conModoSeguro }: {
  emisorId: number; alVer: () => void;
  conModoSeguro: ReturnType<typeof useModoSeguro>["conModoSeguro"];
}) {
  const [motivo, setMotivo] = useState("");
  const [clave,  setClave]  = useState("");
  const [error,  setError]  = useState("");
  const [abierto, setAbierto] = useState(false);
  const { copiar, copiado } = useCopiar();

  // Se oculta sola al minuto
  useEffect(() => {
    if (!clave) return;
    const t = setTimeout(() => setClave(""), 60_000);
    return () => clearTimeout(t);
  }, [clave]);

  const ver = async () => {
    setError("");
    try {
      // Pide el PIN del correo si el modo seguro no está activo (15 min)
      const r = await conModoSeguro(() => api.post(`/api/v1/admin/al-dia/${emisorId}/clave-sri/ver`, { motivo }));
      setClave(r.data.clave);
      setMotivo("");
      alVer();
    } catch (err: unknown) {
      setError(detalleError(err, "No se pudo ver la clave."));
    }
  };

  if (clave) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <code className="px-2 py-1 rounded text-sm" style={campo}>{clave}</code>
        <button type="button" onClick={() => copiar(clave)} className="inline-flex items-center gap-1 text-xs underline text-acento">
          <Copy size={12} /> {copiado ? "Copiada" : "Copiar"}
        </button>
        <span className="text-[11px]" style={{ color: "var(--kipu-subtle)" }}>Se oculta en 1 minuto</span>
      </div>
    );
  }
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="inline-flex items-center gap-1 text-sm underline text-acento">
        <KeyRound size={14} /> Ver clave
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={300} autoFocus
               placeholder="¿Para qué? Ej.: IVA de octubre" className="flex-1 min-w-48 px-2 py-1.5 rounded text-sm" style={campo} />
        <button type="button" onClick={ver} disabled={motivo.trim().length < 5}
                className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-50 bg-acento">
          Ver
        </button>
      </div>
      <p className="text-[11px]" style={{ color: "var(--kipu-subtle)" }}>Queda registrado con tu nombre; el cliente lo ve.</p>
      {error && <p className="text-xs text-peligro">{error}</p>}
    </div>
  );
}

// ── Compras por mes frente a lo que cubre el precio ──────────────────────────
function ComprasPorMes({ compras, limites }: { compras: CompraMes[]; limites: Limites }) {
  const semestral = compras.some(m => m.semestral);
  return (
    <div className="rounded-xl p-5 space-y-2" style={caja}>
      <p className="font-semibold text-sm text-texto">Compras por mes</p>
      {semestral ? (
      <p className="text-xs text-sutil">
        Plan semestral: el precio incluye {limites.compras_semestre} electrónicas y {limites.papel_semestre} en papel
        por semestre (enero a junio y julio a diciembre), por fecha de emisión; las retenciones no cuentan. Cada 100
        electrónicas más, o fracción, cuesta ${limites.ajuste} una sola vez por ese semestre, y cada una en papel, $
        {limites.precio_papel.toFixed(2)}. Avísale el valor y espera su aprobación antes de preparar la declaración.
      </p>
      ) : (
      <p className="text-xs text-sutil">
        El precio incluye {limites.compras} electrónicas y {limites.papel} en papel al mes, por fecha de emisión
        (las retenciones no cuentan). En papel, desde la {limites.papel + 1} cada una cuesta $
        {limites.precio_papel.toFixed(2)}: avísale el valor antes de incluirlas. Si las electrónicas pasan dos
        meses seguidos, se le propone +${limites.ajuste} al mes por cada {limites.compras} más, con 30 días de aviso.
      </p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-sutil">
            <th className="py-1 font-medium">Mes</th>
            <th className="py-1 font-medium">Electrónicas</th>
            <th className="py-1 font-medium">En papel</th>
            {semestral && <th className="py-1 font-medium">En el semestre</th>}
            <th className="py-1 font-medium">Aparte</th>
          </tr>
        </thead>
        <tbody>
          {compras.map(m => (
            <tr key={m.periodo} className="border-t border-borde">
              <td className="py-1.5 capitalize text-texto">{nombreMes(m.periodo, true)} {m.periodo.slice(0, 4)}</td>
              <td className={m.pasa_compras ? "font-semibold text-alerta" : "text-tenue"}>{m.electronicas}{!semestral && `/${limites.compras}`}</td>
              <td className={m.papel_extra > 0 ? "font-semibold text-alerta" : "text-tenue"}>{m.papel}{!semestral && `/${limites.papel}`}</td>
              {semestral && (
                <td className="text-xs text-tenue">
                  {m.electronicas_semestre ?? 0}/{limites.compras_semestre} · {m.papel_semestre ?? 0}/{limites.papel_semestre} en papel
                </td>
              )}
              <td className="py-1.5 text-xs text-tenue">
                {m.papel_extra > 0 && <div>{m.papel_extra} en papel: ${m.cobro_papel.toFixed(2)}</div>}
                {!!m.cobro_compras && <div>Compras de más: ${m.cobro_compras.toFixed(2)}</div>}
                {semestral ? null : m.segundo_mes
                  ? <div className="font-semibold text-alerta">2.º mes seguido: proponer +${m.ajuste_mes} al mes</div>
                  : m.pasa_compras && <div>Primer mes sobre {limites.compras}: todavía no toca ajuste</div>}
                {m.papel_extra === 0 && !(semestral ? m.cobro_compras : m.pasa_compras) && "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Asignar contador (superadmin) ─────────────────────────────────────────────
function Asignar({ emisorId, alCambiar, conModoSeguro }: {
  emisorId: number; alCambiar: () => void;
  conModoSeguro: ReturnType<typeof useModoSeguro>["conModoSeguro"];
}) {
  const [contadores, setContadores] = useState<Contador[]>([]);
  const [elegido, setElegido] = useState("");
  const [motivo,  setMotivo]  = useState("");
  const [error,   setError]   = useState("");

  useEffect(() => {
    let vivo = true;
    api.get("/api/v1/admin/al-dia/contadores")
      .then(r => { if (vivo) setContadores((r.data.data as Contador[]).filter(c => c.activo)); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  const asignar = async () => {
    setError("");
    try {
      await conModoSeguro(() => api.post(`/api/v1/admin/al-dia/clientes/${emisorId}/asignar`, {
        contador_id: elegido, motivo: motivo || null,
      }));
      setElegido("");
      setMotivo("");
      alCambiar();
    } catch (err: unknown) {
      setError(detalleError(err, "No se pudo asignar."));
    }
  };

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <select value={elegido} onChange={e => setElegido(e.target.value)} className="px-2 py-1.5 rounded text-sm" style={campo}>
        <option value="">Asignar a…</option>
        {contadores.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Motivo (opcional)" maxLength={300}
             className="flex-1 min-w-40 px-2 py-1.5 rounded text-sm" style={campo} />
      <button type="button" onClick={asignar} disabled={!elegido}
              className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-50 bg-acento">
        Asignar
      </button>
      {error && <p className="w-full text-xs text-peligro">{error}</p>}
    </div>
  );
}

export default function ClienteAlDiaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const emisorId = Number(id);
  const [d,     setD]     = useState<Detalle | null>(null);
  const [yo,    setYo]    = useState<Yo | null>(null);
  const [error, setError] = useState("");
  const { conModoSeguro, hojaModoSeguro } = useModoSeguro();

  const recargar = useCallback(async () => {
    try {
      const r = await api.get(`/api/v1/admin/al-dia/clientes/${emisorId}`);
      setD(r.data.data);
    } catch (err: unknown) {
      setError(detalleError(err, "No pudimos cargar el cliente."));
    }
  }, [emisorId]);

  useEffect(() => {
    let vivo = true;
    Promise.all([api.get("/api/v1/admin/al-dia/yo"), api.get(`/api/v1/admin/al-dia/clientes/${emisorId}`)])
      .then(([y, c]) => { if (vivo) { setYo(y.data.data); setD(c.data.data); } })
      .catch((err: unknown) => {
        if (!vivo) return;
        // Sin acceso (no es del equipo o el cliente no está asignado): a la lista
        if ((err as { response?: { status?: number } })?.response?.status === 403) router.replace("/equipo");
        else setError(detalleError(err, "No pudimos cargar el cliente."));
      });
    return () => { vivo = false; };
  }, [emisorId, router]);

  if (!d) {
    return (
      <div className="flex flex-col items-center gap-3 py-24">
        {error ? <p className="text-sm text-peligro">{error}</p>
               : <Loader2 size={22} className="animate-spin text-sutil" />}
      </div>
    );
  }

  const wa = d.contacto?.whatsapp ? enlaceWhatsAppA(d.contacto.whatsapp) : null;
  const actual = d.asignaciones.find(a => !a.hasta);

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      {hojaModoSeguro}
      <Link href="/equipo" className="inline-flex items-center gap-1 text-sm text-tenue">
        <ArrowLeft size={14} /> Clientes
      </Link>

      {/* Cliente */}
      <div className="rounded-xl p-5 space-y-2" style={caja}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="text-lg font-bold text-texto">{d.emisor.razon_social}</h1>
          {/* Modo contador (lib/modoContador.ts): sus declaraciones, emitidos y compras en esta pestaña */}
          <button
            type="button"
            onClick={() => entrarModoContador(d.emisor, useAuthStore.getState().empresa?.id ?? null)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-white bg-boton"
          >
            <ExternalLink size={14} aria-hidden /> Abrir su empresa
          </button>
        </div>
        <p className="text-sm text-tenue">
          RUC {d.emisor.ruc} · IVA {d.emisor.periodo_iva === "SEMESTRAL" ? "semestral" : "mensual"}
          {d.emisor.regimen && ` · ${d.emisor.regimen}`}
        </p>
        {/* El contacto del cliente solo le llega al superadmin: al contador, null */}
        {d.contacto && (
          <p className="text-sm text-tenue">
            {d.contacto.nombre ?? "—"} · {d.contacto.email ?? "sin correo"}
            {wa && (
              <> · <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline text-acento"><MessageCircle size={13} /> {d.contacto.whatsapp}</a></>
            )}
          </p>
        )}
        <p className="text-xs text-sutil">
          Suscripción {d.suscripcion.estado.toLowerCase()} · pagado hasta {fecha(d.suscripcion.pagado_hasta)}
          {d.suscripcion.cancela && " · cancela al fin del período"}
        </p>
      </div>

      {/* Clave del SRI */}
      <div className="rounded-xl p-5 space-y-2" style={caja}>
        <p className="font-semibold text-sm text-texto">Clave del SRI</p>
        {d.clave_se_borra_el
          ? <p className="text-sm text-tenue">
              El servicio terminó: la clave ya no se usa y se borra el {fecha(d.clave_se_borra_el)}, salvo que vuelva a contratar.
            </p>
          : d.clave_guardada_at
          ? <VerClave emisorId={emisorId} alVer={recargar} conModoSeguro={conModoSeguro} />
          : <p className="text-sm text-alerta">El cliente todavía no la guarda (Kipu Al Día → Tu clave del SRI).</p>}
        {d.accesos_clave.length > 0 && (
          <ul className="text-xs space-y-0.5 pt-1 text-sutil">
            {d.accesos_clave.slice(0, 5).map((a, i) => (
              <li key={i}>{new Date(a.fecha).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short" })} · {a.accion} · {a.email ?? "sistema"} — {a.motivo}</li>
            ))}
          </ul>
        )}
      </div>

      {/* Declaraciones */}
      <div className="rounded-xl px-5 pt-4 pb-2" style={caja}>
        <p className="font-semibold text-sm pb-2 text-texto">Declaraciones</p>
        {d.gestiones.length === 0
          ? <p className="text-sm pb-3 text-tenue">Nada que declarar por ahora.</p>
          : d.gestiones.map(g => (
              <FilaGestion key={g.id} g={g} emisorId={emisorId} horas={d.horas_revision} alCambiar={recargar} />
            ))}
      </div>

      {/* Compras del mes (solo Al Día) */}
      {d.compras && <ComprasPorMes compras={d.compras} limites={d.limites} />}

      {/* Contador */}
      <div className="rounded-xl p-5 space-y-3" style={caja}>
        <p className="font-semibold text-sm text-texto">
          Contador: {actual ? actual.contador : <span className="text-alerta">sin asignar</span>}
        </p>
        {yo?.es_superadmin && <Asignar emisorId={emisorId} alCambiar={recargar} conModoSeguro={conModoSeguro} />}
        {d.asignaciones.length > 0 && (
          <ul className="text-xs space-y-0.5 text-sutil">
            {d.asignaciones.map((a, i) => (
              <li key={i}>
                {a.contador}: {fecha(a.desde)} → {a.hasta ? fecha(a.hasta) : "hoy"}
                {a.asignado_por && ` · asignó ${a.asignado_por}`}{a.motivo && ` · ${a.motivo}`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
