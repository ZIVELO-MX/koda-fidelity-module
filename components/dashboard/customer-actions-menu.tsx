"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { MoreHorizontal, Archive, Loader2, Pencil, QrCode } from "lucide-react"
import { CustomerClaimDialog } from "./customer-claim-dialog"
import { CustomerRowAction } from "./customer-row-action"
import { toast } from "sonner"

interface CustomerActionsMenuProps {
  customerId: string
  customerName: string
  customerEmail?: string | null
  currentStamps: number
  maxStamps: number
}

export function CustomerActionsMenu({ customerId, customerName, customerEmail, currentStamps, maxStamps }: CustomerActionsMenuProps) {
  const router = useRouter()
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [saving, setSaving] = useState(false)
  const [claimOpen, setClaimOpen] = useState(false)

  function openEdit() {
    setName(customerName)
    setEmail(customerEmail ?? "")
    setEditOpen(true)
  }

  async function saveData(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    try {
      const response = await fetch(`/api/customers/${customerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, ...(email.trim() && { email }) }),
      })
      if (!response.ok) {
        const error = await response.json().catch(() => null)
        toast.error(error?.error ?? "No fue posible actualizar los datos")
        return
      }
      setEditOpen(false)
      router.refresh()
      toast.success("Datos actualizados")
    } catch {
      toast.error("Error de red. Los datos no se actualizaron.")
    } finally {
      setSaving(false)
    }
  }

  // Antes se ignoraba la respuesta: un rechazo cerraba el diálogo como si se
  // hubiera archivado, y un error de red lo dejaba girando.
  const handleArchive = async (event: React.MouseEvent) => {
    event.preventDefault()
    setArchiving(true)
    try {
      const res = await fetch(`/api/customers/${customerId}`, { method: "DELETE" })
      if (!res.ok) {
        const sobre = (await res.json().catch(() => null)) as { error?: string } | null
        toast.error(sobre?.error || "No fue posible archivar al cliente")
        return
      }
      setArchiveOpen(false)
      router.refresh()
    } catch {
      toast.error("Error de red. El cliente no se archivó.")
    } finally {
      setArchiving(false)
    }
  }

  return (
    <>
      <CustomerRowAction customerId={customerId} currentStamps={currentStamps} maxStamps={maxStamps}
        renderControls={button => (
          <div className="flex flex-wrap items-center justify-end gap-2 xl:flex-nowrap">
            {button}
            <div className="hidden items-center gap-2 @min-[84rem]:flex">
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={openEdit}>
                <Pencil aria-hidden="true" /> Editar datos
              </Button>
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setClaimOpen(true)}>
                <QrCode aria-hidden="true" /> Recuperar
              </Button>
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setArchiveOpen(true)}>
                <Archive aria-hidden="true" /> Archivar
              </Button>
            </div>
            <div className="@min-[84rem]:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-lg" aria-label={`Más acciones para ${customerName}`}
                    className="size-11 text-muted-foreground data-[state=open]:bg-muted">
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6} collisionPadding={12} className="w-48 max-w-[calc(100vw-1.5rem)] rounded-xl p-1.5">
                  <DropdownMenuItem className="min-h-11" onSelect={openEdit}>
                    <Pencil aria-hidden="true" /> Editar datos
                  </DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" onSelect={() => setClaimOpen(true)}>
                    <QrCode aria-hidden="true" /> Recuperar tarjeta
                  </DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" onSelect={() => setArchiveOpen(true)}>
                    <Archive aria-hidden="true" /> Archivar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        )}
      />

      <Dialog open={editOpen} onOpenChange={open => { if (!saving) setEditOpen(open) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar datos</DialogTitle>
            <DialogDescription>Actualiza el nombre y el correo de esta membresía. Su progreso y su historial se conservan.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveData} className="space-y-4">
            <label className="block space-y-2">
              <span>Nombre</span>
              <Input value={name} onChange={event => setName(event.target.value)} maxLength={120} required disabled={saving} />
            </label>
            <label className="block space-y-2">
              <span>Correo electrónico</span>
              <Input type="email" placeholder="Escribe el correo del cliente" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} required={Boolean(customerEmail)} disabled={saving} />
            </label>
            <DialogFooter>
              <Button type="submit" disabled={saving}>Guardar datos</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <CustomerClaimDialog customerId={customerId} customerName={customerName} open={claimOpen} onOpenChange={setClaimOpen} />

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Archivar cliente?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{customerName}</strong> será archivado. Sus datos se conservarán pero ya no aparecerá en las listas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleArchive}
              disabled={archiving}
              className="gap-2"
            >
              {archiving && <Loader2 className="h-4 w-4 animate-spin" />}
              <Archive className="h-4 w-4" />
              Archivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
