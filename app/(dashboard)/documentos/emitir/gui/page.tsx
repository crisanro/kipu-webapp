"use client";
// Guía de remisión desde una factura autorizada, o que todavía espera al SRI (la guía
// se envía después de ella). Con ?doc_id=… (botón «Generar
// guía» de la factura) o eligiendo la factura aquí llega todo cargado: quien
// recibe, direcciones, fechas y productos. Solo falta la placa y el transportista.
//
// También sale sin factura (traslados entre locales, consignación, o una venta que se
// factura al entregar): ahí se escribe el motivo, quién recibe y los productos. La
// factura se enlaza después desde el detalle de la guía.
//
// La guía no lleva valores. Una factura puede tener varias guías (entregas por
// partes): se avisa, no se bloquea.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CalendarDays, Building2, Clock, FileText, Info, MapPin, Package, PencilLine, Plus, RotateCcw, Search, Trash2, Truck } from "lucide-react";
import api from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { useSandboxStore } from "@/store/sandbox.store";
import { useBorrador } from "@/lib/borradores";
import { esPlanRequerido, tieneAccesoAEmitir } from "@/lib/emision";
import { detalleError } from "@/lib/errores";
import { hoyEC } from "@/lib/fecha";
import { dolares } from "@/lib/dinero";
import { rutas } from "@/lib/rutas";
import { errorIdentificacion, esCorreoValido, NOMBRE_TIPO_ID, opcionesTipoId, TECLADO_ID } from "@/lib/identificacion";
import { useBuscarNombre } from "@/lib/identificacion-lookup";
import BloqueoPlanPro, { MENSAJE_PLAN_GUIAS } from "@/components/dashboard/BloqueoPlanPro";
import Boton from "@/components/ui/Boton";
import BotonIcono from "@/components/ui/BotonIcono";
import { Campo, Entrada } from "@/components/ui/Campo";
import ChipsFiltro from "@/components/ui/ChipsFiltro";
import { Esqueleto, EsqueletoFilas } from "@/components/ui/Esqueleto";
import FilaLista from "@/components/ui/FilaLista";
import Seccion from "@/components/ui/Seccion";
import ClienteSelector, { type Cliente } from "../components/ClienteSelector";
import CamposAdicionales, { type CampoAdicional } from "../components/CamposAdicionales";
import DocOrigenSelector, { type DocOrigen } from "../components/DocOrigenSelector";
import TransportistaSelector, { cargarTransportistas, type Transportista } from "../components/TransportistaSelector";
import EmisionLayout from "../components/EmisionLayout";
import PantallaResultado from "../components/PantallaResultado";
import PuntoEmision from "../components/PuntoEmision";
import { useEmision } from "../components/useEmision";
import { usePuntoEmision } from "../components/usePuntoEmision";

// ── Lo que devuelve GET /documentos/guia/preparar ─────────────────────────────
interface Preparada {
  /** null: guía sin factura (sinFacturaVacia). */
  factura: { id: string; numero_doc: string; fecha_emision: string; importe_total: number; en_espera?: boolean } | null;
  consumidor_final: boolean;
  destinatario: { tipo_id: string | null; identificacion: string; nombre: string; direccion: string; email?: string };
  dir_partida:  string;
  motivo:       string;
  fecha_inicio: string;
  fecha_fin:    string;
  items:        { codigo?: string | null; descripcion: string; cantidad: string | number }[];
  guias:        { id: string; numero_doc: string; estado_sri: string }[];
}
/** El número existe en varios puntos de emisión: hay que elegir. */
interface OpcionFactura { id: string; numero_doc: string; fecha_emision: string; importe_total: number; cliente: string }

// ── Formulario ────────────────────────────────────────────────────────────────
interface ItemGuia { n: number; codigo: string; descripcion: string; cantidad: string; /** null: sin factura */ enFactura: number | null;
  /** No está en el catálogo: se escribe en su fila. */ aMano?: boolean }
interface Formulario {
  placa: string;
  transpTipo: string; transpId: string; transpNombre: string; conductor: string;
  destTipo: string; destId: string; destNombre: string; destDireccion: string;
  /** undefined: no se ve el correo de la factura (el backend usa el que tenga). */
  destEmail?: string;
  /** undefined: la del establecimiento desde el que se emite (sin factura). */
  partida?: string;
  motivo: string; inicio: string; fin: string;
  items: ItemGuia[];
}

const TIPOS_ID = opcionesTipoId();
const PLACA_OK = /^[A-Z0-9]{3,20}$/;

// Los más comunes sin factura; el motivo también se escribe
const MOTIVOS = [
  { valor: "Venta", etiqueta: "Venta" },
  { valor: "Traslado entre establecimientos de la misma empresa", etiqueta: "Entre mis locales" },
  { valor: "Consignación", etiqueta: "Consignación" },
  { valor: "Devolución",   etiqueta: "Devolución" },
];
const esVenta = (motivo: string) => /\bventas?\b/i.test(motivo);

const sinFacturaVacia = (): Preparada => ({
  factura: null, consumidor_final: false,
  destinatario: { tipo_id: "04", identificacion: "", nombre: "", direccion: "", email: "" },
  dir_partida: "", motivo: "", fecha_inicio: hoyEC(), fecha_fin: hoyEC(), items: [], guias: [],
});

const itemsDe = (p: Preparada): ItemGuia[] => p.items.map((i, n) => ({
  n, codigo: i.codigo ?? "", descripcion: i.descripcion, cantidad: String(Number(i.cantidad)), enFactura: Number(i.cantidad),
}));

const formularioDe = (p: Preparada): Formulario => ({
  placa: "", transpTipo: "04", transpId: "", transpNombre: "", conductor: "",
  destTipo: p.destinatario.tipo_id ?? "05", destId: p.destinatario.identificacion,
  destNombre: p.destinatario.nombre, destDireccion: p.destinatario.direccion, destEmail: p.destinatario.email,
  partida: p.factura ? p.dir_partida : undefined, motivo: p.motivo, inicio: p.fecha_inicio, fin: p.fecha_fin,
  items: itemsDe(p),
});

const origenDe = (p: Preparada): DocOrigen => p.factura && ({
  tipo: "kipu",
  data: {
    id: p.factura.id, numero_doc: p.factura.numero_doc, tipo_doc: "FAC", cod_doc: "01",
    fecha_emision: p.factura.fecha_emision, importe_total: p.factura.importe_total,
    razon_social: p.destinatario.nombre || "CONSUMIDOR FINAL", identificacion: p.destinatario.identificacion,
    estado_sri: p.factura.en_espera ? "RECIBIDA" : "AUTORIZADO",
  },
});

const cantidadDe   = (texto: string) => Number(texto.replace(",", ".")) || 0;
const limpiarPlaca = (texto: string) => texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
const fechaCorta   = (iso: string) => iso.split("-").reverse().join("/");
const cuantos      = (n: number) => (n === 1 ? "1 producto" : `${n} productos`);

/** Lo primero que falta o está mal, o null si se puede emitir. */
function queFalta(f: Formulario, p: Preparada): string | null {
  if (!p.factura && !f.motivo.trim()) return "Elige o escribe el motivo del traslado.";
  if (!f.placa) return "Escribe la placa del vehículo.";
  if (!PLACA_OK.test(f.placa)) return "La placa solo lleva letras y números, por ejemplo ABC1234.";
  const errTransp = errorIdentificacion(f.transpTipo, f.transpId);
  if (errTransp) return `Transportista: ${errTransp}`;
  if (!f.transpNombre.trim()) return "Escribe el nombre del transportista.";
  if (!p.factura && !f.destId) return "Elige quién recibe la mercadería.";
  if (f.destId !== p.destinatario.identificacion || !f.destId) {
    const errDest = errorIdentificacion(f.destTipo, f.destId);
    if (errDest) return `Quien recibe: ${errDest}`;
  }
  if (!f.destNombre.trim()) return "Escribe el nombre de quien recibe la mercadería.";
  if (!f.destDireccion.trim()) return "Escribe la dirección de entrega.";
  if (f.destEmail && f.destEmail !== p.destinatario.email && !esCorreoValido(f.destEmail)) return "Revisa el correo de quien recibe.";
  if (!f.partida?.trim()) return "Escribe la dirección de partida.";
  if (!f.motivo.trim()) return "Escribe el motivo del traslado.";
  if (!f.inicio || !f.fin) return "Elige las fechas del traslado.";
  if (f.inicio < hoyEC()) return "El traslado no puede empezar antes de hoy.";
  if (f.fin < f.inicio) return "La fecha de fin no puede ser anterior a la de inicio.";
  if (f.items.length === 0) return "La guía necesita al menos un producto.";
  if (f.items.some(i => !i.descripcion.trim())) return "Escribe el nombre del producto o quita la fila vacía.";
  const mala = f.items.find(i => !(cantidadDe(i.cantidad) > 0));
  if (mala) return `Revisa la cantidad de «${mala.descripcion}»: debe ser mayor a 0.`;
  return null;
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function NuevaGuiaPage() {
  const searchParams = useSearchParams();
  const docId        = searchParams.get("doc_id");
  const empresa      = useAuthStore((s) => s.empresa);
  const sandbox      = useSandboxStore((s) => s.activo);
  const enPruebas    = sandbox || (!!empresa && empresa.ambiente !== 2);
  const conPlan      = !!empresa?.suscripcion_activa;
  const encendidas   = !!empresa?.guias;   // GUIAS_EMISORES en el backend

  const em = useEmision();
  const { enviando, error, setError, resultado } = em;

  const [origen,     setOrigen]     = useState<DocOrigen>(null);
  const [preparada,  setPreparada]  = useState<Preparada | null>(null);
  const [f,          setF]          = useState<Formulario | null>(null);
  const [campos,     setCampos]     = useState<CampoAdicional[]>([]);
  const [opciones,   setOpciones]   = useState<OpcionFactura[]>([]);
  const [cargando,   setCargando]   = useState(false);
  const [errorCarga, setErrorCarga] = useState("");
  const [sinPlan,    setSinPlan]    = useState(false);
  const [cambiarDestinatario, setCambiarDestinatario] = useState(false);

  // Transportistas ya usados (null: cargando). aMano: se escribe uno que no está
  const [guardados, setGuardados] = useState<Transportista[] | null>(null);
  const [aMano,     setAMano]     = useState(false);

  const cambiar = (c: Partial<Formulario>) => { setError(""); setF(x => (x ? { ...x, ...c } : x)); };

  const pe = usePuntoEmision(preparada?.factura?.numero_doc ?? null);
  const { estabSelected, ptoSelected } = pe;
  const sinFactura = !!preparada && !preparada.factura;
  const partida    = f?.partida ?? pe.establecimientos.find(e => e.codigo === estabSelected)?.direccion ?? "";

  // ── Cargar la factura ───────────────────────────────────────────────────────
  const pedido = useRef(0);   // si se elige otra antes de que responda, manda la última
  const cargar = useCallback(async (cual: { factura_id: string } | { numero: string }) => {
    const n = ++pedido.current;
    setCargando(true);
    setErrorCarga("");
    setOpciones([]);
    try {
      const res = await api.get("/api/v1/app/documentos/guia/preparar", { params: { ...cual, sandbox: enPruebas } });
      if (n !== pedido.current) return;
      const datos = res.data.data as Preparada & { opciones?: OpcionFactura[] };
      if (datos.opciones) { setOrigen(null); setOpciones(datos.opciones); return; }
      setPreparada(datos);
      setF(formularioDe(datos));
      setOrigen(origenDe(datos));
      setCambiarDestinatario(false);
      setAMano(false);
    } catch (e) {
      if (n !== pedido.current) return;
      setOrigen(null);
      if (esPlanRequerido(e)) { setSinPlan(true); return; }
      const noEsta = (e as { response?: { status?: number } })?.response?.status === 404;
      setErrorCarga(noEsta
        ? `No encontramos esa factura en ${enPruebas ? "pruebas" : "producción"}. Revisa el número o búscala por el cliente.`
        : detalleError(e, "No pudimos cargar la factura. Inténtalo de nuevo."));
    } finally {
      if (n === pedido.current) setCargando(false);
    }
  }, [enPruebas]);

  useEffect(() => {
    if (!docId || !conPlan || !encendidas) return;
    // Fuera del efecto: cargar cambia el estado apenas empieza
    const t = setTimeout(() => void cargar({ factura_id: docId }), 0);
    return () => clearTimeout(t);
  }, [docId, conPlan, encendidas, cargar]);

  // Al entrar y otra vez después de cada guía (la recién emitida guarda al suyo)
  const emitida = !!resultado;
  useEffect(() => {
    if (!conPlan || !encendidas || emitida) return;
    let vivo = true;
    void cargarTransportistas().then(lista => { if (vivo) setGuardados(lista); });
    return () => { vivo = false; };
  }, [conPlan, encendidas, emitida, empresa?.id]);

  // Sin guardados y con mouse, directo a escribirlo (en el celular abriría el teclado sin pedirlo)
  const facturaId    = preparada?.factura?.id;
  const sinGuardados = guardados?.length === 0;
  useEffect(() => {
    if (facturaId && sinGuardados && window.matchMedia("(pointer: fine)").matches) document.getElementById("guia-transportista")?.focus();
  }, [facturaId, sinGuardados]);

  const quitarFactura = () => {
    pedido.current++;
    setCargando(false);
    setOrigen(null); setPreparada(null); setF(null);
    setOpciones([]); setErrorCarga(""); setError("");
  };
  const elegirFactura = (d: DocOrigen) => {
    if (d?.tipo !== "kipu") { quitarFactura(); return; }
    setOrigen(d);
    void cargar({ factura_id: d.data.id });
  };

  // ── Sin factura ─────────────────────────────────────────────────────────────
  const empezarSinFactura = () => {
    quitarFactura();
    const vacia = sinFacturaVacia();
    setPreparada(vacia);
    setF(formularioDe(vacia));
    setCambiarDestinatario(false);
    setAMano(false);
  };
  const recibe = (d: { tipo: string; id: string; nombre: string; direccion?: string; email?: string }) => {
    nombreDest.reiniciar();
    setCambiarDestinatario(false);
    cambiar({ destTipo: d.tipo, destId: d.id, destNombre: d.nombre, destDireccion: d.direccion ?? "", destEmail: d.email });
  };
  const recibeCliente = (c: Cliente) => recibe({
    tipo: c.tipo_identificacion_sri, id: c.identificacion, nombre: c.razon_social,
    direccion: /^s\/n$/i.test(c.direccion?.trim() ?? "") ? "" : c.direccion ?? "",
    // Sin el campo no se ve su correo (contador): el backend usa el que tenga
    email: "email" in c ? c.email ?? "" : undefined,
  });
  const recibeNadie = () => recibe({ tipo: "04", id: "", nombre: "", email: "" });
  /** Sin código: uno que no está en el catálogo (vacío: se escribe en la fila). */
  const agregarProducto = (codigo: string, descripcion: string) => {
    const items = f?.items ?? [];
    const ya    = codigo ? items.find(i => i.codigo === codigo) : undefined;
    const n     = Math.max(-1, ...items.map(i => i.n)) + 1;
    if (!descripcion) setTimeout(() => document.getElementById(`guia-producto-${n}`)?.focus(), 50);
    cambiar({ items: ya
      ? items.map(i => (i === ya ? { ...i, cantidad: String(cantidadDe(i.cantidad) + 1) } : i))
      : [...items, { n, codigo, descripcion, cantidad: "1", enFactura: null, aMano: !codigo }] });
  };

  // ── Nombre por cédula o RUC ─────────────────────────────────────────────────
  // El guardado ya trae su nombre: no se busca
  const guardado = guardados?.find(t => t.identificacion === f?.transpId);
  const nombreTransp = useBuscarNombre({
    tipo: guardado ? "" : f?.transpTipo ?? "", identificacion: f?.transpId ?? "", nombre: f?.transpNombre ?? "",
    onNombre: (transpNombre) => cambiar({ transpNombre }),
  });
  const elegirTransportista = (t: Transportista, placa = t.placas[0] ?? "") => {
    nombreTransp.reiniciar();
    setAMano(false);
    cambiar({ transpTipo: t.tipo_id, transpId: t.identificacion, transpNombre: t.nombre, placa });
  };
  const otroTransportista = (escribir: boolean) => {
    nombreTransp.reiniciar();
    setAMano(escribir);
    cambiar({ transpTipo: "04", transpId: "", transpNombre: "", placa: "" });
  };
  const escribirIdTransportista = (transpId: string) => {
    nombreTransp.reiniciar();
    // Se escribió la de uno guardado: se usa ese, con la placa que ya se haya puesto
    const conocido = guardados?.find(t => t.identificacion === transpId);
    if (conocido) elegirTransportista(conocido, f?.placa || conocido.placas[0]);
    else cambiar({ transpId });
  };
  // El de la factura ya trae nombre: solo se busca si se escribió otro
  const editarDestinatario = cambiarDestinatario || (!sinFactura && !preparada?.destinatario.nombre);
  const otroDestinatario = editarDestinatario && !!f && !!preparada && f.destId !== preparada.destinatario.identificacion;
  const nombreDest = useBuscarNombre({
    tipo: otroDestinatario ? f.destTipo : "", identificacion: f?.destId ?? "", nombre: f?.destNombre ?? "",
    onNombre: (destNombre) => cambiar({ destNombre }),
  });
  const cambiarIdDestinatario = (c: { destTipo?: string; destId: string }) => {
    nombreDest.reiniciar();
    // El nombre de la factura no es el de la nueva identificación (y vuelve si vuelve la suya)
    const deLaFactura = preparada?.destinatario;
    const esLaSuya    = c.destId === deLaFactura?.identificacion;
    cambiar({ ...c, ...(esLaSuya ? { destNombre: deLaFactura?.nombre } : f?.destNombre === deLaFactura?.nombre ? { destNombre: "" } : {}) });
  };

  // ── Borrador ────────────────────────────────────────────────────────────────
  const datosBorrador = useMemo(() => ({ preparada, f, campos }), [preparada, f, campos]);
  const borrador = useBorrador("GUI", datosBorrador, {
    vacio: !f || (sinFactura && !f.motivo && !f.transpId && !f.placa && !f.destId && !f.destNombre && !f.items.length), desactivado: !!docId });
  const seguirBorrador = () => {
    const d = borrador.recuperar();
    if (!d?.preparada || !d.f) return;
    const hoy    = hoyEC();
    const inicio = d.f.inicio < hoy ? hoy : d.f.inicio;   // guardado otro día
    setPreparada(d.preparada);
    setOrigen(origenDe(d.preparada));
    setF({ ...d.f, inicio, fin: d.f.fin < inicio ? inicio : d.f.fin });
    setCampos(Array.isArray(d.campos) ? d.campos : []);
    setAMano(!!d.f.transpId && !guardados?.some(t => t.identificacion === d.f!.transpId));
    setCambiarDestinatario(!d.preparada.factura && !!(d.f.destId || d.f.destNombre)
      && (!d.f.destNombre || !!errorIdentificacion(d.f.destTipo, d.f.destId)));
    if (!d.preparada.factura) return;
    // Cómo está la factura ahora y las guías que ya tiene, para los avisos
    api.get("/api/v1/app/documentos/guia/preparar", { params: { factura_id: d.preparada.factura.id, sandbox: enPruebas } })
      .then(res => setPreparada(p => (p?.factura && p.factura.id === res.data.data?.factura?.id ? { ...p, factura: res.data.data.factura, guias: res.data.data.guias } : p)))
      .catch(() => {});
  };

  const reset = () => {
    setAMano(false);
    pe.reiniciar();
    em.reiniciar();
    quitarFactura();
    setCampos([]);
    setCambiarDestinatario(false);
    nombreTransp.reiniciar();
    nombreDest.reiniciar();
  };

  const puedeEmitir = tieneAccesoAEmitir(empresa);

  const emitir = async () => {
    setError("");
    if (!f || !preparada) { setError("Elige la factura de la guía."); return; }
    if (!estabSelected || !ptoSelected) { setError("Elige el establecimiento y el punto de emisión."); return; }
    const falta = queFalta({ ...f, partida }, preparada);
    if (falta) { setError(falta); return; }

    const r = await em.enviar("/api/v1/app/documentos/emit/GUI", {
      establecimiento: estabSelected,
      punto_emision:   ptoSelected,
      doc_origen_id:   preparada.factura?.id,
      campos_adicionales: campos.filter(c => c.nombre && c.valor),
      guia: {
        transportista: { tipo_id: f.transpTipo, identificacion: f.transpId.trim(), nombre: f.transpNombre.trim() },
        placa:         f.placa,
        fecha_inicio:  f.inicio,
        fecha_fin:     f.fin,
        dir_partida:   partida.trim(),
        motivo:        f.motivo.trim(),
        conductor:     f.conductor.trim() || undefined,
        destinatario: {
          tipo_id: f.destTipo, identificacion: f.destId.trim(), nombre: f.destNombre.trim(),
          direccion: f.destDireccion.trim(), email: f.destEmail?.trim(),
        },
        items: f.items.map(i => ({ codigo: i.codigo || undefined, descripcion: i.descripcion.trim(), cantidad: cantidadDe(i.cantidad) })),
      },
    }, { tipo: "GUI", porDefecto: "Error al emitir la guía de remisión." });
    if (r) { borrador.borrar(); em.setResultado({ ...r, espera_factura: preparada.factura?.en_espera ? preparada.factura.numero_doc : undefined }); }
  };

  if (empresa && !encendidas) {
    return (
      <div className="p-4 md:p-6">
        <BloqueoPlanPro titulo="Todavía no disponible" accion={null}
                        mensaje="Las guías de remisión todavía no están disponibles en tu empresa." />
      </div>
    );
  }

  // Guías: solo con Kipu Pro o Al Día (el backend responde 403 PLAN_REQUERIDO)
  if ((empresa && !conPlan) || sinPlan || em.planRequerido) {
    return (
      <div className="p-4 md:p-6">
        <BloqueoPlanPro mensaje={MENSAJE_PLAN_GUIAS} />
      </div>
    );
  }

  if (resultado) {
    return (
      <PantallaResultado tipo="GUI" resultado={resultado} onNueva={reset}>
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-alerta-suave px-3 py-2 text-left text-xs text-alerta-texto">
          <Truck size={14} className="mt-0.5 shrink-0" aria-hidden />
          {resultado.espera_factura
            ? "Su PDF dirá «Pendiente de autorización» hasta que el SRI la autorice."
            : "Espera a que esté autorizada antes de salir."}
        </p>
        {sinFactura && esVenta(f?.motivo ?? "") && (
          <p className="mb-3 flex items-start gap-2 rounded-lg bg-presionado px-3 py-2 text-left text-xs text-tenue">
            <FileText size={14} className="mt-0.5 shrink-0" aria-hidden />
            Cuando emitas la factura, enlázala desde el detalle de esta guía.
          </p>
        )}
      </PantallaResultado>
    );
  }

  const esMiEmpresa   = sinFactura && !!f?.destId && f.destId === empresa?.ruc;
  const otrosLocales  = pe.establecimientos.filter(e => e.codigo !== estabSelected && e.direccion);
  const hoy = hoyEC();

  return (
    <EmisionLayout
      titulo="Nueva guía de remisión"
      puntoEmision={<PuntoEmision {...pe} />}
      tiposEmision={["GUI"]}
      borrador={borrador.pendiente && {
        hace: borrador.pendiente.hace, que: "una guía de remisión",
        onSeguir: seguirBorrador, onDescartar: borrador.descartar,
      }}
      lateral={
        <div className="sticky top-4 rounded-xl border border-borde bg-superficie p-4">
          <h2 className="mb-3 text-sm font-semibold text-texto">Resumen</h2>
          {f && preparada ? (
            <dl className="space-y-1.5 text-sm">
              <Linea etiqueta="Factura"  valor={preparada.factura ? <span className="font-mono text-xs">{preparada.factura.numero_doc}</span> : "Sin factura"} />
              {sinFactura && <Linea etiqueta="Motivo" valor={f.motivo || "—"} />}
              <Linea etiqueta="Recibe"   valor={f.destNombre || "—"} />
              <Linea etiqueta="Lleva"    valor={f.transpNombre || "—"} />
              <Linea etiqueta="Placa"    valor={f.placa || "—"} />
              <Linea etiqueta="Traslado" valor={f.inicio === f.fin ? fechaCorta(f.inicio) : `${fechaCorta(f.inicio)} al ${fechaCorta(f.fin)}`} />
              <Linea etiqueta="Carga"    valor={cuantos(f.items.length)} />
            </dl>
          ) : (
            <p className="text-sm text-sutil">Elige la factura: Kipu carga el cliente, las direcciones y los productos.</p>
          )}
          <p className="mt-3 text-xs text-sutil">La guía no lleva valores: no suma en tus ventas ni en tus declaraciones.</p>
          {error && <p className="mt-3 rounded-lg bg-peligro-suave px-3 py-2 text-xs text-peligro-texto" role="alert">{error}</p>}
          <Boton anchoCompleto tamano="lg" className="mt-4 hidden lg:inline-flex" onClick={emitir}
                 cargando={enviando} disabled={!puedeEmitir || !f}>
            {`Emitir${pe.serie ? ` desde ${pe.serie}` : ""}`}
          </Boton>
        </div>
      }
      barra={{
        texto:         `Emitir${pe.serie ? ` desde ${pe.serie}` : ""}`,
        onEmitir:      emitir,
        enviando,
        deshabilitado: !puedeEmitir || !f,
        error,
      }}
    >
      {sinFactura ? (
        <div className="flex items-center gap-3 rounded-xl border border-borde bg-superficie px-4 py-3">
          <FileText size={16} className="shrink-0 text-acento" aria-hidden />
          <p className="min-w-0 flex-1 text-sm font-semibold text-texto">Guía sin factura</p>
          <Boton variante="fantasma" tamano="sm" onClick={quitarFactura}>Elegir una factura</Boton>
        </div>
      ) : <DocOrigenSelector
        tiposDoc="FAC"
        tabla="emitidos"
        value={origen}
        onChange={elegirFactura}
        label="Factura que se entrega"
        externoNoDisponible="Solo aparecen las facturas que emitiste en Kipu, sin las anuladas ni las rechazadas."
        sandbox={enPruebas}
        conEnEspera
        onNumero={(numero) => void cargar({ numero })}
      />}

      {!origen && !f && !cargando && opciones.length === 0 && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-superficie p-4">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-sm font-semibold text-texto">¿Todavía no hay factura?</h2>
            <p className="mt-0.5 text-xs text-sutil">Para mover mercadería entre tus locales, en consignación o antes de facturar.</p>
          </div>
          <Boton variante="secundario" icono={<Truck size={16} />} onClick={empezarSinFactura}>Hacerla sin factura</Boton>
        </section>
      )}

      {errorCarga && (
        <p className="rounded-xl border border-peligro/20 bg-peligro-suave px-4 py-3 text-sm text-peligro-texto" role="alert">{errorCarga}</p>
      )}

      {opciones.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-borde bg-superficie">
          <h2 className="border-b border-borde px-4 py-3 text-sm font-semibold text-texto">Hay varias con ese número. ¿Cuál es?</h2>
          <div className="divide-y divide-borde">
            {opciones.map(o => (
              <FilaLista key={o.id} onClick={() => void cargar({ factura_id: o.id })}
                         titulo={<span className="font-mono">{o.numero_doc}</span>}
                         subtitulo={`${o.cliente || "Consumidor final"} · ${fechaCorta(o.fecha_emision)}`}
                         fin={dolares(o.importe_total)} />
            ))}
          </div>
        </section>
      )}

      {cargando && <EsqueletoFilas filas={4} />}

      {!cargando && f && preparada && (
        <>
          {sinFactura && (
            <section className="space-y-3 rounded-xl border border-borde bg-superficie p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-texto">
                <Info size={16} className="text-acento" aria-hidden /> Motivo del traslado
              </h2>
              <ChipsFiltro etiqueta="Motivos comunes" opciones={MOTIVOS} valor={f.motivo} onCambio={(motivo) => cambiar({ motivo })} />
              <Entrada value={f.motivo} maxLength={300} aria-label="Motivo del traslado" placeholder="Elige uno o escríbelo"
                       onChange={e => cambiar({ motivo: e.target.value })} />
              {esVenta(f.motivo) && (
                <p className="flex items-start gap-2 rounded-lg bg-alerta-suave px-3 py-2 text-xs text-alerta-texto" role="status">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
                  Si es una venta, la factura se emite al entregar o al cobrar, lo que ocurra primero.
                </p>
              )}
            </section>
          )}

          {preparada.factura?.en_espera && (
            <div className="flex items-start gap-3 rounded-xl border border-alerta/20 bg-alerta-suave px-4 py-3" role="status">
              <Clock size={16} className="mt-0.5 shrink-0 text-alerta" aria-hidden />
              <div className="min-w-0 text-sm text-alerta-texto">
                <p className="font-medium">El SRI todavía no autoriza esta factura</p>
                <p className="mt-1 text-xs text-tenue">
                  Puedes generar la guía. La enviaremos al SRI cuando la factura quede autorizada.
                </p>
              </div>
            </div>
          )}

          {preparada.guias.length > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-alerta/20 bg-alerta-suave px-4 py-3" role="status">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-alerta" aria-hidden />
              <div className="min-w-0 text-sm text-alerta-texto">
                <p className="font-medium">
                  Esta factura ya tiene {preparada.guias.length === 1 ? "una guía" : `${preparada.guias.length} guías`}
                </p>
                <p className="mt-1 text-xs text-tenue">
                  {preparada.guias.map((g, i) => (
                    <span key={g.id}>
                      {i > 0 && ", "}
                      <Link href={rutas.documento(g.id)} className="font-mono text-acento underline underline-offset-2">{g.numero_doc}</Link>
                    </span>
                  ))}
                  . Si entregas por partes, pon solo lo que sale ahora.
                </p>
              </div>
            </div>
          )}

          {/* ── Lo único que hay que llenar ── */}
          <section className="space-y-3 rounded-xl border border-borde bg-superficie p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-texto">
              <Truck size={16} className="text-acento" aria-hidden /> Transporte
            </h2>
            {guardados === null ? <Esqueleto className="h-16 rounded-lg" /> : (
              <TransportistaSelector
                lista={guardados} elegido={guardado} aMano={aMano} onLista={setGuardados}
                onElegir={elegirTransportista}
                onCambiar={() => otroTransportista(false)}
                onOtro={() => otroTransportista(true)}
              >
                <ChipsFiltro
                  etiqueta="Tipo de identificación del transportista"
                  opciones={TIPOS_ID}
                  valor={f.transpTipo}
                  onCambio={(transpTipo) => { nombreTransp.reiniciar(); cambiar({ transpTipo, transpId: "" }); }}
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <CampoIdentificacion
                    id="guia-transportista" de="del transportista" tipo={f.transpTipo} valor={f.transpId} busqueda={nombreTransp}
                    onCambio={escribirIdTransportista}
                  />
                  <Campo etiqueta="Nombre del transportista">
                    <Entrada teclado="nombre" value={f.transpNombre} maxLength={300}
                             onChange={e => cambiar({ transpNombre: e.target.value.toUpperCase() })} />
                  </Campo>
                </div>
              </TransportistaSelector>
            )}
            <Campo etiqueta="Placa" id="guia-placa">
              <Entrada value={f.placa} onChange={e => cambiar({ placa: limpiarPlaca(e.target.value) })}
                       placeholder="ABC1234" maxLength={20} autoCapitalize="characters" autoComplete="off"
                       spellCheck={false} className="font-mono" />
            </Campo>
            {guardado && guardado.placas.length > 1 && (
              <ChipsFiltro etiqueta="Placas guardadas de este transportista" valor={f.placa}
                           opciones={guardado.placas.map(p => ({ valor: p, etiqueta: p }))}
                           onCambio={(placa) => cambiar({ placa })} />
            )}
            <Campo etiqueta="Conductor" opcional ayuda="Si maneja otra persona. Sale en la información adicional.">
              <Entrada teclado="nombre" value={f.conductor} maxLength={300}
                       onChange={e => cambiar({ conductor: e.target.value.toUpperCase() })} />
            </Campo>
          </section>

          {/* ── Quien recibe ── */}
          {sinFactura && !cambiarDestinatario && !f.destId ? (
            <ClienteSelector
              titulo="Quién recibe" clienteSelected={null} clienteNuevo={null}
              onSelectCliente={recibeCliente} onClienteNuevo={() => {}} onClear={() => {}}
              otras={<>
                <Boton variante="secundario" tamano="sm" icono={<PencilLine size={14} />} onClick={() => setCambiarDestinatario(true)}>
                  Escribir los datos
                </Boton>
                {empresa && (
                  <Boton variante="secundario" tamano="sm" icono={<Building2 size={14} />}
                         onClick={() => recibe({ tipo: "04", id: empresa.ruc, nombre: empresa.razon_social, email: "" })}>
                    Mi empresa
                  </Boton>
                )}
              </>}
            />
          ) : (
          <section className="space-y-3 rounded-xl border border-borde bg-superficie p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-texto">
              <MapPin size={16} className="text-acento" aria-hidden /> Quién recibe
            </h2>
            {preparada.consumidor_final && (
              <p className="flex items-start gap-2 rounded-lg bg-alerta-suave px-3 py-2 text-xs text-alerta-texto">
                <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
                La factura es a Consumidor Final. La guía necesita los datos reales de quien recibe.
              </p>
            )}
            {editarDestinatario ? (
              <>
                <ChipsFiltro
                  etiqueta="Tipo de identificación de quien recibe"
                  opciones={TIPOS_ID}
                  valor={f.destTipo}
                  onCambio={(destTipo) => cambiarIdDestinatario({ destTipo, destId: "" })}
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <CampoIdentificacion
                    de="de quien recibe" tipo={f.destTipo} valor={f.destId} busqueda={nombreDest}
                    validar={otroDestinatario} onCambio={(destId) => cambiarIdDestinatario({ destId })}
                  />
                  <Campo etiqueta="Nombre o razón social">
                    <Entrada teclado="nombre" value={f.destNombre} maxLength={300}
                             onChange={e => cambiar({ destNombre: e.target.value.toUpperCase() })} />
                  </Campo>
                </div>
                {sinFactura && (
                  <Boton variante="fantasma" tamano="sm" icono={<Search size={14} />} onClick={recibeNadie}>Buscar entre tus clientes</Boton>
                )}
              </>
            ) : (
              <div className="flex items-center gap-3 rounded-lg bg-presionado px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-texto">{f.destNombre}</p>
                  <p className="text-xs text-sutil">{NOMBRE_TIPO_ID[f.destTipo] ?? "Identificación"} {f.destId}</p>
                </div>
                <Boton variante="fantasma" tamano="sm" onClick={() => (sinFactura ? recibeNadie() : setCambiarDestinatario(true))}>Cambiar</Boton>
              </div>
            )}
            <Campo etiqueta="Dirección de entrega">
              <Entrada value={f.destDireccion} maxLength={300} onChange={e => cambiar({ destDireccion: e.target.value })} />
            </Campo>
            {esMiEmpresa && otrosLocales.length > 0 && (
              <ChipsFiltro etiqueta="Tus otros locales" valor={f.destDireccion}
                           opciones={otrosLocales.map(e => ({ valor: e.direccion, etiqueta: `${e.codigo} · ${e.nombre_comercial || e.direccion}` }))}
                           onCambio={(destDireccion) => cambiar({ destDireccion })} />
            )}
            {f.destEmail !== undefined && !esMiEmpresa && (
              <Campo etiqueta="Correo" opcional ayuda={enPruebas ? "En pruebas no se envían correos."
                : "Le llega la guía cuando el SRI la autoriza. Vacío: no se envía."}>
                <Entrada teclado="email" value={f.destEmail} onChange={e => cambiar({ destEmail: e.target.value.toLowerCase() })} />
              </Campo>
            )}
          </section>
          )}

          {/* ── Productos ── */}
          <section className="overflow-hidden rounded-xl border border-borde bg-superficie">
            <div className="flex min-h-12 items-center justify-between gap-3 border-b border-borde px-4 py-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-texto">
                <Package size={16} className="text-acento" aria-hidden /> Productos ({f.items.length})
              </h2>
              {f.items.length < preparada.items.length && (
                <Boton variante="fantasma" tamano="sm" icono={<RotateCcw size={14} />}
                       onClick={() => cambiar({ items: itemsDe(preparada).map(o => f.items.find(i => i.n === o.n) ?? o) })}>
                  Poner todos
                </Boton>
              )}
            </div>
            {sinFactura && <AgregarProducto onAgregar={agregarProducto} />}
            {f.items.length === 0 && (
              <p className="px-4 py-3 text-sm text-sutil">{sinFactura ? "Agrega lo que sale en este viaje." : "Quitaste todos los productos."}</p>
            )}
            <ul className="divide-y divide-borde">
              {f.items.map(i => {
                const cantidad = cantidadDe(i.cantidad);
                return (
                  <li key={i.n} className={i.aMano ? "flex flex-wrap items-center justify-end gap-3 px-4 py-2.5 sm:flex-nowrap" : "flex items-center gap-3 px-4 py-2.5"}>
                    {i.aMano ? (
                      <div className="w-full min-w-0 sm:flex-1">
                        <Entrada id={`guia-producto-${i.n}`} value={i.descripcion} maxLength={300} placeholder="Nombre del producto"
                                 aria-label="Nombre del producto"
                                 onChange={e => cambiar({ items: f.items.map(x => (x.n === i.n ? { ...x, descripcion: e.target.value } : x)) })} />
                      </div>
                    ) : (
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm text-texto">{i.descripcion}</p>
                      <p className={i.enFactura !== null && cantidad > i.enFactura ? "text-xs text-alerta-texto" : "text-xs text-sutil"}>
                        {i.codigo && <span className="mr-2 font-mono">{i.codigo}</span>}
                        {i.enFactura !== null && cantidad !== i.enFactura && `En la factura: ${i.enFactura}`}
                      </p>
                    </div>
                    )}
                    <div className="w-24 shrink-0">
                      <Entrada teclado="decimal" value={i.cantidad} invalido={!(cantidad > 0)}
                               aria-label={`Cantidad de ${i.descripcion || "este producto"}`} className="text-right tabular-nums"
                               onChange={e => cambiar({ items: f.items.map(x => (x.n === i.n
                                 ? { ...x, cantidad: e.target.value.replace(/[^\d.,]/g, "") } : x)) })} />
                    </div>
                    <BotonIcono etiqueta={`Quitar ${i.descripcion || "este producto"}`} icono={<Trash2 size={16} />} variante="peligro"
                                onClick={() => cambiar({ items: f.items.filter(x => x.n !== i.n) })} />
                  </li>
                );
              })}
            </ul>
          </section>

          {/* ── Ya viene lleno: plegado (abierto si falta la dirección de partida) ── */}
          <Seccion titulo={sinFactura ? "Fechas y partida" : "Fechas, partida y motivo"} icono={CalendarDays}
                   abierta={!sinFactura && !preparada.dir_partida}
                   resumen={`${f.inicio === hoy ? "Hoy" : fechaCorta(f.inicio)} · ${sinFactura ? partida : f.motivo}`}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Campo etiqueta="Sale el">
                  <Entrada type="date" value={f.inicio} min={hoy}
                           onChange={e => cambiar({ inicio: e.target.value, ...(f.fin < e.target.value ? { fin: e.target.value } : {}) })} />
                </Campo>
                <Campo etiqueta="Llega el">
                  <Entrada type="date" value={f.fin} min={f.inicio || hoy} onChange={e => cambiar({ fin: e.target.value })} />
                </Campo>
              </div>
              <Campo etiqueta="Dirección de partida">
                <Entrada value={partida} maxLength={300} onChange={e => cambiar({ partida: e.target.value })} />
              </Campo>
              {!sinFactura && (
                <Campo etiqueta="Motivo del traslado">
                  <Entrada value={f.motivo} maxLength={300} onChange={e => cambiar({ motivo: e.target.value })} />
                </Campo>
              )}
            </div>
          </Seccion>

          <CamposAdicionales campos={campos} onChange={setCampos} />
        </>
      )}
    </EmisionLayout>
  );
}

function Linea({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-tenue">{etiqueta}</dt>
      <dd className="min-w-0 break-words text-right text-texto">{valor}</dd>
    </div>
  );
}

/** Guía sin factura: un producto del catálogo o, si no está, lo que se escribió. */
function AgregarProducto({ onAgregar }: { onAgregar: (codigo: string, descripcion: string) => void }) {
  const [texto, setTexto] = useState("");
  // Con el texto que se buscó: Enter no elige un resultado de lo que se escribió antes
  const [hallados, setHallados] = useState<{ de: string; lista: { codigo?: string | null; descripcion: string }[] }>({ de: "", lista: [] });
  const q     = texto.trim();
  const lista = q.length >= 2 && hallados.de === q ? hallados.lista.slice(0, 6) : [];

  useEffect(() => {
    if (q.length < 2) return;
    let vivo = true;
    const t = setTimeout(() => {
      api.get("/api/v1/app/productos/buscar", { params: { q } })
        .then(res => { if (vivo) setHallados({ de: q, lista: res.data.data ?? [] }); })
        .catch(() => {});
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);

  const agregar = (codigo: string, descripcion: string) => { onAgregar(codigo, descripcion); setTexto(""); };

  return (
    <div className="space-y-2 border-b border-borde px-4 py-3">
      <Entrada
        teclado="buscar" value={texto} maxLength={100} prefijo={<Search size={16} />}
        placeholder="Buscar en tu catálogo…" aria-label="Buscar en tu catálogo"
        onChange={e => setTexto(e.target.value)}
        onKeyDown={e => {
          if (e.key !== "Enter" || e.ctrlKey || e.metaKey || !q) return;
          e.preventDefault();
          if (lista[0]) agregar(lista[0].codigo ?? "", lista[0].descripcion); else agregar("", q);
        }}
      />
      {lista.length > 0 && (
        <div className="-mx-4 divide-y divide-borde">
          {lista.map((p, n) => (
            <FilaLista key={n} titulo={p.descripcion} subtitulo={p.codigo || undefined}
                       onClick={() => agregar(p.codigo ?? "", p.descripcion)} />
          ))}
        </div>
      )}
      {q.length >= 2 && hallados.de === q && lista.length === 0 && (
        <p className="text-xs text-sutil">No está en tu catálogo. Puedes agregarlo igual.</p>
      )}
      <Boton variante="secundario" tamano="sm" icono={<Plus size={14} />} onClick={() => agregar("", q)}>
        <span className="max-w-56 truncate">{q ? `Agregar «${q}»` : "Escribir un producto"}</span>
      </Boton>
    </div>
  );
}

/** Cédula, RUC… con la búsqueda del nombre (sola al completarla; la lupa, para reintentar). */
function CampoIdentificacion({ id, de, tipo, valor, busqueda, onCambio, validar = true }: {
  id?:       string;
  /** "del transportista": para el lector de pantalla (hay dos en la página). */
  de:        string;
  tipo:      string;
  valor:     string;
  busqueda:  ReturnType<typeof useBuscarNombre>;
  onCambio:  (valor: string) => void;
  validar?:  boolean;
}) {
  const numerica = tipo === "04" || tipo === "05";
  const largo    = tipo === "04" ? 13 : tipo === "05" ? 10 : 20;
  // Mientras se escribe no se marca error; sí cuando ya está completa
  const error    = validar && numerica && valor.length === largo ? errorIdentificacion(tipo, valor) : null;
  return (
    <Campo id={id} etiqueta={NOMBRE_TIPO_ID[tipo] ?? "Identificación"} error={error}
           ayuda={busqueda.cargando ? "Buscando el nombre…" : busqueda.mensaje || undefined}>
      <div className="flex gap-2">
        <Entrada
          teclado={TECLADO_ID[tipo] ?? "texto"}
          aria-label={`${NOMBRE_TIPO_ID[tipo] ?? "Identificación"} ${de}`}
          value={valor}
          maxLength={largo}
          placeholder={numerica ? `${largo} dígitos` : ""}
          onChange={e => onCambio(numerica ? e.target.value.replace(/\D/g, "") : e.target.value.toUpperCase())}
        />
        {numerica && (
          <BotonIcono etiqueta={`Buscar el nombre ${de}`} icono={<Search size={16} />} variante="secundario"
                      disabled={!busqueda.puedeBuscar} onClick={() => void busqueda.buscar()} />
        )}
      </div>
    </Campo>
  );
}
