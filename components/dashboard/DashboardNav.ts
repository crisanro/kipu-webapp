import {
  LayoutDashboard,
  ClipboardList,
  FileText,
  FileInput,
  Users,
  Wallet,
  Package,
  Building2,
  CreditCard,
  Link2,
  BarChart3,
  UserCog,
  Key,
  Shield,
  Settings,
  CalendarCheck,
} from "lucide-react";
import { ES_APP_NATIVA, esRutaSoloWeb } from "@/lib/plataforma";

// permiso: string       → usuario necesita ESE permiso
// permiso: string[]     → usuario necesita AL MENOS UNO (OR)
// permiso: null          → visible para todos
// requierePro           → solo con Kipu Pro / Al Día: en la web va con candado; en la
//                         app no se muestra (RUTAS_CON_SUSCRIPCION en lib/plataforma.ts)
// requiereRetenciones   → solo si la empresa emite retenciones (Configuración)
// requiereGuias         → solo si las guías están encendidas para la empresa (GUIAS_EMISORES)

const GRUPOS = [
  {
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permiso: null },
    ],
  },
  {
    items: [
      { href: "/proformas", label: "Proformas", icon: ClipboardList, permiso: "emitir" },
      { href: "/cobros",    label: "Links de cobro", icon: Link2, permiso: "emitir" },
    ],
  },
  {
    label: "Emitir",
    icon: FileText,
    base: "/documentos/emitir",
    permiso: "emitir",
    children: [
      { href: "/documentos/emitir/fac", label: "Factura", icon: FileText },
      { href: "/documentos/emitir/liq", label: "Liquidación", icon: FileText, requierePro: true },
      { href: "/documentos/emitir/ncr", label: "Nota de crédito", icon: FileText },
      { href: "/documentos/emitir/ndb", label: "Nota de débito", icon: FileText },
      { href: "/documentos/emitir/ret", label: "Retención", icon: FileText, requierePro: true, requiereRetenciones: true },
      { href: "/documentos/emitir/gui", label: "Guía de remisión", icon: FileText, requierePro: true, requiereGuias: true },
    ],
  },
  {
    label: "Documentos",
    icon: FileText,
    base: "/documentos",
    permiso: "descargar",
    children: [
      { href: "/documentos", label: "Emitidos", icon: FileText, permiso: "descargar" },
      { href: "/documentos/recibidos", label: "Recibidos", icon: FileInput, permiso: "documentos_recibidos" },
    ],
  },
  {
    items: [
      { href: "/personas",  label: "Personas",  icon: Users,    permiso: "clientes" },
      { href: "/cuentas",   label: "Cuentas",    icon: Wallet,   permiso: "clientes" },
      { href: "/productos", label: "Productos",  icon: Package,  permiso: "productos" },
    ],
  },
  {
    separator: true,
    items: [
      { href: "/estructura",    label: "Estructura",    icon: Building2, permiso: ["emitir", "estructura"] },
      { href: "/planes",        label: "Planes",        icon: CreditCard, permiso: null },
      { href: "/al-dia",        label: "Kipu Al Día",   icon: CalendarCheck, permiso: null },
      { href: "/reportes",      label: "Reportes",      icon: BarChart3, permiso: "reportes" },
      { href: "/usuarios",      label: "Usuarios",      icon: UserCog,   permiso: "usuarios" },
      { href: "/api-keys",      label: "API Keys",      icon: Key,       permiso: "api_keys" },
      { href: "/auditoria",     label: "Auditoría",     icon: Shield,    permiso: "auditoria" },
      // Para todos: ahí está tu cuenta y "Eliminar mi cuenta"; lo de la empresa pide permiso adentro
      { href: "/configuracion", label: "Configuración", icon: Settings,  permiso: null },
    ],
  },
];

// Páginas que la app nativa no compila (son `page.web.tsx`): fuera del menú
export const NAV_GROUPS = ES_APP_NATIVA
  ? GRUPOS.map((g) => (g.items ? { ...g, items: g.items.filter((i) => !esRutaSoloWeb(i.href)) } : g))
  : GRUPOS;

/** Ícono y permiso de una página del menú: otras listas (la pestaña Más) los toman de aquí. */
export function itemDelMenu(href: string) {
  for (const g of GRUPOS) {
    const item = g.items?.find((i) => i.href === href);
    if (item) return item;
  }
  throw new Error(`${href} no está en el menú`);
}

type EmpresaConPermisos = { rol?: string | null; permisos?: Record<string, boolean> | null } | null | undefined;

type EmpresaPlanNav = { suscripcion_activa?: boolean | null; emite_retenciones?: boolean | null; guias?: boolean | null } | null | undefined;

/** Con candado: el plan no lo incluye (el backend responde 402 PLAN_REQUERIDO). */
export function bloqueadoPorPlan(item: { href: string; requierePro?: boolean }, empresa: EmpresaPlanNav): boolean {
  return !!item.requierePro && !empresa?.suscripcion_activa;
}

/** La retención se muestra solo a las empresas que la emiten; la guía, a las que la tienen encendida. */
export function aplicaALaEmpresa(item: { href: string; requiereRetenciones?: boolean; requiereGuias?: boolean }, empresa: EmpresaPlanNav): boolean {
  return (!item.requiereRetenciones || !!empresa?.emite_retenciones) && (!item.requiereGuias || !!empresa?.guias);
}

export function tienePermiso(empresa: EmpresaConPermisos, permiso: string | string[] | null): boolean {
  if (!permiso) return true;
  if (empresa?.rol === "admin") return true;
  if (Array.isArray(permiso)) {
    return permiso.some(p => empresa?.permisos?.[p] === true);
  }
  return empresa?.permisos?.[permiso] === true;
}