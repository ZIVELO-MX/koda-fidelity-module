// @vitest-environment node
import { describe, expect, it } from "vitest"
import { renderToString } from "react-dom/server"
import { CardQRInline } from "../card-qr-inline"

// La ficha de la tarjeta se renderiza en el servidor, donde no hay `window`.
// Leerlo durante el render tiraba el SSR y la página caía al render del cliente.
describe("CardQRInline", () => {
  it("se renderiza en el servidor sin tocar window", () => {
    expect(() => renderToString(<CardQRInline cardId="card-1" name="Café Luna" brandColor="#f97316" />)).not.toThrow()
  })
})
