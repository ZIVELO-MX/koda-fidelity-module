"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RUTA_INVITACION } from "@/lib/alta-estados"
import { getBrowserSession } from "@/lib/browser-session"
import { clearCode, readCode, takeCode } from "@/lib/codigo-del-enlace"

const NEXT = encodeURIComponent(RUTA_INVITACION)

type Step = "loading" | "no-code" | "signed-out" | "confirm" | "offline"

const TEXT = {
  "no-code": { title: "Abre el enlace de la invitación", detail: "Pide al negocio que te comparta el enlace para unirte a su equipo." },
  "signed-out": { title: "Únete al equipo", detail: "Entra o crea una cuenta con el correo que invitaron." },
  confirm: { title: "Únete al equipo", detail: "" },
  offline: { title: "Sin conexión", detail: "Revisa tu conexión e inténtalo de nuevo." },
}

export function AcceptInvitation() {
  const router = useRouter()
  const [step, setStep] = useState<Step>("loading")
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let active = true
    const init = async () => {
      if (!takeCode(RUTA_INVITACION)) return setStep("no-code")
      const session = await getBrowserSession()
      if (!active) return
      setEmail(session?.user.email ?? "")
      setStep(session?.user.email ? "confirm" : "signed-out")
    }
    init().catch(() => { if (active) setStep("offline") })
    return () => { active = false }
  }, [])

  async function accept() {
    setSending(true)
    setError(null)
    try {
      const response = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: readCode(RUTA_INVITACION) }),
      })
      if (response.ok) {
        clearCode(RUTA_INVITACION)
        router.push("/dashboard")
        return
      }
      if (response.status === 401) setStep("signed-out")
      else {
        const body = await response.json().catch(() => null)
        setError(response.status < 500 && body?.error ? body.error : "No pudimos sumarte al equipo. Inténtalo de nuevo.")
      }
    } catch {
      setError("Sin conexión. Inténtalo de nuevo.")
    }
    setSending(false)
  }

  if (step === "loading") return <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Cargando" />

  return (
    <div className="w-full max-w-sm space-y-4 text-center">
      <h1 className="text-2xl font-bold text-foreground">{TEXT[step].title}</h1>
      <p className="text-muted-foreground break-words">{step === "confirm" ? `Entrarás al panel del negocio con la cuenta ${email}.` : TEXT[step].detail}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {step === "signed-out" && (
        <div className="flex flex-col gap-2">
          <Button asChild className="min-h-11"><Link href={`/login?next=${NEXT}`}>Iniciar sesión</Link></Button>
          <Button asChild variant="outline" className="min-h-11"><Link href={`/signup?accountType=TEAM&next=${NEXT}`}>Crear cuenta</Link></Button>
        </div>
      )}
      {step === "confirm" && (
        <Button className="min-h-11 w-full" onClick={accept} disabled={sending}>
          {sending && <Loader2 className="animate-spin" aria-hidden="true" />} Unirme al equipo
        </Button>
      )}
      {step === "no-code" && <Button asChild variant="outline" className="min-h-11"><Link href="/">Ir al inicio</Link></Button>}
      {step === "offline" && <Button className="min-h-11" onClick={() => window.location.reload()}>Reintentar</Button>}
    </div>
  )
}
