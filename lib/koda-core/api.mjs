const products = new Set(["fidelity", "menu"])
const json = (status, data) => Response.json(data, {
  status,
  headers: { "Cache-Control": "private, no-store" },
})

/** The host authenticates the request. The repository authorizes each database operation. */
export function createCoreHandler({ authenticate, repository, writeOrigin, onError = console.error }) {
  const trustedOrigin = new URL(writeOrigin).origin

  return async function handle(request) {
    const path = new URL(request.url).pathname
    const match = /^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})(?:\/products\/([a-z]+))?$/.exec(path)
    const accountPath = path === "/v1/me"
    if (!accountPath && !match) return json(404, { error: "NOT_FOUND" })

    const [, businessId, product] = match ?? []
    if (product && !products.has(product)) return json(404, { error: "NOT_FOUND" })
    const expectedMethod = product ? "PUT" : "GET"
    if (request.method !== expectedMethod) return json(405, { error: "METHOD_NOT_ALLOWED" })
    if (product && request.headers.get("Origin") !== trustedOrigin) {
      return json(403, { error: "FORBIDDEN" })
    }

    try {
      const principal = await authenticate(request)
      if (!principal?.id) return json(401, { error: "SIGN_IN_REQUIRED" })
      if (accountPath) return json(200, await repository.account(principal.id))
      if (!product) {
        const business = await repository.business(principal.id, businessId)
        return business ? json(200, business) : json(404, { error: "NOT_FOUND" })
      }

      const result = await repository.activate(principal.id, businessId, product)
      if (result === "missing") return json(404, { error: "NOT_FOUND" })
      if (result === "forbidden") return json(403, { error: "FORBIDDEN" })
      return json(200, { businessId, product, active: true })
    } catch (error) {
      onError({ code: error?.code, name: error?.name })
      return json(503, { error: "UNAVAILABLE" })
    }
  }
}
