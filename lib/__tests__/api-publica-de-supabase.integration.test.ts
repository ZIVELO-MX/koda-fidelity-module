import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"

const integration = describe.skipIf(process.env.CI !== "true")

// La clave anon de Supabase es pública: con ella PostgREST alcanza cualquier
// tabla de public a la que anon o authenticated tengan permiso y que no tenga RLS.
integration("tablas fuera de la API pública de Supabase", () => {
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
