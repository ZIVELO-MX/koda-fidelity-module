export type QrOrigin = "card" | "cards"

export function qrOrigin(value: string | string[] | undefined): QrOrigin | undefined {
  return value === "card" || value === "cards" ? value : undefined
}

export function qrEditorHref(cardId: string, from?: QrOrigin, page: "editor" | "preview" = "editor") {
  return `/dashboard/qr-codes/${encodeURIComponent(cardId)}${page === "preview" ? "/preview" : ""}${from ? `?from=${from}` : ""}`
}

export function qrReturn(cardId: string, from?: QrOrigin) {
  if (from === "card") return { href: `/dashboard/cards/${encodeURIComponent(cardId)}`, label: "Volver a la tarjeta" }
  if (from === "cards") return { href: "/dashboard/cards", label: "Volver a Tarjetas" }
  return { href: "/dashboard/qr-codes", label: "Volver a Códigos QR" }
}
