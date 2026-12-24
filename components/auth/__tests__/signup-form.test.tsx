import { afterEach, describe, expect, it, vi } from "vitest"
import { authPolicy } from "@/local/koda-core-mock/team.mjs"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

const params = vi.hoisted(() => ({ current: new URLSearchParams() }))

vi.mock("next/navigation", () => ({ useSearchParams: () => params.current }))
vi.mock("@/lib/actions/auth", () => ({ signup: vi.fn() }))

import { signup } from "@/lib/actions/auth"
import { SignupForm } from "../signup-form"

const { passwordRules } = authPolicy

/** Llena el primer paso y pasa al de «¿Cómo usarás Koda Fidelity?». */
function irAlPasoDos(query: string) {
  params.current = new URLSearchParams(query)
  render(<SignupForm isInviteOnly={false} passwordRules={passwordRules} />)
  fireEvent.change(screen.getByLabelText("Correo electrónico"), { target: { value: "ana@test.invalid" } })
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "Clave-Segura1" } })
  fireEvent.change(screen.getByLabelText("Confirmar contraseña"), { target: { value: "Clave-Segura1" } })
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }))
}

describe("Tipo de cuenta en el registro", () => {
  afterEach(cleanup)

  it("el alta que viene del QR pide solo la contraseña, una vez y sin elegir tipo de cuenta", async () => {
    vi.mocked(signup).mockResolvedValue({ success: true, confirmEmail: false })
    params.current = new URLSearchParams("accountType=CUSTOMER&next=/join/card-1&name=Ana&email=ana@test.invalid")
    render(<SignupForm isInviteOnly={false} passwordRules={passwordRules} />)

    expect(screen.getByText("ana@test.invalid")).toBeInTheDocument()
    expect(screen.queryByLabelText("Confirmar contraseña")).not.toBeInTheDocument()
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
    const enviar = screen.getByRole("button", { name: "Obtener mi tarjeta" })
    expect(enviar).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "Clave-Segura1" } })
    fireEvent.click(enviar)

    await screen.findByRole("heading", { name: "Registro recibido" })
    expect(Object.fromEntries(vi.mocked(signup).mock.lastCall![1])).toEqual({
      accountType: "CUSTOMER", next: "/join/card-1", name: "Ana", email: "ana@test.invalid", password: "Clave-Segura1", confirm: "Clave-Segura1",
    })
  })

  it.each(["&email=ana@test.invalid", "&name=Ana"])("pide los datos que falten en el enlace del QR (%s)", (datos) => {
    params.current = new URLSearchParams(`accountType=CUSTOMER&next=/join/card-1${datos}`)
    render(<SignupForm isInviteOnly={false} passwordRules={passwordRules} />)
    expect(screen.getByLabelText("Tu nombre")).toBeInTheDocument()
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument()
  })

  it("deja corregir el correo antes de crear la cuenta", () => {
    params.current = new URLSearchParams("accountType=CUSTOMER&next=/join/card-1&name=Ana&email=ana@test.invalid")
    render(<SignupForm isInviteOnly={false} passwordRules={passwordRules} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar" }))
    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("ana@test.invalid")
  })

  it("el registro normal sigue ofreciendo las dos opciones", () => {
    irAlPasoDos("")

    expect(screen.getByRole("radio", { name: /soy un negocio/i })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /soy un cliente/i })).toBeInTheDocument()
  })
})

describe("Pantalla después del registro", () => {
  afterEach(cleanup)

  // La pantalla sirve para un correo nuevo y para uno con cuenta: nunca afirma cuál fue.
  it.each([
    [true, "Revisa tu correo", "Si es nuevo, te enviamos un enlace para confirmar tu cuenta; si ya tenías una, te enviamos cómo entrar."],
    [false, "Registro recibido", "Si tu correo es nuevo, ya puedes iniciar sesión; si ya tenías una cuenta, te enviamos cómo entrar."],
  ])("con confirmación exigida = %s no afirma que la cuenta se creó", async (confirmEmail, titulo, texto) => {
    vi.mocked(signup).mockResolvedValue({ success: true, confirmEmail })
    irAlPasoDos("")
    fireEvent.click(screen.getByRole("radio", { name: /soy un negocio/i }))
    fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }))

    expect(await screen.findByRole("heading", { name: titulo })).toBeInTheDocument()
    expect(screen.getByText(texto)).toBeInTheDocument()
    expect(screen.queryByText(/cuenta creada/i)).not.toBeInTheDocument()
  })
})
