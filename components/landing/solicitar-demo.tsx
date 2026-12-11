"use client"

import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import Link from "next/link"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { DEMO_RECIPIENT, esContactoDemo, GIROS, PLANES, SUCURSALES } from "@/lib/demo-request-contract"
import { isAmplifyDeployment } from "@/lib/config"
import { toast } from "sonner"

/**
 * Solicitud de demo, según el diseño aprobado.
 *
 * Los ids y el orden de los seis campos son los del prototipo
 * (`lp-form-nombre`, `-negocio`, `-giro`, `-sucursales`, `-contacto`, `-plan`).
 * Cambiarlos rompe analítica y autocompletado, así que se conservan tal cual.
 *
 * Etiqueta visible encima de cada campo: el placeholder desaparece al escribir
 * y no puede hacer de etiqueta. La validación corre al salir del campo, y al
 * enviar con errores el foco salta al primero que falta.
 *
 */
type Campo = "nombre" | "negocio" | "giro" | "sucursales" | "contacto" | "plan"

const ORDEN: Campo[] = ["nombre", "negocio", "giro", "sucursales", "contacto"]

export function validarSolicitud(valores: Record<Campo, string>): Partial<Record<Campo, string>> {
  const errores: Partial<Record<Campo, string>> = {}
  if (valores.nombre.trim().length < 2) errores.nombre = "Ingresa tu nombre"
  if (!valores.negocio.trim()) errores.negocio = "Ingresa el nombre de tu negocio"
  if (!valores.giro) errores.giro = "Selecciona un giro"
  if (!valores.sucursales) errores.sucursales = "Selecciona una opción"

  const contacto = valores.contacto.trim()
  if (!contacto) errores.contacto = "Ingresa tu correo o WhatsApp"
  else if (!esContactoDemo(contacto)) errores.contacto = "Ingresa un correo o teléfono válido"

  return errores
}

const CLASE_CAMPO =
  "min-h-11 w-full rounded-xl border bg-white px-3.5 text-[#17130f] outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

export function SolicitarDemo() {
  const [valores, setValores] = useState<Record<Campo, string>>({
    nombre: "", negocio: "", giro: "", sucursales: "", contacto: "", plan: "",
  })
  const [tocados, setTocados] = useState<Partial<Record<Campo, boolean>>>({})
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)
  const intento = useRef<{ datos: string; folio: string } | null>(null)
  const formulario = useRef<HTMLFormElement>(null)

  const errores = validarSolicitud(valores)
  const errorDe = (campo: Campo) => (tocados[campo] ? errores[campo] : undefined)

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (enviando) return
    if (Object.keys(errores).length > 0) {
      setTocados({ nombre: true, negocio: true, giro: true, sucursales: true, contacto: true })
      const primero = ORDEN.find((campo) => errores[campo])
      if (primero) formulario.current?.querySelector<HTMLElement>(`#lp-form-${primero}`)?.focus()
      return
    }
    if (isAmplifyDeployment) {
      toast.info("Funcionalidad no disponible en Amplify")
      return
    }
    const datos = JSON.stringify(valores)
    if (intento.current?.datos !== datos) {
      intento.current = { datos, folio: crypto.randomUUID() }
    }
    const { folio } = intento.current

    setErrorEnvio(null)
    setEnviando(true)
    try {
      const respuesta = await fetch("/api/demo-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": folio },
        body: datos,
      })
      if (respuesta.ok) {
        setEnviado(true)
        return
      }
      const body = await respuesta.json()
      if (respuesta.status === 429) {
        setErrorEnvio("Espera unos minutos antes de volver a enviar la solicitud.")
      } else if (body.code !== "KF-SYS-001" && typeof body.error === "string") {
        setErrorEnvio(body.retryable === false ? `${body.error} Folio ${folio}.` : body.error)
      } else {
        setErrorEnvio("No pudimos enviar la solicitud. Intenta de nuevo.")
      }
    } catch {
      setErrorEnvio("No pudimos enviar la solicitud. Intenta de nuevo.")
    } finally {
      setEnviando(false)
    }
  }

  if (enviado) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center sm:p-11">
        <h3 className="text-2xl font-bold text-[#17130f]">
          Listo, {valores.nombre.trim().split(" ")[0] || "ya casi"}
        </h3>
        <p className="mx-auto mt-3 max-w-xs text-[#736a5d] leading-relaxed">
          Recibimos tu solicitud de demo. Te contactaremos en {valores.contacto}.
        </p>
        <Button
          variant="outline"
          className="mt-6 min-h-11"
          onClick={() => {
            intento.current = null
            setEnviado(false)
            setValores({ nombre: "", negocio: "", giro: "", sucursales: "", contacto: "", plan: valores.plan })
            setTocados({})
          }}
        >
          Enviar otra solicitud
        </Button>
      </div>
    )
  }

  return (
    <form ref={formulario} onSubmit={enviar} noValidate className="rounded-2xl bg-white p-6 shadow-[0_30px_60px_-24px_rgba(0,0,0,.55)] sm:p-8">
      <div className="grid gap-4 sm:grid-cols-2">
        <Texto id="nombre" etiqueta="Nombre completo" placeholder="Escribe tu nombre" autoComplete="name"
          valores={valores} setValores={setValores} setTocados={setTocados} error={errorDe("nombre")} />
        <Texto id="negocio" etiqueta="Negocio" placeholder="Escribe el nombre del negocio" autoComplete="organization"
          valores={valores} setValores={setValores} setTocados={setTocados} error={errorDe("negocio")} />
        <Lista id="giro" etiqueta="Giro de negocio" opciones={GIROS}
          valores={valores} setValores={setValores} setTocados={setTocados} error={errorDe("giro")} />
        <Lista id="sucursales" etiqueta="Sucursales" opciones={SUCURSALES}
          valores={valores} setValores={setValores} setTocados={setTocados} error={errorDe("sucursales")} />
        <div className="sm:col-span-2">
          <Texto id="contacto" etiqueta="Correo o WhatsApp" placeholder="Escribe tu correo o número"
            autoComplete="email" valores={valores} setValores={setValores} setTocados={setTocados}
            error={errorDe("contacto")} />
        </div>
        <div className="sm:col-span-2">
          <Lista id="plan" etiqueta="Plan de interés" opcional
            opciones={PLANES.map((p) => ({ valor: p, etiqueta: p }))}
            vacio="Aún no lo sé"
            valores={valores} setValores={setValores} setTocados={setTocados} />
        </div>
      </div>

      <Button type="submit" size="lg" disabled={enviando} className="mt-6 min-h-11 w-full">
        {enviando ? "Enviando…" : "Solicitar demo"}
      </Button>
      {errorEnvio && (
        <p role="alert" className="mt-3 text-sm text-[#c0392b]">
          {errorEnvio} También puedes escribir a <a href={`mailto:${DEMO_RECIPIENT}`} className="underline">{DEMO_RECIPIENT}</a>.
        </p>
      )}
      <p className="mt-3 text-center text-xs text-[#736a5d]">
        No compartimos tus datos. Al enviar aceptas nuestro aviso de privacidad.
      </p>
      <div className="text-center">
        <Link
          href="/privacidad"
          className="inline-flex min-h-11 items-center text-xs text-[#736a5d] underline underline-offset-2 hover:text-[#17130f]"
        >
          Leer el aviso de privacidad
        </Link>
      </div>
    </form>
  )
}

type ComunProps = {
  id: Campo
  etiqueta: string
  error?: string
  valores: Record<Campo, string>
  setValores: React.Dispatch<React.SetStateAction<Record<Campo, string>>>
  setTocados: React.Dispatch<React.SetStateAction<Partial<Record<Campo, boolean>>>>
}

function Etiqueta({ id, children, opcional }: { id: Campo; children: React.ReactNode; opcional?: boolean }) {
  return (
    <FieldLabel htmlFor={`lp-form-${id}`} className="mb-1.5 block text-sm font-semibold text-[#17130f]">
      {children}
      {opcional && <span className="ml-1 font-normal text-[#6b6558]">(opcional)</span>}
    </FieldLabel>
  )
}

function Error({ id, mensaje }: { id: Campo; mensaje?: string }) {
  if (!mensaje) return null
  return (
    <FieldError id={`lp-form-${id}-error`} className="mt-1.5 text-xs text-[#c0392b]">
      {mensaje}
    </FieldError>
  )
}

function Texto({ id, etiqueta, placeholder, autoComplete, error, valores, setValores, setTocados }: ComunProps & {
  placeholder: string
  autoComplete: string
}) {
  return (
    <Field data-invalid={Boolean(error)} className="gap-1.5">
      <Etiqueta id={id}>{etiqueta}</Etiqueta>
      <Input
        id={`lp-form-${id}`}
        name={id}
        type="text"
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={valores[id]}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `lp-form-${id}-error` : undefined}
        onChange={(e) => setValores((previos) => ({ ...previos, [id]: e.target.value }))}
        onBlur={() => setTocados((previos) => ({ ...previos, [id]: true }))}
        className={`${CLASE_CAMPO} ${error ? "border-[#c0392b]" : "border-[#e5e0d8]"}`}
      />
      <Error id={id} mensaje={error} />
    </Field>
  )
}

function Lista({ id, etiqueta, opciones, vacio = "Selecciona", opcional, error, valores, setValores, setTocados }: ComunProps & {
  opciones: readonly { valor: string; etiqueta: string }[]
  vacio?: string
  opcional?: boolean
}) {
  return (
    <Field data-invalid={Boolean(error)} className="gap-1.5">
      <Etiqueta id={id} opcional={opcional}>{etiqueta}</Etiqueta>
      <Select name={id} value={valores[id]} onValueChange={(value) => {
        setValores((previos) => ({ ...previos, [id]: value === "sin-preferencia" ? "" : value }))
        setTocados((previos) => ({ ...previos, [id]: true }))
      }}>
        <SelectTrigger
          id={`lp-form-${id}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `lp-form-${id}-error` : undefined}
          className={`min-h-11 w-full rounded-xl bg-white text-[#17130f] ${error ? "border-destructive" : "border-input"}`}
        >
          <SelectValue placeholder={vacio} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {opcional && <SelectItem value="sin-preferencia">{vacio}</SelectItem>}
            {opciones.map((opcion) => (
              <SelectItem key={opcion.valor} value={opcion.valor}>{opcion.etiqueta}</SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Error id={id} mensaje={error} />
    </Field>
  )
}
