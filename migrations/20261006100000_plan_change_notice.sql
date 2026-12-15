-- Generada desde prisma/migrations/20261006100000_plan_change_notice/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TABLE "User"
ADD COLUMN "planChangeNoticeSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
