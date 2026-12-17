import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react"
import { TeamClient } from "../../../app/dashboard/(main)/team/team-client"
import type { Role } from "@prisma/client"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock("@/lib/actions/auth", () => ({ logout: vi.fn() }))
const { toastInfo } = vi.hoisted(() => ({ toastInfo: vi.fn() }))
vi.mock("sonner", () => ({ toast: { info: toastInfo, success: vi.fn(), error: vi.fn() } }))


const BASE_PROPS = {
  currentUserId: "admin-1",
  currentUserName: "Admin",
  businessName: "Mi Negocio",
  memberLimit: 3,
  initialUsers: [
    { id: "admin-1", email: "admin@test.com", name: "Admin", role: "admin" as Role, createdAt: new Date() },
  ],
}

function responder(cuerpo: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => cuerpo,
  }))
}

async function invitar() {
  fireEvent.click(screen.getAllByRole("button", { name: /invitar/i })[0])
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "María" } })
  fireEvent.change(screen.getByLabelText("Correo electrónico"), { target: { value: "maria@test.com" } })
  fireEvent.click(screen.getByRole("button", { name: /Crear cuenta/i }))
}

describe("TeamClient, invitar", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("avisa que no está disponible y no llama a la API", async () => {
    responder({})
    render(<TeamClient {...BASE_PROPS} />)
    await invitar()

    expect(toastInfo).toHaveBeenCalledWith("Funcionalidad no disponible en Amplify")
    expect(fetch).not.toHaveBeenCalled()
    expect(screen.getAllByText(/1 \/ 3/).length).toBeGreaterThan(0)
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
      { id: "u2", email: "maria@test.com", name: "María", role: "sellador" as Role, createdAt: new Date() },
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
