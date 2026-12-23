import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

const send = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock("@/lib/actions/verify-email", () => ({ sendVerificationEmail: send }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

import { AccountEmail } from "../account-email"
import { maskedEmail } from "@/lib/masked-email"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("Correo de la cuenta en Configuración", () => {
  it("recorta el correo sin mostrar nunca la parte local completa", () => {
    expect(maskedEmail("benjamin@zivelo.dev")).toBe("be•••@zivelo.dev")
    expect(maskedEmail("ab@zivelo.dev")).toBe("a•••@zivelo.dev")
  })

  it("muestra el chip cuando está verificado y no ofrece el botón", () => {
    render(<AccountEmail email="be•••@zivelo.dev" verified />)
    expect(screen.getByText("Verificado")).toBeInTheDocument()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("no afirma nada si Core todavía no informa el estado", () => {
    render(<AccountEmail email="be•••@zivelo.dev" />)
    expect(screen.queryByText("Verificado")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("envía el enlace una vez y lo confirma", async () => {
    send.mockResolvedValue("sent")
    render(<AccountEmail email="be•••@zivelo.dev" verified={false} />)
    fireEvent.click(screen.getByRole("button", { name: "Verificar correo" }))
    expect(await screen.findByRole("button", { name: "Enlace enviado" })).toBeDisabled()
    expect(screen.getByRole("status")).toHaveTextContent("Te enviamos un enlace")
    expect(send).toHaveBeenCalledOnce()
  })

  it("permite reintentar si falla y muestra el chip si ya estaba verificado", async () => {
    send.mockResolvedValueOnce("error").mockResolvedValueOnce("verified")
    render(<AccountEmail email="be•••@zivelo.dev" verified={false} />)
    fireEvent.click(screen.getByRole("button", { name: "Verificar correo" }))
    expect(await screen.findByText(/No pudimos enviar/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Verificar correo" }))
    expect(await screen.findByText("Verificado")).toBeInTheDocument()
    expect(refresh).toHaveBeenCalledOnce()
  })
})
