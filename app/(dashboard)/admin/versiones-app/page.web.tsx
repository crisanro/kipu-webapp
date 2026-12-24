"use client";

// Versiones de la app de las tiendas (solo superadmin), una tarjeta por tienda:
//   - Actual: la última publicada. Quien tiene una más vieja ve en Inicio
//     "Hay una versión nueva de Kipu" (components/shell/AvisoVersion.tsx).
//   - Mínima: la más vieja que todavía funciona. Quien tiene una más vieja no
//     puede usar la app hasta actualizarla (para un arreglo de emergencia).
//   - Enlace: a dónde lleva el botón "Actualizar".
// Se guarda en versiones_app (kipu-core1, app/api/v1/public/version_app.py).
// La app lo lee al abrir; el cambio llega en un minuto como mucho (caché).

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RotateCw, Save, Smartphone } from "lucide-react";
import api from "@/lib/api";
import { detalleError } from "@/lib/errores";
import { useConfirmar } from "@/components/ui/Confirmar";

type Plataforma = "android" | "ios";

interface Version {
  actual:          string | null;
  minima:          string | null;
  url_tienda:      string | null;
  actualizado_por: string | null;
  actualizado_at:  string | null;
}

const NOMBRE: Record<Plataforma, string> = { android: "Android (Google Play)", ios: "iPhone (App Store)" };
const FORMATO = /^\d{1,4}(\.\d{1,4}){0,3}$/;

/** -1 si a es más vieja que b, 0 si son la misma, 1 si es más nueva (1.2 = 1.2.0). */
function comparar(a: string, b: string): number {
  const na = a.split(".").map(Number), nb = b.split(".").map(Number);
  for (let i = 0; i < 4; i++) {
    const d = (na[i] ?? 0) - (nb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-EC", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Tarjeta({ plataforma, guardada, alGuardar }: {
  plataforma: Plataforma;
  guardada:   Version;
  alGuardar:  (v: Version) => void;
}) {
  const confirmar = useConfirmar();
  const [actual, setActual] = useState(guardada.actual ?? "");
  const [minima, setMinima] = useState(guardada.minima ?? "");
  const [url,    setUrl]    = useState(guardada.url_tienda ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [listo,   setListo]   = useState(false);

  const cambio = actual.trim() !== (guardada.actual ?? "") ||
                 minima.trim() !== (guardada.minima ?? "") ||
                 url.trim()    !== (guardada.url_tienda ?? "");

  const guardar = async () => {
    const a = actual.trim(), m = minima.trim(), u = url.trim();
    setError(null);
    setListo(false);
    if ((a && !FORMATO.test(a)) || (m && !FORMATO.test(m))) {
      setError("Las versiones van como 1.2.1.");
      return;
    }
    if (a && m && comparar(m, a) > 0) {
      setError("La versión mínima no puede ser más nueva que la actual.");
      return;
    }
    // Subir la mínima deja sin app a quien no actualice: se confirma
    const antes = guardada.minima;
    if (m && (!antes || comparar(m, antes) > 0)) {
      const ok = await confirmar({
        titulo:  `¿Subir la versión mínima a ${m}?`,
        mensaje: `Quien tenga una versión más vieja que la ${m} en ${NOMBRE[plataforma]} no podrá usar la app hasta actualizarla. Antes, confirma que la ${m} ya se puede descargar en la tienda.`,
        textoConfirmar: "Subir la mínima",
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(true);
    try {
      const res = await api.put(`/api/v1/admin/panel/versiones-app/${plataforma}`, {
        version_actual: a || null, version_minima: m || null, url_tienda: u || null,
      });
      const v = res.data.data as Version;
      alGuardar(v);
      setActual(v.actual ?? ""); setMinima(v.minima ?? ""); setUrl(v.url_tienda ?? "");
      setListo(true);
    } catch (e) {
      setError(detalleError(e, "No se pudo guardar."));
    } finally {
      setOcupado(false);
    }
  };

  const campo = "w-full px-3 py-2 rounded-lg text-sm bg-fondo border border-borde text-texto focus:outline-none focus:border-acento";

  return (
    <div className="rounded-xl p-4 space-y-3 bg-superficie border border-borde">
      <h3 className="text-sm font-semibold flex items-center gap-2 text-texto">
        <Smartphone size={15} className="text-acento" /> {NOMBRE[plataforma]}
      </h3>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-xs font-medium text-sutil">Versión actual</span>
          <input value={actual} onChange={(e) => setActual(e.target.value)} placeholder="1.2.1"
                 inputMode="decimal" className={campo} />
          <span className="block text-[11px] text-tenue">Más vieja: ve el aviso en Inicio.</span>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-sutil">Versión mínima</span>
          <input value={minima} onChange={(e) => setMinima(e.target.value)} placeholder="Vacío: ninguna"
                 inputMode="decimal" className={campo} />
          <span className="block text-[11px] text-tenue">Más vieja: no puede usar la app.</span>
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-sutil">Enlace de la tienda</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={campo} />
        <span className="block text-[11px] text-tenue">Sin enlace no sale el botón &quot;Actualizar&quot;.</span>
      </label>

      {error && <p className="text-xs rounded-lg px-3 py-2 bg-peligro-suave text-peligro">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-[11px] text-tenue">
          {guardada.actualizado_por
            ? <>Cambiado por {guardada.actualizado_por}{guardada.actualizado_at && <> · {fecha(guardada.actualizado_at)}</>}</>
            : "Nunca cambiado."}
        </p>
        <div className="flex items-center gap-2">
          {listo && !cambio && (
            <span className="text-xs font-semibold flex items-center gap-1 text-exito">
              <CheckCircle2 size={13} /> Guardado
            </span>
          )}
          <button
            type="button"
            onClick={guardar}
            disabled={ocupado || !cambio}
            className="px-3 py-2 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-50 bg-acento"
          >
            {ocupado ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

type Lectura = { datos?: Record<Plataforma, Version>; error?: string; prohibido?: boolean };

async function leer(): Promise<Lectura> {
  try {
    const res = await api.get("/api/v1/admin/panel/versiones-app");
    return { datos: res.data.data };
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status === 403) return { prohibido: true };
    return { error: status ? `Error ${status} al cargar las versiones.` : "Sin conexión con el backend." };
  }
}

export default function AdminVersionesAppPage() {
  const router = useRouter();
  const [datos,    setDatos]    = useState<Record<Plataforma, Version> | null>(null);
  const [error,    setError]    = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  // Al recargar, las tarjetas se vuelven a montar con lo guardado
  const [vuelta,   setVuelta]   = useState(0);

  const aplicar = useCallback((r: Lectura) => {
    if (r.prohibido) { router.replace("/dashboard"); return; }
    if (r.datos) { setDatos(r.datos); setVuelta((n) => n + 1); }
    setError(r.error ?? null);
    setCargando(false);
  }, [router]);

  useEffect(() => {
    let vivo = true;
    leer().then((r) => { if (vivo) aplicar(r); });
    return () => { vivo = false; };
  }, [aplicar]);

  const recargar = () => { setCargando(true); leer().then(aplicar); };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 md:py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2 text-texto">
            <Smartphone className="text-acento" size={16} /> Versiones de la app
          </h2>
          <p className="text-xs text-sutil max-w-2xl">
            Cambia la versión actual cuando la tienda ya tenga la nueva publicada. Sube la mínima solo para un
            arreglo urgente: las versiones más viejas dejan de funcionar. El cambio llega a la app en un minuto.
          </p>
        </div>
        <button
          type="button"
          onClick={recargar}
          disabled={cargando}
          aria-label="Actualizar"
          className="p-2 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--kipu-text)_6%,transparent)] text-sutil border border-borde"
        >
          <RotateCw size={14} className={cargando ? "animate-spin" : ""} />
        </button>
      </div>

      {error && <p className="text-xs rounded-lg px-3 py-2 bg-peligro-suave text-peligro">{error}</p>}

      {datos === null ? (
        <div className="flex justify-center py-16">
          <Loader2 size={20} className="animate-spin text-acento" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(["android", "ios"] as const).map((p) => (
            <Tarjeta
              key={`${p}-${vuelta}`}
              plataforma={p}
              guardada={datos[p]}
              alGuardar={(v) => setDatos((d) => (d ? { ...d, [p]: v } : d))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
