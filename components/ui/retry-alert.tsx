"use client"

import { AlertCircle } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

export function RetryAlert({ title, detail, action, reference, onRetry }: {
  title: string
  detail?: string
  action?: string
  reference?: string
  onRetry?: () => void
}) {
  return (
    <Alert variant="destructive">
      <AlertCircle aria-hidden="true" />
      <AlertTitle className="line-clamp-none">{title}</AlertTitle>
      {(detail || action || reference || onRetry) && (
        <AlertDescription>
          {detail && <p>{detail}</p>}
          {action && <p>{action}</p>}
          {reference && <p className="text-xs">Referencia para soporte: <code>{reference}</code></p>}
          {onRetry && <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11" onClick={onRetry}>Reintentar</Button>}
        </AlertDescription>
      )}
    </Alert>
  )
}
