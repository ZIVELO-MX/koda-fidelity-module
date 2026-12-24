import { beforeEach, describe, expect, it, vi } from "vitest"

const { closeCoreUser, retireCoreFidelity } = vi.hoisted(() => ({ closeCoreUser: vi.fn(), retireCoreFidelity: vi.fn() }))
vi.mock("@/lib/core-auth", () => ({ closeCoreUser, retireCoreFidelity }))

import { executeDueClosure } from "@/lib/account-lifecycle"

describe("executeDueClosure", () => {
  it("registra el fallo para el reintento y limita la selección al negocio indicado", async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: "cierre-a", businessId: "biz-a", status: "SCHEDULED" })
    const updateMany = vi.fn().mockResolvedValue({ count: 1 })
    const db = {
      accountClosure: { findFirst, updateMany },
      accountClosureExecution: { upsert: vi.fn().mockRejectedValue(new Error("Falla local")), updateMany: vi.fn() },
    }

    await expect(executeDueClosure(db as never, "biz-a")).resolves.toBe(0)
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ businessId: "biz-a" }),
    }))
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "cierre-a" }, data: { status: "FAILED" } })
    expect(db.accountClosureExecution.updateMany).toHaveBeenCalledWith({
      where: { closureId: "cierre-a" },
      data: { status: "FAILED", lastError: "Falla local", leaseUntil: null },
    })
  })
})

// Una invitación guarda el `authUserId` que creó Auth aunque no se acepte.
// Si esa persona entró después a otro negocio, cerrar el primero le borraba la
// cuenta de acceso y la dejaba fuera del segundo.
describe("cuentas de acceso al cerrar un negocio", () => {
  it("no borra la de alguien que es miembro de otro negocio", async () => {
    const db = {
      accountClosure: { findFirst: vi.fn().mockResolvedValue({ id: "cierre", businessId: "biz-a", status: "SCHEDULED" }), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      accountClosureExecution: { upsert: vi.fn().mockResolvedValue({ id: "exec" }), updateMany: vi.fn() },
      accountClosureCleanupTask: { createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
      businessAvatarAsset: { findMany: vi.fn().mockResolvedValue([]) },
      user: { findMany: vi.fn(async ({ where }: { where: { businessId?: string } }) => where.businessId === "biz-a" ? [{ authUserId: "auth-propio" }] : [{ authUserId: "auth-de-b" }]) },
      teamInvitation: { findMany: vi.fn().mockResolvedValue([{ authUserId: "auth-de-b" }]) },
      customerProfile: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn({ user: { findMany: vi.fn().mockResolvedValue([]) }, signupIntent: { deleteMany: vi.fn() }, stampLog: { updateMany: vi.fn() }, business: { delete: vi.fn() }, accountClosureExecution: { update: vi.fn() } })),
    }

    await executeDueClosure(db as never, "biz-a")

    const tareas = db.accountClosureCleanupTask.createMany.mock.calls[0][0].data as Array<{ kind: string; subjectId: string }>
    expect(tareas.filter((t) => t.kind === "AUTH_USER").map((t) => t.subjectId)).toEqual(["auth-propio"])
  })
})

describe("el cierre lo decide Core", () => {
  const signupDelete = vi.fn()
  const businessDelete = vi.fn()
  const taskUpdate = vi.fn()
  const db = {
    accountClosure: { findFirst: vi.fn().mockResolvedValue({ id: "cierre", businessId: "biz-a", status: "SCHEDULED" }), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    accountClosureExecution: { upsert: vi.fn().mockResolvedValue({ id: "exec" }), updateMany: vi.fn() },
    accountClosureCleanupTask: { createMany: vi.fn(), update: taskUpdate, findMany: vi.fn().mockResolvedValue([{ id: "t1", kind: "AUTH_USER", subjectId: "auth-ana" }]) },
    businessAvatarAsset: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findMany: vi.fn().mockResolvedValue([]) },
    teamInvitation: { findMany: vi.fn().mockResolvedValue([]) },
    customerProfile: { findMany: vi.fn().mockResolvedValue([]) },
    $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn({
      user: { findMany: vi.fn().mockResolvedValue([{ email: "ana@example.com", authUserId: "auth-ana" }, { email: "sin-cuenta@example.com", authUserId: null }]) },
      signupIntent: { deleteMany: signupDelete }, stampLog: { updateMany: vi.fn() }, business: { delete: businessDelete }, accountClosureExecution: { update: vi.fn() },
    })),
  }
  beforeEach(() => {
    for (const mock of [closeCoreUser, retireCoreFidelity, signupDelete, businessDelete, taskUpdate]) mock.mockReset()
  })

  it("cierra a las personas, después retira Fidelity y borra las altas anteriores", async () => {
    expect(await executeDueClosure(db as never, "biz-a")).toBe(1)
    expect(closeCoreUser).toHaveBeenCalledExactlyOnceWith("auth-ana", "biz-a")
    expect(retireCoreFidelity).toHaveBeenCalledExactlyOnceWith("biz-a")
    expect(closeCoreUser.mock.invocationCallOrder[0]).toBeLessThan(retireCoreFidelity.mock.invocationCallOrder[0])
    expect(signupDelete).toHaveBeenCalledWith({ where: { OR: [
      { email: { in: ["ana@example.com", "sin-cuenta@example.com"] } }, { authUserId: { in: ["auth-ana"] } },
    ] } })
    expect(businessDelete).toHaveBeenCalledOnce()
  })

  it.each([["una persona", closeCoreUser, 0], ["el negocio", retireCoreFidelity, 1]])("si Core falla con %s, conserva el negocio para reintentar", async (_caso, mock, retiros) => {
    mock.mockRejectedValueOnce(new Error("503"))
    expect(await executeDueClosure(db as never, "biz-a")).toBe(0)
    expect(retireCoreFidelity).toHaveBeenCalledTimes(retiros)
    expect(businessDelete).not.toHaveBeenCalled()
  })
})
