import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

const params = vi.hoisted(() => ({ current: new URLSearchParams() }))

vi.mock("next/navigation", () => ({ useSearchParams: () => params.current }))
vi.mock("@/lib/actions/auth", () => ({ signup: vi.fn() }))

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
