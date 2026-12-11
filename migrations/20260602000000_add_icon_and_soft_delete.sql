-- Generada desde prisma/migrations/20260602000000_add_icon_and_soft_delete/migration.sql.
SET LOCAL search_path TO fidelity;

-- AlterTable: add iconName to Business
ALTER TABLE "Business" ADD COLUMN "iconName" TEXT;

-- AlterTable: add iconName to LoyaltyCard
ALTER TABLE "LoyaltyCard" ADD COLUMN "iconName" TEXT;

-- AlterTable: add isActive to Customer (default true so existing rows stay active)
ALTER TABLE "Customer" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
