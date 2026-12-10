-- Generada desde prisma/migrations/20260930130000_add_card_text_color/migration.sql.
SET LOCAL search_path TO fidelity;

CREATE TYPE "CardTextColor" AS ENUM ('AUTO', 'DARK', 'LIGHT');

ALTER TABLE "LoyaltyCard"
ADD COLUMN "textColor" "CardTextColor" NOT NULL DEFAULT 'AUTO';
