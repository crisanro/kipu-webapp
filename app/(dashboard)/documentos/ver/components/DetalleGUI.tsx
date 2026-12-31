"use client";
// Guía de remisión: quién lleva, a quién, desde dónde y qué. No tiene valores.
// La factura se abre también desde «Documentos relacionados».
//
// Si salió sin factura, aquí se le enlaza una: es interno, el XML no cambia.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, X } from "lucide-react";
import api from "@/lib/api";
import { useAvisos } from "@/components/ui/Avisos";
import { detalleError } from "@/lib/errores";
import { esModoContador } from "@/lib/modoContador";
import { useAuthStore } from "@/store/auth.store";
import { tienePermiso } from "@/components/dashboard/DashboardNav";
import Hoja from "@/components/ui/Hoja";
import DocOrigenSelector from "../../emitir/components/DocOrigenSelector";
import { rutas } from "@/lib/rutas";
import Boton from "@/components/ui/Boton";
import { Dato, SeccionAdicionales, SeccionEmisor, TIPO_ID, type FacturaBase } from "./DetalleShared";

interface DetalleItem { codigoInterno?: string; descripcion: string; cantidad: string }
interface Destinatario {
  identificacionDestinatario?: string; razonSocialDestinatario?: string; dirDestinatario?: string;
  motivoTraslado?: string; numDocSustento?: string; fechaEmisionDocSustento?: string;
  detalles?: { detalle?: DetalleItem | DetalleItem[] };
}

const lista = <T,>(v: T | T[] | undefined | null): T[] => (v ? (Array.isArray(v) ? v : [v]) : []);

export default function DetalleGUI({ factura, onRecargar }: { factura: FacturaBase; onRecargar: () => void }) {
  const router = useRouter();
  const datos  = factura.datos ?? {};
  const info   = datos.infoGuiaRemision ?? {};
  const destinatarios = lista<Destinatario>(datos.destinatarios?.destinatario);

  return (
    <>
      <section className="rounded-xl border border-borde bg-superficie p-4">
        <h2 className="mb-2 text-sm font-semibold text-texto">Transporte</h2>
        <Dato etiqueta="Placa"         valor={<span className="font-mono font-medium">{info.placa}</span>} />
        <Dato etiqueta="Transportista" valor={info.razonSocialTransportista} />
        <Dato etiqueta={TIPO_ID[info.tipoIdentificacionTransportista] ?? "Identificación"} valor={info.rucTransportista} />
        <Dato etiqueta="Sale el"       valor={info.fechaIniTransporte} />
        <Dato etiqueta="Llega el"      valor={info.fechaFinTransporte} />
        <Dato etiqueta="Partida"       valor={info.dirPartida} />
      </section>

      {factura.guia_sin_factura && <FacturaEnlazada guia={factura} onRecargar={onRecargar} />}

      {destinatarios.map((d, n) => {
        const items = lista<DetalleItem>(d.detalles?.detalle);
        return (
          <div key={n} className="space-y-4">
            <section className="rounded-xl border border-borde bg-superficie p-4">
              <h2 className="mb-2 text-sm font-semibold text-texto">Quién recibe</h2>
              <Dato etiqueta="Nombre"         valor={d.razonSocialDestinatario} />
              <Dato etiqueta="Identificación" valor={d.identificacionDestinatario} />
              <Dato etiqueta="Entrega"        valor={d.dirDestinatario} />
              <Dato etiqueta="Motivo"         valor={d.motivoTraslado} />
              {d.numDocSustento && (
                <Dato etiqueta="Factura" valor={<span className="font-mono">{d.numDocSustento}</span>} />
              )}
              {d.fechaEmisionDocSustento && <Dato etiqueta="Fecha de la factura" valor={d.fechaEmisionDocSustento} />}
              {factura.doc_origen_emitido_id && !factura.guia_sin_factura && (
                <Boton variante="secundario" tamano="sm" className="mt-3"
                       onClick={() => router.push(rutas.documento(factura.doc_origen_emitido_id!))}>
                  Ver la factura
                </Boton>
              )}
            </section>

            <section className="overflow-hidden rounded-xl border border-borde bg-superficie">
              <h2 className="border-b border-borde px-4 py-3 text-sm font-semibold text-texto">Productos ({items.length})</h2>
              <ul className="divide-y divide-borde">
                {items.map((i, k) => (
                  <li key={k} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm text-texto">{i.descripcion}</p>
                      {i.codigoInterno && <p className="mt-0.5 font-mono text-xs text-sutil">{i.codigoInterno}</p>}
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular-nums text-texto">{Number(i.cantidad)}</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        );
      })}

      <SeccionAdicionales datos={datos} />
      <SeccionEmisor trib={datos.infoTributaria ?? {}} />
    </>
  );
}

function FacturaEnlazada({ guia, onRecargar }: { guia: FacturaBase; onRecargar: () => void }) {
  const router  = useRouter();
  const empresa = useAuthStore((s) => s.empresa);
  const avisos  = useAvisos();
  const [abierta,   setAbierta]   = useState(false);
  const [guardando, setGuardando] = useState(false);
  const enlazada = guia.doc_origen_emitido;
  const vigente  = !["ANULADO", "DEVUELTA", "RECHAZADO"].includes(guia.estado_sri);
  const puede    = tienePermiso(empresa, "emitir") && !esModoContador(empresa);

  const enlazar = async (id: string | null) => {
    if (guardando) return;
    setGuardando(true);
    try {
      await api.patch(`/api/v1/app/documentos/${guia.id}/factura`, { factura_id: id });
      avisos.exito(id ? "Factura enlazada." : "Factura quitada de la guía.");
      setAbierta(false);
      onRecargar();
    } catch (e) {
      avisos.error(detalleError(e, "No pudimos enlazar la factura. Inténtalo de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="rounded-xl border border-borde bg-superficie p-4">
      <h2 className="mb-2 text-sm font-semibold text-texto">Factura</h2>
      {enlazada ? (
        <>
          <Dato etiqueta="Enlazada" valor={<span className="font-mono">{enlazada.numero_doc}</span>} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Boton variante="secundario" tamano="sm" onClick={() => router.push(rutas.documento(enlazada.id))}>Ver la factura</Boton>
            {puede && vigente && <Boton variante="fantasma" tamano="sm" disabled={guardando} onClick={() => setAbierta(true)}>Cambiar</Boton>}
            {puede && <Boton variante="fantasma" tamano="sm" icono={<X size={14} />} disabled={guardando} onClick={() => void enlazar(null)}>Quitar</Boton>}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-sutil">Esta guía salió sin factura.</p>
          {puede && vigente && (
            <Boton variante="secundario" tamano="sm" className="mt-3" icono={<Link2 size={14} />} onClick={() => setAbierta(true)}>
              Enlazar una factura
            </Boton>
          )}
        </>
      )}
      <Hoja abierta={abierta} onCerrar={() => setAbierta(false)} titulo="Enlazar una factura"
            descripcion="Solo se enlaza dentro de Kipu: la guía autorizada no cambia.">
        <DocOrigenSelector
          tiposDoc="FAC" tabla="emitidos" value={null} label="Factura de esta mercadería"
          externoNoDisponible="Solo aparecen las facturas que emitiste en Kipu, sin las anuladas ni las rechazadas."
          sandbox={!!guia.es_sandbox} conEnEspera
          onChange={(d) => { if (d?.tipo === "kipu") void enlazar(d.data.id); }}
        />
      </Hoja>
    </section>
  );
}
