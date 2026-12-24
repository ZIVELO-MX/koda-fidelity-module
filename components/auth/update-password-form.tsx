"use client"

import Link from "next/link"
import { useActionState, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { updatePassword, type AuthResult } from "@/lib/actions/auth"
import { PasswordRequirements } from "@/components/auth/password-requirements"
import { cumpleLasReglas, type ReglaDeContrasena } from "@/lib/reglas-de-contrasena"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

const initialState: AuthResult = {}

/** Se llega solo desde el enlace de recuperación, que trae el token de Amplify Auth. */
export function UpdatePasswordForm({ passwordRules }: { passwordRules: ReglaDeContrasena[] }) {
  const searchParams = useSearchParams()
  // El token se queda solo en memoria: al abrir la pantalla sale de la dirección,
  // del historial y de lo que la persona pueda copiar o compartir.
  const [recoveryToken] = useState(() => searchParams.get("token"))
  useEffect(() => {
    if (searchParams.has("token")) window.history.replaceState(null, "", "/dashboard/update-password?reason=recovery")
  }, [searchParams])
  const [state, action, pending] = useActionState(updatePassword, initialState)
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")

  const reglasOk = password.length > 0 && cumpleLasReglas(passwordRules, password)
  const coinciden = confirm.length > 0 && password === confirm
  const noCoinciden = confirm.length > 0 && password !== confirm

  if (!recoveryToken) {
    return (
      <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
        <CardHeader className="text-center">
          <CardTitle asChild><h1 className="text-2xl">Abre otra vez el enlace</h1></CardTitle>
          <CardDescription>Vuelve al correo que te enviamos y abre el enlace. Vale 15 minutos y sirve una sola vez.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="min-h-11 w-full"><Link href="/login?recover=true">Pedir otro enlace</Link></Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-md auth-card-enter rounded-[14px] border-border/60 shadow-[0_12px_32px_rgba(28,27,23,0.12),0_2px_4px_rgba(28,27,23,0.04)]">
      <CardHeader className="text-center">
        <CardTitle asChild>
          <h1 className="text-2xl">
            Crea una contraseña nueva
          </h1>
        </CardTitle>
        <CardDescription>
          Al guardarla, se cierran tus sesiones abiertas.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {state?.error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            {state.error}
          </div>
        )}

        <form action={action} className="space-y-4">
          <input type="hidden" name="recoveryToken" value={recoveryToken} />
          <div className="space-y-2">
            <Label htmlFor="password">Contraseña nueva</Label>
            <Input
              id="password"
              placeholder="Crea una contraseña"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
              autoFocus
              className={cn(
                "transition-colors",
                password.length > 0 && reglasOk && "border-primary",
                password.length > 0 && !reglasOk && "border-destructive/50",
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
              placeholder="Confirma tu contraseña"
              name="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              autoComplete="new-password"
              aria-invalid={noCoinciden || undefined}
              className={cn(noCoinciden && "border-destructive", coinciden && "border-primary")}
            />
            {noCoinciden && (
              <p className="text-xs text-destructive">Las dos contraseñas no son iguales.</p>
            )}
          </div>

          <Button
            type="submit"
            className="min-h-11 w-full active:scale-[0.97] transition-transform"
            disabled={pending || !reglasOk || !coinciden}
          >
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : "Guardar contraseña"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="flex-col gap-2 text-sm text-muted-foreground">
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">
          Volver a iniciar sesión
        </Link>
      </CardFooter>
    </Card>
  )
}
