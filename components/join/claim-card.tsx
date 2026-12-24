"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RUTA_RECUPERAR_TARJETA } from "@/lib/alta-estados"
import { getBrowserSession } from "@/lib/browser-session"
import { clearCode, readCode, takeCode } from "@/lib/codigo-del-enlace"

const NEXT = encodeURIComponent(RUTA_RECUPERAR_TARJETA)

type Step = "loading" | "no-code" | "signed-out" | "confirm" | "done" | "offline"

export function ClaimCard() {
  const [step, setStep] = useState<Step>("loading")
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let active = true
    const init = async () => {
      if (!takeCode(RUTA_RECUPERAR_TARJETA)) return setStep("no-code")
      const session = await getBrowserSession()
      if (!active) return
      setEmail(session?.user.email ?? "")
      setStep(session?.user.email ? "confirm" : "signed-out")
    }
    init().catch(() => { if (active) setStep("offline") })
    return () => { active = false }
  }, [])

  async function claim() {
    setSending(true)
    setError(null)
    try {
      const response = await fetch("/api/my-cards/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: readCode(RUTA_RECUPERAR_TARJETA) }),
      })
      if (response.ok) {
        clearCode(RUTA_RECUPERAR_TARJETA)
        setStep("done")
        return
      }
      if (response.status === 401) return setStep("signed-out")
      const body = await response.json().catch(() => null)
      setError(response.status < 500 && body?.error ? body.error : "No pudimos recuperar la tarjeta. Inténtalo de nuevo.")
    } catch {
      setError("Sin conexión. Inténtalo de nuevo.")
    } finally {
      setSending(false)
    }
  }

  if (step === "loading") return <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Cargando" />

  const text = {
    "no-code": { title: "Escanea el código del negocio", detail: "Pide al negocio que cree un código para recuperar tu tarjeta." },
    "signed-out": { title: "Recupera tu tarjeta", detail: "Entra o crea una cuenta con el correo que usarás desde ahora. El código vale 15 minutos." },
    confirm: { title: "Recupera tu tarjeta", detail: `La tarjeta y sus sellos quedarán en la cuenta ${email}.` },
    done: { title: "Tu tarjeta está lista", detail: "Tus sellos se conservaron." },
    offline: { title: "Sin conexión", detail: "Revisa tu conexión e inténtalo de nuevo." },
  }[step]

  return (
    <div className="w-full max-w-sm space-y-4 text-center">
      <h1 className="text-2xl font-bold text-foreground">{text.title}</h1>
      <p className="text-muted-foreground break-words">{text.detail}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {step === "signed-out" && (
        <div className="flex flex-col gap-2">
          <Button asChild className="min-h-11"><Link href={`/login?next=${NEXT}`}>Iniciar sesión</Link></Button>
          <Button asChild variant="outline" className="min-h-11"><Link href={`/signup?accountType=CUSTOMER&next=${NEXT}`}>Crear cuenta</Link></Button>
        </div>
      )}
      {step === "confirm" && (
        <Button className="min-h-11 w-full" onClick={claim} disabled={sending}>
          {sending && <Loader2 className="animate-spin" aria-hidden="true" />} Recuperar tarjeta
        </Button>
      )}
      {(step === "done" || step === "no-code") && (
        <Button asChild variant={step === "done" ? "default" : "outline"} className="min-h-11"><Link href="/dashboard/my-cards">Ver mis tarjetas</Link></Button>
      )}
      {step === "offline" && <Button className="min-h-11" onClick={() => window.location.reload()}>Reintentar</Button>}
    </div>
  )
}
