DO $check$
DECLARE
  core_table regclass;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.koda_business_products
    WHERE business_id = 'core-migration-fixture' AND product = 'fidelity'
  ) OR EXISTS (
    SELECT 1 FROM public.koda_business_products
    WHERE business_id = 'core-migration-fixture' AND product = 'menu'
  ) THEN
    RAISE EXCEPTION 'El negocio existente debe conservar únicamente la activación de Fidelity';
  END IF;

  FOREACH core_table IN ARRAY ARRAY[
    'public.koda_business_products'::regclass,
    'public.koda_menu_grants'::regclass,
    'public.koda_menu_sessions'::regclass
  ] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = core_table)
      OR has_table_privilege('anon', core_table, 'SELECT,INSERT,UPDATE,DELETE')
      OR has_table_privilege('authenticated', core_table, 'SELECT,INSERT,UPDATE,DELETE')
    THEN
      RAISE EXCEPTION 'La tabla % debe quedar reservada para el servidor', core_table;
    END IF;
  END LOOP;
END
$check$;
