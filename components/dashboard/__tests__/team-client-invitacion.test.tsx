import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react"
import { TeamClient } from "../../../app/dashboard/(main)/team/team-client"
import type { Role } from "@prisma/client"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock("@/lib/actions/auth", () => ({ logout: vi.fn() }))


const BASE_PROPS = {
  currentUserId: "admin-1",
  currentUserName: "Admin",
  businessName: "Mi Negocio",
  memberLimit: 3,
  initialInvitations: [],
  initialUsers: [
    { id: "admin-1", email: "admin@test.com", name: "Admin", role: "admin" as Role, hasLoggedIn: true },
  ],
}

function responder(cuerpo: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => cuerpo,
  }))
}

describe("TeamClient, invitar", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("crea un enlace, lo muestra una vez y deja la invitación en la lista", async () => {
    const url = "https://app.test/invitacion#codigo"
    responder({ invitation: { id: "i1", email: "luz@test.com", role: "sellador", expiresAt: "2027-01-05T18:00:00Z" }, url }, 201)
    render(<TeamClient {...BASE_PROPS} />)

    fireEvent.click(screen.getByRole("button", { name: "Invitar" }))
    fireEvent.change(await screen.findByLabelText("Correo electrónico"), { target: { value: "luz@test.com" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear enlace" }))

    expect(await screen.findByLabelText("Enlace de invitación")).toHaveValue(url)
    expect(fetch).toHaveBeenCalledWith("/api/invitations", expect.objectContaining({ body: JSON.stringify({ email: "luz@test.com", role: "sellador" }) }))
    expect(screen.getByText("luz@test.com")).toBeInTheDocument()
  })

  it("cancela una invitación pendiente", async () => {
    responder({ success: true })
    render(<TeamClient {...BASE_PROPS} initialInvitations={[{ id: "i1", email: "luz@test.com", role: "sellador", expiresAt: "2027-01-05T18:00:00Z" }]} />)
    fireEvent.click(screen.getByRole("button", { name: "Cancelar la invitación de luz@test.com" }))
    await waitFor(() => expect(screen.queryByText("luz@test.com")).toBeNull())
    expect(fetch).toHaveBeenCalledWith("/api/invitations/i1", { method: "DELETE" })
  })
})

describe("TeamClient, los rechazos se dicen", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const CON_DOS = {
    ...BASE_PROPS,
    initialUsers: [
      ...BASE_PROPS.initialUsers,
      { id: "u2", email: "maria@test.com", name: "María", role: "sellador" as Role, hasLoggedIn: true },
    ],
  }

  it("al eliminar, un rechazo del servidor se ve y no se finge que se eliminó", async () => {
    responder({ error: "No puedes quedarte sin administradores.", action: "Nombra a otro antes de eliminar a este." }, 409)
    render(<TeamClient {...CON_DOS} />)

    fireEvent.click(screen.getAllByRole("button", { name: "Eliminar a María" })[0])
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar" }))

    const aviso = await screen.findByRole("alert")
    expect(aviso).toHaveTextContent(/sin administradores/i)
    expect(aviso).toHaveTextContent(/nombra a otro/i)
    expect(screen.getByRole("alertdialog")).toBeVisible()
    expect(screen.getAllByText("María")).toHaveLength(2)
  })
})
