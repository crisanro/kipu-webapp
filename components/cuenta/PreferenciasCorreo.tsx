"use client";

// Configuración → Correos de Kipu: encender o apagar el boletín y los consejos.
// Es de la persona (no de la empresa): se ve siempre, sin permisos.
// Encenderlo es un permiso nuevo (LOPDP): el backend guarda qué texto vio, por eso
// se manda VERSION_INTERRUPTOR_BOLETIN. Si cambias el texto, sube la versión y agrega
// la misma, con su texto, en el backend (TEXTOS_INTERRUPTOR_BOLETIN en
// app/api/v1/app/cuenta.py). Apagarlo es lo mismo que el enlace de baja de los correos.

import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import api from "@/lib/api";
import { detalleError } from "@/lib/errores";
import Interruptor from "@/components/ui/Interruptor";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useAvisos } from "@/components/ui/Avisos";

const VERSION_INTERRUPTOR_BOLETIN = "2026-12-07";

export default function PreferenciasCorreo() {
  const avisos = useAvisos();
  const [suscrito,  setSuscrito]  = useState<boolean | null>(null);   // null: cargando
  const [error,     setError]     = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    api.get("/api/v1/app/cuenta/boletin")
      .then((r) => { if (vivo) setSuscrito(!!r.data.suscrito); })
      .catch((e) => { if (vivo) setError(detalleError(e, "No pudimos cargar tus preferencias. Intenta de nuevo.")); });
    return () => { vivo = false; };
  }, []);

  const cambiar = async (valor: boolean) => {
    const antes = suscrito;
    setSuscrito(valor);              // se mueve al instante; si falla, vuelve
    setGuardando(true);
    setError("");
    try {
      await api.put("/api/v1/app/cuenta/boletin", { suscrito: valor, version: VERSION_INTERRUPTOR_BOLETIN });
      avisos.exito(valor ? "Listo: te enviaremos el boletín y nuestros consejos."
                         : "Listo: ya no te enviaremos el boletín ni nuestros consejos.");
    } catch (e) {
      setSuscrito(antes);
      setError(detalleError(e, "No pudimos guardar tu preferencia. Intenta de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-xl border border-borde bg-superficie">
        {suscrito === null && !error ? (
          <div className="p-4"><Esqueleto className="h-12" /></div>
        ) : (
          <Interruptor
            className="min-h-14 px-4"
            inicio={
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-acento-suave text-acento">
                <Mail size={17} aria-hidden />
              </span>
            }
            etiqueta="Boletín y consejos"
            descripcion="Cambios del SRI, fechas de declaración y consejos de facturación y tributación. De vez en cuando, novedades y ofertas de Kipu."
            activo={!!suscrito}
            onCambio={cambiar}
            deshabilitado={guardando || suscrito === null}
          />
        )}
      </section>

      {error && (
        <p className="rounded-lg bg-peligro-suave px-3 py-2 text-sm text-peligro-texto" role="alert">{error}</p>
      )}

      <p className="px-1 text-xs leading-relaxed text-sutil">
        Los correos de tu cuenta (códigos de acceso, tus facturas y los avisos importantes) te llegan siempre.
        Puedes darte de baja también desde el enlace al final de cada boletín.
      </p>
    </div>
  );
}
