import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { principal, readTeam, inviteToCore, acceptCoreInvitation, account } = vi.hoisted(() => ({
  principal: vi.fn(), readTeam: vi.fn(), inviteToCore: vi.fn(), acceptCoreInvitation: vi.fn(), account: vi.fn(),
}))
vi.mock("@/lib/api-utils", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")),
  requireWritableBusinessPrincipal: principal, getAccountPrincipal: account,
}))
vi.mock("@/lib/team", () => ({ readTeam, teamMemberLimit: () => 3 }))
vi.mock("@/lib/core-team", () => ({ inviteToCore, acceptCoreInvitation }))

import { NotFoundError, UnauthorizedError } from "@/lib/api-utils"
import { POST } from "./route"
import { POST as accept } from "./accept/route"

const request = (body: unknown) => new NextRequest("http://localhost/api/invitations", { method: "POST", body: JSON.stringify(body) })
const token = "t".repeat(43)

beforeEach(() => {
  vi.resetAllMocks()
  principal.mockResolvedValue({ business: { id: "b1" }, user: { role: "admin" } })
  readTeam.mockResolvedValue({ users: [{ email: "ana@test.invalid" }], invitations: [] })
  inviteToCore.mockResolvedValue({ id: "i1", token, expiresAt: "2027-01-01T00:00:00Z" })
})

describe("POST /api/invitations", () => {
  it("entrega el código después de # para que ningún servidor lo registre", async () => {
    const response = await POST(request({ email: " Luz@Test.invalid ", role: "sellador" }))
    expect(response.status).toBe(201)
    const { url, invitation } = await response.json()
    expect(new URL(url)).toMatchObject({ pathname: "/invitacion", search: "", hash: `#${token}` })
    expect(JSON.stringify(invitation)).not.toContain(token)
    expect(inviteToCore).toHaveBeenCalledExactlyOnceWith("b1", "luz@test.invalid", "sellador")
  })

  it.each([
    ["un sellador", { email: "luz@test.invalid", role: "sellador" }, 403, () => principal.mockResolvedValue({ business: { id: "b1" }, user: { role: "sellador" } })],
    ["un correo inválido", { email: "luz", role: "sellador" }, 400, () => {}],
    ["un rol inventado", { email: "luz@test.invalid", role: "root" }, 400, () => {}],
    ["alguien que ya está", { email: "ANA@test.invalid", role: "admin" }, 409, () => {}],
    ["un equipo lleno", { email: "luz@test.invalid", role: "admin" }, 409, () => readTeam.mockResolvedValue({ users: [{ email: "" }], invitations: [{ email: "a@b.c" }, { email: "d@e.f" }] })],
  ])("rechaza a %s", async (_caso, body, status, prepare) => {
    prepare()
    expect((await POST(request(body))).status).toBe(status)
    expect(inviteToCore).not.toHaveBeenCalled()
  })

  it("con el equipo lleno todavía puede renovar una invitación", async () => {
    readTeam.mockResolvedValue({ users: [{ email: "" }, { email: "" }], invitations: [{ email: "luz@test.invalid" }] })
    expect((await POST(request({ email: "luz@test.invalid", role: "sellador" }))).status).toBe(201)
  })
})

describe("POST /api/invitations/accept", () => {
  it("la acepta la cuenta de la sesión", async () => {
    expect((await accept(request({ token }))).status).toBe(200)
    expect(acceptCoreInvitation).toHaveBeenCalledExactlyOnceWith(token)
  })

  it("rechaza sin sesión, con un código mal formado y con uno vencido", async () => {
    expect((await accept(request({ token: "corto" }))).status).toBe(400)
    acceptCoreInvitation.mockRejectedValueOnce(new NotFoundError("La invitación venció"))
    expect((await accept(request({ token }))).status).toBe(404)
    account.mockRejectedValue(new UnauthorizedError())
    expect((await accept(request({ token }))).status).toBe(401)
  })
})
