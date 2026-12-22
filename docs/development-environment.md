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

## Modos de trabajo

Fidelity tiene dos modos: **local**, con todo en Docker en tu máquina, y
**remoto**, el entorno desplegado en Amplify.

### Local

```bash
pnpm local:dev              # Fidelity sin Koda Core
pnpm local:dev --core       # Fidelity con Core compartido
pnpm local:dev --core-mock  # Fidelity con el Koda Core simulado
pnpm local:stop             # detiene todo y conserva los datos
```

`pnpm local:dev` necesita Docker, la AWS CLI con Amplify Gen 3 y
`AUTH_SECURITY_SECRET` (32 bytes o más) en `.env.development.local`; sin él no
se puede iniciar sesión:

```bash
printf 'AUTH_SECURITY_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env.development.local
```

Después, el comando arranca
`aws amplifygen3 local run`, que levanta en Docker el backend (gateway,
PostgreSQL y Auth) y Mailpit, aplica `migrations/` y abre Next.js en
http://localhost:3000. Si `.env.development.local` define
`FID_LOCAL_DEMO_PASSWORD`, siembra los perfiles demo en cuanto la app responde.
`aws amplifygen3 local status` muestra los puertos del backend, la base y el
correo.

Amplify local no incluye S3. Sin `BUCKET_NAME`, los logos (del alta y del
editor de QR) no se guardan: el alta sigue sin logo y registra «No se pudo
guardar el logo del alta». La subida se valida en el preview.

**Koda Core en local.** Por defecto queda apagado: el alta crea el negocio solo
en Fidelity. Con `--core-mock`, el comando levanta en Docker el contenedor
`koda-fidelity-core-mock`, un Core simulado en `http://localhost:3100`
(`local/koda-core-mock/`), y la app recibe `KODA_CORE_URL` con ese origen.
El simulado imita las rutas del contrato v1 de Auth de Koda Core
(`docs/auth-contract.md` en koda-core): sesión, cambio de contraseña, `/v1/me`,
alta y perfil del negocio, activación de productos y `/v1/demo/reset`, con los
mismos estados y errores. Como el Core local independiente, solo acepta escrituras
desde los orígenes de Fidelity y Menu o desde un origen HTTP de loopback. Sin correo, el enlace para cambiar la
contraseña aparece en `docker logs koda-fidelity-core-mock`.
Guarda cuentas, negocios y sesiones en el volumen `koda-fidelity-core-mock-data`,
así que se conservan entre arranques. Conoce las mismas cuentas demo que Core:
Administrador (alias Negocio), Sellador, Cliente, Onboarding y Alta nueva, y
reinicia Onboarding y Alta nueva igual que Core. Mientras Fidelity entre con
Amplify Auth, también acepta esa sesión y la valida contra Amplify local. No
valida identidades reales, así que solo escucha en loopback.

**Contraseña demo.** Las cuentas demo de Fidelity, Menu y Core usan `Koda1234!`.
La siembra la aplica también a las cuentas que ya existían. Si
`.env.development.local` tiene otro `FID_LOCAL_DEMO_PASSWORD`, ese gana y el
arranque lo avisa: quítalo para usar la común.

**Core independiente.** `pnpm local:dev --core --core-auth` arranca Core con
`npm run local:dev` de koda-core, que levanta su propio Auth (puerto 3110),
siembra los perfiles y escribe sus subjects, o reutiliza el Core que ya esté en
el 3100 (por ejemplo, el que levantó Menu). Es el modo de destino, pero mientras
Fidelity entre con su propio Amplify, Core no reconoce sus sesiones: el
administrador no ve el enlace a Menu y Fidelity no pide a Core el reinicio de
Alta nueva. Sin `--core-auth`, `--core` sigue usando el Core heredado
(`scripts/local-demo.mjs`), que valida las sesiones contra el Amplify de
Fidelity. Al migrar el login de Fidelity a Core, `--core-auth` pasa a ser el
predeterminado. Para detener el Auth de Core, ejecuta `npm run local:stop` en
koda-core.

**Si Core no está o se cae.** `--core` y `--core-mock` reutilizan el Core o el
simulado que ya ocupe el puerto 3100, aunque lo haya levantado Menu. Si Core no
responde en 30 segundos al arrancar, o deja de responder con la app abierta, el
simulado toma su lugar en el mismo puerto sin reiniciar Next. Al cambiar hay
que volver a iniciar sesión en Menu; Fidelity conserva su sesión de Amplify.

### Remoto

```bash
pnpm remote:check
FIDELITY_URL=https://app.fidelity.holakoda.com KODA_CORE_URL=https://… pnpm remote:check
```

Comprueba que el entorno desplegado esté arriba: Fidelity responde en `/` y
sirve `/login`, y Core responde `GET /v1/me` con 401 sin sesión. Sin
`KODA_CORE_URL` solo revisa Fidelity. Sale con error si algo no responde. No
hace pruebas de seguridad; esas las revisa Raúl aparte.

### `pnpm dev`

Sin `AMPLIFY_BACKEND_URL`, Prisma usa `DATABASE_URL` y las páginas públicas se
pueden revisar en http://localhost:3000. El inicio de sesión, el alta y la
carga de archivos necesitan el backend de Amplify: usa `pnpm local:dev`.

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
`FID_LOCAL_DEMO_PASSWORD`. `pnpm local:dev` fija `NEXT_PUBLIC_BASE_URL` y
siembra los perfiles; también puedes ejecutar `pnpm demo:seed` en otra terminal
con Amplify local arrancado. La preparación conserva el progreso que ya exista.

En `/login`, **Demos** abre directamente los perfiles Administrador, Sellador,
Cliente y **Alta nueva** (`alta.demo@example.com`). Alta nueva vuelve a un
admin sin negocio en el primer paso del alta cada vez que se elige; el negocio
que creó se elimina si no tiene otros miembros. El negocio demo arranca con cuatro tarjetas. **Eventos**, en el panel
del administrador demo, permite simular cambios de plan y avisos del mes Pro.

### Core compartido con Menu

`pnpm local:dev --core` levanta Fidelity en el puerto 3000 y Amplify en el 3002, con PostgreSQL y Mailpit locales. Después siembra las cuentas en Amplify y arranca `../koda-core` en el puerto 3100, salvo que ya haya un Core o un simulador ahí. Puedes indicar otro checkout con `KODA_CORE_CHECKOUT`. Si no encuentra Core, si Core termina o no responde `/health` en 30 segundos, o si deja de responder con la app abierta, avisa y usa el simulador de Fidelity en el mismo puerto, sin reiniciar la app (ver «Si Core no está o se cae»). Menu (puerto 3001) usa el mismo Core o simulador.

Usa el mismo valor para `FID_LOCAL_DEMO_PASSWORD` y la contraseña demo de Menu. La siembra conserva las tarjetas y la suscripción del negocio de prueba al cambiar su ID a `demo-negocio`. Genera `.local/core-demo-subjects.json` como respaldo para proveedores locales que omitan el correo de la sesión.
