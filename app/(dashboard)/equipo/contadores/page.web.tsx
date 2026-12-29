"use client";

import { useConfirmar } from "@/components/ui/Confirmar";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Search, UserPlus, X } from "lucide-react";
import api from "@/lib/api";
import { useModoSeguro } from "@/components/admin/ModoSeguro";
import { caja, campo, fecha } from "../_comun";
import { detalleError } from "@/lib/errores";

interface Contador {
  id: string; nombre: string; identificacion: string; telefono: string | null; email: string;
  activo: boolean; clientes: number; alta_at: string; baja_at: string | null;
}

/** Una cuenta de Kipu (GET /contadores/cuentas): de ahí sale el contador. */
interface Cuenta {
  id: string; email: string; nombre: string | null; empresas: number; es_contador: boolean; es_yo: boolean;
}

const VACIO = { nombre: "", identificacion: "", telefono: "" };

export default function ContadoresPage() {
  const confirmar = useConfirmar();
  const { conModoSeguro, hojaModoSeguro } = useModoSeguro();
  const router = useRouter();
  const [lista,    setLista]    = useState<Contador[] | null>(null);
  const [form,     setForm]     = useState(VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error,    setError]    = useState("");
  const [aviso,    setAviso]    = useState("");
  // La cuenta: se busca por correo o nombre y se elige (el superadmin también puede ser contador)
  const [buscar,     setBuscar]     = useState("");
  const [resultados, setResultados] = useState<Cuenta[]>([]);
  const [buscando,   setBuscando]   = useState(false);
  const [cuenta,     setCuenta]     = useState<Cuenta | null>(null);
  const [yo,         setYo]         = useState<Cuenta | null>(null);

  const recargar = useCallback(async () => {
    try {
      const r = await api.get("/api/v1/admin/al-dia/contadores");
      setLista(r.data.data);
    } catch (err: unknown) {
      setError(detalleError(err, "No pudimos cargar los contadores."));
    }
  }, []);

  // ¿El superadmin ya es contador? Si no, puede agregarse con un clic
  useEffect(() => {
    let vivo = true;
    api.get("/api/v1/admin/al-dia/contadores/cuentas", { params: { yo: true } })
      .then(r => { if (vivo) setYo(r.data.data?.[0] ?? null); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [lista]);

  // Buscar mientras escribe (desde 3 letras, medio segundo después de la última)
  useEffect(() => {
    const q = buscar.trim();
    if (q.length < 3) return;
    let vivo = true;
    const t = setTimeout(() => {
      setBuscando(true);
      api.get("/api/v1/admin/al-dia/contadores/cuentas", { params: { q } })
        .then(r => { if (vivo) setResultados(r.data.data ?? []); })
        .catch((err: unknown) => { if (vivo) setError(detalleError(err, "No pudimos buscar las cuentas.")); })
        .finally(() => { if (vivo) setBuscando(false); });
    }, 500);
    return () => { vivo = false; clearTimeout(t); };
  }, [buscar]);

  const elegir = (c: Cuenta) => {
    setCuenta(c);
    setForm({ ...VACIO, nombre: c.nombre ?? "" });
    setBuscar("");
    setResultados([]);
    setError("");
    setAviso("");
  };

  useEffect(() => {
    let vivo = true;
    api.get("/api/v1/admin/al-dia/contadores")
      .then(r => { if (vivo) setLista(r.data.data); })
      .catch((err: unknown) => {
        if (!vivo) return;
        if ((err as { response?: { status?: number } })?.response?.status === 403) router.replace("/equipo");
        else setError(detalleError(err, "No pudimos cargar los contadores."));
      });
    return () => { vivo = false; };
  }, [router]);

  const alta = async () => {
    if (!cuenta) return;
    setEnviando(true);
    setError("");
    setAviso("");
    try {
      await conModoSeguro(() => api.post("/api/v1/admin/al-dia/contadores", {
        profile_id: cuenta.id, ...form, telefono: form.telefono || null,
      }));
      setAviso(cuenta.es_yo
        ? "Ya eres parte del equipo como contador. Los clientes nuevos también te pueden tocar a ti."
        : `${form.nombre.toUpperCase()} ya es parte del equipo. Asígnale clientes desde cada cliente.`);
      setForm(VACIO);
      setCuenta(null);
      await recargar();
    } catch (err: unknown) {
      setError(detalleError(err, "No se pudo dar de alta."));
    } finally {
      setEnviando(false);
    }
  };

  const baja = async (c: Contador) => {
    if (!(await confirmar({
      titulo: `¿Dar de baja a ${c.nombre}?`,
      mensaje: `Sus ${c.clientes} clientes quedarán sin contador y deberás reasignarlos. Su historial se conserva.`,
      textoConfirmar: "Dar de baja", peligro: true,
    }))) return;
    setError("");
    try {
      const r = await api.post(`/api/v1/admin/al-dia/contadores/${c.id}/desactivar`);
      setAviso(`${c.nombre} dado de baja. ${r.data.clientes_sin_asignar} clientes quedaron sin contador.`);
      await recargar();
    } catch (err: unknown) {
      setError(detalleError(err, "No se pudo dar de baja."));
    }
  };

  const completo = !!cuenta && form.nombre.trim().length >= 3 && /^\d{10}(\d{3})?$/.test(form.identificacion);
  const q = buscar.trim();

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      {hojaModoSeguro}
      <Link href="/equipo" className="inline-flex items-center gap-1 text-sm text-tenue">
        <ArrowLeft size={14} /> Clientes
      </Link>
      <h1 className="text-xl font-bold text-texto">Contadores de Kipu Al Día</h1>

      {/* Alta */}
      <div className="rounded-xl p-5 space-y-3" style={caja}>
        <p className="font-semibold text-sm flex items-center gap-2 text-texto">
          <UserPlus className="text-acento" size={16} /> Agregar contador
        </p>
        <p className="text-xs text-sutil">
          Búscalo por el correo o el nombre de su cuenta de Kipu. Debe tener su cuenta con su propia empresa
          registrada: con ella entra al panel y te factura sus servicios.
        </p>

        {!cuenta ? (
          <div className="space-y-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sutil" aria-hidden />
              <input value={buscar} onChange={e => setBuscar(e.target.value)} type="search"
                     placeholder="Correo o nombre de su cuenta de Kipu"
                     className="w-full pl-8 pr-3 py-2 rounded-lg text-sm" style={campo} />
            </div>
            {yo && !yo.es_contador && (
              <button type="button" onClick={() => elegir(yo)} className="text-xs font-semibold underline text-acento">
                Agregarme a mí como contador
              </button>
            )}
            {q.length >= 3 && (
              buscando ? (
                <div className="flex justify-center py-3"><Loader2 size={16} className="animate-spin text-sutil" /></div>
              ) : resultados.length === 0 ? (
                <p className="text-xs text-tenue">
                  Ninguna cuenta de Kipu con «{q}». Pídele que se registre y cree su empresa primero.
                </p>
              ) : (
                <ul className="rounded-lg overflow-hidden" style={campo}>
                  {resultados.map(c => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 border-t border-borde first:border-t-0">
                      <div className="min-w-0">
                        <p className="text-sm truncate text-texto">{c.nombre || c.email}{c.es_yo && " (tú)"}</p>
                        <p className="text-xs truncate text-sutil">
                          {c.email} · {c.empresas === 1 ? "1 empresa" : `${c.empresas} empresas`}
                        </p>
                      </div>
                      {c.es_contador ? (
                        <span className="text-xs shrink-0 text-exito">Ya es contador</span>
                      ) : (
                        <button type="button" onClick={() => elegir(c)}
                                className="text-xs font-semibold shrink-0 px-3 py-1.5 rounded-lg text-white bg-acento">
                          Elegir
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-lg px-3 py-2" style={campo}>
            <div className="min-w-0">
              <p className="text-sm truncate text-texto">{cuenta.nombre || cuenta.email}{cuenta.es_yo && " (tú)"}</p>
              <p className="text-xs truncate text-sutil">{cuenta.email}</p>
            </div>
            <button type="button" onClick={() => { setCuenta(null); setForm(VACIO); }} aria-label="Elegir otra cuenta"
                    className="p-1 rounded text-sutil hover:text-texto">
              <X size={16} />
            </button>
          </div>
        )}

        {cuenta && <div className="grid sm:grid-cols-2 gap-2">
          <input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })}
                 placeholder="Nombres y apellidos" className="px-3 py-2 rounded-lg text-sm" style={campo} />
          <input value={form.identificacion} onChange={e => setForm({ ...form, identificacion: e.target.value.replace(/\D/g, "") })}
                 inputMode="numeric" maxLength={13} placeholder="Cédula" className="px-3 py-2 rounded-lg text-sm" style={campo} />
          <input value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} type="tel"
                 inputMode="tel" maxLength={20} placeholder="Teléfono (opcional)" className="px-3 py-2 rounded-lg text-sm" style={campo} />
        </div>}
        {cuenta && (
          <button type="button" onClick={alta} disabled={!completo || enviando}
                  className="px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 bg-acento">
            {enviando ? "Guardando..." : "Agregar al equipo"}
          </button>
        )}
        {error && <p className="text-sm text-peligro">{error}</p>}
        {aviso && <p className="text-sm text-exito">{aviso}</p>}
      </div>

      {/* Lista */}
      <div className="rounded-xl overflow-hidden" style={caja}>
        {!lista ? (
          <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-sutil" /></div>
        ) : lista.length === 0 ? (
          <p className="p-5 text-sm text-tenue">Todavía no hay contadores.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-sutil">
                <th className="px-4 py-2">Contador</th><th className="px-4 py-2">Cédula</th>
                <th className="px-4 py-2">Clientes</th><th className="px-4 py-2">Desde / hasta</th><th />
              </tr>
            </thead>
            <tbody>
              {lista.map(c => (
                <tr key={c.id} style={{ borderTop: "1px solid var(--kipu-border)", opacity: c.activo ? 1 : 0.55 }}>
                  <td className="px-4 py-2.5">
                    <p className="text-texto">{c.nombre}</p>
                    <p className="text-xs text-sutil">{c.email}{c.telefono && ` · ${c.telefono}`}</p>
                  </td>
                  <td className="px-4 py-2.5 text-tenue">{c.identificacion}</td>
                  <td className="px-4 py-2.5 text-tenue">{c.clientes}</td>
                  <td className="px-4 py-2.5 text-xs text-tenue">
                    {fecha(c.alta_at)} → {c.baja_at ? fecha(c.baja_at) : "activo"}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {c.activo && (
                      <button type="button" onClick={() => baja(c)} className="text-xs underline text-peligro">
                        Dar de baja
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-sutil">
        Para reactivar a alguien dado de baja, búscalo otra vez y agrégalo.
      </p>
    </div>
  );
}
