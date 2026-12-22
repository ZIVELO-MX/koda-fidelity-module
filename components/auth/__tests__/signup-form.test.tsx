import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

const params = vi.hoisted(() => ({ current: new URLSearchParams() }))

vi.mock("next/navigation", () => ({ useSearchParams: () => params.current }))
vi.mock("@/lib/actions/auth", () => ({ signup: vi.fn() }))

import { signup } from "@/lib/actions/auth"
import { SignupForm } from "../signup-form"

/** Llena el primer paso y pasa al de «¿Cómo usarás Koda Fidelity?». */
function irAlPasoDos(query: string) {
  params.current = new URLSearchParams(query)
  render(<SignupForm isInviteOnly={false} />)
  fireEvent.change(screen.getByLabelText("Correo electrónico"), { target: { value: "ana@test.invalid" } })
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "Clave-Segura1" } })
  fireEvent.change(screen.getByLabelText("Confirmar contraseña"), { target: { value: "Clave-Segura1" } })
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }))
}

describe("Tipo de cuenta en el registro", () => {
  afterEach(cleanup)

  it("el alta que viene del QR de una tarjeta solo ofrece la cuenta de cliente", () => {
    irAlPasoDos("accountType=CUSTOMER&next=/join/card-1")

    expect(screen.getByRole("radio", { name: /soy un cliente/i })).toBeChecked()
    expect(screen.queryByRole("radio", { name: /soy un negocio/i })).not.toBeInTheDocument()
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
