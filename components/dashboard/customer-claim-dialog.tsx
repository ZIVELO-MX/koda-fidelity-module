"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { RUTA_RECUPERAR_TARJETA } from "@/lib/alta-estados"

/** Muestra el QR de un solo uso con el que un cliente recupera su tarjeta en otra cuenta. */
export function CustomerClaimDialog({ customerId, customerName, open, onOpenChange }: {
  customerId: string
  customerName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  async function createCode() {
    setCreating(true)
    setError(null)
    try {
      const response = await fetch(`/api/customers/${customerId}/claim`, { method: "POST" })
      const body = await response.json().catch(() => null)
      if (!response.ok || !body?.token) {
        setError(body?.error ?? "No fue posible crear el código")
        return
      }
      // El token va después de «#»: el navegador no lo envía al servidor.
      setUrl(`${window.location.origin}${RUTA_RECUPERAR_TARJETA}#${body.token}`)
    } catch {
      setError("Error de red. El código no se creó.")
    } finally {
      setCreating(false)
    }
  }

  function changeOpen(next: boolean) {
    if (creating) return
    if (!next) {
      if (url) router.refresh()
      setUrl(null)
      setError(null)
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recuperar tarjeta</DialogTitle>
          <DialogDescription>
            {url
              ? `Pide a ${customerName} que escanee este código con su celular. Vale 15 minutos y sirve una sola vez.`
              : `${customerName} podrá usar esta tarjeta desde otra cuenta. Conservará sus sellos y la cuenta anterior dejará de verla. Confirma antes que es la persona correcta.`}
          </DialogDescription>
        </DialogHeader>
        {url && (
          <div className="mx-auto rounded-xl bg-white p-4">
            <QRCodeSVG value={url} size={220} title="Código para recuperar la tarjeta" />
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          {url
            ? <Button type="button" className="min-h-11" onClick={() => changeOpen(false)}>Listo</Button>
            : <Button type="button" className="min-h-11" onClick={createCode} disabled={creating}>
                {creating && <Loader2 className="animate-spin" aria-hidden="true" />} Crear código
              </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
