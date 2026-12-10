-- Generada desde prisma/migrations/20261129200000_split_card_pattern_and_finish/migration.sql.
SET LOCAL search_path TO fidelity;

ALTER TABLE "LoyaltyCard"
ADD COLUMN "selectedFinishCode" TEXT,
ADD COLUMN "effectiveFinishCode" TEXT;

UPDATE "LoyaltyCard" AS card
SET "selectedFinishCode" = theme.code, "selectedThemeId" = NULL
FROM "LoyaltyTheme" AS theme
WHERE card."selectedThemeId" = theme.id
  AND theme.code IN ('gradiente', 'foil', 'cinetico', 'vidrio');

UPDATE "LoyaltyCard" AS card
SET "effectiveFinishCode" = theme.code, "effectiveThemeId" = NULL
FROM "LoyaltyTheme" AS theme
WHERE card."effectiveThemeId" = theme.id
  AND theme.code IN ('gradiente', 'foil', 'cinetico', 'vidrio');

UPDATE "LoyaltyTheme" SET plan = 'PRO' WHERE plan <> 'PRO';

UPDATE "LoyaltyCard"
SET "effectiveThemeId" = NULL, "effectiveFinishCode" = NULL
WHERE "isLite" OR status = 'LOCKED_BY_PLAN';

UPDATE "OnboardingProgress" AS progress
SET "cardDraft" = (progress."cardDraft" - 'themeId') || jsonb_build_object('finishCode', theme.code)
FROM "LoyaltyTheme" AS theme
WHERE theme.code IN ('gradiente', 'foil', 'cinetico', 'vidrio')
  AND progress."cardDraft"->>'themeId' IN (theme.id, theme.code);
