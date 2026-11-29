UPDATE "LoyaltyTheme"
SET plan = 'LITE', "updatedAt" = CURRENT_TIMESTAMP
WHERE code = 'icono-tarjeta';

UPDATE "LoyaltyCard" AS card
SET "effectiveThemeId" = theme.id
FROM "LoyaltyTheme" AS theme
WHERE theme.code = 'icono-tarjeta'
  AND card."selectedThemeId" = theme.id
  AND card."effectiveThemeId" IS NULL
  AND card."isLite" AND card."isActive" AND card.status = 'ACTIVE';
