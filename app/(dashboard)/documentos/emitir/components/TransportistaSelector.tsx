"use client";

// Quién lleva la mercadería (guía de remisión): los transportistas que ya se
// usaron, el último primero. Se guardan solos al emitir una guía, así que aquí no
// hay "crear": con «Otro transportista» se escribe a mano y queda guardado.
// En «Ver todos» se buscan, se corrigen (nombre y placas) y se quitan.

import { useState, type ReactNode } from "react";
import { Pencil, Search, Trash2, UserPlus, Users, X } from "lucide-react";
import api from "@/lib/api";
import { detalleError } from "@/lib/errores";
import { NOMBRE_TIPO_ID } from "@/lib/identificacion";
import { useAvisos } from "@/components/ui/Avisos";
import Boton from "@/components/ui/Boton";
import BotonIcono from "@/components/ui/BotonIcono";
import { Campo, Entrada } from "@/components/ui/Campo";
import { useConfirmar } from "@/components/ui/Confirmar";
import FilaLista from "@/components/ui/FilaLista";
import Hoja from "@/components/ui/Hoja";

/** Lo que devuelve GET /transportistas. placas: la última usada va primero. */
export interface Transportista {
  id:             string;
  tipo_id:        string;
  identificacion: string;
  nombre:         string;
  placas:         string[];
}

const RUTA       = "/api/v1/app/transportistas";
const A_LA_VISTA = 3;

/** Nunca falla: sin la lista, el transportista se escribe a mano como siempre. */
export async function cargarTransportistas(): Promise<Transportista[]> {
  try {
    return (await api.get(RUTA)).data?.data ?? [];
  } catch {
    return [];
  }
}

const datosDe = (t: Transportista) => [t.identificacion, t.placas.join(", ")].filter(Boolean).join(" · ");

export default function TransportistaSelector({ lista, elegido, aMano, onElegir, onCambiar, onOtro, onLista, children }: {
  lista:     Transportista[];
  elegido?:  Transportista;
  /** Se está escribiendo uno que no está en la lista. */
  aMano:     boolean;
  onElegir:  (t: Transportista) => void;
  /** Volver a la lista. */
  onCambiar: () => void;
  onOtro:    () => void;
  /** La lista cambió (se corrigió o se quitó uno). */
  onLista:   (lista: Transportista[]) => void;
  /** Los campos para escribirlo a mano. */
  children:  ReactNode;
}) {
  const [verTodos, setVerTodos] = useState(false);

  if (elegido) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-presionado px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-texto">{elegido.nombre}</p>
          <p className="text-xs text-sutil">{NOMBRE_TIPO_ID[elegido.tipo_id] ?? "Identificación"} {elegido.identificacion}</p>
        </div>
        <Boton variante="fantasma" tamano="sm" onClick={onCambiar}>Cambiar</Boton>
      </div>
    );
  }

  if (aMano || lista.length === 0) {
    return (
      <>
        {children}
        {lista.length > 0 && (
          <Boton variante="fantasma" tamano="sm" icono={<Users size={14} />} onClick={onCambiar}>Elegir uno guardado</Boton>
        )}
      </>
    );
  }

  return (
    <div>
      <ul className="-mx-4 divide-y divide-borde border-y border-borde">
        {lista.slice(0, A_LA_VISTA).map((t, i) => (
          <li key={t.id}>
            <FilaLista onClick={() => onElegir(t)} titulo={t.nombre} subtitulo={datosDe(t)}
                       finAbajo={i === 0 ? <span className="text-xs text-sutil">Último usado</span> : undefined} />
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Boton variante="secundario" tamano="sm" icono={<UserPlus size={14} />} onClick={onOtro}>Otro transportista</Boton>
        <Boton variante="fantasma" tamano="sm" icono={<Users size={14} />} onClick={() => setVerTodos(true)}>
          Ver todos ({lista.length})
        </Boton>
      </div>
      <HojaTransportistas abierta={verTodos} onCerrar={() => setVerTodos(false)} lista={lista} onLista={onLista}
                          onElegir={(t) => { setVerTodos(false); onElegir(t); }} />
    </div>
  );
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function HojaTransportistas({ abierta, onCerrar, lista, onLista, onElegir }: {
  abierta:  boolean;
  onCerrar: () => void;
  lista:    Transportista[];
  onLista:  (lista: Transportista[]) => void;
  onElegir: (t: Transportista) => void;
}) {
  const avisos    = useAvisos();
  const confirmar = useConfirmar();
  const [buscar,    setBuscar]    = useState("");
  const [editando,  setEditando]  = useState<Transportista | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cerrar = () => { setEditando(null); setBuscar(""); onCerrar(); };
  const q      = sinTildes(buscar.trim());
  const vistos = q ? lista.filter(t => sinTildes(`${t.nombre} ${t.identificacion} ${t.placas.join(" ")}`).includes(q)) : lista;

  const guardar = async () => {
    if (!editando) return;
    setGuardando(true);
    try {
      const res = await api.patch(`${RUTA}/${editando.id}`, { nombre: editando.nombre, placas: editando.placas });
      onLista(lista.map(t => (t.id === editando.id ? res.data.data : t)));
      setEditando(null);
    } catch (e) {
      avisos.error(detalleError(e, "No pudimos guardar los cambios. Inténtalo de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async (t: Transportista) => {
    if (!(await confirmar({ titulo: `¿Quitar a ${t.nombre}?`, mensaje: "Ya no saldrá en la lista. Las guías que hizo no cambian.",
                            textoConfirmar: "Quitar", peligro: true }))) return;
    try {
      await api.delete(`${RUTA}/${t.id}`);
      const quedan = lista.filter(x => x.id !== t.id);
      setEditando(null);
      if (quedan.length === 0) cerrar();
      onLista(quedan);
    } catch (e) {
      avisos.error(detalleError(e, "No pudimos quitarlo. Inténtalo de nuevo."));
    }
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={cerrar}
      cerrable={!guardando}
      titulo={editando ? "Corregir transportista" : "Transportistas guardados"}
      descripcion={editando ? `${NOMBRE_TIPO_ID[editando.tipo_id] ?? "Identificación"} ${editando.identificacion}` : undefined}
      pie={editando && (
        <>
          <Boton variante="secundario" onClick={() => setEditando(null)} disabled={guardando}>Volver</Boton>
          <Boton onClick={guardar} cargando={guardando} disabled={!editando.nombre.trim()}>Guardar</Boton>
        </>
      )}
    >
      {editando ? (
        <div className="space-y-4">
          <Campo etiqueta="Nombre">
            <Entrada teclado="nombre" value={editando.nombre} maxLength={300}
                     onChange={e => setEditando({ ...editando, nombre: e.target.value.toUpperCase() })} />
          </Campo>
          <div>
            <p className="mb-1.5 text-xs font-medium text-tenue">Placas</p>
            {editando.placas.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {editando.placas.map(p => (
                  <li key={p} className="inline-flex items-center rounded-lg border border-borde pl-3 font-mono text-sm text-texto">
                    {p}
                    <BotonIcono etiqueta={`Quitar la placa ${p}`} icono={<X size={14} />} tamano="sm"
                                onClick={() => setEditando({ ...editando, placas: editando.placas.filter(x => x !== p) })} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-sutil">Sin placas guardadas.</p>}
            <p className="mt-1.5 text-xs text-sutil">Las placas nuevas se guardan solas al emitir una guía.</p>
          </div>
          <Boton variante="fantasma" tamano="sm" icono={<Trash2 size={14} />} disabled={guardando}
                 onClick={() => void quitar(editando)}>
            Quitar de la lista
          </Boton>
        </div>
      ) : (
        <div className="space-y-3">
          {lista.length > 5 && (
            <Entrada teclado="buscar" value={buscar} onChange={e => setBuscar(e.target.value)} prefijo={<Search size={16} />}
                     placeholder="Buscar por nombre, identificación o placa…" aria-label="Buscar transportista" />
          )}
          {vistos.length === 0 && <p className="text-sm text-sutil">Ninguno coincide con esa búsqueda.</p>}
          <ul className="-mx-5 divide-y divide-borde">
            {vistos.map(t => (
              <li key={t.id} className="flex items-center pr-3">
                <FilaLista onClick={() => { setBuscar(""); onElegir(t); }} titulo={t.nombre} subtitulo={datosDe(t)} className="min-w-0 flex-1 pl-5" />
                <BotonIcono etiqueta={`Corregir a ${t.nombre}`} icono={<Pencil size={16} />} onClick={() => setEditando(t)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Hoja>
  );
}
