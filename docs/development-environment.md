# Entorno de desarrollo

Desde `1.3.0` la app corre en AWS Amplify, con su base PostgreSQL y un bucket
S3. La identidad (inicio de sesión, registro, recuperación y sesión) vive en
Koda Core. Las variables que lee la app, sus valores y cuándo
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
pnpm local:dev              # Fidelity con Koda Core
pnpm local:dev --core-mock  # Fidelity con el Koda Core simulado
pnpm local:stop             # detiene Amplify y el simulado, y conserva los datos
```

`pnpm local:dev` necesita Docker, la AWS CLI con Amplify Gen 3 y
`AUTH_SECURITY_SECRET` (32 bytes o más) en `.env.development.local`; sin él no
se puede iniciar sesión:

```bash
printf 'AUTH_SECURITY_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env.development.local
```

Después, el comando arranca
`aws amplifygen3 local run`, que levanta en Docker el backend (gateway y
PostgreSQL) y Mailpit, aplica `migrations/` y abre Next.js en
http://localhost:3000. Cuando la app responde, arranca Koda Core y siembra los
perfiles demo con los IDs de sus cuentas.
`aws amplifygen3 local status` muestra los puertos del backend, la base y el
correo.

Amplify local no incluye S3. Sin `BUCKET_NAME`, los logos (del alta y del
editor de QR) no se guardan: el alta sigue sin logo y registra «No se pudo
guardar el logo del alta». La subida se valida en el preview.

**Koda Core en local.** Fidelity inicia sesión con Core, así que el comando
siempre lo levanta en `http://localhost:3100`: ejecuta `npm run local:dev` en
`../koda-core` (otro checkout con `KODA_CORE_CHECKOUT`), que levanta su propio
Auth (puerto 3110, con su Mailpit en el 8026), siembra las cuentas demo y escribe
sus IDs en `.local/core-demo-subjects.json`. Si ya hay un Core o un simulado en
el 3100, por ejemplo el que levantó Menu, lo reutiliza. Para detener el Auth de
Core, ejecuta `npm run local:stop` en koda-core.

**Core simulado.** Con `--core-mock`, o si Core no está, el comando levanta en
Docker el contenedor `koda-fidelity-core-mock` (`local/koda-core-mock/`). Imita
las rutas del contrato v1 de Auth de Koda Core (`docs/auth-contract.md` en
koda-core): sesión, registro, cambio de contraseña, `/v1/me`, alta y perfil del
negocio, activación de productos y `/v1/demo/reset`, con los mismos estados y
errores. Como Core local, solo acepta escrituras desde los orígenes de Fidelity y
Menu o desde un origen HTTP de loopback. Sin correo, los enlaces de verificación y
de cambio de contraseña aparecen en `docker logs koda-fidelity-core-mock`.
Guarda cuentas, negocios y sesiones en el volumen `koda-fidelity-core-mock-data`.
Usa los mismos IDs que Core para las cuentas demo (o los de
`local/koda-core-mock/demo-subjects.json` sin Core), así que Fidelity reconoce a
los mismos usuarios con cualquiera de los dos. No valida identidades reales, así
que solo escucha en loopback.

**Contraseña demo.** Las cuentas demo de Fidelity, Menu y Core usan `Koda1234!`.
Si `.env.development.local` tiene otro `FID_LOCAL_DEMO_PASSWORD`, ese gana y el
arranque lo avisa: quítalo para usar la común.

**Si Core no está o se cae.** Si Core no responde en 30 segundos al arrancar, o
deja de responder con la app abierta, el simulado toma su lugar en el mismo
puerto sin reiniciar Next. Al cambiar hay que volver a iniciar sesión en
Fidelity y en Menu.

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
pueden revisar en http://localhost:3000. El inicio de sesión necesita Koda Core,
y el alta y la carga de archivos el backend de Amplify: usa `pnpm local:dev`.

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

## Modo demo

`pnpm local:dev` fija `NEXT_PUBLIC_BASE_URL` y siembra los perfiles; también
puedes ejecutar `pnpm demo:seed` en otra terminal con Amplify local arrancado
(toma los IDs de `KODA_DEMO_SUBJECTS_FILE`, o los del simulado). La preparación
conserva el progreso que ya exista y el negocio de prueba `demo-negocio`.

En `/login`, **Demos** abre directamente los perfiles Administrador, Sellador,
Cliente y **Alta nueva** (`alta.demo@example.com`). Alta nueva vuelve a un
admin sin negocio en el primer paso del alta cada vez que se elige; el negocio
que creó se elimina si no tiene otros miembros, en Fidelity y en Core. El negocio
demo arranca con cuatro tarjetas. **Eventos**, en el panel del administrador
demo, permite simular cambios de plan y avisos del mes Pro, y cargar
[estadísticas de prueba](sdd/1.3.0-estadisticas-mvp.md#datos-de-prueba-y-cifras-esperadas),
que reemplazan los clientes y la actividad del negocio demo.

Menu (puerto 3001) usa el mismo Core o simulado.
