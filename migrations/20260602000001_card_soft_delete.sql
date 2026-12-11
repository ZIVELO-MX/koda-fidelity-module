-- Generada desde prisma/migrations/20260602000001_card_soft_delete/migration.sql.
SET LOCAL search_path TO fidelity;

-- AlterTable: add isActive to LoyaltyCard (default true so existing cards stay active)
ALTER TABLE "LoyaltyCard" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
