-- Generada desde prisma/migrations/20260930120000_add_card_ready_onboarding_step/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TYPE "OnboardingStep" ADD VALUE 'CARD_READY' AFTER 'CARD';
