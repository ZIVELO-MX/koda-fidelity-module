-- Generada desde prisma/migrations/20261210000000_auth_provider_subjects/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TABLE "User" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
ALTER TABLE "CustomerProfile" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
ALTER TABLE "SignupIntent" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
ALTER TABLE "TeamInvitation" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
