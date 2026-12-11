"use client"

import { useSyncExternalStore, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { DashboardSidebar } from "./sidebar"
import { DashboardHeader } from "./header"
import { DashboardShell } from "./dashboard-shell"
import { AccountPlanChangeNotice } from "./account-plan-change-notice"
import type { Role } from "@prisma/client"
import type { AccountPlan } from "@/lib/plan-change-notice"
import type { ProMonthNotice } from "@/lib/pro-month-notice"

const SIDEBAR_STATE_KEY = "dashboard-sidebar-state"

function subscribeSidebar(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(SIDEBAR_STATE_KEY, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(SIDEBAR_STATE_KEY, onChange)
  }
}

const readSidebar = () => window.localStorage.getItem(SIDEBAR_STATE_KEY) === "true"
const serverSidebar = () => false

interface DashboardLayoutClientProps {
  children: React.ReactNode
  userEmail: string
  businessName: string
  brandColor: string
  nickname?: string
  role: Role
  accountPlan: AccountPlan | null
  planChangeNotice: { eventId: string; from: AccountPlan; to: AccountPlan } | null
  monthlySummaryNotice?: { month: string; label: string } | null
  proMonthNotice?: ProMonthNotice | null
  closureScheduledFor?: string
}

export function DashboardLayoutClient({
  children,
  userEmail,
  businessName,
  brandColor,
  nickname,
  role,
  accountPlan,
  planChangeNotice,
  monthlySummaryNotice = null,
  proMonthNotice,
  closureScheduledFor,
}: DashboardLayoutClientProps) {
  const router = useRouter()
  const sidebarCollapsed = useSyncExternalStore(subscribeSidebar, readSidebar, serverSidebar)

  useEffect(() => {
    document.documentElement.classList.toggle("sidebar-collapsed", sidebarCollapsed)
  }, [sidebarCollapsed])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh()
    }
    window.addEventListener("focus", refreshWhenVisible)
    document.addEventListener("visibilitychange", refreshWhenVisible)
    return () => {
      window.removeEventListener("focus", refreshWhenVisible)
      document.removeEventListener("visibilitychange", refreshWhenVisible)
    }
  }, [router])

  const toggleCollapse = useCallback(() => {
    window.localStorage.setItem(SIDEBAR_STATE_KEY, JSON.stringify(!readSidebar()))
    window.dispatchEvent(new Event(SIDEBAR_STATE_KEY))
  }, [])

  return (
    <DashboardShell
      sidebar={
        <DashboardSidebar
          userEmail={userEmail}
          businessName={businessName}
          brandColor={brandColor}
          nickname={nickname}
          role={role}
          accountPlan={accountPlan}
          planChangeNotice={planChangeNotice}
          monthlySummaryNotice={monthlySummaryNotice}
          proMonthNotice={proMonthNotice}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleCollapse}
        />
      }
      header={
        <DashboardHeader businessName={businessName} mobileActions={
          <AccountPlanChangeNotice notice={planChangeNotice} proMonthNotice={proMonthNotice} monthlySummary={monthlySummaryNotice} collapsed side="bottom" />
        } />
      }
    >
      {closureScheduledFor ? (
        <div role="status" className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
          Cuenta en sólo lectura hasta {new Date(closureScheduledFor).toLocaleDateString("es-MX")}. Puedes consultar, exportar o cancelar el cierre desde Configuración.
        </div>
      ) : null}
      {children}
    </DashboardShell>
  )
}
