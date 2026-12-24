# Variables de control de Fidelity 1.3.0

Inventario de las variables que lee la app en `1.3.0`, base para Coda Core.
Sale del código: cada una se lee con `process.env` en `app/`, `lib/`,
`components/` o `proxy.ts`. El ejemplo vacío está en `.env.example`.

**Cuándo aplica un cambio.** Las `NEXT_PUBLIC_*` y lo que entra en páginas
prerenderizadas (`/login`, `/signup`, `sitemap.xml`, `robots.txt`) se fijan
en el build: piden un build nuevo. Las demás se leen en cada petición: en
local basta reiniciar el servidor. En Amplify, en ambos casos, publica el
entorno de nuevo (redeploy) para que el cómputo tome el valor.

## Controles de producto

| Variable | Qué controla | Valores | Por defecto | Aplicar un cambio |
| --- | --- | --- | --- | --- |
| `AMPLIFY_ENVIRONMENT_NAME` | Con `production`, la app es la demo estable: el alta no exige confirmar el correo, que se puede verificar después en Configuración, y las tarjetas de cliente se vinculan a la identidad de la sesión. En otros entornos se exige correo confirmado. La demo aún ejecuta una baja automática, una brecha frente a la [regla de baja manual](sdd/1.3.0-amplify.md#baja-manual-del-mes-pro). La define Amplify por entorno. | `production` o el nombre de otro entorno | sin valor: se comporta como fuera de la demo | Redeploy |
| `FID_REQUIRE_MANUAL_ACTIVATION` | Con `true`, elegir plan en el alta crea una solicitud y soporte la activa. Con otro valor, el negocio activa Lite o Pro solo. | `true` / otro | se activa solo | Reiniciar; en Amplify, redeploy |
| `INVITE_ONLY` | Con `true`, cierra el registro: `/signup` muestra el aviso de beta privado y la acción de registro lo rechaza. | `true` / otro | registro abierto | Build nuevo: `/signup` se prerenderiza |
| `TEAM_MEMBER_LIMIT` | Lugares del equipo por negocio, contando las invitaciones pendientes. Equipo muestra «n / límite» y «Límite alcanzado» al llegar al tope. | entero | `3` | Reiniciar; en Amplify, redeploy |

## Plataforma

| Variable | Qué controla | Valores | Por defecto | Aplicar un cambio |
| --- | --- | --- | --- | --- |
| `AMPLIFY_BACKEND_URL` | Backend de Amplify para la base de datos. Sin ella, Prisma usa `DATABASE_URL` (pruebas y scripts). | URL | ninguno | Redeploy |
| `KODA_CORE_URL` | Origen HTTPS de Koda Core, dueño de la identidad: inicio de sesión, registro, recuperación y `/v1/me`. Sin ella no se puede iniciar sesión. En desarrollo también admite Core o su simulado en loopback por HTTP. | URL | ninguno | Build nuevo |
| `KODA_FIDELITY_DELETE_USER_TOKEN` | Credencial con la que el cierre de un negocio pide a Core cerrar las cuentas de sus personas y retirar Fidelity. Core decide si borra cada cuenta o la conserva. Secreto: solo en el gestor de secretos del entorno. Sin ella las tareas de borrado quedan fallidas y se reintentan. | texto | ninguno | Redeploy |
| `KODA_FIDELITY_SIGNUP_TOKEN` | Credencial con la que el servidor de Fidelity recibe de Core el ID de la cuenta que creó un registro, para guardar su tipo. Secreto: el mismo valor en Core y Fidelity. Sin ella no se guarda el tipo y Fidelity lo pregunta al entrar, en `/onboarding/cuenta`. | 32 bytes en base64url | ninguno | Redeploy |
| `KODA_FIDELITY_APP_TOKEN` | Clave con la que el servidor de Fidelity se identifica ante Core en las rutas de sesión y le informa la IP de la persona. Secreto: el mismo valor en Core y Fidelity, distinto del de Menu. Core cuenta los intentos y responde 429. | 32 bytes en base64url | ninguno: Core no recibe la IP | Redeploy |
| `NEXT_PUBLIC_BASE_URL` | Origen del sitio: canonical, Open Graph, sitemap, enlaces de alta y recuperación y logos del QR. | URL sin `/` final | `AMPLIFY_APP_URL`; en local `http://localhost:3000`. En producción, sin ninguna, el build falla. | Build nuevo |
| `AMPLIFY_APP_URL` | Respaldo de `NEXT_PUBLIC_BASE_URL` en el servidor. La define Amplify. | URL o dominio | ninguno | Build nuevo |
| `BUCKET_NAME`, `BUCKET_REGION` | Bucket S3 de avatares (`avatars/`) y logos (`business-logos/`). Los suministra la integración S3 de Amplify. | nombre y región | ninguno: subir o leer un archivo falla | Redeploy |
| `DATABASE_URL`, `DIRECT_URL` | PostgreSQL de Prisma CLI, pruebas y scripts. En Amplify la app no las usa. | URL de PostgreSQL | ninguno | Reiniciar |

## Secretos

| Variable | Qué protege | Valores | Por defecto | Aplicar un cambio |
| --- | --- | --- | --- | --- |
| `CRON_SECRET` | `POST /api/cron/subscription-entitlements` y `/api/cron/monthly-summaries`. | texto largo aleatorio | ninguno: los cron responden 401 | Redeploy |
| `BILLING_INTERNAL_SECRET` | `POST /api/subscription` y `/api/subscription/plan-change-notice`, que usan `scripts/fidelity-admin.ts`. | texto largo aleatorio | ninguno: responden 401 | Redeploy |
| `ACCOUNT_CLOSURE_INTERNAL_SECRET` | Cierre manual de cuentas por soporte en `/api/account/closure`. | texto largo aleatorio | ninguno: responde 401 | Redeploy |
| `BILLING_OPERATOR` | Solo scripts: quién firma los cambios de plan en la bitácora. | texto | `manual-cli` o `fidelity-admin-cli` | — |

## Retiradas en 1.3.0

Borra estas variables de la configuración de cada entorno. Ningún código de
`1.3.0` las lee; la implementación previa queda en la [versión histórica](https://github.com/ZIVELO-MX/koda-fidelity-module/tree/134b1186452ddc3d3e0e557cdde6ed2565acbbd0).

- **`FID_AUTOMATIC_PRO_EXPIRY` y `FID_REQUIRE_EMAIL_CONFIRMATION`.** En
  Amplify ya se ignoraban. La confirmación de correo se rige por
  `AMPLIFY_ENVIRONMENT_NAME`. La baja manual del mes Pro requiere alinear
  el código y no se activa con estas variables retiradas.
- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`,
  `SUPABASE_PRIVATE_AVATAR_BUCKET`.
- **Vercel y el interruptor de despliegue:** `NEXT_PUBLIC_KODA_AMPLIFY`,
  `NEXT_PUBLIC_VERCEL_URL`, `VERCEL_ENV`.
- **Wallet:** `FID_WALLET_ENABLED`, `APPLE_*`, `GOOGLE_WALLET_*`.
- **Correo SMTP de invitaciones y solicitudes de demo:** `SMTP_HOST`,
  `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAILPIT_URL`.
- **Entorno local y depuración:** `KODA_LOCAL_ENVIRONMENT`, `FID_DEBUG_AUTH`,
  `FID_ONBOARDING_MOCK_EMAIL`, `FID_0019_LOCAL_E2E`, `ALLOW_DESTRUCTIVE_SEED`,
  `DEV_SEED_*`, y las cuentas `E2E_*` de los specs que corrían con Supabase
  local. Quedan `E2E_EMAIL` y `E2E_PASSWORD` para los specs que entran con
  una cuenta de prueba contra un backend de Amplify.
- **Google OAuth:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Google sigue
  desactivado en Amplify.
