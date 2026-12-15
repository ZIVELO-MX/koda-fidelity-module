import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"

const integration = describe.skipIf(process.env.CI !== "true")

// Las migraciones crean los roles anon y authenticated. Ninguna tabla de public
// debe quedar a su alcance sin RLS.
integration("tablas fuera del alcance de anon y authenticated", () => {
  it("todas tienen RLS y ninguna da permisos a anon ni a authenticated", async () => {
    const abiertas = await prisma.$queryRaw<{ tabla: string; rls: boolean; permisos: boolean }[]>`
      SELECT c.relname AS tabla, c.relrowsecurity AS rls,
        has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
          OR has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') AS permisos
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND (NOT c.relrowsecurity
          OR has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
          OR has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'))
      ORDER BY 1`

    expect(abiertas).toEqual([])
  })
})
