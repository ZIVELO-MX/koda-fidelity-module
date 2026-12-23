"use client"

import { useCallback, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { ejecutarSellado } from "@/lib/sellado"
import { Button } from "@/components/ui/button"
import { Gift, Loader2, Stamp } from "lucide-react"

interface MilestoneClaim {
  id: string
  label: string
  iconName: string | null
}

interface CustomerRowActionProps {
  customerId: string
  currentStamps: number
  maxStamps: number
  renderControls?: (button: ReactNode) => ReactNode
}

/**
 * Sellar o canjear desde la propia fila. Antes vivía detrás del menú de tres
 * puntos, que escondía la acción que más se usa detrás de dos toques.
 */
export function CustomerRowAction({ customerId, currentStamps, maxStamps, renderControls }: CustomerRowActionProps) {
  const router = useRouter()
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bono, setBono] = useState<MilestoneClaim | null>(null)

  const completa = currentStamps >= maxStamps

  const ejecutar = useCallback(async () => {
    setEnviando(true)
    setError(null)
    setBono(null)
    try {
      const data = await ejecutarSellado(customerId, completa ? "redeem" : "stamp")
      if (data.milestoneClaim) setBono(data.milestoneClaim)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar. Intenta de nuevo.")
    } finally {
      setEnviando(false)
    }
  }, [customerId, completa, router])

  const label = completa ? "Canjear" : "Sellar"
  const button = (
    <Button
      type="button"
      onClick={ejecutar}
      disabled={enviando}
      size="sm"
      variant={completa ? "default" : "outline"}
      className={completa ? "min-h-10 bg-green-600 text-white hover:bg-green-700" : "min-h-10"}
    >
      {enviando ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : completa ? (
        <Gift className="h-4 w-4" />
      ) : (
        <Stamp className="h-4 w-4" />
      )}
      {label}
    </Button>
  )

  return (
    <div className="flex min-w-0 flex-col items-end gap-1">
      {renderControls ? renderControls(button) : button}

      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}

      {/* El bono se anuncia aquí mismo. Un diálogo obligaba a despacharlo antes
          de seguir atendiendo la fila. */}
      {bono && (
        <p role="status" className="anuncio-entra text-xs font-medium text-amber-700 dark:text-amber-400">
          Bono sorpresa: {bono.label}
        </p>
      )}
    </div>
  )
}
