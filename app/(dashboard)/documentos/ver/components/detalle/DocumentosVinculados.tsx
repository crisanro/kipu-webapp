"use client";
import { rutas } from "@/lib/rutas";
import { Link2 } from "lucide-react";
import { type FacturaBase, type RetencionRecibida } from "./utils";
import { tipoComprobante } from "@/lib/estados";
import Seccion from "@/components/ui/Seccion";
import FilaLista from "@/components/ui/FilaLista";
import { InsigniaSri } from "@/components/ui/InsigniaEstado";
import { dosDecimales } from "@/lib/dinero";

// Documento que originó este comprobante, los que se emitieron a partir de él y
// las retenciones que el cliente hizo sobre la factura (con lo que le toca a
// esta factura), en una sección plegable: tocar uno lo abre.
export default function DocumentosVinculados({ factura }: { factura: FacturaBase }) {
  const origen      = factura.doc_origen_emitido;
  const derivados   = factura.documentos_derivados ?? [];
  const retenciones = factura.retenciones_recibidas ?? [];
  const total       = (origen ? 1 : 0) + derivados.length + retenciones.length;
  if (total === 0) return null;
  const retenido    = retenciones.reduce((s, r) => s + (r.total || 0), 0);

  const filaRetencion = (r: RetencionRecibida) => (
    <FilaLista
      key={`ret-${r.id}`}
      href={rutas.recibido(r.id)}
      className="-mx-4 w-auto"
      titulo={<span className="font-mono">{r.numero_doc}</span>}
      subtitulo={[
        "Retención recibida",
        r.renta > 0 && `Renta $${dosDecimales(r.renta)}`,
        r.iva   > 0 && `IVA $${dosDecimales(r.iva)}`,
      ].filter(Boolean).join(" · ")}
      fin={`$${dosDecimales(r.total)}`}
    />
  );

  const fila = (d: any, etiqueta?: string) => (
    <FilaLista
      key={d.id}
      href={rutas.documento(d.id)}
      className="-mx-4 w-auto"
      titulo={<span className="font-mono">{d.numero_doc}</span>}
      subtitulo={[etiqueta, tipoComprobante(d.tipo_doc).etiqueta].filter(Boolean).join(" · ")}
      fin={d.tipo_doc === "GUI" ? undefined : `$${dosDecimales(d.importe_total)}`}
      finAbajo={d.estado_sri ? <InsigniaSri estado={d.estado_sri} conIcono={false} /> : undefined}
    />
  );

  return (
    <Seccion
      titulo="Documentos relacionados"
      icono={Link2}
      resumen={[
        total === 1 ? "1 documento" : `${total} documentos`,
        retenciones.length > 0 && `te retuvieron $${dosDecimales(retenido)}`,
      ].filter(Boolean).join(" · ")}
    >
      <div className="-my-3 divide-y divide-borde">
        {origen && fila(origen, factura.guia_sin_factura ? "Enlazada" : "Origen")}
        {derivados.map(d => fila(d))}
        {retenciones.map(filaRetencion)}
      </div>
    </Seccion>
  );
}
