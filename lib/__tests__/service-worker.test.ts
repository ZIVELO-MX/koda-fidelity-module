import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { describe, expect, it, vi } from "vitest"

const worker = readFileSync("public/sw.js", "utf8")

function setup() {
  const listeners: Record<string, (event: unknown) => void> = {}
  const cache = { match: vi.fn(), put: vi.fn().mockResolvedValue(undefined) }
  const caches = {
    keys: vi.fn().mockResolvedValue(["koda-v1", "koda-v2", "koda-v3", "other-app"]),
    open: vi.fn().mockResolvedValue(cache),
    delete: vi.fn().mockResolvedValue(true),
  }
  const clients = { claim: vi.fn().mockResolvedValue(undefined) }
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response("asset", { headers: { "Cache-Control": "public, max-age=31536000, immutable" } })))
  runInNewContext(worker, {
    self: {
      addEventListener: (name: string, handler: (event: unknown) => void) => { listeners[name] = handler },
      location: { origin: "https://koda.test" },
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      clients,
    },
    caches, URL, fetch,
  })
  return { listeners, cache, caches, clients, fetch }
}

describe("caché del service worker", () => {
  it("limpia las cachés antiguas de Koda antes de tomar el control", async () => {
    const { listeners, caches, clients } = setup()
    const waitUntil = vi.fn()
    listeners.activate({ waitUntil })
    await waitUntil.mock.calls[0][0]
    expect(caches.delete.mock.calls).toEqual([["koda-v1"], ["koda-v2"]])
    expect(clients.claim).toHaveBeenCalledOnce()
  })

  it.each(["/dashboard", "/api/customers", "/_next/data/session.json"])("deja %s fuera del worker", path => {
    const { listeners, caches } = setup()
    const respondWith = vi.fn()
    listeners.fetch({ request: new Request("https://koda.test" + path), respondWith })
    expect(respondWith).not.toHaveBeenCalled()
    expect(caches.open).not.toHaveBeenCalled()
  })

  it("solo guarda recursos estáticos inmutables", async () => {
    const { listeners, cache, fetch } = setup()
    const request = new Request("https://koda.test/_next/static/chunks/app.js")
    const respondWith = vi.fn()
    listeners.fetch({ request, respondWith })
    await respondWith.mock.calls[0][0]
    expect(cache.put).toHaveBeenCalledOnce()

    for (const policy of ["private, no-store", "no-cache, must-revalidate", "public, max-age=0"]) {
      fetch.mockResolvedValueOnce(new Response("data", { headers: { "Cache-Control": policy } }))
      listeners.fetch({ request, respondWith })
      await respondWith.mock.lastCall![0]
    }
    expect(cache.put).toHaveBeenCalledOnce()
  })

  it("deja una recarga explícita ir directamente a la red", () => {
    const { listeners } = setup()
    const respondWith = vi.fn()
    const request = new Request("https://koda.test/_next/static/chunks/app.js", { cache: "reload" })
    listeners.fetch({ request, respondWith })
    expect(respondWith).not.toHaveBeenCalled()
  })
})
