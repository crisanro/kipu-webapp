"use client";

import { useAvisos } from "@/components/ui/Avisos";
import Hoja from "@/components/ui/Hoja";
import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  Plus, Save, Power, Pencil, AlertTriangle
} from "lucide-react";
import { detalleError } from "@/lib/errores";
import { Girando } from "@/components/ui/Esqueleto";

interface Props {
  estructura:   any[];
  onActualizar: () => void;
}

// Comparación con nuestro registro del SRI (catastro): puede no estar al día, así
// que solo sugiere (los abiertos que faltan) y avisa (los cerrados); no cambia nada solo.
interface EstabSri {
  codigo:           string;
  nombre_comercial: string | null;
  provincia:        string | null;
  canton:           string | null;
  parroquia:        string | null;
}
interface ComparacionSri {
  faltan:   EstabSri[];
  cerrados: string[];   // activos en Kipu que el registro tiene cerrados
}
const URL_SRI = "/api/v1/app/estructura/sri";

const lugar = (e: EstabSri) => [e.parroquia, e.canton].filter(Boolean).join(", ");

// ── Modal genérico ─────────────────────────────────────────────────────────────
// Hoja: en el celular sube desde abajo; en la compu, diálogo centrado
function Modal({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode
}) {
  return (
    <Hoja abierta onCerrar={onClose} titulo={title} tamano="sm">
      <div className="space-y-3">{children}</div>
    </Hoja>
  );
}

// ── Campo de formulario ────────────────────────────────────────────────────────
function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs mb-1.5 text-sutil">{label}</label>
      {children}
    </div>
  );
}

const inputStyle = {
  background: "var(--kipu-surface)",
  border: "1px solid var(--kipu-border)",
  color: "var(--kipu-text)",
};

const inputDisStyle = {
  background: "color-mix(in srgb, var(--kipu-text) 5%, transparent)",
  border: "1px solid var(--kipu-border)",
  color: "var(--kipu-subtle)",
};

// Botón de acción de cada fila (fuera del componente: dentro se montaba de nuevo en cada pintada)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BtnAccion({ onClick, style, title, children }: any) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="p-1.5 rounded-lg transition-colors flex items-center justify-center"
      style={style}
      title={title}
    >
      {children}
    </button>
  );
}

export default function TabEstructura({ estructura, onActualizar }: Props) {
  const avisos    = useAvisos();

  // ── Helper: invalida caché local + refresca datos ────────────────────────────
  const invalidarEstructuraLocal = () => {
    sessionStorage.removeItem("kipu:estructura");
    onActualizar();
  };

  // ── Modales ──────────────────────────────────────────────────────────────────
  type ModalState =
    | { tipo: "crearEstab"; sri?: EstabSri }   // sri: agregado desde el registro del SRI
    | { tipo: "editarEstab"; estab: any }
    | { tipo: "crearPunto"; estabCodigo: string }
    | { tipo: "editarPunto"; punto: any }
    | { tipo: "secuencial"; punto: any }
    | null;

  const [modal, setModal] = useState<ModalState>(null);

  // ── Forms ────────────────────────────────────────────────────────────────────
  const [estabForm,   setEstabForm]   = useState({ codigo: "001", nombre_comercial: "", direccion: "" });
  const [puntoForm,   setPuntoForm]   = useState({ establecimiento_codigo: "001", codigo: "001", nombre: "" });
  const [editEstab,   setEditEstab]   = useState({ nombre_comercial: "", direccion: "" });
  const [editPunto,   setEditPunto]   = useState({ nombre: "" });

  const [saving,    setSaving]    = useState(false);
  const [toggling,  setToggling]  = useState<number | null>(null);
  const [error,     setError]     = useState("");

  const cerrar = () => { setModal(null); setError(""); };

  // ── Nuestro registro del SRI: se vuelve a comparar cada vez que cambia la estructura
  const [sri, setSri] = useState<ComparacionSri | null>(null);
  useEffect(() => {
    let vigente = true;
    api.get(URL_SRI)
      .then((r) => { if (vigente) setSri(r.data?.data ?? null); })
      .catch(() => { if (vigente) setSri(null); });   // sin datos no se muestra nada
    return () => { vigente = false; };
  }, [estructura]);
  const sriModal = modal?.tipo === "crearEstab" ? modal.sri : undefined;

  // ── Crear y editar: guardar, olvidar la estructura guardada y cerrar ─────────
  const BASE = "/api/v1/app/estructura";
  const enviar = async (metodo: "post" | "put", url: string, body: object, porDefecto: string, despues?: () => void) => {
    setError(""); setSaving(true);
    try {
      await api[metodo](url, body);
      invalidarEstructuraLocal(); cerrar(); despues?.();
    } catch (e: unknown) {
      setError(detalleError(e, porDefecto));
    } finally { setSaving(false); }
  };
  // Desde el registro del SRI nace con su punto de emisión 001
  const crearEstab   = () => enviar("post", `${BASE}/establecimientos`, { ...estabForm, con_punto: !!sriModal },
                                    "Error al crear.",
                                    () => setEstabForm({ codigo: "001", nombre_comercial: "", direccion: "" }));
  const agregarDelSri = (e: EstabSri) => {
    setEstabForm({ codigo: e.codigo, nombre_comercial: e.nombre_comercial ?? "", direccion: "" });
    setModal({ tipo: "crearEstab", sri: e });
  };
  const guardarEstab = (id: number) => enviar("put", `${BASE}/establecimientos/${id}`, editEstab, "Error al actualizar.");
  const crearPunto   = () => enviar("post", `${BASE}/puntos-emision`, puntoForm, "Error al crear.");
  const guardarPunto = (id: number) => enviar("put", `${BASE}/puntos-emision/${id}`, editPunto, "Error al actualizar.");

  // ── Activar o desactivar ─────────────────────────────────────────────────────
  const alternar = async (url: string, id: number, activo: boolean, porDefecto: string) => {
    setToggling(id);
    try {
      await api.put(url, { is_active: !activo });
      invalidarEstructuraLocal();
    } catch (e: unknown) {
      avisos.error(detalleError(e, porDefecto));
    } finally { setToggling(null); }
  };
  const toggleEstab = (id: number, activo: boolean) =>
    alternar(`${BASE}/establecimientos/${id}`, id, activo, "No se pudo cambiar el establecimiento.");
  const togglePunto = (id: number, activo: boolean) =>
    alternar(`${BASE}/puntos-emision/${id}`, id, activo, "No se pudo cambiar el punto de emisión.");

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">

      {/* Abiertos según nuestro registro del SRI que aún no están en Kipu */}
      {sri && sri.faltan.length > 0 && (
        <div className="rounded-xl bg-superficie border border-borde px-5 py-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-texto">Según nuestro registro del SRI</h2>
            <p className="text-xs text-sutil">
              {sri.faltan.length === 1 ? "Tienes este establecimiento abierto, que aún no está"
                                       : "Tienes estos establecimientos abiertos, que aún no están"} en Kipu.
              El registro puede no estar al día: agrega solo los que uses.
            </p>
          </div>
          {sri.faltan.map((e) => (
            <div key={e.codigo} className="flex items-center gap-2">
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-presionado text-tenue shrink-0">{e.codigo}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-texto truncate">{e.nombre_comercial || "Sin nombre comercial"}</p>
                {lugar(e) && <p className="text-xs text-sutil truncate">{lugar(e)}</p>}
              </div>
              <button
                type="button"
                onClick={() => agregarDelSri(e)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 border border-borde text-acento hover:bg-presionado"
              >
                <Plus size={13} /> Agregar
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Lista establecimientos */}
      <div
        className="rounded-xl overflow-hidden bg-superficie border border-borde"
      >
        <div
          className="flex items-center justify-between px-5 py-4 border-b border-borde"
        >
          <h2 className="text-sm font-semibold text-texto">Establecimientos</h2>
          <button
            type="button"
            onClick={() => { setEstabForm({ codigo: "001", nombre_comercial: "", direccion: "" }); setModal({ tipo: "crearEstab" }); }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-medium transition-colors bg-acento hover:bg-acento-hover"
          >
            <Plus size={13} /> Agregar
          </button>
        </div>

        {estructura.length === 0 ? (
          <p className="text-sm text-center py-8 text-sutil">
            Sin establecimientos. Crea uno para poder facturar.
          </p>
        ) : (
          <div>
            {estructura.map((estab: any, idx: number) => (
              <div
                key={estab.id}
                className="px-5 py-4"
                style={{ borderTop: idx > 0 ? "1px solid var(--kipu-border)" : "none" }}
              >

                {/* Header establecimiento */}
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-mono text-xs px-2 py-0.5 rounded bg-presionado text-tenue"
                    >
                      {estab.codigo}
                    </span>
                    <span className="text-sm font-medium text-texto">
                      {estab.nombre_comercial || "Sin nombre"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span
                      className="text-xs px-2 py-0.5 rounded-full font-medium"
                      style={{
                        background: estab.is_active
                          ? "color-mix(in srgb, var(--kipu-success) 20%, transparent)"
                          : "color-mix(in srgb, var(--kipu-text) 10%, transparent)",
                        color: estab.is_active
                          ? "var(--kipu-success)"
                          : "var(--kipu-subtle)",
                      }}
                    >
                      {estab.is_active ? "Activo" : "Inactivo"}
                    </span>
                    <BtnAccion
                      onClick={() => {
                        setEditEstab({ nombre_comercial: estab.nombre_comercial || "", direccion: estab.direccion || "" });
                        setModal({ tipo: "editarEstab", estab });
                      }}
                      style={{ color: "var(--kipu-subtle)" }}
                      title="Editar"
                    >
                      <Pencil size={13} />
                    </BtnAccion>
                    <BtnAccion
                      onClick={() => toggleEstab(estab.id, estab.is_active)}
                      style={{ color: estab.is_active ? "var(--kipu-danger)" : "var(--kipu-success)" }}
                      title={estab.is_active ? "Desactivar" : "Activar"}
                    >
                      {toggling === estab.id ? (
                        <Girando tamano="w-3.5 h-3.5" />
                      ) : (
                        <Power size={13} />
                      )}
                    </BtnAccion>
                  </div>
                </div>

                <p className="text-xs mb-3 text-sutil">{estab.direccion}</p>

                {/* Aviso, no candado: el registro puede no estar al día */}
                {estab.is_active && sri?.cerrados.includes(estab.codigo) && (
                  <p className="-mt-1.5 mb-3 flex items-start gap-1.5 text-xs text-alerta-texto">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden />
                    <span>
                      Según nuestro registro del SRI este establecimiento está cerrado. Si lo reabriste,
                      ignora este aviso; si no, el SRI podría rechazar lo que factures con él.
                    </span>
                  </p>
                )}

                {/* Puntos de emisión */}
                <div
                  className="space-y-2 pl-2 border-l border-borde"
                >
                  {estab.puntos_emision?.map((punto: any) => (
                    <div
                      key={punto.id}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 bg-texto/4"
                    >
                      <span className="font-mono text-xs shrink-0 text-sutil">{punto.codigo}</span>
                      <span className="text-xs flex-1 truncate text-texto">{punto.nombre}</span>

                      {/* Desglose de secuenciales por tipo */}
                      <div className="flex gap-1 shrink-0">
                        {punto.secuenciales?.produccion && Object.entries(punto.secuenciales.produccion).map(([tipo, sec]: [string, any]) => (
                          (sec as number) > 0 && (
                            <span
                              key={tipo}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                              style={{
                                background: "color-mix(in srgb, var(--kipu-text) 6%, transparent)",
                                color: "var(--kipu-subtle)",
                              }}
                            >
                              {tipo}:{sec}
                            </span>
                          )
                        ))}
                      </div>

                      {punto.es_canal_whatsapp && (
                        <span
                          className="text-xs px-1.5 py-0.5 rounded shrink-0 font-medium bg-exito/20 text-exito"
                        >
                          WS
                        </span>
                      )}
                      <span
                        className="text-xs px-1.5 py-0.5 rounded-full shrink-0 font-medium"
                        style={{
                          background: punto.is_active
                            ? "color-mix(in srgb, var(--kipu-success) 20%, transparent)"
                            : "color-mix(in srgb, var(--kipu-text) 10%, transparent)",
                          color: punto.is_active
                            ? "var(--kipu-success)"
                            : "var(--kipu-subtle)",
                        }}
                      >
                        {punto.is_active ? "Activo" : "Inactivo"}
                      </span>

                      {/* Editar nombre */}
                      <BtnAccion
                        onClick={() => { setEditPunto({ nombre: punto.nombre || "" }); setModal({ tipo: "editarPunto", punto }); }}
                        style={{ color: "var(--kipu-subtle)" }}
                        title="Editar"
                      >
                        <Pencil size={12} />
                      </BtnAccion>

                      {/* Editar secuencial */}
                      <BtnAccion
                        onClick={() => { setModal({ tipo: "secuencial", punto }); }}
                        style={{ color: "var(--kipu-warning)" }}
                        title="Editar secuenciales"
                      >
                        <span className="text-[10px] font-mono font-bold">#</span>
                      </BtnAccion>

                      {/* Toggle activo */}
                      <BtnAccion
                        onClick={() => togglePunto(punto.id, punto.is_active)}
                        style={{ color: punto.is_active ? "var(--kipu-danger)" : "var(--kipu-success)" }}
                        title={punto.is_active ? "Desactivar" : "Activar"}
                      >
                        {toggling === punto.id ? (
                          <Girando tamano="w-3 h-3" />
                        ) : (
                          <Power size={12} />
                        )}
                      </BtnAccion>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      setPuntoForm({ establecimiento_codigo: estab.codigo, codigo: "001", nombre: "" });
                      setModal({ tipo: "crearPunto", estabCodigo: estab.codigo });
                    }}
                    className="flex items-center gap-1.5 text-xs transition-colors mt-1 font-medium text-acento hover:text-acento-hover"
                  >
                    <Plus size={12} /> Agregar punto de emisión
                  </button>
                </div>

              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Modales ────────────────────────────────────────────────────────── */}

      {/* Crear establecimiento */}
      {modal?.tipo === "crearEstab" && (
        <Modal title={sriModal ? `Agregar establecimiento ${sriModal.codigo}` : "Nuevo establecimiento"} onClose={cerrar}>
          {sriModal ? (
            <Campo label="Código">
              <input value={estabForm.codigo} disabled className="w-full px-3 py-2 rounded-lg text-sm" style={inputDisStyle} />
            </Campo>
          ) : (
          <Campo label="Código (ej: 001)">
            <input
              value={estabForm.codigo}
              inputMode="numeric"
              onChange={e => setEstabForm({ ...estabForm, codigo: e.target.value })}
              placeholder="001"
              maxLength={3}
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          )}
          <Campo label="Nombre comercial">
            <input
              value={estabForm.nombre_comercial}
              onChange={e => setEstabForm({ ...estabForm, nombre_comercial: e.target.value })}
              placeholder="Sucursal principal (opcional)"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          <Campo label="Dirección">
            <input
              value={estabForm.direccion}
              onChange={e => setEstabForm({ ...estabForm, direccion: e.target.value })}
              placeholder="Dirección (opcional)"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
            {sriModal && (
              <p className="mt-1.5 text-xs text-sutil">
                {lugar(sriModal) && `Según nuestro registro del SRI está en ${lugar(sriModal)}: escribe la calle y el número. `}
                Si la dejas vacía se usa la dirección matriz.
              </p>
            )}
          </Campo>
          {sriModal && (
            <p className="text-xs text-tenue">Se crea con su punto de emisión <strong className="text-texto">001</strong>.</p>
          )}
          {error && (
            <p
              className="text-xs px-3 py-2 rounded-lg text-peligro bg-peligro-suave"
            >
              {error}
            </p>
          )}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={cerrar}
              className="flex-1 py-2.5 rounded-lg text-sm transition-colors border border-borde text-tenue hover:text-texto"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={crearEstab}
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50 bg-acento enabled:hover:bg-acento-hover"
            >
              {saving ? (
                <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
              ) : (
                <Save size={14} />
              )}
              Crear
            </button>
          </div>
        </Modal>
      )}

      {/* Editar establecimiento */}
      {modal?.tipo === "editarEstab" && (
        <Modal title={`Editar establecimiento ${modal.estab.codigo}`} onClose={cerrar}>
          <Campo label="Código">
            <input value={modal.estab.codigo} disabled className="w-full px-3 py-2 rounded-lg text-sm" style={inputDisStyle} />
          </Campo>
          <Campo label="Nombre comercial">
            <input
              value={editEstab.nombre_comercial}
              onChange={e => setEditEstab({ ...editEstab, nombre_comercial: e.target.value })}
              placeholder="Nombre comercial"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          <Campo label="Dirección">
            <input
              value={editEstab.direccion}
              onChange={e => setEditEstab({ ...editEstab, direccion: e.target.value })}
              placeholder="Dirección"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          {error && (
            <p
              className="text-xs px-3 py-2 rounded-lg text-peligro bg-peligro-suave"
            >
              {error}
            </p>
          )}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={cerrar}
              className="flex-1 py-2.5 rounded-lg text-sm transition-colors border border-borde text-tenue hover:text-texto"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => guardarEstab(modal.estab.id)}
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50 bg-acento enabled:hover:bg-acento-hover"
            >
              {saving ? (
                <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
              ) : (
                <Save size={14} />
              )}
              Guardar
            </button>
          </div>
        </Modal>
      )}

      {/* Crear punto */}
      {modal?.tipo === "crearPunto" && (
        <Modal title="Nuevo punto de emisión" onClose={cerrar}>
          <Campo label="Establecimiento">
            <input value={puntoForm.establecimiento_codigo} disabled className="w-full px-3 py-2 rounded-lg text-sm" style={inputDisStyle} />
          </Campo>
          <Campo label="Código punto (ej: 001)">
            <input
              value={puntoForm.codigo}
              inputMode="numeric"
              onChange={e => setPuntoForm({ ...puntoForm, codigo: e.target.value })}
              placeholder="001"
              maxLength={3}
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          <Campo label="Nombre">
            <input
              value={puntoForm.nombre}
              onChange={e => setPuntoForm({ ...puntoForm, nombre: e.target.value })}
              placeholder="Caja 1 (opcional)"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          {error && (
            <p
              className="text-xs px-3 py-2 rounded-lg text-peligro bg-peligro-suave"
            >
              {error}
            </p>
          )}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={cerrar}
              className="flex-1 py-2.5 rounded-lg text-sm transition-colors border border-borde text-tenue hover:text-texto"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={crearPunto}
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50 bg-acento enabled:hover:bg-acento-hover"
            >
              {saving ? (
                <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
              ) : (
                <Save size={14} />
              )}
              Crear
            </button>
          </div>
        </Modal>
      )}

      {/* Editar punto */}
      {modal?.tipo === "editarPunto" && (
        <Modal title={`Editar punto ${modal.punto.codigo}`} onClose={cerrar}>
          <Campo label="Código">
            <input value={modal.punto.codigo} disabled className="w-full px-3 py-2 rounded-lg text-sm" style={inputDisStyle} />
          </Campo>
          <Campo label="Nombre">
            <input
              value={editPunto.nombre}
              onChange={e => setEditPunto({ nombre: e.target.value })}
              placeholder="Nombre del punto"
              className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
              style={inputStyle}
              onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
              onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
            />
          </Campo>
          {error && (
            <p
              className="text-xs px-3 py-2 rounded-lg text-peligro bg-peligro-suave"
            >
              {error}
            </p>
          )}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={cerrar}
              className="flex-1 py-2.5 rounded-lg text-sm transition-colors border border-borde text-tenue hover:text-texto"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => guardarPunto(modal.punto.id)}
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50 bg-acento enabled:hover:bg-acento-hover"
            >
              {saving ? (
                <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
              ) : (
                <Save size={14} />
              )}
              Guardar
            </button>
          </div>
        </Modal>
      )}

      {/* Editar secuencial */}
      {modal?.tipo === "secuencial" && (
        <Modal title={`Secuenciales — Punto ${modal.punto.codigo}`} onClose={cerrar}>
          <div
            className="flex items-start gap-3 rounded-lg px-3 py-2.5 bg-alerta/10 border border-alerta/20"
          >
            <AlertTriangle size={14} className="shrink-0 mt-0.5 text-alerta" />
            <p className="text-xs text-alerta">
              Solo modifica si hay un hueco en la secuencia o necesitas reiniciar.
              El SRI puede rechazar comprobantes con secuenciales duplicados.
            </p>
          </div>

          {/* Producción */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-exito">
              Producción
            </p>
            {Object.entries(modal.punto.secuenciales?.produccion || {}).map(([tipo, sec]: [string, any]) => (
              <div key={`prod-${tipo}`} className="flex items-center gap-3">
                <span className="text-xs font-bold w-10 shrink-0 text-sutil">{tipo}</span>
                <input
                  type="number"
                  defaultValue={sec}
                  min={0}
                  id={`sec-produccion-${tipo}`}
                  inputMode="numeric"
                  className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
                  style={inputStyle}
                  onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
                  onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
                />
              </div>
            ))}
          </div>

          {/* Pruebas */}
          <div
            className="space-y-2 pt-2 border-t border-borde"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-info">
              Pruebas / Sandbox
            </p>
            {Object.entries(modal.punto.secuenciales?.pruebas || {}).map(([tipo, sec]: [string, any]) => (
              <div key={`test-${tipo}`} className="flex items-center gap-3">
                <span className="text-xs font-bold w-10 shrink-0 text-sutil">{tipo}</span>
                <input
                  type="number"
                  defaultValue={sec}
                  min={0}
                  id={`sec-pruebas-${tipo}`}
                  inputMode="numeric"
                  className="w-full px-3 py-2 rounded-lg text-sm transition-colors focus:outline-none"
                  style={inputStyle}
                  onFocus={e => e.currentTarget.style.borderColor = "var(--kipu-accent)"}
                  onBlur={e => e.currentTarget.style.borderColor = "var(--kipu-border)"}
                />
              </div>
            ))}
          </div>

          {error && (
            <p
              className="text-xs px-3 py-2 rounded-lg text-peligro bg-peligro-suave"
            >
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={cerrar}
              className="flex-1 py-2.5 rounded-lg text-sm transition-colors border border-borde text-tenue hover:text-texto"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                setError(""); setSaving(true);
                try {
                  const produccion: Record<string, number> = {};
                  const pruebas:    Record<string, number> = {};

                  Object.keys(modal.punto.secuenciales?.produccion || {}).forEach(tipo => {
                    const el = document.getElementById(`sec-produccion-${tipo}`) as HTMLInputElement;
                    produccion[tipo] = parseInt(el?.value || "0");
                  });

                  Object.keys(modal.punto.secuenciales?.pruebas || {}).forEach(tipo => {
                    const el = document.getElementById(`sec-pruebas-${tipo}`) as HTMLInputElement;
                    pruebas[tipo] = parseInt(el?.value || "0");
                  });

                  await api.patch(
                    `/api/v1/app/estructura/puntos-emision/${modal.punto.id}/secuencial`,
                    { secuenciales: { produccion, pruebas } }
                  );
                  invalidarEstructuraLocal(); cerrar();
                } catch (e: any) {
                  setError(detalleError(e, "Error al actualizar secuenciales."));
                } finally { setSaving(false); }
              }}
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50 bg-alerta"
            >
              {saving ? (
                <Girando tamano="w-3.5 h-3.5" color="#FFFFFF" />
              ) : (
                <Save size={14} />
              )}
              Actualizar
            </button>
          </div>
        </Modal>
      )}

    </div>
  );
}