import type { ReactNode } from "react"

export function DashboardShell({ sidebar, header, children }: {
  sidebar: ReactNode
  header: ReactNode
  children: ReactNode
}) {
  return (
    <div className="lg:flex min-h-screen">
      {sidebar}
      <div className="flex flex-1 flex-col min-w-0">
        {header}
        <main className="flex-1 p-4 sm:p-6 pt-4 lg:pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-6">
          {children}
        </main>
      </div>
    </div>
  )
}
