"use client"

import type { ReactNode } from "react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

export function SidebarProfile({ heading, email, initial, color, collapsed, children }: {
  heading: ReactNode
  email: string
  initial: string
  color: string
  collapsed: boolean
  children: ReactNode
}) {
  const avatar = (size: string) => (
    <Avatar className={cn("shrink-0", size)}>
      <AvatarFallback className="text-sm font-medium text-white" style={{ backgroundColor: color }}>
        {initial}
      </AvatarFallback>
    </Avatar>
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Abrir menú de perfil"
          className={cn(
            "flex items-center rounded-lg transition-colors hover:bg-accent dark:hover:bg-accent/50",
            collapsed ? "mx-auto size-11 justify-center" : "w-full gap-3 px-3 py-2",
          )}
        >
          {avatar(collapsed ? "size-8" : "size-9")}
          {!collapsed && (
            <div className="min-w-0 flex-1 text-left">
              {heading}
              <span className="block truncate text-xs text-muted-foreground">{email}</span>
            </div>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-56">
        <div className="flex items-center gap-3 px-2 py-2">
          {avatar("size-10")}
          <div className="min-w-0 flex-1">
            {heading}
            <p className="wrap-anywhere text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
