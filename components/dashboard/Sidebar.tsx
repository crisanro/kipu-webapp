"use client";

import { useState } from "react";
import Link from "next/link";
import LogoKipu from "@/components/auth/LogoKipu";
import { ATAJO_PALETA, EVENTO_PALETA } from "@/components/shell/PaletaComandos";
import {
  X,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Shield,
  CalendarCheck,
  AlertTriangle,
  FlaskConical,
  Bell,
  LogOut,
  HelpCircle,
  Lock,
  Search,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { NAV_GROUPS, aplicaALaEmpresa, bloqueadoPorPlan, tienePermiso } from "./DashboardNav";
import { ThemeToggle } from "./ThemeToggle";
import { useAuthStore } from "@/store/auth.store";
import { ES_APP_NATIVA, nombrePlan, rutaFueraDelPlan } from "@/lib/plataforma";
import { esModoContador, pantallaDelContador, salirModoContador } from "@/lib/modoContador";

// Tarjeta del plan: enlace a /planes en la web; en la app de las tiendas no se
// ofrecen planes, así que es solo un recuadro informativo
function EnlacePlan({ children }: { children: React.ReactNode }) {
  if (ES_APP_NATIVA) {
    return (
      <div className="block rounded-lg px-3 py-2.5 bg-fondo">
        {children}
      </div>
    );
  }
  return (
    <Link
      href="/planes"
      className="block rounded-lg px-3 py-2.5 transition-colors bg-fondo hover:bg-borde/60"
    >
      {children}
    </Link>
  );
}

interface SidebarProps {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  empresa: any;
  empresas: any[];
  role: string | null;
  sandbox: boolean;
  setSandbox: (value: boolean) => void;
  firmaOk: boolean;
  puedeProduccion: boolean;
  pathname: string;
  noLeidas: number;
  onOpenSelectorEmp: () => void;
  onOpenLogoutModal: () => void;
  onOpenDrawer: () => void;
}

export function Sidebar({
  sidebarOpen,
  setSidebarOpen,
  empresa,
  empresas,
  role,
  sandbox,
  setSandbox,
  firmaOk,
  puedeProduccion,
  pathname,
  noLeidas,
  onOpenSelectorEmp,
  onOpenLogoutModal,
  onOpenDrawer,
}: SidebarProps) {
  const equipoAlDia = useAuthStore((s) => s.equipoAlDia);
  // Modo contador (lib/modoContador.ts): solo Reportes, emitidos y compras
  const modoContador = esModoContador(empresa);
  const enMenu = (href: string) => !modoContador || pantallaDelContador(href);
  const [gruposAbiertos, setGruposAbiertos] = useState<Record<string, boolean>>({
    "/documentos/emitir": pathname.startsWith("/documentos/emitir"),
    "/documentos": pathname.startsWith("/documentos") && !pathname.startsWith("/documentos/emitir"),
  });

  const toggleGrupo = (base: string) => {
    setGruposAbiertos((prev) => ({ ...prev, [base]: !prev[base] }));
  };

  const isActive = (href: string) => {
    if (href === "/documentos") {
      return (
        pathname === "/documentos" ||
        (pathname.startsWith("/documentos/") &&
          !pathname.startsWith("/documentos/emitir") &&
          !pathname.startsWith("/documentos/recibidos") &&
          !pathname.startsWith("/documentos/nueva"))
      );
    }
    return pathname === href || pathname.startsWith(href + "/");
  };

  const planGratis = !empresa.suscripcion_activa && !!empresa.emision_gratis;   // plan gratis encendido
  // Mismo nombre que en Más: en la app, sin "Gratis" ni "Kipu Pro" (null = sin nombre)
  const planLabel = nombrePlan(empresa);
  // Con el plan gratis el panel emite sin créditos: no hay que alarmar por no tenerlos
  const sinCreditos = !empresa.suscripcion_activa && !planGratis && (empresa.balance_api ?? 0) === 0;

  const navActivo = {
    color: "var(--kipu-accent)",
    background: "color-mix(in srgb, var(--kipu-accent) 12%, transparent)",
  };
  const navInactivo = { color: "var(--kipu-muted)" };

  return (
    <aside
      className={cn(
        "fixed lg:static inset-y-0 left-0 z-30 w-64 flex flex-col transition-transform duration-200",
        // En móvil es un panel fijo de alto completo: dentro del área segura (globals.css)
        "max-lg:pt-[var(--sa-top)] max-lg:pb-[var(--sa-bottom)]",
        sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}
      style={{
        background: "var(--kipu-surface)",
        borderRight: "2px solid var(--kipu-border)",
      }}
    >
      {/* Logo */}
      <div
        className="flex items-center gap-2 px-5 py-5 border-b-2 border-borde"
      >
        <LogoKipu className="h-7" />
        <button
          className="ml-auto lg:hidden text-tenue"
          onClick={() => setSidebarOpen(false)}
        >
          <X size={18} />
        </button>
      </div>

      {/* Paleta de comandos (Ctrl+K / ⌘K) */}
      {!modoContador && <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(EVENTO_PALETA))}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-borde bg-fondo px-3 text-sm text-sutil transition-colors hover:text-texto"
        >
          <Search size={15} aria-hidden />
          <span className="flex-1 text-left">Buscar…</span>
          <kbd className="rounded border border-borde bg-superficie px-1.5 py-px font-sans text-[10px] text-tenue">{ATAJO_PALETA}</kbd>
        </button>
      </div>}

      {/* Selector empresa (en modo contador, solo de quién es la empresa) */}
      {modoContador ? (
        <div className="px-4 py-3 border-b-2 border-borde">
          <p className="text-xs mb-0.5 text-info font-semibold">Modo contador</p>
          <p className="text-sm font-medium truncate text-texto">
            {empresa.nombre_comercial || empresa.razon_social}
          </p>
          <p className="text-xs text-tenue">{empresa.ruc}</p>
        </div>
      ) : (
      <button
        onClick={onOpenSelectorEmp}
        className="px-4 py-3 text-left transition-colors w-full group border-b-2 border-borde hover:bg-fondo"
      >
        <p className="text-xs mb-0.5 text-sutil">
          Empresa activa
        </p>
        <div className="flex items-center justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate text-texto">
              {empresa.nombre_comercial || empresa.razon_social}
            </p>
            <p className="text-xs text-tenue">
              {empresa.ruc}
            </p>
          </div>
          {empresas.length > 1 && (
            <ChevronUp
              size={12}
              className="rotate-180 ml-2 shrink-0 text-sutil"
            />
          )}
        </div>
        <div className="flex items-center justify-between mt-1">
          <span
            className="text-xs font-medium"
            style={{ color: empresa.ambiente === 2 ? "var(--kipu-success)" : "var(--kipu-warning)" }}
          >
            ● {empresa.ambiente === 2 ? "Producción" : "Pruebas"}
          </span>
          {empresas.length > 1 && (
            <span className="text-[10px]" style={{ color: "var(--kipu-subtle)" }}>
              {empresas.length} empresas
            </span>
          )}
        </div>
      </button>
      )}

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_GROUPS.map((group, gi) => (
          <div key={gi}>
            {group.separator && (
              <div className="my-2 border-t-2 border-borde" />
            )}
            {"children" in group && group.children ? (
              tienePermiso(empresa, group.permiso ?? null) && group.children.some((c) => enMenu(c.href)) && (
                <div>
                  <button
                    onClick={() => toggleGrupo(group.base ?? "")}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
                    style={pathname.startsWith(group.base ?? "") ? navActivo : navInactivo}
                    onMouseEnter={(e) => {
                      if (!pathname.startsWith(group.base ?? "")) {
                        e.currentTarget.style.color = "var(--kipu-text)";
                        e.currentTarget.style.background = "var(--kipu-bg)";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!pathname.startsWith(group.base ?? "")) {
                        e.currentTarget.style.color = "var(--kipu-muted)";
                        e.currentTarget.style.background = "transparent";
                      }
                    }}
                  >
                    <group.icon size={17} />
                    {group.label}
                    <span className="ml-auto">
                      {(gruposAbiertos[group.base ?? ""] ?? false) ? (
                        <ChevronDown size={14} />
                      ) : (
                        <ChevronRight size={14} />
                      )}
                    </span>
                  </button>
                  {(gruposAbiertos[group.base ?? ""] ?? false) && (
                    <div
                      className="mt-0.5 ml-4 pl-3 space-y-0.5 border-l-2 border-borde"
                    >
                      {group.children
                        .filter((child) => tienePermiso(empresa, (child as any).permiso ?? null)
                                           && !rutaFueraDelPlan(child.href, empresa)
                                           && aplicaALaEmpresa(child, empresa)
                                           && enMenu(child.href))
                        .map((child) => {
                          const active = isActive(child.href);
                          const Icon = child.icon;
                          // Solo en la web: en la app ya no está en el menú (rutaFueraDelPlan)
                          const bloqueado = bloqueadoPorPlan(child, empresa);
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={() => setSidebarOpen(false)}
                              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors"
                              style={active ? navActivo : navInactivo}
                              onMouseEnter={(e) => {
                                if (!active) {
                                  e.currentTarget.style.color = "var(--kipu-text)";
                                  e.currentTarget.style.background = "var(--kipu-bg)";
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (!active) {
                                  e.currentTarget.style.color = "var(--kipu-muted)";
                                  e.currentTarget.style.background = "transparent";
                                }
                              }}
                            >
                              <Icon size={14} />
                              {child.label}
                              {bloqueado && (
                                <span className="ml-auto flex" title="Disponible en Kipu Pro" aria-label="Disponible en Kipu Pro">
                                  <Lock size={12} aria-hidden />
                                </span>
                              )}
                            </Link>
                          );
                        })}
                    </div>
                  )}
                </div>
              )
            ) : (
              group.items
                ?.filter((item) => tienePermiso(empresa, (item as any).permiso ?? null) && !rutaFueraDelPlan(item.href, empresa)
                                   && enMenu(item.href))
                .map((item) => {
                  const active = isActive(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
                      style={active ? navActivo : navInactivo}
                      onMouseEnter={(e) => {
                        if (!active) {
                          e.currentTarget.style.color = "var(--kipu-text)";
                          e.currentTarget.style.background = "var(--kipu-bg)";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!active) {
                          e.currentTarget.style.color = "var(--kipu-muted)";
                          e.currentTarget.style.background = "transparent";
                        }
                      }}
                    >
                      <Icon size={17} />
                      {item.label}
                      {active && item.href !== "/dashboard" && (
                        <ChevronRight size={14} className="ml-auto" />
                      )}
                    </Link>
                  );
                })
            )}
          </div>
        ))}

        {/* Equipo de Kipu Al Día: superadmin y contadores (solo en la web) */}
        {/* Modo contador: vuelve a su propia empresa, en el cliente del panel del equipo */}
        {modoContador && (
          <>
            <div className="my-2 border-t-2 border-borde" />
            <button
              type="button"
              onClick={() => salirModoContador()}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-tenue hover:text-texto hover:bg-fondo"
            >
              <CalendarCheck size={17} />
              Volver al panel del equipo
            </button>
          </>
        )}

        {equipoAlDia && !ES_APP_NATIVA && !modoContador && (
          <>
            <div className="my-2 border-t-2 border-borde" />
            <Link
              href="/equipo"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
              style={pathname.startsWith("/equipo") ? navActivo : navInactivo}
            >
              <CalendarCheck size={17} />
              Equipo Al Día
              {pathname.startsWith("/equipo") && <ChevronRight size={14} className="ml-auto" />}
            </Link>
          </>
        )}

        {role === "superadmin" && !ES_APP_NATIVA && !modoContador && (
          <>
            <div className="my-2 border-t-2 border-borde" />
            <Link
              href="/admin"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
              style={pathname.startsWith("/admin") ? navActivo : navInactivo}
            >
              <Shield size={17} />
              Panel Admin
              {pathname.startsWith("/admin") && <ChevronRight size={14} className="ml-auto" />}
            </Link>
          </>
        )}
      </nav>

      {/* Footer sidebar */}
      <div className="px-4 py-4 space-y-3 border-t-2 border-borde">
        {/* Plan activo: en la web lleva a /planes; en la app solo informa (en modo contador, nada) */}
        {!modoContador && <EnlacePlan>
          <p className="text-xs mb-1 text-sutil">
            {planLabel ? "Plan activo" : "Tu cuenta"}
          </p>
          <div className="flex items-center justify-between">
            {planLabel && (
              <div>
                <p className="text-sm font-bold text-texto">
                  {planLabel}
                </p>
                <p className="text-xs text-tenue">
                  {empresa.suscripcion?.estado === "TRIAL"
                    ? "⏳ En prueba"
                    : empresa.suscripcion_activa
                    ? "✅ Activo"
                    : planGratis
                    ? "🆓 Facturas gratis desde el panel"
                    : "🆓 Emitiendo con créditos"}
                </p>
              </div>
            )}
            {empresa.suscripcion_activa && empresa.balance_api > 0 && (
              <div className="text-right">
                <p className="text-xs text-sutil">
                  Créditos
                </p>
                <p className="text-sm font-bold text-alerta">
                  {empresa.balance_api}
                </p>
              </div>
            )}
          </div>
          {sinCreditos && (
            <div className="flex items-center gap-1 mt-1.5">
              <AlertTriangle className="text-peligro" size={11} />
              <span className="text-xs text-peligro">
                {ES_APP_NATIVA ? "Sin comprobantes disponibles" : "Sin créditos — activa tu plan"}
              </span>
            </div>
          )}
          {planGratis && !ES_APP_NATIVA && (
            <p className="text-xs mt-1.5 font-medium text-acento">
              ✨ Pásate a Pro: sin límite y el 104 completo
            </p>
          )}
          {!empresa.suscripcion_activa && !planGratis && !sinCreditos && (
            <div className="flex items-center gap-1 mt-1.5">
              <span className="text-xs text-alerta">
                ⚡ {empresa.balance_api} crédito{empresa.balance_api !== 1 ? "s" : ""} disponible
                {empresa.balance_api !== 1 ? "s" : ""}
              </span>
            </div>
          )}
        </EnlacePlan>}

        {/* Toggle Sandbox (en modo contador no se emite) */}
        {modoContador ? null : firmaOk ? (
          <button
            onClick={() => {
              if (!puedeProduccion && sandbox) return;
              setSandbox(!sandbox);
            }}
            disabled={!puedeProduccion}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm transition-colors"
            style={{
              background: sandbox
                ? "color-mix(in srgb, var(--kipu-sandbox) 15%, transparent)"
                : "var(--kipu-bg)",
              border: sandbox
                ? "1px solid color-mix(in srgb, var(--kipu-sandbox) 30%, transparent)"
                : "1px solid var(--kipu-border)",
              color: sandbox ? "var(--kipu-sandbox)" : "var(--kipu-muted)",
              opacity: !puedeProduccion ? 0.6 : 1,
              cursor: !puedeProduccion ? "not-allowed" : "pointer",
            }}
          >
            <FlaskConical size={15} />
            <span className="flex-1 text-left text-xs font-medium">
              {sandbox ? "Modo Sandbox" : "Producción"}
            </span>
            {!puedeProduccion && (
              <span className="text-[10px]" style={{ color: "var(--kipu-warning)" }}>
                Solo sandbox
              </span>
            )}
            {puedeProduccion && (
              <div
                className="w-8 h-4 rounded-full transition-colors relative shrink-0"
                style={{ background: sandbox ? "var(--kipu-sandbox)" : "var(--kipu-success)" }}
              >
                <span
                  className="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all"
                  style={{ left: sandbox ? "2px" : "16px" }}
                />
              </div>
            )}
          </button>
        ) : (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs bg-peligro-suave border border-peligro/20 text-peligro"
          >
            <AlertTriangle size={13} className="shrink-0" />
            <span>Sin firma — no puedes emitir</span>
          </div>
        )}

        {/* Barra de iconos: Notificaciones · Soporte · Tema · Cerrar sesión */}
        <div
          className="flex items-center justify-between pt-2 border-t border-borde"
        >
          {/* Notificaciones (en modo contador son del dueño de la empresa) */}
          {!modoContador && <button
            onClick={onOpenDrawer}
            className="relative p-2 rounded-lg transition-colors text-tenue hover:text-texto hover:bg-borde"
            title="Notificaciones"
          >
            <Bell size={18} />
            {noLeidas > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 flex items-center justify-center w-4 h-4 rounded-full text-white text-[9px] font-bold bg-acento"
              >
                {noLeidas > 9 ? "9+" : noLeidas}
              </span>
            )}
          </button>}

          {/* Ayuda: siempre primero el Centro de Ayuda, nunca WhatsApp directo
              (el WhatsApp está al final de cada artículo, solo Pro y Al Día: lib/soporte.ts) */}
          <Link
            href="/ayuda"
            onClick={() => setSidebarOpen(false)}
            className="p-2 rounded-lg transition-colors"
            style={{ color: pathname.startsWith("/ayuda") ? "var(--kipu-accent)" : "var(--kipu-muted)" }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "var(--kipu-text)";
              e.currentTarget.style.background = "var(--kipu-border)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = pathname.startsWith("/ayuda") ? "var(--kipu-accent)" : "var(--kipu-muted)";
              e.currentTarget.style.background = "transparent";
            }}
            title="Ayuda"
            aria-label="Ayuda"
          >
            <HelpCircle size={18} />
          </Link>

          {/* Modo oscuro/claro */}
          <ThemeToggle compact />

          {/* Cerrar sesión */}
          <button
            onClick={onOpenLogoutModal}
            className="p-2 rounded-lg transition-colors text-tenue hover:text-peligro hover:bg-peligro-suave"
            title="Cerrar sesión"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}