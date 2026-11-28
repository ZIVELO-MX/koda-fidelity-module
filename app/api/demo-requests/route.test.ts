import { randomUUID } from "node:crypto"
import type { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { createMany, findUniqueOrThrow, updateMany, update, allowRequest, getTransport, send } = vi.hoisted(() => ({
  createMany: vi.fn(), findUniqueOrThrow: vi.fn(), updateMany: vi.fn(), update: vi.fn(),
  allowRequest: vi.fn(), getTransport: vi.fn(), send: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma: { demoDeliveryReceipt: { createMany, findUniqueOrThrow, updateMany, update } } }))
vi.mock("@/lib/auth-security", () => ({ enforceRateLimit: allowRequest, requestIp: () => "127.0.0.1" }))
vi.mock("@/lib/demo-request-email", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/demo-request-email")>()),
  demoMailTransport: getTransport,
  sendDemoRequest: send,
}))

import { POST } from "./route"

const payload = {
  nombre: "Ana de prueba", negocio: "Café Demo", giro: "cafeteria",
  sucursales: "1", contacto: "demo@example.test", plan: "Lite",
}

function submit(id: string, data: object = payload) {
  return POST(new Request("http://localhost/api/demo-requests", {
    method: "POST",
    headers: { "Idempotency-Key": id },
    body: JSON.stringify(data),
  }) as NextRequest)
}

describe("solicitudes de demo", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getTransport.mockReturnValue({})
    updateMany.mockResolvedValue({ count: 1 })
    createMany.mockImplementation(async ({ data }) => {
      if (!findUniqueOrThrow.getMockImplementation()) {
        const receipt = { ...data, status: "RETRYABLE", updatedAt: new Date() }
        findUniqueOrThrow.mockImplementation(async () => ({ ...receipt }))
        update.mockImplementation(async ({ data: changes }) => Object.assign(receipt, changes))
      }
    })
  })

  it("valida datos y folio antes de crear el registro o enviar", async () => {
    expect((await submit("no-es-un-folio")).status).toBe(400)
    expect((await submit(randomUUID(), { ...payload, giro: "inválido" })).status).toBe(400)
    expect(createMany).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it("confirma el mismo folio tras el envío sin mandar otro correo", async () => {
    const id = randomUUID()
    expect((await submit(id)).status).toBe(201)
    expect((await submit(id)).status).toBe(200)
    expect((await submit(id, { ...payload, negocio: "Otro negocio" })).status).toBe(409)
    expect(send).toHaveBeenCalledExactlyOnceWith(expect.anything(), payload, id)
  })

  it("puede reintentar con el mismo folio cuando SMTP rechaza el envío", async () => {
    const id = randomUUID()
    send.mockRejectedValueOnce(Object.assign(new Error("SMTP rechazado"), { responseCode: 451 }))
    const rejected = await submit(id)
    expect(rejected.status).toBe(503)
    expect(await rejected.json()).toMatchObject({ retryable: true })
    expect((await submit(id)).status).toBe(201)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it("conserva el folio sin reenviar cuando la entrega fue incierta", async () => {
    const id = randomUUID()
    send.mockRejectedValueOnce(Object.assign(new Error("Sin confirmación"), { command: "DATA" }))
    expect(await (await submit(id)).json()).toMatchObject({ retryable: false })
    expect(await (await submit(id)).json()).toMatchObject({ retryable: false })
    expect(send).toHaveBeenCalledOnce()
  })

  it("no envía el correo cuando otra solicitud ya tomó el folio", async () => {
    updateMany.mockResolvedValue({ count: 0 })
    expect((await submit(randomUUID())).status).toBe(409)
    expect(send).not.toHaveBeenCalled()
  })
})
