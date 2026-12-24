-- Generada desde prisma/migrations/20261224220000_drop_auth_rate_limit/migration.sql.
SET LOCAL search_path TO fidelity;

-- Core cuenta los intentos de todos los productos: ninguna versión publicada usa esta tabla.
DROP TABLE IF EXISTS "AuthRateLimit";
