import { describe, it, expect } from "vitest"
import { getOpenApiSpec } from "@/lib/openapi"

type OpenApiSpec = {
  openapi: string
  info: { title: string; version: string }
  paths: Record<string, Record<string, unknown>>
  components: {
    schemas: Record<string, unknown>
    securitySchemes: Record<string, { type: string; in: string }>
  }
  servers: Array<{ url: string }>
}

describe("OpenAPI spec", () => {
  const spec = getOpenApiSpec() as OpenApiSpec

  it("generates a valid OpenAPI 3.1 spec", () => {
    expect(spec.openapi).toBe("3.1.0")
    expect(spec.info.title).toBe("Koda Fidelity API")
    expect(spec.info.version).toBe("1.0.0")
  })

  it("documents all expected API paths", () => {
    const paths = Object.keys(spec.paths).sort()
    expect(paths).toEqual([
      "/api/account/closure",
      "/api/account/deletion-impact",
      "/api/business",
      "/api/business/avatar",
      "/api/business/closure",
      "/api/cards",
      "/api/card-themes",
      "/api/cards/{id}",
      "/api/cards/{id}/restore",
      "/api/cards/{id}/primary",
      "/api/billing/status",
      "/api/cron/account-closures",
      "/api/cron/monthly-summaries",
      "/api/cron/subscription-entitlements",
      "/api/customer-profile",
      "/api/customer/profile/avatar",
      "/api/customer/profile",
      "/api/customers",
      "/api/customers/{id}",
      "/api/dashboard/activity",
      "/api/dashboard/stats",
      "/api/demo-requests",
      "/api/join",
      "/api/me",
      "/api/my-cards/{customerId}",
      "/api/onboarding",
      "/api/openapi",
      "/api/passes/apple/{cardId}",
      "/api/passes/google/{cardId}",
      "/api/stamps",
      "/api/subscription",
      "/api/subscription-requests",
      "/api/users",
      "/api/users/{id}",
    ].sort())
  })

  it("has correct HTTP methods for each path", () => {
    expect(spec.paths["/api/business"]).toHaveProperty("get")
    expect(spec.paths["/api/business"]).toHaveProperty("put")

    expect(spec.paths["/api/cards"]).toHaveProperty("get")
    expect(spec.paths["/api/cards"]).toHaveProperty("post")

    expect(spec.paths["/api/cards/{id}"]).toHaveProperty("get")
    expect(spec.paths["/api/cards/{id}"]).toHaveProperty("put")
    expect(spec.paths["/api/cards/{id}"]).toHaveProperty("delete")
    expect(spec.paths["/api/cards/{id}/primary"]).toHaveProperty("post")
    expect(spec.paths["/api/card-themes"]).toHaveProperty("get")

    expect(spec.paths["/api/customers"]).toHaveProperty("get")
    expect(spec.paths["/api/dashboard/stats"]).toHaveProperty("get")
    expect(spec.paths["/api/dashboard/activity"]).toHaveProperty("get")
    expect(spec.paths["/api/join"]).toHaveProperty("get")
    expect(spec.paths["/api/join"]).toHaveProperty("post")
    expect(spec.paths["/api/stamps"]).toHaveProperty("post")
    expect(spec.paths["/api/subscription-requests"]).toHaveProperty("get")
    expect(spec.paths["/api/subscription-requests"]).toHaveProperty("post")
    expect(spec.paths["/api/passes/apple/{cardId}"]).toHaveProperty("post")
    expect(spec.paths["/api/passes/google/{cardId}"]).toHaveProperty("post")
  })

  it("has all required components schemas", () => {
    expect(spec.components.schemas).toHaveProperty("Business")
    expect(spec.components.schemas).toHaveProperty("LoyaltyCard")
    expect((spec.components.schemas.LoyaltyCard as { properties: Record<string, unknown> }).properties).toHaveProperty("textColor")
    expect(spec.components.schemas).toHaveProperty("LoyaltyCardWithStats")
    expect(spec.components.schemas).toHaveProperty("Customer")
    expect(spec.components.schemas).toHaveProperty("DashboardStats")
    expect(spec.components.schemas).toHaveProperty("Error")
    expect(spec.components.schemas).toHaveProperty("BusinessPublic")
    expect(spec.components.schemas).toHaveProperty("CardSummary")
    expect(spec.components.schemas).toHaveProperty("AccountContext")
    expect(spec.components.schemas).toHaveProperty("ApiErrorBody")
    expect(spec.components.schemas).toHaveProperty("SubscriptionRequestResponse")
  })

  it("has security scheme for cookie auth", () => {
    expect(spec.components.securitySchemes).toHaveProperty("cookieAuth")
    expect(spec.components.securitySchemes.cookieAuth.type).toBe("apiKey")
    expect(spec.components.securitySchemes.cookieAuth.in).toBe("cookie")
  })

  it("defines production and development servers", () => {
    const urls = spec.servers.map((s: { url: string }) => s.url).sort()
    expect(urls).toContain("http://localhost:3000")
    expect(urls).toContain("https://fidelity.zivelo.dev")
  })

  it("all paths have tags, summary and responses", () => {
    for (const [path, methods] of Object.entries(spec.paths)) {
      for (const [, operation] of Object.entries(methods as Record<string, unknown>)) {
        const op = operation as { tags?: string[]; summary?: string; responses?: Record<string, unknown> }
        expect(op.tags).toBeDefined()
        expect(op.tags!.length).toBeGreaterThan(0)
        expect(op.summary).toBeDefined()
        expect(op.responses).toBeDefined()
      }
    }
  })
})
