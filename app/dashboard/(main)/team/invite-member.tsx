"use client"

import { useState } from "react"
import { Check, Copy, Loader2, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { TeamInvite } from "@/lib/team"

export function InviteMember({ onInvited, rejection }: {
  onInvited: (invitation: TeamInvite) => void
  rejection: (response: Response, fallback: string) => Promise<string>
}) {
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState("sellador")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<{ url: string; email: string } | null>(null)
  const [copied, setCopied] = useState(false)

  function change(next: boolean) {
    setOpen(next)
    if (next) return
    setLink(null)
    setError(null)
    setCopied(false)
    setRole("sellador")
  }

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = String(new FormData(event.currentTarget).get("email") ?? "")
    setSending(true)
    setError(null)
    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role }),
      })
      if (!response.ok) return setError(await rejection(response, "No fue posible crear la invitación."))
      const { invitation, url } = await response.json()
      onInvited(invitation)
      setLink({ url, email: invitation.email })
    } catch {
      setError("Error de red. No se creó la invitación.")
    } finally {
      setSending(false)
    }
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(true)
    } catch {
      setError("No se pudo copiar. Selecciona el enlace y cópialo.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button className="min-h-11 gap-2"><UserPlus className="h-4 w-4" aria-hidden="true" />Invitar</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{link ? "Comparte el enlace" : "Invitar a tu equipo"}</DialogTitle>
          <DialogDescription>
            {link ? `Envíalo solo a ${link.email}. Vale 7 días, sirve una vez y no se vuelve a mostrar.`
              : "Crea un enlace para que la persona entre con su propia cuenta."}
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {link ? (
          <div className="flex gap-2">
            <Input readOnly value={link.url} aria-label="Enlace de invitación" className="h-11" onFocus={event => event.target.select()} />
            <Button className="min-h-11 gap-2" onClick={copy}>
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
        ) : (
          <form onSubmit={invite} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email">Correo electrónico</Label>
              <Input id="invite-email" name="email" type="email" required maxLength={254} placeholder="Escribe su correo" className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-role">Rol</Label>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger id="invite-role" className="h-11 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sellador">Sellador</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" className="min-h-11 w-full" disabled={sending}>
              {sending && <Loader2 className="animate-spin" aria-hidden="true" />} Crear enlace
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
