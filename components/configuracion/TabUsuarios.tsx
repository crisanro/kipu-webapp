"use client";
import { useConfirmar } from "@/components/ui/Confirmar";
import { useAvisos } from "@/components/ui/Avisos";
import { useState, useEffect } from "react";
import Link from "next/link";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import SoloWeb from "@/components/SoloWeb";
import { ES_APP_NATIVA } from "@/lib/plataforma";
import {
  Plus, Trash2, Shield, User, ChevronDown,
  ChevronUp, Check, X, AlertCircle
} from "lucide-react";
import { detalleError } from "@/lib/errores";
import { esCorreoValido } from "@/lib/identificacion";
import { Girando } from "@/components/ui/Esqueleto";

interface Props {
  empresaId: number;
}

interface Invitacion {
  email: string; rol: string; enviada: string;
}

const PERMISOS_LABELS: Record<string, string> = {
  emitir:                "Emitir comprobantes",
  descargar:             "Descargar PDF/XML",
  clientes:              "Editar clientes",
  productos:             "Editar productos",
  estructura:            "Editar establecimientos",
  declaraciones:         "Ver declaraciones SRI",
  reportes:              "Ver reportes",
  documentos_recibidos:  "Documentos recibidos",
  auditoria:             "Auditoría",
  configuracion:         "Configuración",
  api_keys:              "API Keys",
  usuarios:              "Gestionar usuarios",
};

const PERMISOS_POR_ROL: Record<string, Record<string, boolean>> = {
  emisor: {
    emitir: true, descargar: true, documentos_recibidos: true,
    clientes: false, productos: false, estructura: false,
    declaraciones: false, reportes: false, auditoria: false,
    configuracion: false, api_keys: false, usuarios: false,
  },
  contador: {
    emitir: true, descargar: true, clientes: true, productos: true,
    estructura: true, declaraciones: true, reportes: true,
    documentos_recibidos: true, auditoria: false,
    configuracion: false, api_keys: false, usuarios: false,
  },
};

function validarEmail(email: string): boolean {
  return esCorreoValido(email);
}

export default function TabUsuarios({ empresaId }: Props) {
  const confirmar = useConfirmar();
  const avisos    = useAvisos();
  const [usuarios,          setUsuarios]          = useState<any[]>([]);
  const [invitaciones,      setInvitaciones]      = useState<Invitacion[]>([]);
  const [cancelando,        setCancelando]        = useState<string | null>(null);
  const [cargado,           setCargado]           = useState(false);
  const [invEmail,          setInvEmail]          = useState("");
  const [invRol,            setInvRol]            = useState("emisor");
  const [inviting,          setInviting]          = useState(false);
  const [invMsg,            setInvMsg]            = useState("");
  const [invError,          setInvError]          = useState("");
  const [emailError,        setEmailError]        = useState("");
  const [removiendo,        setRemoviendo]        = useState<string | null>(null);
  const [expandido,         setExpandido]         = useState<string | null>(null);
  const [permisosCambiados, setPermisosCambiados] = useState<Record<string, Record<string, boolean>>>({});
  const [guardandoPermisos, setGuardandoPermisos] = useState<string | null>(null);

  // En producción, agregar usuarios es del Plan Pro (en pruebas se deja, para configurar)
  const empresa = useAuthStore((s) => s.empresa);
  const soloPro = !!empresa && empresa.id === empresaId && empresa.ambiente === 2 && !empresa.suscripcion_activa;

  const cargar = async () => {
    try {
      const r = await api.get(`/api/v1/app/usuarios/empresas/${empresaId}/usuarios`);
      setUsuarios(r.data.data ?? []);
      setInvitaciones(r.data.invitaciones ?? []);
    } catch (e) {
      console.error(e);
    } finally {
      setCargado(true);
    }
  };

  useEffect(() => { cargar(); }, [empresaId]);

  const handleEmailChange = (val: string) => {
    const lower = val.toLowerCase();
    setInvEmail(lower);
    if (lower && !validarEmail(lower)) {
      setEmailError("Email inválido.");
    } else {
      setEmailError("");
    }
  };

  const invitar = async () => {
    setInvMsg("");
    setInvError("");
    if (!invEmail.trim()) { setEmailError("El email es obligatorio."); return; }
    if (!validarEmail(invEmail)) { setEmailError("Email inválido."); return; }

    setInviting(true);
    try {
      const r = await api.post(
        `/api/v1/app/usuarios/empresas/${empresaId}/invitar`,
        { email: invEmail.trim(), rol: invRol }
      );
      setInvMsg(r.data.mensaje);
      setInvEmail("");
      await cargar();
    } catch (err: any) {
      setInvError(detalleError(err, "Error al invitar."));
    } finally {
      setInviting(false);
    }
  };

  const remover = async (profileId: string, nombre: string) => {
    if (!(await confirmar({
      titulo: `¿Remover a ${nombre} de la empresa?`,
      mensaje: "Ya no podrá entrar a esta empresa.",
      textoConfirmar: "Remover", peligro: true,
    }))) return;
    setRemoviendo(profileId);
    try {
      await api.delete(`/api/v1/app/usuarios/empresas/${empresaId}/usuarios/${profileId}`);
      setUsuarios(prev => prev.filter(u => u.profile_id !== profileId));
    } catch (err: any) {
      avisos.error(detalleError(err, "No se pudo remover al usuario."));
    } finally {
      setRemoviendo(null);
    }
  };

  const cancelarInvitacion = async (email: string) => {
    if (!(await confirmar({
      titulo: `¿Cancelar la invitación a ${email}?`,
      mensaje: "El enlace que recibió ya no le servirá para entrar.",
      textoConfirmar: "Cancelar invitación", textoCancelar: "Volver", peligro: true,
    }))) return;
    setCancelando(email);
    try {
      await api.post(`/api/v1/app/usuarios/empresas/${empresaId}/invitaciones/cancelar`, { email });
      setInvitaciones(prev => prev.filter(i => i.email !== email));
      setInvMsg("");
      setInvError("");
    } catch (err: unknown) {
      avisos.error(detalleError(err, "No se pudo cancelar la invitación."));
      await cargar();
    } finally {
      setCancelando(null);
    }
  };

  const getPermisos = (u: any): Record<string, boolean> => {
    return permisosCambiados[u.profile_id] ?? u.permisos ?? {};
  };

  const togglePermiso = (profileId: string, permiso: string, valorActual: boolean) => {
    setPermisosCambiados(prev => ({
      ...prev,
      [profileId]: {
        ...(prev[profileId] ?? {}),
        [permiso]: !valorActual,
      }
    }));
  };

  const guardarPermisos = async (profileId: string) => {
    const permisos = permisosCambiados[profileId];
    if (!permisos) return;
    setGuardandoPermisos(profileId);
    try {
      await api.patch(
        `/api/v1/app/usuarios/empresas/${empresaId}/usuarios/${profileId}/permisos`,
        { permisos }
      );
      setUsuarios(prev => prev.map(u =>
        u.profile_id === profileId ? { ...u, permisos } : u
      ));
      setPermisosCambiados(prev => {
        const next = { ...prev };
        delete next[profileId];
        return next;
      });
    } catch (err: any) {
      avisos.error(detalleError(err, "No se pudieron guardar los permisos."));
    } finally {
      setGuardandoPermisos(null);
    }
  };

  const aplicarPlantilla = (profileId: string, rol: string) => {
    const plantilla = PERMISOS_POR_ROL[rol];
    if (!plantilla) return;
    setPermisosCambiados(prev => ({ ...prev, [profileId]: { ...plantilla } }));
  };

  const hayCambios = (profileId: string) => !!permisosCambiados[profileId];

  return (
    <div className="space-y-4">
      {/* Invitar */}
      <div
        className="rounded-xl p-5 bg-superficie border border-borde"
      >
        <h2 className="text-sm font-semibold mb-4 text-texto">Invitar usuario</h2>
        {soloPro && (
          <p className="text-xs mb-3 text-alerta">
            {ES_APP_NATIVA
              ? "Agregar usuarios no está incluido en tu plan actual. Los que ya tienes siguen entrando normalmente."
              : "Agregar usuarios es del Plan Pro (hasta 5 por empresa). Los que ya tienes siguen entrando normalmente."}{" "}
            <SoloWeb>
              <Link href="/planes" className="underline underline-offset-2">Ver planes</Link>
            </SoloWeb>
          </p>
        )}
        <div className="flex gap-2 flex-wrap">
          <div className="flex-1 min-w-0">
            <input
              type="email"
              value={invEmail}
              onChange={(e) => handleEmailChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && invitar()}
              placeholder="correo@ejemplo.com"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={{
                background: "var(--kipu-surface)",
                border: emailError
                  ? "1px solid color-mix(in srgb, var(--kipu-danger) 70%, transparent)"
                  : "1px solid var(--kipu-border)",
                color: "var(--kipu-text)",
              }}
              onFocus={e => {
                if (!emailError) e.currentTarget.style.borderColor = "var(--kipu-accent)";
              }}
              onBlur={e => {
                if (!emailError) e.currentTarget.style.borderColor = "var(--kipu-border)";
              }}
            />
            {emailError && (
              <p className="flex items-center gap-1 mt-1 text-xs text-peligro">
                <AlertCircle size={10} /> {emailError}
              </p>
            )}
          </div>
          <select
            value={invRol}
            onChange={(e) => setInvRol(e.target.value)}
            className="px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none bg-superficie border border-borde text-texto focus:border-acento"
          >
            <option value="emisor">Emisor</option>
            <option value="contador">Contador</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="button"
            onClick={invitar}
            disabled={soloPro || inviting || !invEmail.trim() || !!emailError}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-medium transition-colors disabled:opacity-50 bg-acento"
            onMouseEnter={e => {
              if (!inviting && invEmail.trim() && !emailError) e.currentTarget.style.background = "var(--kipu-accent-h)";
            }}
            onMouseLeave={e => {
              if (!inviting && invEmail.trim() && !emailError) e.currentTarget.style.background = "var(--kipu-accent)";
            }}
          >
            {inviting ? (
              <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
            ) : (
              <Plus size={14} />
            )}
            Invitar
          </button>
        </div>
        {invMsg && (
          <p
            className="mt-2 text-xs px-3 py-2 rounded-lg text-exito bg-exito/10"
          >
            ✅ {invMsg}
          </p>
        )}
        {invError && (
          <p
            className="mt-2 text-xs px-3 py-2 rounded-lg text-peligro bg-peligro-suave"
          >
            {invError}
          </p>
        )}
        <p className="text-xs mt-3 text-sutil">
          El usuario recibirá un email con instrucciones para acceder.
        </p>
      </div>

      {/* Invitaciones sin aceptar: ocupan cupo hasta que se aceptan, se cancelan o vencen */}
      {invitaciones.length > 0 && (
        <div className="rounded-xl overflow-hidden bg-superficie border border-borde">
          <div className="px-5 py-3">
            <h2 className="text-sm font-semibold text-texto">Invitaciones pendientes</h2>
            <p className="text-xs mt-0.5 text-sutil">Cuentan dentro de los 5 usuarios de la empresa y vencen a los 30 días.</p>
          </div>
          {invitaciones.map(i => (
            <div key={i.email} className="flex items-center gap-3 px-5 py-3 border-t border-borde">
              <div className="flex-1 min-w-0">
                <p className="text-sm truncate text-texto">{i.email}</p>
                <p className="text-xs capitalize text-sutil">{i.rol}</p>
              </div>
              <button
                type="button"
                onClick={() => cancelarInvitacion(i.email)}
                disabled={cancelando === i.email}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg shrink-0 disabled:opacity-40 border border-borde text-tenue enabled:hover:text-peligro"
              >
                {cancelando === i.email ? <Girando tamano="w-3 h-3" /> : <X size={12} />} Cancelar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Lista usuarios */}
      <div
        className="rounded-xl overflow-hidden bg-superficie border border-borde"
      >
        <div
          className="px-5 py-3 border-b border-borde"
        >
          <h2 className="text-sm font-semibold text-texto">Usuarios con acceso</h2>
        </div>
        {!cargado ? (
          <div className="flex items-center justify-center py-8">
            <Girando tamano="w-4.5 h-4.5" color="var(--kipu-accent)" />
          </div>
        ) : usuarios.length === 0 ? (
          <p className="text-sm text-center py-8 text-sutil">Sin usuarios adicionales.</p>
        ) : (
          <div>
            {usuarios.map((u: any, idx: number) => {
              const esAdmin    = u.rol === "admin";
              const abierto    = expandido === u.profile_id;
              const permisos   = getPermisos(u);
              const conCambios = hayCambios(u.profile_id);

              return (
                <div
                  key={u.profile_id}
                  style={{ borderTop: idx > 0 ? "1px solid var(--kipu-border)" : "none" }}
                >
                  <div className="flex items-center gap-3 px-5 py-3">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-acento/20"
                    >
                      <span className="text-xs font-bold text-acento">
                        {(u.nombre || u.email)?.[0]?.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate text-texto">{u.nombre || u.email}</p>
                      <p className="text-xs truncate text-sutil">{u.email}</p>
                    </div>
                    <span
                      className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium shrink-0"
                      style={{
                        background: esAdmin
                          ? "color-mix(in srgb, var(--kipu-accent) 20%, transparent)"
                          : "color-mix(in srgb, var(--kipu-text) 10%, transparent)",
                        color: esAdmin
                          ? "var(--kipu-accent)"
                          : "var(--kipu-subtle)",
                      }}
                    >
                      {esAdmin ? <><Shield size={10} /> Admin</> : <><User size={10} /> {u.rol}</>}
                    </span>
                    {!esAdmin && (
                      <button
                        type="button"
                        onClick={() => setExpandido(abierto ? null : u.profile_id)}
                        className="p-1.5 rounded-lg transition-colors shrink-0 text-sutil hover:text-texto hover:bg-texto/5"
                        title="Ver permisos"
                      >
                        {abierto ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remover(u.profile_id, u.nombre || u.email)}
                      disabled={removiendo === u.profile_id}
                      className="p-1.5 rounded-lg transition-colors disabled:opacity-40 shrink-0 text-sutil enabled:hover:text-peligro enabled:hover:bg-peligro-suave"
                      title="Remover usuario"
                    >
                      {removiendo === u.profile_id ? (
                        <Girando tamano="w-3.5 h-3.5" />
                      ) : (
                        <Trash2 size={13} />
                      )}
                    </button>
                  </div>

                  {abierto && !esAdmin && (
                    <div
                      className="px-5 pb-4 bg-texto/2 border-t border-borde"
                    >
                      <div className="flex items-center gap-2 py-3">
                        <span className="text-xs text-sutil">Plantilla:</span>
                        {["emisor", "contador"].map(rol => (
                          <button
                            key={rol}
                            type="button"
                            onClick={() => aplicarPlantilla(u.profile_id, rol)}
                            className="text-xs px-2 py-1 rounded-lg transition-colors capitalize bg-texto/10 text-tenue hover:bg-texto/15 hover:text-texto"
                          >
                            {rol.charAt(0).toUpperCase() + rol.slice(1)}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Object.entries(PERMISOS_LABELS).map(([key, label]) => {
                          const activo = permisos[key] ?? false;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => togglePermiso(u.profile_id, key, activo)}
                              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-left transition-colors font-medium"
                              style={{
                                background: activo
                                  ? "color-mix(in srgb, var(--kipu-accent) 20%, transparent)"
                                  : "var(--kipu-surface)",
                                border: activo
                                  ? "1px solid color-mix(in srgb, var(--kipu-accent) 40%, transparent)"
                                  : "1px solid var(--kipu-border)",
                                color: activo ? "var(--kipu-accent)" : "var(--kipu-subtle)",
                              }}
                              onMouseEnter={e => {
                                if (!activo) {
                                  e.currentTarget.style.color = "var(--kipu-text)";
                                  e.currentTarget.style.borderColor = "color-mix(in srgb, var(--kipu-text) 30%, transparent)";
                                }
                              }}
                              onMouseLeave={e => {
                                if (!activo) {
                                  e.currentTarget.style.color = "var(--kipu-subtle)";
                                  e.currentTarget.style.borderColor = "var(--kipu-border)";
                                }
                              }}
                            >
                              <div
                                className="w-4 h-4 rounded flex items-center justify-center shrink-0"
                                style={{
                                  background: activo
                                    ? "var(--kipu-accent)"
                                    : "color-mix(in srgb, var(--kipu-text) 15%, transparent)",
                                }}
                              >
                                {activo && <Check size={10} className="text-white" />}
                              </div>
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      {conCambios && (
                        <div className="flex gap-2 mt-3">
                          <button
                            type="button"
                            onClick={() => setPermisosCambiados(prev => {
                              const next = { ...prev };
                              delete next[u.profile_id];
                              return next;
                            })}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors border border-borde text-tenue hover:text-texto"
                          >
                            <X size={12} /> Descartar
                          </button>
                          <button
                            type="button"
                            onClick={() => guardarPermisos(u.profile_id)}
                            disabled={guardandoPermisos === u.profile_id}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-medium transition-colors disabled:opacity-50 bg-acento"
                            onMouseEnter={e => {
                              if (guardandoPermisos !== u.profile_id) e.currentTarget.style.background = "var(--kipu-accent-h)";
                            }}
                            onMouseLeave={e => {
                              if (guardandoPermisos !== u.profile_id) e.currentTarget.style.background = "var(--kipu-accent)";
                            }}
                          >
                            {guardandoPermisos === u.profile_id ? (
                              <Girando tamano="w-3 h-3" color="#FFFFFF" />
                            ) : (
                              <Check size={12} />
                            )}
                            Guardar permisos
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}