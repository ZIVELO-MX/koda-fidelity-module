-- Generada desde prisma/migrations/20261212232720_close_public_api_tables/migration.sql.
SET LOCAL search_path TO fidelity;

-- Supabase concede a anon y authenticated todos los permisos sobre cada tabla
-- nueva de public, y PostgREST la publica con la clave anon, que va en el
-- navegador. Las tablas del motor de lealtad nacieron sin RLS ni REVOKE: con
-- esa clave se leían y modificaban saldos, operaciones y configuraciones de
-- tarjeta sin sesión. La app solo entra por Prisma, nunca por PostgREST.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- Las tablas que creen las migraciones siguientes ya no heredan esos permisos.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

-- Segunda barrera, como en el resto de tablas: sin políticas, RLS niega todo a
-- esos roles aunque alguien vuelva a concederles permisos.
DO $$
DECLARE tabla record;
BEGIN
  FOR tabla IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla.relname);
  END LOOP;
END $$;
