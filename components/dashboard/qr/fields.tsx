"use client"

import { useId, type ReactNode } from "react"
import { ChevronDown, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "./switch"
import { cn } from "@/lib/utils"

export function QrField({ label, hint, children }: { label: string; hint?: string; children: (id: string, descriptionId?: string) => ReactNode }) {
  const id = useId()
  const descriptionId = hint ? `${id}-hint` : undefined
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children(id, descriptionId)}
      {hint ? <p id={descriptionId} className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function QrSettingsHeading({ icon: Icon, title, description, heading }: {
  icon: LucideIcon
  title: string
  description?: string
  heading?: boolean
}) {
  const Container = heading ? "div" : "span"
  const Title = heading ? "h3" : "span"
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden /></span>
      <Container className="min-w-0 flex-1 text-left">
        <Title className="block text-sm font-medium">{title}</Title>
        {description ? <span className="block text-xs text-muted-foreground">{description}</span> : null}
      </Container>
    </>
  )
}

function QrSettingsExpansion({ id, expanded, children }: { id?: string; expanded: boolean; children: ReactNode }) {
  return (
    <div id={id} inert={!expanded} aria-hidden={!expanded}
      className={cn("grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none",
        expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
      <div className="min-h-0 overflow-hidden">
        <div className="space-y-3 pt-4 pb-1">{children}</div>
      </div>
    </div>
  )
}

const settingsCard = "rounded-xl border bg-background/60 px-3.5 py-3"

type SettingsCardProps = {
  icon: LucideIcon
  title: string
  description?: string
  headerAction?: ReactNode
  children?: ReactNode
}

export function QrOptionalSection({ icon, title, description, enabled, onToggle, headerAction, children }: SettingsCardProps & {
  enabled: boolean
  onToggle: (enabled: boolean) => void
}) {
  return (
    <section className={settingsCard}>
      <div className="flex items-center gap-3">
        {headerAction}
        <QrSettingsHeading icon={icon} title={title} description={description} heading />
        <Switch label={title} checked={enabled} onCheckedChange={onToggle} />
      </div>
      {children != null ? <QrSettingsExpansion expanded={enabled}>{children}</QrSettingsExpansion> : null}
    </section>
  )
}

export function QrSettingsDisclosure({ icon, title, description, expanded, onToggle, headerAction, children }: SettingsCardProps & {
  expanded: boolean
  onToggle: (expanded: boolean) => void
}) {
  const id = useId()
  return (
    <section className={settingsCard}>
      <div className="flex items-center gap-3">
        {headerAction}
        <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => onToggle(!expanded)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <QrSettingsHeading icon={icon} title={title} description={description} />
          <ChevronDown aria-hidden className={cn("mr-1 size-4 shrink-0 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} />
        </button>
      </div>
      <QrSettingsExpansion id={id} expanded={expanded}>{children}</QrSettingsExpansion>
    </section>
  )
}
