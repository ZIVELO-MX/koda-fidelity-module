"use client"

import { useState, useActionState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { login, sendPasswordReset, type AuthResult } from "@/lib/actions/auth"
import { GoogleButton } from "@/components/auth/google-button"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Mail, Loader2, ArrowLeft, Eye, EyeOff } from "lucide-react"

type LoginStep = "email" | "password" | "recover"

const initialState: AuthResult = {}

export function LoginForm() {
  const searchParams = useSearchParams()
  const emailParam = searchParams.get("email") ?? ""
  const [step, setStep] = useState<LoginStep>(
    searchParams.get("recover") === "true" ? "recover" : "email"
  )
  const [email, setEmail] = useState(emailParam)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [loginRequested, setLoginRequested] = useState(false)
  const [resetRequested, setResetRequested] = useState(false)
  const [loginState, loginAction, loginPending] = useActionState(login, initialState)
  const [resetState, resetAction, resetPending] = useActionState(sendPasswordReset, initialState)

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !email.includes("@")) {
      setError("Ingresa un correo electrónico válido")
      return
    }
    setLoginRequested(false)
    setStep("password")
  }

  const recoverySent = resetRequested && !resetPending && resetState?.success

  if (step === "recover" && !recoverySent) {
    return (
      <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
        <CardHeader className="text-center">
          <CardTitle asChild>
            <h1 className="text-2xl">Recuperar contraseña</h1>
          </CardTitle>
          <CardDescription>
            Escribe tu correo y te mandamos un enlace para crear una nueva.
          </CardDescription>
        </CardHeader>
        {/* Antes esta pantalla abría WhatsApp con un número escrito a mano en el
            código y pedía que alguien restableciera la contraseña a mano. El
            enlace de recuperación lo manda Supabase, sirve una sola vez y
            termina en /dashboard/update-password. */}
        <form action={resetAction} onSubmit={() => setResetRequested(true)}>
          <CardContent className="space-y-4">
            {resetRequested && !resetPending && resetState?.error && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {resetState.error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="recover-email">Correo electrónico</Label>
              <Input
                id="recover-email"
                name="email"
                type="email"
                placeholder="Escribe tu correo"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                autoFocus
                className="[&:user-invalid]:border-destructive [&:user-valid]:border-primary transition-colors"
              />
            </div>
            <Button
              type="submit"
              className="min-h-11 w-full active:scale-[0.97] transition-transform"
              disabled={resetPending}
            >
              {resetPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enviarme el enlace"}
            </Button>
          </CardContent>
        </form>
        <CardFooter className="flex-col gap-2 text-sm text-muted-foreground">
          <button
            onClick={() => { setStep("email"); setResetRequested(false); setLoginRequested(false); setError(null) }}
            className="inline-flex min-h-11 items-center gap-1 text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio de sesión
          </button>
        </CardFooter>
      </Card>
    )
  }

  if (step === "recover" && recoverySent) {
    return (
      <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
        <CardHeader className="text-center">
          <CardTitle asChild>
            <h1 className="text-2xl">Revisa tu correo</h1>
          </CardTitle>
          <CardDescription>
            Si <strong>{email}</strong> tiene una cuenta, le llegó un enlace para crear una
            contraseña nueva.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <div className="mail-bounce mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
            <Mail className="h-10 w-10 text-primary" />
          </div>
          <p className="text-sm text-muted-foreground">
            El enlace sirve una sola vez. Si no llega en unos minutos, revisa el correo no deseado.
          </p>
        </CardContent>
        <CardFooter className="flex-col gap-2 text-sm text-muted-foreground">
          <button
            onClick={() => { setStep("email"); setResetRequested(false); setLoginRequested(false); setError(null) }}
            className="inline-flex min-h-11 items-center gap-1 text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio de sesión
          </button>
        </CardFooter>
      </Card>
    )
  }

  const loginError = step === "password" && loginRequested && !loginPending ? loginState.error : null

  return (
    <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
      <div key={step} className="flex flex-col gap-6 auth-step-enter">
        <CardHeader className="text-center">
          <CardTitle asChild>
            <h1 className="text-2xl">
            {step === "password" ? "Ingresa tu contraseña" : "Iniciar sesión"}
          </h1>
          </CardTitle>
          <CardDescription className={step === "password" ? "mt-3" : undefined}>
            {step === "password"
              ? `Accede con ${email}`
              : "Accede a tu panel o a tus tarjetas de lealtad"}
          </CardDescription>
        </CardHeader>

        <CardContent className={step === "password" ? "pt-4" : undefined}>
          {(error || loginError) && (
            <div
              role="alert"
              className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive mb-4"
            >
              {error || loginError}
            </div>
          )}

          {step === "email" ? (
            <div className="space-y-4">
              <GoogleButton redirectTo={searchParams.get("next") ?? "/dashboard/my-cards"} />
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-card px-2 text-muted-foreground">o con tu correo</span>
                </div>
              </div>
              <form onSubmit={handleEmailSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Correo electrónico</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="Escribe tu correo"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null) }}
                    required
                    autoComplete="username"
                    autoFocus
                    className="[&:user-invalid]:border-destructive [&:user-valid]:border-primary transition-colors"
                  />
                </div>
                <Button
                  type="submit"
                  className="min-h-11 w-full bg-primary text-white transition-transform hover:bg-primary/90 active:scale-[0.97]"
                  disabled={pending}
                >
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Continuar"}
                </Button>
              </form>
            </div>
          ) : (
            <form action={loginAction} onSubmit={() => setLoginRequested(true)} className="space-y-4">
              <input className="sr-only" type="email" name="email" value={email} autoComplete="username" tabIndex={-1} aria-hidden="true" readOnly />
              <input type="hidden" name="next" value={searchParams.get("next") ?? ""} />
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Contraseña</Label>
                  <button
                    type="button"
                    onClick={() => { setStep("recover"); setError(null) }}
                    className="inline-flex min-h-10 items-center text-xs text-primary hover:underline"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Escribe tu contraseña"
                    required
                    autoComplete="current-password"
                    autoFocus
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button
                type="submit"
                className="min-h-11 w-full active:scale-[0.97] transition-transform"
                disabled={loginPending}
              >
                {loginPending ? "Iniciando sesión..." : "Iniciar sesión"}
              </Button>
              <button
                type="button"
                onClick={() => { setStep("email"); setResetRequested(false); setLoginRequested(false); setError(null) }}
                className="min-h-10 w-full text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Usar otro correo
              </button>
            </form>
          )}
        </CardContent>

        <CardFooter className="flex-col gap-2 text-sm text-muted-foreground">
          {step !== "password" && (
            <span>
              ¿Tu negocio todavía no tiene cuenta?{" "}
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
              >
                Cómo conseguir una
              </Link>
            </span>
          )}
        </CardFooter>
      </div>
    </Card>
  )
}
