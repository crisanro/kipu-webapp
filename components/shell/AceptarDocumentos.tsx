// components/shell/AceptarDocumentos.tsx
// Hay una versión nueva de los términos (o de otro documento de kipu.ec) que esta
// persona no ha aceptado: tapa todo el panel hasta que la acepte (app/providers.tsx).
// Sin "más tarde": quien no quiera aceptar cierra sesión o elimina su cuenta.
// Qué falta lo dice el backend en GET /usuarios/empresas (documentos_por_aceptar);
// vuelve a salir cuando allí cambia la fecha de un documento (public/registro.py).

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, FileText } from "lucide-react";
import LogoKipu from "@/components/auth/LogoKipu";
import EliminarCuenta from "@/components/cuenta/EliminarCuenta";
import Boton from "@/components/ui/Boton";
import api from "@/lib/api";
import { detalleError } from "@/lib/errores";
import { abrirExterno } from "@/lib/nativo";
import { cerrarSesion } from "@/lib/notifications";

export interface DocumentoPorAceptar {
  codigo:  string;
  version: string;   // fecha de publicación, AAAA-MM-DD
  nombre:  string;
  url:     string;
}

const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" });

export default function AceptarDocumentos({ documentos, alAceptar }: {
  documentos: DocumentoPorAceptar[];
  alAceptar:  () => void;
}) {
  const router = useRouter();
  const [acepta,     setAcepta]     = useState(false);
  const [guardando,  setGuardando]  = useState(false);
  const [saliendo,   setSaliendo]   = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [error,      setError]      = useState("");

  const aceptar = async () => {
    setGuardando(true);
    setError("");
    try {
      await api.post("/api/v1/app/cuenta/documentos", {
        documentos: Object.fromEntries(documentos.map((d) => [d.codigo, d.version])),
      });
      alAceptar();
    } catch (e) {
      // Se publicó otra versión con esta pantalla abierta: hay que mostrar la nueva
      if ((e as { response?: { status?: number } })?.response?.status === 409) {
        window.location.reload();
        return;
      }
      setError(detalleError(e, "No pudimos guardar tu aceptación. Intenta de nuevo."));
      setGuardando(false);
    }
  };

  const salir = async () => {
    setSaliendo(true);
    await cerrarSesion();
    router.replace("/login");
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-fondo px-4 py-10 text-texto">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><LogoKipu /></div>

        {eliminando ? (
          <>
            <h1 className="mb-4 text-center text-lg font-semibold">Eliminar mi cuenta</h1>
            <EliminarCuenta onCancelar={() => setEliminando(false)} />
          </>
        ) : (
          <>
            <h1 className="text-center text-lg font-semibold">
              {documentos.length > 1 ? "Actualizamos nuestros documentos" : `Actualizamos: ${documentos[0]?.nombre}`}
            </h1>
            <p className="mt-2 text-center text-sm text-tenue">
              Para seguir usando Kipu, revisa y acepta la versión vigente. Tus datos y comprobantes siguen igual.
            </p>

            <ul className="mt-6 divide-y divide-borde overflow-hidden rounded-xl border border-borde bg-superficie">
              {documentos.map((d) => (
                <li key={d.codigo}>
                  <button type="button" onClick={() => void abrirExterno(d.url)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-presionado">
                    <FileText size={18} className="shrink-0 text-acento" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{d.nombre}</span>
                      <span className="block text-xs text-sutil">Versión del {fechaLarga(d.version)}</span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-sutil" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>

            <label htmlFor="acepta-documentos" className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg py-1">
              <input
                type="checkbox"
                id="acepta-documentos"
                checked={acepta}
                onChange={(e) => setAcepta(e.target.checked)}
                className="mt-0.5 size-5 shrink-0 cursor-pointer rounded accent-acento"
              />
              <span className="text-sm leading-relaxed text-tenue">
                {documentos.length > 1 ? "He leído y acepto estos documentos de Kipu." : "He leído y acepto este documento de Kipu."}
              </span>
            </label>

            {error && (
              <p className="mt-3 rounded-lg bg-peligro-suave px-3 py-2 text-sm text-peligro-texto" role="alert">{error}</p>
            )}

            <Boton tamano="lg" anchoCompleto className="mt-4" cargando={guardando}
                   disabled={!acepta || saliendo} onClick={aceptar}>
              Aceptar y continuar
            </Boton>

            <div className="mt-6 flex items-center justify-center gap-2">
              <Boton variante="fantasma" tamano="sm" cargando={saliendo} disabled={guardando} onClick={salir}>
                Cerrar sesión
              </Boton>
              <Boton variante="fantasma" tamano="sm" disabled={guardando || saliendo}
                     onClick={() => setEliminando(true)}>
                Eliminar mi cuenta
              </Boton>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
