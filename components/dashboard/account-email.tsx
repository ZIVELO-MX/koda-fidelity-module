"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { BadgeCheck, Loader2, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { sendVerificationEmail, type VerifyEmailResult } from "@/lib/actions/verify-email"

const messages: Partial<Record<VerifyEmailResult, string>> = {
  sent: "Te enviamos un enlace. Ábrelo desde tu correo para terminar.",
  retry: "Espera unos minutos antes de pedir otro enlace.",
  error: "No pudimos enviar el enlace. Inténtalo de nuevo.",
}

export type AccountEmailData = {
  /** Ya viene recortado desde el servidor. */
  email: string
  /** undefined si Core todavía no informa el estado: no se muestra ni chip ni botón. */
  verified?: boolean
}

export function AccountEmail({ email, verified }: AccountEmailData) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<VerifyEmailResult>()

  const verify = () => startTransition(async () => {
    const next = await sendVerificationEmail().catch((): VerifyEmailResult => "error")
    setResult(next)
    // Ya lo había verificado en otra pestaña: se vuelve a leer el estado.
    if (next === "verified") router.refresh()
  })

  return (
    <section className="bg-card rounded-2xl p-6 border border-border">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <UserRound className="h-5 w-5 text-primary" aria-hidden="true" />
        </div>
        <h2 className="font-semibold text-foreground">Tus datos</h2>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Correo de la cuenta</p>
          <p className="truncate font-medium text-foreground">{email}</p>
        </div>
        {verified || result === "verified" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-700 dark:bg-green-950/30 dark:text-green-300">
            <BadgeCheck className="size-3.5" aria-hidden="true" />
            Verificado
          </span>
        ) : verified === false ? (
          <Button variant="outline" className="min-h-11" onClick={verify} disabled={pending || result === "sent"}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {result === "sent" ? "Enlace enviado" : "Verificar correo"}
          </Button>
        ) : null}
      </div>
      <p role="status" className="text-sm text-muted-foreground not-empty:mt-3">{result ? messages[result] : null}</p>
    </section>
  )
}
