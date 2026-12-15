-- Generada desde prisma/migrations/20261215040000_stamp_log_detach_references/migration.sql.
SET LOCAL search_path TO fidelity;

-- El historial de sellos es inmutable, pero sus referencias no pueden serlo.
-- Borrar una tarjeta, un cliente o un ciclo pone en NULL su referencia
-- (ON DELETE SET NULL), y el cierre de cuenta anonimiza el historial del
-- negocio antes de borrarlo. Las dos cosas son un UPDATE, y el disparador las
-- rechazaba: «Eliminar permanentemente» respondía 500 con una tarjeta que ya
-- tenía sellos, y el cierre de una cuenta con historial fallaba siempre.
-- Ahora se permite quitar referencias y nada más: cambiar cualquier otra
-- columna, o apuntar una referencia a otra fila, sigue prohibido.
CREATE OR REPLACE FUNCTION "prevent_stamp_log_mutation"()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  referencias CONSTANT text[] := ARRAY['businessId', 'cardId', 'customerId', 'cycleId'];
BEGIN
  IF to_jsonb(NEW) - referencias = to_jsonb(OLD) - referencias
    AND (NEW."businessId" IS NULL OR NEW."businessId" = OLD."businessId")
    AND (NEW."cardId" IS NULL OR NEW."cardId" = OLD."cardId")
    AND (NEW."customerId" IS NULL OR NEW."customerId" = OLD."customerId")
    AND (NEW."cycleId" IS NULL OR NEW."cycleId" = OLD."cycleId")
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'StampLog is immutable';
END;
$$;
