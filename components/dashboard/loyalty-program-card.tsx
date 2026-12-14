"use client"

import { useState } from "react"
import Link from "next/link"
import { qrEditorHref } from "@/lib/qr-navigation"
import { useRouter } from "next/navigation"
import { Copy, MoreHorizontal, Pencil, QrCode, Share } from "lucide-react"
import { toast } from "sonner"
import { ProgramThumbnail, type ProgramThumbnailProps } from "./program-thumbnail"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { enrollmentUrl, shareEnrollment } from "@/lib/card-enrollment-link"
import { submitCardChange } from "@/lib/submit-card-change"
import { ProgramBackdrop, ProgramIcon, ProgramStatus, programPanel } from "./program-identity"

type DuplicateCard = {
  name: string
  description: string | null
  reward: string
  stampsRequired: number
  brandColor: string
  textColor: NonNullable<ProgramThumbnailProps["textColor"]>
  iconName: string | null
  stampIconName: string | null
  expiresAt: string | null
  themeId: string | null
  finishCode: string | null
  milestoneRewards: { stampNumber: number; label: string; iconName: string | null; probability: number }[]
}

export function LoyaltyProgramCard({ id, draft, preview, customers, primary, locked, expired, expiryMessage, canDuplicate }: {
  id: string
  draft: DuplicateCard
  preview: ProgramThumbnailProps
  customers: number
  primary: boolean
  locked: boolean
  expired: boolean
  expiryMessage?: string
  canDuplicate: boolean
}) {
  const router = useRouter()
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const path = `/dashboard/cards/${id}`
  const edit = `${path}/edit`
  const action = locked ? "Editar tarjeta" : "Ver tarjeta"

  async function duplicate() {
    if (duplicating) return
    setDuplicating(true)
    try {
      const response = await submitCardChange("/api/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, name: `${draft.name.slice(0, 112)} (copia)`, isPrimary: false }),
      })
      if (!response) return
      const result = await response.json()
      if (!response.ok) {
        toast.error(result.error || "No fue posible duplicar la tarjeta.")
        return
      }
      setDuplicateOpen(false)
      toast.success("Tarjeta duplicada")
      router.refresh()
    } catch {
      toast.error("No fue posible duplicar la tarjeta. Intenta de nuevo.")
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <article className={`${programPanel} relative isolate flex flex-col gap-3 p-3 sm:p-4`}
      style={{ borderTopColor: draft.brandColor }}>
      <ProgramBackdrop color={draft.brandColor} themeCode={preview.themeCode} iconName={draft.iconName} />
      <header className="flex min-w-0 items-center gap-2.5">
        <ProgramIcon iconName={draft.iconName} color={draft.brandColor} logo={preview.logo} className="rounded-full" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold" title={draft.name}>{draft.name}</h2>
          <p className="text-xs text-muted-foreground">{customers} {customers === 1 ? "cliente" : "clientes"}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <ProgramStatus locked={locked} expired={expired} />
          {primary && <span className="text-xs font-medium text-muted-foreground">Principal</span>}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label={`Más acciones para ${draft.name}`}><MoreHorizontal aria-hidden /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild><Link href={path}>Gestionar tarjeta</Link></DropdownMenuItem>
            {!locked && <DropdownMenuItem asChild><Link href={qrEditorHref(id, "cards")}><QrCode aria-hidden /> Código QR</Link></DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3">
        <div className="min-w-0 self-center"><ProgramThumbnail {...preview} /></div>
        <div className="grid min-w-0 grid-rows-[1fr_auto_auto] gap-2">
          <div className="min-w-0 self-center">
            <dl className="min-w-0 text-sm">
              <dt className="text-xs text-muted-foreground">Recompensa</dt>
              <dd className="line-clamp-2 break-words font-medium" title={draft.reward}>{draft.reward}</dd>
            </dl>
            {expiryMessage && <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">{expiryMessage}</p>}
          </div>
          <Button asChild variant="secondary" size="sm">
            <Link href={locked ? edit : path} aria-label={`${action}: ${draft.name}`} className="after:absolute after:inset-0 after:z-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{action}</Link>
          </Button>
          <div className="relative z-10 grid grid-cols-3 gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button asChild variant="outline" size="sm" className="min-w-0 px-0 has-[>svg]:px-0">
                  <Link href={edit} aria-label={`Editar ${draft.name}`}><Pencil aria-hidden /></Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Editar</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" className="min-w-0 px-0 has-[>svg]:px-0" disabled={!canDuplicate}
                  aria-label={`Duplicar ${draft.name}`} onClick={() => setDuplicateOpen(true)}><Copy aria-hidden /></Button>
              </TooltipTrigger>
              <TooltipContent>Duplicar</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" className="min-w-0 px-0 has-[>svg]:px-0" disabled={locked || expired}
                  aria-label={`Compartir ${draft.name}`}
                  onClick={() => void shareEnrollment(enrollmentUrl(window.location.origin, id), draft.name)}><Share aria-hidden /></Button>
              </TooltipTrigger>
              <TooltipContent>Compartir</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      <AlertDialog open={duplicateOpen} onOpenChange={(open) => { if (!duplicating) setDuplicateOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Duplicar {draft.name}?</AlertDialogTitle>
            <AlertDialogDescription>Se copiarán el diseño y la configuración de la campaña. La copia empezará sin clientes.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={duplicating}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={duplicating} onClick={event => { event.preventDefault(); void duplicate() }}>
              {duplicating ? "Duplicando…" : "Duplicar tarjeta"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  )
}
