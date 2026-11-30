INSERT INTO "LoyaltyTheme" (id, code, plan, "updatedAt")
VALUES ('theme-icono-tarjeta', 'icono-tarjeta', 'PRO', CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;
