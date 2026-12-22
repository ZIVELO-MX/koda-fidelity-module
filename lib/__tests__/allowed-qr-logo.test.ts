import { expect, it } from "vitest"
import { allowedQrLogo } from "@/lib/allowed-qr-logo"

const path = "/logos/biz1/05a111ef-6dc2-4d9d-b87a-89fd27766cc4.png"

it("acepta el logo propio aunque se guardara con otro dominio", () => {
  expect(allowedQrLogo(`https://app.fidelity.holakoda.com${path}`, "biz1")).toBe(path)
  expect(allowedQrLogo(`https://koda-fidelity-module.amplify.app${path}`, "biz1")).toBe(path)
  expect(allowedQrLogo(path, "biz1")).toBe(path)
})

it.each([
  null, "", "https://example.com/logo.png", "javascript:alert(1)", "data:image/avif;base64,AAAA",
  `${path}?x=1`, "/logos/biz1/../biz2/a.png", "/logos/biz1/a.svg", "/logos/biz2/a.png",
])("rechaza %s", value => {
  expect(allowedQrLogo(value, "biz1")).toBeNull()
})
