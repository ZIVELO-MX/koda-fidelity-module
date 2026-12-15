"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { qrEditorHref } from "@/lib/qr-navigation"
import { Archive, Loader2, MoreHorizontal, Pencil, QrCode, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"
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

interface CardActionsProps {
  cardId: string
  cardName: string
}

export function CardActions({ cardId, cardName }: CardActionsProps) {
  const router = useRouter()
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function changeCard(permanent: boolean) {
    const setLoading = permanent ? setDeleting : setArchiving
    const close = permanent ? setDeleteOpen : setArchiveOpen
    const fallback = permanent ? "No fue posible eliminar la tarjeta" : "No fue posible archivar la tarjeta"
    setLoading(true)
    try {
      const path = `/api/cards/${cardId}${permanent ? "?permanent=true" : ""}`
      const response = await fetch(path, { method: "DELETE" })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        toast.error(response.status < 500 && typeof body?.error === "string" ? body.error : fallback)
        return
      }
      close(false)
      router.push("/dashboard/cards")
      router.refresh()
    } catch {
      toast.error("No fue posible conectar con el servidor. Intenta de nuevo.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="min-h-11">
          <Link href={qrEditorHref(cardId, "card")}>
            <QrCode className="mr-2 h-4 w-4" aria-hidden="true" />
            Código QR
          </Link>
        </Button>

        <div className="hidden items-center gap-2 @min-[28rem]:flex">
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/dashboard/cards/${cardId}/edit`}>
              <Pencil aria-hidden="true" />
              Editar
            </Link>
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setArchiveOpen(true)} disabled={archiving || deleting}>
            <Archive aria-hidden="true" />
            Archivar
          </Button>
          <Button type="button" variant="outline" className="min-h-11 text-destructive hover:text-destructive" onClick={() => setDeleteOpen(true)} disabled={archiving || deleting}>
            <Trash2 aria-hidden="true" />
            Eliminar
          </Button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Más acciones para ${cardName}`}
              className="min-h-11 min-w-11 text-muted-foreground data-[state=open]:bg-muted @min-[28rem]:hidden"
              disabled={archiving || deleting}
            >
              {archiving || deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem asChild className="cursor-pointer gap-2">
              <Link href={`/dashboard/cards/${cardId}/edit`}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Editar
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setArchiveOpen(true)} className="cursor-pointer gap-2">
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archivar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => setDeleteOpen(true)}
              className="cursor-pointer gap-2 text-destructive focus:text-destructive"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog open={archiveOpen} onOpenChange={open => { if (!archiving) setArchiveOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Archivar tarjeta?</AlertDialogTitle>
            <AlertDialogDescription>
              La tarjeta <strong>{cardName}</strong> será archivada y dejará de aparecer en el dashboard. Los datos de los clientes se conservarán.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={event => { event.preventDefault(); void changeCard(false) }} disabled={archiving} className="gap-2">
              {archiving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteOpen} onOpenChange={open => { if (!deleting) setDeleteOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar tarjeta permanentemente?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción <strong>no se puede deshacer</strong>. La tarjeta <strong>{cardName}</strong> y todos los datos de sus clientes serán eliminados para siempre.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={event => { event.preventDefault(); void changeCard(true) }} disabled={deleting} className="gap-2 bg-destructive hover:bg-destructive/90">
              {deleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Eliminar permanentemente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
