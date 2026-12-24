// components/shell/AvisoModoContador.tsx
// Franja fija arriba del panel en modo contador (lib/modoContador.ts): de quién es
// la empresa que se está viendo y el botón para volver a la propia.
"use client";

import { Calculator, LogOut } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { esModoContador, salirModoContador } from "@/lib/modoContador";

export default function AvisoModoContador() {
  const empresa = useAuthStore((s) => s.empresa);
  if (!esModoContador(empresa)) return null;
  const nombre = empresa!.nombre_comercial || empresa!.razon_social;

  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-2 border-b border-info/30 bg-info-suave px-4 py-2 text-xs text-texto"
    >
      <Calculator size={14} className="shrink-0 text-info" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        Estás en la empresa de <strong className="font-semibold">{nombre}</strong> como su contador
      </span>
      <button
        type="button"
        onClick={() => salirModoContador()}
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-semibold text-info hover:bg-info/10"
      >
        <LogOut size={13} aria-hidden />
        Salir
      </button>
    </div>
  );
}
