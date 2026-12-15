-- Generada desde prisma/migrations/20261212232000_monthly_summary_enabled/migration.sql.
SET LOCAL search_path TO fidelity;

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "monthlySummaryEnabled" BOOLEAN NOT NULL DEFAULT false;
