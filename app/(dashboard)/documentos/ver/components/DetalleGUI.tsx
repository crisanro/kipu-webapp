"use client";
// Guía de remisión: quién lleva, a quién, desde dónde y qué. No tiene valores.
// La factura se abre también desde «Documentos relacionados».
import { useRouter } from "next/navigation";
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

export default function DetalleGUI({ factura }: { factura: FacturaBase }) {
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
              {factura.doc_origen_emitido_id && (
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
