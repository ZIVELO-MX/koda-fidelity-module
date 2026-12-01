"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  CreditCard,
  Users,
  QrCode,
  Palette,
  Settings,
  Smartphone,
  LogOut,
  UserCog,
  Camera,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { logout } from "@/lib/actions/auth"
import { ThemeToggle } from "@/components/theme-toggle"
import { MobileSettingsPanel } from "./mobile-settings-panel"
import { useRef, useState, useSyncExternalStore } from "react"
import type { Role } from "@prisma/client"
import type { AccountPlan } from "@/lib/plan-change-notice"
import { AccountPlanChangeNotice } from "./account-plan-change-notice"

interface DashboardSidebarProps {
  userEmail: string
  businessName: string
  brandColor: string
  nickname?: string
  role: Role
  accountPlan: AccountPlan | null
  planChangeNotice: { eventId: string; from: AccountPlan; to: AccountPlan } | null
  collapsed: boolean
  onToggleCollapse: () => void
}

const navGroups = [
  {
    label: "Operación",
    roles: ["admin", "sellador"] as Role[],
    items: [
      { name: "Panel", href: "/dashboard", icon: LayoutDashboard },
      { name: "Clientes", href: "/dashboard/customers", icon: Users },
    ],
  },
  {
    label: "Programa",
    roles: ["admin"] as Role[],
    items: [
      { name: "Tarjetas", href: "/dashboard/cards", icon: CreditCard },
      { name: "Códigos QR", href: "/dashboard/qr-codes", icon: QrCode },
    ],
  },
  {
    label: "Negocio",
    roles: ["admin"] as Role[],
    items: [
      { name: "Marca", href: "/dashboard/branding", icon: Palette },
      { name: "Equipo", href: "/dashboard/team", icon: UserCog },
      { name: "Configuración", href: "/dashboard/settings", icon: Settings },
    ],
  },
]

const BOTTOM_NAV_HREFS = new Set([
  "/dashboard",
  "/dashboard/cards",
  "/dashboard/scan",
  "/dashboard/customers",
])

const SIDEBAR_GROUPS_STORAGE_KEY = "dashboard-sidebar-groups"

const GRUPOS_ABIERTOS = navGroups.map((g) => g.label)
function subscribeGroups(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(SIDEBAR_GROUPS_STORAGE_KEY, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(SIDEBAR_GROUPS_STORAGE_KEY, callback)
  }
}

function readGroups() {
  try {
    return window.localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY)
  } catch {
    return null
  }
}

function visibleOpenGroups(value: string | null) {
  if (value === null) return GRUPOS_ABIERTOS
  try {
    const parsed = JSON.parse(value)
    if (!Array.isArray(parsed)) return GRUPOS_ABIERTOS
    const current = parsed.filter((label): label is string => typeof label === "string" && GRUPOS_ABIERTOS.includes(label))
    return current.length || parsed.length === 0 ? current : GRUPOS_ABIERTOS
  } catch {
    return GRUPOS_ABIERTOS
  }
}


function NavLink({
  href,
  icon: Icon,
  children,
  pathname,
  collapsed,
}: {
  href: string
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
  pathname: string
  collapsed: boolean
}) {
  const isActive = href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href + "/") || pathname === href
  return (
    <Link
      href={href}
      // El destino activo se marcaba solo con color. Quien navega por lector de
      // pantalla no sabía dónde estaba.
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex items-center rounded-lg text-sm font-medium transition-colors",
        collapsed ? "justify-center p-2 min-h-11" : "gap-3 px-3 min-h-11",
        isActive ? "bg-primary/10 text-primary" : "text-muted-foreground",
        "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
      )}
    >
      <Icon className={cn("size-5 shrink-0 stroke-2", isActive ? "text-primary" : "text-muted-foreground")} />
      {!collapsed && children}
    </Link>
  )
}

function CollapsedNavLink({
  href,
  icon: Icon,
  label,
  pathname,
}: {
  href: string
  icon: React.ComponentType<{ className?: string }>
  label: string
  pathname: string
}) {
  const isActive = href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href + "/") || pathname === href
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={href}
          aria-current={isActive ? "page" : undefined}
          // Colapsado solo queda el icono. El tooltip no es nombre accesible, así
          // que sin esto el destino no se anuncia con lector de pantalla.
          aria-label={label}
          className={cn(
            "mx-auto flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors",
            isActive ? "bg-primary/10 text-primary" : "text-muted-foreground",
            "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
          )}
        >
          <Icon className={cn("size-5 shrink-0 stroke-2", isActive ? "text-primary" : "text-muted-foreground")} />
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

export function DashboardSidebar({
  userEmail,
  businessName,
  brandColor,
  nickname,
  role,
  accountPlan,
  planChangeNotice,
  collapsed,
  onToggleCollapse,
}: DashboardSidebarProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const savedGroups = useSyncExternalStore(subscribeGroups, readGroups, () => null)
  const openGroups = visibleOpenGroups(savedGroups)

  const setOpenGroups = (value: string[]) => {
    try {
      window.localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(value))
      window.dispatchEvent(new Event(SIDEBAR_GROUPS_STORAGE_KEY))
    } catch { /* El almacenamiento puede no estar disponible. */ }
  }

  const visibleGroups = navGroups.filter((g) => g.roles.includes(role))
  const accountPlanLabel = accountPlan === "PRO" ? "Pro" : accountPlan === "LITE" ? "Lite" : "Sin plan"
  const profileHeading = (
    <div className="flex items-center gap-2">
      <span className="min-w-0 truncate text-sm font-medium text-foreground">
        {nickname || businessName}
      </span>
      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
        {accountPlanLabel}
      </span>
    </div>
  )

  // El panel de "más" repite los mismos grupos del rol. El escáner no entra:
  // ya tiene su botón central en la barra móvil.
  const moreNavGroups = visibleGroups.map((g) => ({ label: g.label, items: [...g.items] }))

  const isScanActive = pathname === "/dashboard/scan"
  const isMenuActive = moreNavGroups.some((g) =>
    g.items.some(
      (item) => !BOTTOM_NAV_HREFS.has(item.href) && pathname.startsWith(item.href),
    ),
  )

  // La barra móvil sigue al rol igual que el aside: el sellador no administra
  // tarjetas, así que tampoco tiene el destino aquí.
  const mobileIzquierda = [
    { name: "Panel", href: "/dashboard", icon: LayoutDashboard },
    ...(role === "admin"
      ? [{ name: "Tarjetas", href: "/dashboard/cards", icon: CreditCard }]
      : []),
  ]
  const mobileDerecha = [{ name: "Clientes", href: "/dashboard/customers", icon: Users }]

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden lg:flex sticky top-0 self-start z-40 h-screen bg-card border-r border-border flex-col transition-all duration-300",
          collapsed ? "w-16" : "w-64 max-w-[calc(100vw-2rem)]",
        )}
      >
        <div
          className={cn(
            "flex items-center border-b border-border shrink-0 py-5",
            collapsed ? "justify-center" : "gap-2 px-4",
          )}
        >
          {!collapsed && (
            <>
              <Image src="/short-logo.svg" alt="" width={36} height={36} className="size-9 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold text-foreground">Koda Fidelity</span>
                <span className="truncate text-xs text-muted-foreground">Plataforma de Lealtad</span>
              </div>
            </>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={collapsed ? "Expandir menú" : "Colapsar menú"}
                aria-expanded={!collapsed}
                className="group relative flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 focus-visible:bg-muted focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {collapsed ? (
                  <>
                    <Image
                      src="/short-logo.svg"
                      alt=""
                      width={36}
                      height={36}
                      className="size-9 motion-safe:transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0"
                    />
                    <PanelLeftOpen
                      aria-hidden="true"
                      className="absolute size-5 stroke-2 opacity-0 motion-safe:transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    />
                  </>
                ) : (
                  <PanelLeftClose aria-hidden="true" className="size-5 stroke-2" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{collapsed ? "Expandir menú" : "Colapsar menú"}</TooltipContent>
          </Tooltip>
        </div>

        <nav className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto", collapsed && "mt-2 gap-2")}>
          {/* Grouped sections with Accordion */}
          {!collapsed && (
            <Accordion
              type="multiple"
              value={openGroups}
              onValueChange={(value) => setOpenGroups(value)}
              className="px-2"
            >
              {visibleGroups.map((group) => (
                <AccordionItem key={group.label} value={group.label} className="border-b-0">
                  <AccordionTrigger className="min-h-10 items-center px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 hover:no-underline">
                    {group.label}
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-0.5 pb-1">
                      {group.items.map((item) => (
                        <NavLink key={item.name} href={item.href} icon={item.icon} pathname={pathname} collapsed={collapsed}>
                          {item.name}
                        </NavLink>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}

          {/* Collapsed: iconos con Tooltip */}
          {collapsed &&
            visibleGroups.map((group) =>
              group.items.map((item) => (
                <CollapsedNavLink key={item.name} href={item.href} icon={item.icon} label={item.name} pathname={pathname} />
              )),
            )}

          <div className={cn("mt-auto shrink-0 pb-2", collapsed ? "flex justify-center px-2" : "px-2")}>
            <AccountPlanChangeNotice notice={planChangeNotice} collapsed={collapsed} />
          </div>
        </nav>

        {/* Perfil fijado abajo */}
        <div className="border-t border-border p-2 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                // Plegada, la barra deja solo las iniciales del avatar: sin
                // nombre, el único destino que lleva a cerrar sesión no tiene
                // cómo llamarse.
                aria-label="Abrir menú de perfil"
                className={cn(
                  "flex items-center rounded-lg transition-colors hover:bg-accent dark:hover:bg-accent/50",
                  collapsed ? "mx-auto size-11 justify-center" : "w-full gap-3 px-3 py-2",
                )}
              >
                <Avatar className={cn("shrink-0", collapsed ? "h-8 w-8" : "h-9 w-9")}>
                  <AvatarFallback
                    className="text-sm font-medium text-white"
                    style={{ backgroundColor: brandColor }}
                  >
                    {businessName.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {!collapsed && (
                  <div className="min-w-0 flex-1 text-left">
                    {profileHeading}
                    <span className="block truncate text-xs text-muted-foreground">
                      {userEmail}
                    </span>
                  </div>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end" className="w-56">
              <div className="flex items-center gap-3 px-2 py-2">
                <Avatar className="size-10 shrink-0">
                  <AvatarFallback
                    className="text-sm font-medium text-white"
                    style={{ backgroundColor: brandColor }}
                  >
                    {businessName.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  {profileHeading}
                  <p className="wrap-anywhere text-xs text-muted-foreground">{userEmail}</p>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/my-cards" className="cursor-pointer">
                  <Smartphone className="mr-2 h-4 w-4" />
                  Mis Tarjetas
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/settings" className="cursor-pointer">
                  <Settings className="mr-2 h-4 w-4" />
                  Configuración
                </Link>
              </DropdownMenuItem>

              {/* El tema es una preferencia de quien mira, no un dato del
                  negocio, así que vive con la cuenta y no en Configuración.
                  onSelect preventDefault: cambiarlo no debe cerrar el menú. */}
              <DropdownMenuItem
                onSelect={(e) => e.preventDefault()}
                className="cursor-default justify-between focus:bg-transparent"
              >
                <span className="flex items-center">
                  <Moon className="mr-2 h-4 w-4" />
                  Modo oscuro
                </span>
                <ThemeToggle />
              </DropdownMenuItem>

              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setLogoutOpen(true)}
                className="text-destructive cursor-pointer"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar Sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cerrar sesión</AlertDialogTitle>
              <AlertDialogDescription>¿Estás seguro de que deseas cerrar sesión?</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  await logout()
                  router.refresh()
                }}
                className="bg-destructive hover:bg-destructive/90"
              >
                Cerrar sesión
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </aside>

      {/* Mobile bottom navbar */}
      <nav aria-label="Navegación del panel"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-card border-t border-border"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="grid h-16 auto-cols-fr grid-flow-col items-stretch gap-2 px-2">
          {mobileIzquierda.map((item) => {
            const isActive =
              pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href))
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className="flex min-w-0 flex-col items-center justify-end gap-1 rounded-lg px-1 pb-2 pt-1 transition-colors"
              >
                <item.icon className={cn("h-5 w-5", isActive ? "text-primary" : "text-muted-foreground")} />
                <span
                  className={cn(
                    "text-[10px] font-medium leading-3 truncate w-full text-center",
                    isActive ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {item.name}
                </span>
              </Link>
            )
          })}

          {/* Center: Escáner FAB */}
          <Link
            href="/dashboard/scan"
            aria-current={isScanActive ? "page" : undefined}
            className="flex min-w-0 flex-col items-center justify-end gap-1 rounded-lg px-1 pb-2 pt-1 transition-colors relative"
            aria-label="Abrir escáner"
          >
            <div
              className={cn(
                "absolute bottom-6 left-1/2 flex size-12 -translate-x-1/2 items-center justify-center rounded-full shadow-lg transition-all",
                isScanActive
                  ? "bg-primary/15"
                  : "bg-muted hover:bg-accent",
              )}
            >
              <Camera className="size-5 stroke-2 text-muted-foreground" />
            </div>
            <span
              className={cn(
                "text-[10px] font-medium leading-3",
                isScanActive ? "text-primary" : "text-muted-foreground",
              )}
            >
              Escáner
            </span>
          </Link>

          {/* Clientes */}
          {mobileDerecha.map((item) => {
            const isActive = pathname.startsWith(item.href)
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className="flex min-w-0 flex-col items-center justify-end gap-1 rounded-lg px-1 pb-2 pt-1 transition-colors"
              >
                <item.icon className={cn("h-5 w-5", isActive ? "text-primary" : "text-muted-foreground")} />
                <span
                  className={cn(
                    "text-[10px] font-medium leading-3 truncate w-full text-center",
                    isActive ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {item.name}
                </span>
              </Link>
            )
          })}

          {/* Menú button */}
          <button
            ref={menuTrigger}
            onClick={() => setMoreOpen(true)}
            className="flex min-w-0 flex-col items-center justify-end gap-1 rounded-lg px-1 pb-2 pt-1 transition-colors"
            aria-label="Abrir menú"
          >
            <Menu className={cn("h-5 w-5", isMenuActive ? "text-primary" : "text-muted-foreground")} />
            <span
              className={cn(
                "text-[10px] font-medium leading-3 truncate w-full text-center",
                isMenuActive ? "text-primary" : "text-muted-foreground",
              )}
            >
              Menú
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile menu panel */}
      {moreOpen && (
        <MobileSettingsPanel
          userEmail={userEmail}
          businessName={businessName}
          brandColor={brandColor}
          role={role}
          navGroups={moreNavGroups}
          onClose={() => {
            setMoreOpen(false)
            requestAnimationFrame(() => menuTrigger.current?.focus())
          }}
        />
      )}
    </>
  )
}
