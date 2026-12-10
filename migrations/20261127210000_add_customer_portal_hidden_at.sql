-- Generada desde prisma/migrations/20261127210000_add_customer_portal_hidden_at/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TABLE "Customer" ADD COLUMN "portalHiddenAt" TIMESTAMP(3);
