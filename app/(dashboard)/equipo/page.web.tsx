"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, KeyRound, Loader2, UserX, Users } from "lucide-react";
import api from "@/lib/api";
import { caja, ComprasCorto, ComprasSemestre, Etiqueta, ResumenHasta, ServicioTermina, Vence, type CompraMes, type Limites, type Yo } from "./_comun";
import { detalleError } from "@/lib/errores";
import { diaVencimiento, VENCIMIENTOS } from "@/content/datos-tributarios";

interface Pendiente {
  id: number; tipo: string; nombre: string; estado: string; vencimiento: string; dias: number;
  servicio_termina?: string | null;   // canceló y termina antes del vencimiento
  resumen_hasta: string | null; dias_resumen: number | null;   // solo mientras falta mandar el resumen
}
interface Cliente {
  emisor_id: number; ruc: string; razon_social: string; periodo_iva: string;
  contador: { id: string; nombre: string } | null;
  pago_al_dia: boolean; cancela: boolean; clave_guardada: boolean;
  compras: CompraMes[] | null;        // mes actual y anterior (null: solo Kipu Renta)
  pendientes: Pendiente[];
}

interface Grupo { clave: string; titulo: string; nota: string; atrasado?: boolean; clientes: Cliente[] }

const DIGITO_DEL_DIA: Record<number, string> = Object.fromEntries(VENCIMIENTOS.map(([d, dia]) => [dia, d]));

/**
 * Los clientes por día de vencimiento (9.º dígito del RUC), para trabajar los
 * que vencen el mismo día juntos. Arriba los que ya tienen algo vencido; luego
 * los días desde hoy en adelante y, al final, los que ya pasaron este mes (su
 * próximo vencimiento es el otro mes). Dentro de cada día, lo que vence antes.
 */
function agrupar(lista: Cliente[], hoy: number): Grupo[] {
  const porVencer = (c: Cliente) => c.pendientes[0]?.dias ?? 999;
  const ordenar = (l: Cliente[]) =>
    [...l].sort((a, b) => porVencer(a) - porVencer(b) || a.razon_social.localeCompare(b.razon_social));

  const atrasados = lista.filter(c => c.pendientes.some(p => p.dias < 0));
  const porDia = new Map<number | null, Cliente[]>();
  for (const c of lista) {
    if (atrasados.includes(c)) continue;
    const dia = diaVencimiento(c.ruc);
    porDia.set(dia, [...(porDia.get(dia) ?? []), c]);
  }
  const falta = (dia: number) => (dia >= hoy ? dia - hoy : dia - hoy + 31);
  const dias = [...porDia.keys()].filter((d): d is number => d !== null).sort((a, b) => falta(a) - falta(b));

  const grupos: Grupo[] = [];
  if (atrasados.length) {
    grupos.push({ clave: "atrasados", titulo: "Atrasadas", nota: "ya pasó el vencimiento", atrasado: true, clientes: ordenar(atrasados) });
  }
  for (const dia of dias) {
    grupos.push({
      clave: `dia-${dia}`,
      titulo: `Vencen el ${dia}`,
      nota: `9.º dígito ${DIGITO_DEL_DIA[dia]}${dia === hoy ? " · hoy" : dia < hoy ? " · ya pasó este mes" : ""}`,
      clientes: ordenar(porDia.get(dia)!),
    });
  }
  const sinDia = porDia.get(null);
  if (sinDia) grupos.push({ clave: "sin-dia", titulo: "Sin día", nota: "el RUC no tiene 9.º dígito", clientes: ordenar(sinDia) });
  return grupos;
}

export default function EquipoAlDiaPage() {
  const router = useRouter();
  const [yo,        setYo]        = useState<Yo | null>(null);
  const [clientes,  setClientes]  = useState<Cliente[]>([]);
  const [limites,   setLimites]   = useState<Limites | null>(null);
  const [cargando,  setCargando]  = useState(true);
  const [error,     setError]     = useState("");
  const [soloMios,  setSoloMios]  = useState(true);
  const [sinContador, setSinContador] = useState(false);   // superadmin: solo los que falta asignar
  const [hoy,       setHoy]       = useState(1);   // día del mes, al cargar

  useEffect(() => {
    let vivo = true;
    Promise.all([api.get("/api/v1/admin/al-dia/yo"), api.get("/api/v1/admin/al-dia/clientes")])
      .then(([y, c]) => {
        if (!vivo) return;
        setHoy(new Date().getDate());
        setYo(y.data.data);
        setClientes(c.data.data);
        setLimites(c.data.limites ?? null);
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        if ((err as { response?: { status?: number } })?.response?.status === 403) router.replace("/dashboard");
        else setError(detalleError(err, "No pudimos cargar tus clientes."));
      })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [router]);

  const grupos = useMemo(() => {
    const lista = sinContador
      ? clientes.filter(c => !c.contador)
      : yo?.es_superadmin && soloMios && yo.es_contador
        ? clientes.filter(c => c.contador?.nombre === yo.nombre)
        : clientes;
    return agrupar(lista, hoy);
  }, [clientes, yo, soloMios, sinContador, hoy]);

  const sinAsignar = clientes.filter(c => !c.contador).length;

  if (cargando) {
    return <div className="flex justify-center py-24"><Loader2 size={22} className="animate-spin text-sutil" /></div>;
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CalendarCheck className="text-acento" size={22} />
          <div>
            <h1 className="text-xl font-bold text-texto">Equipo Kipu Al Día</h1>
            <p className="text-sm text-tenue">
              {yo?.es_superadmin ? "Todos los clientes" : `Tus clientes, ${yo?.nombre ?? ""}`} · {clientes.length} en total
              {yo?.es_superadmin && sinAsignar > 0 && <span className="text-alerta"> · {sinAsignar} sin contador</span>}
            </p>
          </div>
        </div>
        {yo?.es_superadmin && (
          <Link href="/equipo/contadores" className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg"
                style={{ ...caja, color: "var(--kipu-text)" }}>
            <Users size={15} /> Contadores
          </Link>
        )}
      </div>

      {yo?.es_superadmin && (yo.es_contador || sinAsignar > 0 || sinContador) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {yo.es_contador && (
            <label className={`flex items-center gap-2 text-sm text-tenue ${sinContador ? "opacity-50" : ""}`}>
              <input className="accent-acento" type="checkbox" checked={soloMios} disabled={sinContador}
                     onChange={e => setSoloMios(e.target.checked)} />
              Ver solo los que atiendo yo
            </label>
          )}
          {/* Los nuevos se asignan solos al contador con menos clientes; aquí quedan los que no se pudo */}
          {(sinAsignar > 0 || sinContador) && (
            <button type="button" aria-pressed={sinContador} onClick={() => setSinContador(v => !v)}
                    className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg text-alerta"
                    style={sinContador
                      ? { background: "color-mix(in srgb, var(--kipu-warning) 14%, transparent)", border: "1px solid var(--kipu-warning)" }
                      : caja}>
              <UserX size={14} /> {sinContador ? "Ver todos" : `Solo sin contador (${sinAsignar})`}
            </button>
          )}
        </div>
      )}

      {error && <p className="text-sm text-peligro">{error}</p>}

      {grupos.length === 0 && !error && (
        <div className="rounded-xl p-8 text-center text-sm" style={{ ...caja, color: "var(--kipu-muted)" }}>
          {sinContador
            ? "Todos los clientes tienen contador."
            : `No hay clientes de Kipu Al Día ${yo?.es_superadmin ? "todavía" : "asignados a ti"}.`}
        </div>
      )}

      {grupos.map(g => (
        <section key={g.clave} className="space-y-2">
          <h2 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
            <span className={g.atrasado ? "text-peligro" : "text-texto"}>{g.titulo}</span>
            <span className="text-xs font-normal text-sutil">
              {g.nota} · {g.clientes.length} {g.clientes.length === 1 ? "cliente" : "clientes"}
            </span>
          </h2>
          {g.clientes.map(c => (
            <Link key={c.emisor_id} href={`/equipo/${c.emisor_id}`}
                  className="block rounded-xl px-4 py-3 transition-colors" style={caja}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate text-texto">{c.razon_social}</p>
                  <p className="text-xs text-sutil">
                    RUC {c.ruc} · IVA {c.periodo_iva === "SEMESTRAL" ? "semestral" : "mensual"}
                    {yo?.es_superadmin && <> · {c.contador ? c.contador.nombre : <span className="text-alerta">sin contador</span>}</>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {!c.pago_al_dia && <Etiqueta estado="NO_PAGADO" />}
                  {c.cancela && <span className="text-[11px] px-2 py-0.5 rounded-full" style={{ color: "var(--kipu-subtle)", border: "1px solid var(--kipu-border)" }}>Cancela al fin del período</span>}
                  {!c.clave_guardada && (
                    <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full"
                          style={{ color: "var(--kipu-warning)", border: "1px solid color-mix(in srgb, var(--kipu-warning) 40%, transparent)" }}>
                      <KeyRound size={11} /> Falta clave SRI
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 space-y-1">
                {c.pendientes.length === 0
                  ? <p className="text-xs text-exito">Todo al día ✓</p>
                  : c.pendientes.map(p => (
                    <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm text-tenue">
                      <span>{p.nombre}</span>
                      <Etiqueta estado={p.estado} />
                      <Vence dias={p.dias} estado={p.estado} />
                      <ResumenHasta hasta={p.resumen_hasta} dias={p.dias_resumen} />
                      <ServicioTermina el={p.servicio_termina} />
                    </div>
                  ))}
              </div>
              {/* Compras del mes anterior y del actual frente a lo que cubre el precio */}
              {c.compras && limites && (
                <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-sutil">
                  {/* Semestral: el acumulado hasta hoy y, en enero y julio, también el del semestre que se declara */}
                  {[...c.compras].reverse()
                    .filter((m, i, todos) => !m.semestral || i === todos.length - 1 || /-(06|12)$/.test(m.periodo))
                    .map(m => m.semestral
                      ? <ComprasSemestre key={m.periodo} m={m} limites={limites} />
                      : <ComprasCorto key={m.periodo} m={m} limites={limites} />)}
                  {c.compras.some(m => m.segundo_mes) && (
                    <span className="font-semibold text-alerta">2.º mes sobre {limites.compras}: toca proponer el ajuste</span>
                  )}
                </p>
              )}
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
