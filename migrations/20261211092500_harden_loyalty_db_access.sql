-- Generada desde prisma/migrations/20261211092500_harden_loyalty_db_access/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TABLE "CardConfiguration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyCycle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyOperation" ENABLE ROW LEVEL SECURITY;

-- La función se utiliza como trigger interno de StampLog.
REVOKE EXECUTE ON FUNCTION "prevent_stamp_log_mutation"() FROM PUBLIC, anon, authenticated;
