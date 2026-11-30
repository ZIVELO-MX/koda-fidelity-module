export type ClienteBuscado = {
  id: string
  name: string
  stamps: number
  maxStamps: number
  cardName: string
  cardReward: string
  cardBrandColor: string
  cardExpiresAt: string | null
  operationUnavailable?: string
}

export type ClientesPage = { items: ClienteBuscado[]; page: number; pageSize: number; total: number }
type Crudo = Record<string, unknown>

const number = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback
const text = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback

function one(raw: Crudo): ClienteBuscado {
  const id = text(raw.id)
  if (!id) throw new Error("Invalid customer response: item id is required")
  return {
    id, name: text(raw.name), stamps: number(raw.stamps), maxStamps: number(raw.goal ?? raw.maxStamps),
    cardName: text(raw.cardName), cardReward: text(raw.cardReward), cardBrandColor: text(raw.cardBrandColor),
    cardExpiresAt: typeof raw.cardExpiresAt === "string" ? raw.cardExpiresAt : null,
    ...(typeof raw.operationUnavailable === "string" && { operationUnavailable: raw.operationUnavailable }),
  }
}

/** Parse the canonical C1 customer payload without hiding contract failures. */
export function parseClientesResponse(response: unknown): ClientesPage {
  if (!response || typeof response !== "object") throw new Error("Invalid customer response")
  const body = response as Crudo
  if (typeof body.error === "string") throw new Error(body.error)
  const rawItems = Array.isArray(body.items) ? body.items : null
  if (!rawItems) throw new Error("Invalid customer response: items is required")
  const items = rawItems.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Invalid customer response: item is required")
    return one(item as Crudo)
  })
  return {
    items,
    page: number(body.page, 1),
    pageSize: number(body.pageSize, items.length),
    total: number(body.total, items.length),
  }
}

export function normalizarClientes(response: unknown): ClienteBuscado[] {
  return parseClientesResponse(response).items
}

type Escaneado = {
  id: string
  name: string
  stamps: number
  card: { name: string; reward: string; stampsRequired: number; brandColor: string; expiresAt: string | null }
  currentCycle?: { balance: number; configuration: { stampsRequired: number; reward: string } } | null
}

/**
 * El cliente que devuelve `GET /api/join?id`, con la meta del ciclo en curso.
 * El motor canjea con esa meta, igual que la búsqueda: con la actual de la
 * tarjeta, si cambió a mitad del ciclo, el escáner ofrecía la acción al revés.
 */
export function clienteEscaneado(c: Escaneado): ClienteBuscado {
  return {
    id: c.id,
    name: c.name,
    stamps: c.currentCycle?.balance ?? c.stamps,
    maxStamps: c.currentCycle?.configuration.stampsRequired ?? c.card.stampsRequired,
    cardName: c.card.name,
    cardReward: c.currentCycle?.configuration.reward ?? c.card.reward,
    cardBrandColor: c.card.brandColor,
    cardExpiresAt: c.card.expiresAt ?? null,
  }
}
