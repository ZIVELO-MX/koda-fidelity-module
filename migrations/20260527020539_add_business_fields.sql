-- Generada desde prisma/migrations/20260527020539_add_business_fields/migration.sql.
SET LOCAL search_path TO fidelity;

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "address" TEXT,
ADD COLUMN     "businessType" TEXT,
ADD COLUMN     "instagram" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "website" TEXT;
