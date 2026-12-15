-- Ejecutar después de aplicar las migraciones de Amplify a PostgreSQL de prueba.
DO $check$
DECLARE
  app_schema oid := 'fidelity'::regnamespace;
  app_role record;
  unexpected text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relnamespace = app_schema AND relkind IN ('r', 'p')) THEN
    RAISE EXCEPTION 'No hay tablas de Fidelity para verificar';
  END IF;

  SELECT string_agg(relname, ', ' ORDER BY relname) INTO unexpected
  FROM pg_class
  WHERE relnamespace = app_schema AND relkind IN ('r', 'p') AND NOT relrowsecurity;
  IF unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'Tablas de Fidelity sin RLS: %', unexpected;
  END IF;

  FOR app_role IN SELECT oid, rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    IF has_schema_privilege(app_role.oid, app_schema, 'USAGE,CREATE') THEN
      RAISE EXCEPTION 'El rol % tiene acceso al esquema fidelity', app_role.rolname;
    END IF;

    SELECT string_agg(relname, ', ' ORDER BY relname) INTO unexpected
    FROM pg_class
    WHERE relnamespace = app_schema AND relkind IN ('r', 'p', 'v', 'm', 'f')
      AND (
        has_table_privilege(app_role.oid, oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        OR has_any_column_privilege(app_role.oid, oid, 'SELECT,INSERT,UPDATE,REFERENCES')
      );
    IF unexpected IS NOT NULL THEN
      RAISE EXCEPTION 'El rol % tiene permisos sobre: %', app_role.rolname, unexpected;
    END IF;

    SELECT string_agg(proname, ', ' ORDER BY proname) INTO unexpected
    FROM pg_proc
    WHERE pronamespace = app_schema AND has_function_privilege(app_role.oid, oid, 'EXECUTE');
    IF unexpected IS NOT NULL THEN
      RAISE EXCEPTION 'El rol % puede ejecutar rutinas privadas: %', app_role.rolname, unexpected;
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) <> 2 THEN
    RAISE EXCEPTION 'Faltan roles de la Data API';
  END IF;
END
$check$;
