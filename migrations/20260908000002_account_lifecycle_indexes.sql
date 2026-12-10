-- Generada desde prisma/migrations/20260908000002_account_lifecycle_indexes/migration.sql.
SET LOCAL search_path TO fidelity;

-- FID-0007 follow-up: index the optional business category lookup.
CREATE INDEX IF NOT EXISTS "Business_categoryId_idx" ON "Business"("categoryId");
