import { PrismaClient } from "@prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { createDatabaseConnector } from "@aws-amplifygen3/db-js"

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function createPrismaClient() {
  // Next.js carga los módulos de las rutas antes de que exista el rol de cómputo.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return new PrismaClient({
      datasourceUrl: "postgresql://unused@127.0.0.1:1/unused?connect_timeout=1",
    })
  }

  // Sin backend de Amplify (pruebas y scripts) Prisma usa DATABASE_URL.
  if (!process.env.AMPLIFY_BACKEND_URL) return new PrismaClient()

  return new PrismaClient({
    adapter: {
      provider: "postgres",
      adapterName: "@prisma/adapter-pg",
      async connect() {
        const config = await createDatabaseConnector().pgConfig()
        return new PrismaPg(
          { ...config, options: "-c search_path=fidelity" },
          { schema: "fidelity" },
        ).connect()
      },
    },
  })
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma
