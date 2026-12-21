# Entorno de desarrollo

Desde `1.3.0` la app corre solo en AWS Amplify: Amplify Auth, su base
PostgreSQL y un bucket S3. Las variables que lee la app, sus valores y cuándo
aplica un cambio están en [variables de control](variables-de-control.md).
La versión con Supabase y Vercel, incluido su entorno local, se conserva en la
[versión histórica](https://github.com/ZIVELO-MX/koda-fidelity-module/tree/134b1186452ddc3d3e0e557cdde6ed2565acbbd0).

## Pruebas locales

Usa Node.js 22 y pnpm 11.

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` corre Vitest. Las pruebas `*.integration.test.ts` se omiten salvo
con `CI=true`, y entonces escriben en la base de `DATABASE_URL`: apúntala solo a
un PostgreSQL local desechable, nunca a una base compartida.

`pnpm local:test:db` necesita Docker. Levanta un PostgreSQL 17 temporal,
aplica las migraciones de `migrations/` en orden y comprueba los permisos de
`scripts/check-amplify-db-access.sql`. Al terminar borra el contenedor.

## `pnpm dev`

Sin `AMPLIFY_BACKEND_URL`, Prisma usa `DATABASE_URL` y las páginas públicas se
pueden revisar en http://localhost:3000. El inicio de sesión, el alta y la
carga de archivos necesitan el backend de Amplify; se validan en el preview.

## Migraciones

El esquema vive en `prisma/schema.prisma` y sus migraciones en
`prisma/migrations/`. `node scripts/amplify-migrations.mjs` genera en
`migrations/` la copia para Amplify, en el esquema `fidelity`.
`pnpm build:amplify` comprueba con `--check` que ambas coincidan y falla si una
migración ya publicada cambió: corrígela con una migración nueva.

## Preview y entorno estable

Cada entorno de Amplify tiene su propia base, bucket y secretos, configurados
en Amplify y nunca en archivos del repositorio. GitHub publica `1.3.0` en el
entorno estable con cada push; el preview se publica desde la CLI. Los pasos
están en [el SDD de Amplify](sdd/1.3.0-amplify.md#configuración-y-aceptación).

## Modo demo con Amplify local

Define una contraseña de prueba en `.env.development.local` como
`FID_LOCAL_DEMO_PASSWORD` y fija `NEXT_PUBLIC_BASE_URL` a la URL del frontend
local. Arranca Amplify local como de costumbre y ejecuta `pnpm demo:seed` en
otra terminal. La preparación conserva el progreso que ya exista.

En `/login`, **Demos** abre directamente los perfiles Administrador, Sellador y
Cliente. El negocio demo arranca con cuatro tarjetas. **Eventos**, en el panel
del administrador demo, permite simular cambios de plan y avisos del mes Pro.
