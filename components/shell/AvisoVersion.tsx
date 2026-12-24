// components/shell/AvisoVersion.tsx
// Solo en la app de las tiendas: compara la versión instalada con la que dice el
// backend (GET /api/v1/public/version-app; se cambia en /admin/versiones-app).
//   - ACTUALIZAR (hay una más nueva): tarjeta en Inicio con el botón "Actualizar".
//   - OBLIGATORIO (más vieja que la mínima): pantalla que tapa todo, también el
//     login (app/providers.tsx), hasta que la actualice.
// Se pregunta una vez al abrir la app. Si falla la red o el backend, no se muestra
// nada: un aviso de versión nunca debe dejar a nadie sin facturar por error.
// En iPhone, app.kipu.ec va como texto, sin enlace (regla de Apple).

"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Download, RefreshCw } from "lucide-react";
import api from "@/lib/api";
import { abrirExterno } from "@/lib/nativo";
import { ES_APP_NATIVA } from "@/lib/plataforma";

export interface EstadoVersion {
  plataforma: "android" | "ios";
  instalada:  string;
  url_tienda: string | null;
  estado:     "AL_DIA" | "ACTUALIZAR" | "OBLIGATORIO";
}

const TIENDA = { android: "Google Play", ios: "App Store" } as const;

// Una sola consulta por apertura de la app, la compartan los componentes que la compartan
let consulta: Promise<EstadoVersion | null> | null = null;

async function consultar(): Promise<EstadoVersion | null> {
  try {
    const plataforma = Capacitor.getPlatform();
    if (plataforma !== "android" && plataforma !== "ios") return null;
    const { App } = await import("@capacitor/app");
    const { version } = await App.getInfo();
    const res = await api.get("/api/v1/public/version-app", {
      params: { plataforma, version }, timeout: 10000,
    });
    const d = res.data?.data;
    if (!d?.estado) return null;
    return { plataforma, instalada: version, url_tienda: d.url_tienda ?? null, estado: d.estado };
  } catch {
    return null;
  }
}

/** Estado de la versión instalada; null en la web, mientras se consulta o si falló. */
export function useVersionApp(): EstadoVersion | null {
  const [estado, setEstado] = useState<EstadoVersion | null>(null);
  useEffect(() => {
    if (!ES_APP_NATIVA || !Capacitor.isNativePlatform()) return;
    let vivo = true;
    consulta ??= consultar();
    void consulta.then((e) => { if (vivo) setEstado(e); });
    return () => { vivo = false; };
  }, []);
  return estado;
}

function BotonActualizar({ url, grande = false }: { url: string; grande?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => void abrirExterno(url)}
      className={`flex items-center justify-center gap-2 rounded-xl text-white font-semibold transition-colors bg-acento hover:bg-acento-hover ${
        grande ? "w-full max-w-xs px-5 py-3 text-sm" : "shrink-0 px-4 py-2 text-xs"
      }`}
    >
      <Download size={grande ? 16 : 14} /> Actualizar
    </button>
  );
}

/** Tarjeta de Inicio: hay una versión nueva (no obliga). */
export function TarjetaVersion() {
  const v = useVersionApp();
  if (v?.estado !== "ACTUALIZAR") return null;
  return (
    <div className="flex items-center gap-3 rounded-xl px-4 py-3 bg-superficie border border-borde">
      <RefreshCw size={18} className="shrink-0 text-acento" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-texto">Hay una versión nueva de Kipu</p>
        <p className="text-xs text-sutil">
          {v.url_tienda ? "Actualízala para tener lo último y los arreglos." : `Actualízala desde ${TIENDA[v.plataforma]}.`}
        </p>
      </div>
      {v.url_tienda && <BotonActualizar url={v.url_tienda} />}
    </div>
  );
}

/** Pantalla completa: esta versión ya no funciona (más vieja que la mínima). */
export function PantallaActualizar({ version }: { version: EstadoVersion }) {
  const tienda = TIENDA[version.plataforma];
  return (
    <div className="h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-fondo text-texto">
      <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-acento/10">
        <RefreshCw size={26} className="text-acento" aria-hidden />
      </div>
      <div className="space-y-1.5 max-w-xs">
        <h1 className="text-lg font-bold">Actualiza Kipu para seguir</h1>
        <p className="text-sm text-tenue">
          Esta versión de la app ({version.instalada}) ya no funciona. Descarga la nueva desde {tienda}:
          tus datos siguen ahí.
        </p>
      </div>
      {version.url_tienda && <BotonActualizar url={version.url_tienda} grande />}
      <p className="text-xs max-w-xs text-sutil">
        Mientras tanto, puedes usar Kipu desde el navegador en{" "}
        {version.plataforma === "android" ? (
          <button type="button" onClick={() => void abrirExterno("https://app.kipu.ec")}
                  className="font-semibold underline text-acento">
            app.kipu.ec
          </button>
        ) : (
          <strong className="text-texto">app.kipu.ec</strong>
        )}
        .
      </p>
    </div>
  );
}
