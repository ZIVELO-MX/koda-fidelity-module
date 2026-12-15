-- Generada desde prisma/migrations/20261215050000_christmas_pattern/migration.sql.
SET LOCAL search_path TO fidelity;

-- Patrón de temporada «Navidad»: pino, copo de nieve, regalo y bastón de
-- caramelo. Es Lite, como «Ícono de la tarjeta», para que cualquier negocio
-- pueda vestir su tarjeta en diciembre.
INSERT INTO "LoyaltyTheme" (id, code, plan, "updatedAt")
VALUES ('theme-navidad', 'navidad', 'LITE', CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;
