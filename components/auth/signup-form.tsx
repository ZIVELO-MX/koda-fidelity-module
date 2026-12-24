"use client"

import { useState, useActionState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { signup, type AuthResult } from "@/lib/actions/auth"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Check, Eye, EyeOff, Lock, Mail, Store, UserRound } from "lucide-react"
import { PasswordRequirements } from "@/components/auth/password-requirements"
import { esAltaDeEquipo, esAltaDesdeQr } from "@/lib/alta-estados"
import { cumpleLasReglas, type ReglaDeContrasena } from "@/lib/reglas-de-contrasena"
import { cn } from "@/lib/utils"

const initialState: AuthResult = {}

export function SignupForm({ isInviteOnly, passwordRules }: { isInviteOnly: boolean; passwordRules: ReglaDeContrasena[] }) {
  const [state, formAction, pending] = useActionState(signup, initialState)
  const searchParams = useSearchParams()
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [email, setEmail] = useState(searchParams.get("email") ?? "")
  const [step, setStep] = useState<1 | 2>(1)
  // El alta que viene del QR de una tarjeta es de cliente: ahí no se ofrece abrir un negocio.
  const soloCliente = searchParams.get("accountType") === "CUSTOMER"
  const [accountType, setAccountType] = useState<"BUSINESS" | "CUSTOMER" | null>(soloCliente ? "CUSTOMER" : null)

  const allRequirementsMet = password.length > 0 && cumpleLasReglas(passwordRules, password)
  const passwordsMatch = confirm.length > 0 && password === confirm
  const passwordsDoNotMatch = confirm.length > 0 && password !== confirm
  const loginParams = new URLSearchParams()
  const nextPath = searchParams.get("next")
  const loginEmail = searchParams.get("email")
  if (nextPath) loginParams.set("next", nextPath)
  if (loginEmail) loginParams.set("email", loginEmail)
  const loginQuery = loginParams.toString()
  const loginHref = loginQuery ? `/login?${loginQuery}` : "/login"

  // Quien escaneó el QR ya dio su nombre y correo: solo le falta la contraseña.
  const desdeQr = esAltaDesdeQr(searchParams.get("accountType"), nextPath)
  // Quien viene de una invitación tampoco elige: el negocio ya le dio su rol.
  const deEquipo = esAltaDeEquipo(searchParams.get("accountType"), nextPath)
  const [name, setName] = useState(searchParams.get("name") ?? "")
  const [editarDatos, setEditarDatos] = useState(!name.trim() || !email.includes("@"))
  const [showPassword, setShowPassword] = useState(false)

  if (isInviteOnly) {
    return (
      <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
        <CardHeader className="text-center">
          <CardTitle asChild>
            <h1 className="text-2xl">Beta Privado</h1>
          </CardTitle>
          <CardDescription>Koda Fidelity está en desarrollo</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl bg-muted p-6 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <Lock className="h-6 w-6 text-primary" />
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              El registro público no está disponible por ahora.
              <br />
              Koda Fidelity está en beta privado mientras terminamos el desarrollo.
            </p>
            <p className="text-xs text-muted-foreground">
              ¿Te interesa? Escríbenos para conseguir acceso anticipado.
            </p>
          </div>
          <Button asChild variant="outline" className="min-h-11 w-full active:scale-[0.97] transition-transform">
            <a href="mailto:contacto@zivelo.dev" className="flex items-center gap-2">
              <Mail className="h-4 w-4" />
              Solicitar acceso
            </a>
          </Button>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          ¿Ya tienes acceso?{" "}
          <Link href="/login" className="ml-1 inline-flex min-h-11 items-center font-medium text-primary hover:underline">
            Iniciar sesión
          </Link>
        </CardFooter>
      </Card>
    )
  }

  if (state.success) {
    return (
      <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
        <CardHeader className="text-center">
          <CardTitle asChild>
            <h1 className="text-2xl">{state.confirmEmail ? "Revisa tu correo" : "Registro recibido"}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <div className="mail-bounce w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            {state.confirmEmail ? <Mail className="h-10 w-10 text-primary" /> : <Check className="h-10 w-10 text-primary" />}
          </div>
          <p className="text-sm text-muted-foreground">
            {state.confirmEmail
              ? "Si es nuevo, te enviamos un enlace para confirmar tu cuenta; si ya tenías una, te enviamos cómo entrar."
              : "Si tu correo es nuevo, ya puedes iniciar sesión; si ya tenías una cuenta, te enviamos cómo entrar."}
          </p>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          <Link href={loginHref} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">
            Ir a iniciar sesión
          </Link>
        </CardFooter>
      </Card>
    )
  }

  if (desdeQr || deEquipo) {
    return (
      <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
        <CardHeader className="text-center">
          <CardTitle asChild>
            <h1 className="text-2xl">Crea tu contraseña</h1>
          </CardTitle>
          <CardDescription>{deEquipo ? "Usa el correo que invitó el negocio." : "Con ella guardas tu tarjeta y tus sellos."}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="space-y-4">
            {state.error && (
              <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {state.error}
              </div>
            )}
            <input type="hidden" name="accountType" value={deEquipo ? "TEAM" : "CUSTOMER"} />
            <input type="hidden" name="next" value={nextPath ?? ""} />
            <input type="hidden" name="confirm" value={password} />

            {editarDatos ? <>
              <div className="space-y-2">
                <Label htmlFor="name">Tu nombre</Label>
                <Input id="name" name="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Escribe tu nombre" autoComplete="name" required maxLength={120} className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Correo electrónico</Label>
                <Input id="email" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Escribe tu correo" autoComplete="username" required className="h-11" />
              </div>
            </> : (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Tu cuenta será</p>
                  <p className="break-all text-sm font-medium">{email}</p>
                </div>
                <button type="button" onClick={() => setEditarDatos(true)} className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary hover:underline">
                  Cambiar
                </button>
                <input type="hidden" name="name" value={name} />
                {/* Con el correo en el formulario, el celular guarda la contraseña con su cuenta. */}
                <input className="sr-only" type="email" name="email" value={email} autoComplete="username" tabIndex={-1} aria-hidden="true" readOnly />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Crea una contraseña"
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={cn("h-11 pr-12", allRequirementsMet && "border-primary")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <PasswordRequirements rules={passwordRules} password={password} />
            </div>

            <Button type="submit" className="min-h-11 w-full" disabled={pending || !allRequirementsMet}>
              {deEquipo ? (pending ? "Creando cuenta..." : "Crear cuenta") : pending ? "Preparando tu tarjeta..." : "Obtener mi tarjeta"}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          ¿Ya tienes cuenta?{" "}
          <Link href={loginHref} className="ml-1 inline-flex min-h-11 items-center font-medium text-primary hover:underline">
            Iniciar sesión
          </Link>
        </CardFooter>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
      <CardHeader className="text-center">
        <CardTitle asChild>
            <h1 className="text-2xl">Crear cuenta</h1>
          </CardTitle>
        <CardDescription>{step === 1 ? "Crea tu cuenta para empezar" : "¿Cómo usarás Koda Fidelity?"}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4" onSubmit={event => {
          if (step === 1) {
            event.preventDefault()
            if (allRequirementsMet && passwordsMatch) setStep(2)
          }
        }}>
          {state.error && (
            <div
              role="alert"
              className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive"
            >
              {state.error}
            </div>
          )}

          {step === 1 && <>
          <div className="space-y-2">
            <Label htmlFor="email">Correo electrónico</Label>
            <Input
              id="email"
              name="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              placeholder="Escribe tu correo"
              required
              autoComplete="email"
              className="[&:user-invalid]:border-destructive [&:user-valid]:border-primary transition-colors"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              name="password"
              type="password"
              placeholder="Crea una contraseña"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={cn(
                "transition-colors",
                password.length > 0 && allRequirementsMet && "border-primary",
                password.length > 0 && !allRequirementsMet && "border-destructive/50",
              )}
            />
            <div className={cn("pw-req-container", password.length > 0 && "is-open")}>
              <div className="pw-req-inner pt-1">
                <PasswordRequirements rules={passwordRules} password={password} />
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm">Confirmar contraseña</Label>
            <Input
              id="confirm"
              name="confirm"
              type="password"
              placeholder="Confirma tu contraseña"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={passwordsDoNotMatch || undefined}
              className={cn(passwordsDoNotMatch && "border-destructive", passwordsMatch && "border-primary")}
            />
            {passwordsDoNotMatch && (
              <p className="text-xs text-destructive">Las dos contraseñas no son iguales.</p>
            )}
          </div>
          <Button type="submit" className="min-h-11 w-full" disabled={!allRequirementsMet || !passwordsMatch}>
            Continuar
          </Button>
          </>}
          {step === 2 && <>
            <input type="hidden" name="email" value={email} />
            <input type="hidden" name="password" value={password} />
            <input type="hidden" name="confirm" value={confirm} />
            <input type="hidden" name="next" value={searchParams.get("next") ?? ""} />
            {accountType === "CUSTOMER" && <div className="space-y-2"><Label htmlFor="name">Tu nombre</Label><Input id="name" name="name" placeholder="Escribe tu nombre" autoComplete="name" defaultValue={searchParams.get("name") ?? ""} required maxLength={120} /></div>}
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">Elige una opción</legend>
              {[{type:"BUSINESS" as const,title:"Soy un negocio",description:"Crea una tarjeta de sellos para tus clientes."},{type:"CUSTOMER" as const,title:"Soy un cliente",description:"Guarda y consulta tus tarjetas de lealtad."}].filter((option) => !soloCliente || option.type === "CUSTOMER").map((option) => (
                <label key={option.type} className={cn("block w-full cursor-pointer rounded-xl border p-4 text-left transition-all focus-within:ring-2 focus-within:ring-ring hover:border-2 hover:border-primary", accountType === option.type ? "border-primary bg-primary/5" : "border-border")}>
                  <input type="radio" name="accountType" value={option.type} required checked={accountType === option.type} onChange={() => setAccountType(option.type)} className="sr-only" />
                  <span className="flex items-start gap-3">
                    {option.type === "BUSINESS" ? <Store aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" /> : <UserRound aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />}
                    <span><span className="block font-semibold">{option.title}</span><span className="mt-1 block text-sm text-muted-foreground">{option.description}</span></span>
                  </span>
                </label>
              ))}
            </fieldset>
            <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => setStep(1)}>Atrás</Button>
            <Button type="submit" className="min-h-11 w-full" disabled={pending || !accountType}>{pending ? "Creando cuenta..." : "Crear cuenta"}</Button>
          </>}
        </form>
      </CardContent>
      <CardFooter className="flex-col gap-2 text-sm text-muted-foreground">
        <span>
          ¿Ya tienes cuenta?{" "}
          <Link href={loginHref} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">
            Iniciar sesión
          </Link>
        </span>
      </CardFooter>
    </Card>
  )
}
