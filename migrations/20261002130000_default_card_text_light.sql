-- Generada desde prisma/migrations/20261002130000_default_card_text_light/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TABLE "LoyaltyCard"
ALTER COLUMN "textColor" SET DEFAULT 'LIGHT';
