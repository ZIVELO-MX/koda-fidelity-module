import { getAmplifyUser } from "@/lib/amplify-auth"
import { createMenuSessions } from "@/lib/koda-core/menu-session.mjs"
import { prisma } from "@/lib/prisma"
import { createCoreHandler } from "@/lib/koda-core/api.mjs"
import { createCoreRepository } from "@/lib/koda-core/postgres.mjs"

const repository = createCoreRepository((sql: string, values: unknown[]) =>
  prisma.$queryRawUnsafe(sql, ...values),
)

const sessions = createMenuSessions((sql: string, values: unknown[]) =>
  prisma.$queryRawUnsafe(sql, ...values),
)

async function handle(request: Request) {
  const writeOrigin = process.env.KODA_CORE_ORIGIN
  if (process.env.KODA_CORE_ENABLED !== "true" || !writeOrigin) {
    return new Response(null, { status: 404 })
  }
  return createCoreHandler({
    writeOrigin,
    repository,
    authenticate: async () => {
      const authorization = request.headers.get("Authorization")
      if (authorization?.startsWith("Bearer ")) return sessions.identify(authorization.slice(7))
      const { data, error } = await getAmplifyUser(request)
      if (error && ![401, 403].includes(Number(error.status))) throw error
      return data?.user ?? null
    },
  })(request)
}

export const GET = handle
export const PUT = handle
