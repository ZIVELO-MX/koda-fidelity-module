import type { ReactNode } from "react"

export function ActivityRow({
  icon,
  title,
  detail,
  trailing,
}: {
  icon: ReactNode
  title: string
  detail: string
  trailing: ReactNode
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <div aria-hidden="true" className="shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium text-foreground">{title}</p>
        <p className="break-words text-xs text-muted-foreground">{detail}</p>
      </div>
      <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">{trailing}</span>
    </li>
  )
}
