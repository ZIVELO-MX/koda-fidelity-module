-- Generada desde prisma/migrations/20261002140000_signup_account_type/migration.sql.
SET LOCAL search_path TO fidelity;

CREATE TYPE "SignupAccountType" AS ENUM ('BUSINESS', 'CUSTOMER');

ALTER TABLE "SignupIntent"
  ALTER COLUMN "name" DROP NOT NULL,
  ADD COLUMN "accountType" "SignupAccountType" NOT NULL DEFAULT 'BUSINESS';
