-- Generada desde prisma/migrations/20261129210000_card_icon_pattern/migration.sql.
SET LOCAL search_path TO fidelity;

INSERT INTO "LoyaltyTheme" (id, code, plan, "updatedAt")
VALUES ('theme-icono-tarjeta', 'icono-tarjeta', 'PRO', CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;
