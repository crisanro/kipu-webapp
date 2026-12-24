// store/auth.store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useSandboxStore } from "./sandbox.store";

interface Suscripcion {
  activa:  boolean;
  estado:  string | null;
  plan:    string | null;
  // Stripe no pudo cobrar y está reintentando (el plan sigue activo): aviso para actualizar la tarjeta
  pago_fallido?: boolean;
}

export interface Empresa {
  id:                     number;
  ruc:                    string;
  razon_social:           string;
  nombre_comercial:       string;
  ambiente:               number;
  rol:                    string;
  tipo_emisor:            string;
  firma_ok:               boolean;
  suscripcion_activa:     boolean;
  suscripcion:            Suscripcion;
  balance_api:            number;
  emision_gratis?:        boolean;  // plan gratis encendido: el panel emite sin plan ni créditos (uso justo)
  // Emite comprobantes de retención (Configuración): muestra el módulo. Emitirlas además
  // requiere Kipu Pro o Al Día. Sin el campo (backend anterior o caché vieja) = apagado.
  emite_retenciones?:     boolean;
  permisos:               Record<string, boolean>;
  obligado_contabilidad:  string | null;  // "SI" | "NO" | null
  periodo_iva:            string | null;  // "MENSUAL" | "SEMESTRAL" | null  ← agregar
}

interface AuthState {
  uid:          string | null;
  email:        string | null;
  profile_id:   string | null;
  role:         string | null;
  equipoAlDia:  boolean;          // superadmin o contador del equipo de Kipu Al Día
  listo:        boolean;
  empresa:      Empresa | null;
  empresas:     Empresa[];
  setUser:      (uid: string, email: string, profile_id: string, role?: string) => void;
  setEmpresa:   (empresa: Empresa) => void;
  setEmpresas:  (empresas: Empresa[]) => void;
  setListo:     (v: boolean) => void;
  addEmpresa:   (empresa: Empresa) => void;
  updateEmpresa:(empresa: Empresa) => void;
  logout:       () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      uid:        null,
      email:      null,
      profile_id: null,
      role:       null,
      equipoAlDia: false,
      listo:      false,
      empresa:    null,
      empresas:   [],

      setUser: (uid, email, profile_id, role) =>
        set({ uid, email, profile_id, role: role ?? null }),

      setEmpresa:  (empresa)  => set({ empresa }),
      setEmpresas: (empresas) => set({ empresas }),
      setListo:    (listo)    => set({ listo }),

      addEmpresa: (empresa) =>
        set((state) => ({
          empresas: [...state.empresas, empresa],
          empresa,
        })),

      updateEmpresa: (empresa) =>
        set((state) => ({
          empresas: state.empresas.map(e => e.id === empresa.id ? empresa : e),
          empresa:  state.empresa?.id === empresa.id ? empresa : state.empresa,
        })),

      logout: () => {
        if (typeof window !== "undefined") {
          localStorage.removeItem("kipu-auth");        // ← store de zustand
          localStorage.removeItem("kipu-ext-token");   // ← token extensión
        }
        // El sandbox también se guarda en el navegador: sin esto, quien entraba
        // después en ese mismo navegador heredaba el sandbox encendido
        useSandboxStore.getState().setSandbox(false);
        set({ uid: null, email: null, profile_id: null,
              role: null, equipoAlDia: false, listo: false, empresa: null, empresas: [] });
      },
    }),
    {
      name: "kipu-auth",
      partialize: (state) => ({
        uid:        state.uid,
        email:      state.email,
        profile_id: state.profile_id,
        role:       state.role,
        // La empresa de un cliente en modo contador es solo de su pestaña (lib/modoContador.ts):
        // no se guarda, así ninguna otra pestaña arranca en ella
        empresa:    state.empresa?.rol === "contador_kipu" ? null : state.empresa,
        empresas:   state.empresas,
        // listo NO se persiste — siempre arranca en false
      }),
    }
  )
);