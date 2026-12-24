# Koda Fidelity — Arquitectura

> Estado documentado desde `dev` como versión `1.2.0` en desarrollo. `main`
> representa la versión estable `1.1.0`; `1.1.x-patch` recibe correcciones de
> producción.

## Resumen

Koda Fidelity es un módulo SaaS de tarjetas de fidelidad digitales para negocios pequeños. El negocio crea tarjetas, comparte un QR o link de alta, y el cliente consulta sus tarjetas digitales desde web. El equipo del negocio puede sellar o canjear recompensas desde el dashboard.

La aplicación está construida con Next.js App Router. La UI vive en `app/` y `components/`; la persistencia de negocio usa Prisma sobre la base PostgreSQL de AWS Amplify; la autenticación y sesiones usan Amplify Auth con cookies. Desde `1.3.0` la app se publica solo en Amplify; la versión con Supabase y Vercel se conserva en la [versión histórica](https://github.com/ZIVELO-MX/koda-fidelity-module/tree/134b1186452ddc3d3e0e557cdde6ed2565acbbd0).

## Versiones y ramas

| Versión | Rama | Estado | Alcance |
| --- | --- | --- | --- |
| `1.0.0` | historial de `main` | MVP histórico | Dashboard base, tarjetas, clientes, QR, join flow, scan, portal cliente, Google OAuth/magic link, caducidad y guards. |
| `1.1.0` | `main` | Estable en producción | Multiusuario con roles, equipo, UX móvil, archivado/restauración, recompensas sorpresa, QR imprimible/PDF, personalización de tarjetas y polish responsive. |
| `1.1.x` | `1.1.x-patch` | Parches de producción | Hotfixes para `main`; cada versión publicada se sincroniza también hacia `dev`. |
| `1.2.0` | `dev` | En desarrollo | Siguiente ciclo de funcionalidades; Wallets, landing comercial, permisos avanzados, auditoría y mejoras de autenticación siguen pendientes. |

## Capas

| Capa | Ubicación | Responsabilidad |
| --- | --- | --- |
| Rutas y layouts | `app/` | App Router, páginas server/client, API Routes, metadata y OG images. |
| Componentes | `components/` | UI compartida, dashboard, auth, scanner y primitives de shadcn/ui. |
| Dominio y helpers | `lib/` | Sesión de Amplify Auth, almacenamiento S3, Prisma client, guards, OpenAPI, helpers de tarjetas. |
| Datos | `prisma/`, `migrations/` | Schema de Prisma y migraciones SQL de Amplify. |
| Operación | `scripts/` | Migraciones de Amplify, base de pruebas local y CLI de soporte para planes y cuentas. |
| Tests | `lib/__tests__/`, `components/**/__tests__/`, `e2e/` | Unit, integración, componentes y flujos Playwright. |
| Documentación | `docs/`, `plans/`, `roadmap.md` | Stack, auth, email, changelog, arquitectura, planes técnicos y roadmap. |

## Modelo de Datos

El modelo central está en `prisma/schema.prisma`.

- `Business`: negocio propietario de tarjetas. Guarda marca, logo, email, nickname, datos de contacto, `iconName` y `stampIconName`.
- `User`: colaborador autenticado del negocio. Pertenece a un `Business` y tiene rol `admin` o `sellador`.
- `LoyaltyCard`: tarjeta de fidelidad. Pertenece a un negocio, define recompensa, sellos requeridos, color, íconos, estado activo y caducidad.
- `Customer`: cliente inscrito a una tarjeta. Guarda email opcional, progreso de sellos y estado activo.
- `MilestoneReward`: recompensa sorpresa configurable para una tarjeta, asociada a un número de sello, probabilidad e ícono.
- `CustomerMilestoneClaim`: recompensa sorpresa obtenida por un cliente, conservada como historial independiente del ciclo actual.
- `StampLog`: historial de eventos de sellado/canje por cliente.

Las relaciones usan cascada desde `Business` hacia `User` y `LoyaltyCard`, y desde `LoyaltyCard` hacia `Customer`.

## Autenticación y Autorización

Amplify Auth maneja registro con correo y contraseña, login, recuperación de contraseña y sesiones. Google aparece desactivado. `lib/current-auth-user.ts` lee la sesión de la cookie con `getAmplifyUser()`.

La aplicación no autoriza directamente por metadata editable del usuario. El acceso de negocio se resuelve en `lib/api-utils.ts` con `getBusinessFromSession()`, que toma el identificador autenticado de Amplify Auth y busca el `User` interno con su `Business`.

Koda Core guarda quién pertenece a cada negocio y con qué rol. `lib/core-membership.ts` lo copia a `User` en cada petición, antes de leerlo. Un cambio en Core tiene efecto en la siguiente petición, y sin respuesta de Core no hay acceso.

Los roles se aplican con `requireRole()`:

- `admin`: administra marca, configuración, tarjetas, clientes y equipo.
- `sellador`: accede a operación diaria como escaneo/sellado y datos necesarios del negocio.

`proxy.ts` protege rutas bajo `/dashboard`, excepto `/dashboard/my-cards`, que funciona como portal de cliente.

## Rutas Principales

### Públicas

- `/`: landing pública.
- `/login` y `/signup`: autenticación. Signup puede quedar cerrado con `INVITE_ONLY=true`.
- `/join/[cardId]`: alta del cliente a una tarjeta.

### Dashboard

- `/dashboard`: home del negocio.
- `/dashboard/cards`: tarjetas activas, filtros y acciones.
- `/dashboard/cards/archived`: tarjetas archivadas/restaurables.
- `/dashboard/cards/[id]`: detalle, QR inline y clientes de la tarjeta.
- `/dashboard/customers`: tabla de clientes sorteable y filtrable.
- `/dashboard/qr-codes`: QR por tarjeta.
- `/dashboard/scan`: escáner de sellado/canje.
- `/dashboard/branding`: marca, logo e íconos predeterminados.
- `/dashboard/settings`: datos del negocio.
- `/dashboard/team`: colaboradores y roles.
- `/dashboard/docs`: documentación interna en layout de dashboard.
- `/dashboard/my-cards`: portal de tarjetas del cliente.

### API

- `/api/cards`, `/api/cards/[id]`, `/api/cards/[id]/restore`
- `/api/customers`, `/api/customers/[id]`
- `/api/stamps`
- `/api/join`
- `/api/dashboard/stats`
- `/api/business`
- `/api/users` (lectura), `/api/users/[id]`
- `/api/my-cards/[customerId]`
- `/api/openapi` (solo administradores)

## Flujos Clave

### Alta de negocio

Un usuario de negocio se registra en `/signup` si `INVITE_ONLY` no lo cierra. El alta guiada crea o vincula `Business` y `User{role: admin}`.

### Invitación de colaborador

Un admin invita desde `/dashboard/team` y comparte un enlace a `/invitacion`. El enlace sirve una vez, vale 7 días y solo lo acepta la cuenta con el correo invitado. Las invitaciones viven en Koda Core.

### Alta de cliente

El cliente entra a `/join/[cardId]`. Si la tarjeta está activa y no vencida, se crea o consulta `Customer` vinculado a la cuenta de la sesión. Tener el mismo correo no basta para ver una tarjeta.

### Sellado y canje

El operador usa `/dashboard/scan`, ya sea por QR de cliente o búsqueda. `POST /api/stamps` valida sesión, negocio, tarjeta activa, caducidad y operación. Cada evento crea `StampLog` y actualiza `Customer.stamps`.

### Personalización de tarjeta

Las tarjetas pueden usar color, `iconName`, `stampIconName`, logo del negocio como ícono y preview normal/sellada. El negocio también define defaults desde Branding.

## Integraciones Externas

- AWS Amplify: hosting, Auth, base PostgreSQL y bucket S3 de avatares y logos. Las variables están en [variables de control](variables-de-control.md).
- Cloudflare: DNS/WAF planeado.
- Apple Wallet / Google Wallet: aplazados. Los botones muestran un aviso de función no disponible.

## Seguridad

- Las API routes centralizan errores con `handleApiError()`.
- Las operaciones de negocio dependen de `getBusinessFromSession()` y no de parámetros enviados por cliente.
- Los permisos por rol se validan server-side.
- El portal de cliente y el dashboard comparten prefijo `/dashboard`, pero la protección de `proxy.ts` distingue `/dashboard/my-cards`.

## Testing y Calidad

El proyecto usa Vitest para unit/integration/component tests y Playwright para E2E.

Scripts relevantes:

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
pnpm e2e
```

El workflow de CI ejecuta instalación reproducible, generación de Prisma, lint,
typecheck y tests en `dev` y `main`.

`plans/` conserva planes técnicos ejecutados y pendientes; la deuda activa más
relevante es preparar el siguiente ciclo de producto.

## Estado de Release

`1.1.0` vive en `main` como versión estable de producción. La rama
`1.1.x-patch` se utiliza para hotfixes y `dev` contiene el siguiente ciclo
`1.2.0`; no debe tratarse como una versión liberada.

Gates recomendados antes de liberar cambios de `dev` a una futura versión estable:

- `pnpm typecheck`
- `pnpm test`
- `pnpm lint`
- `pnpm build`
- Validación manual de login admin, login sellador,
  sellado, archivado/restauración, recompensas sorpresa, QR/PDF y branding.
- Confirmar el estado del backend de Amplify y sus migraciones antes de
  publicar una nueva versión estable.
