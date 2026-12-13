-- Generada desde prisma/migrations/20261212231557_monthly_summary/migration.sql.
SET LOCAL search_path TO fidelity;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "monthlySummarySeenMonth" TEXT;

-- CreateTable
CREATE TABLE "MonthlySummary" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlySummary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MonthlySummary_businessId_month_key" ON "MonthlySummary"("businessId", "month");

-- AddForeignKey
ALTER TABLE "MonthlySummary" ADD CONSTRAINT "MonthlySummary_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "MonthlySummary" ENABLE ROW LEVEL SECURITY;
