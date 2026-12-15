<p align="center">
  <img src="public/short-logo.svg" alt="Koda Fidelity" width="120" height="120">
</p>

<h1 align="center">Koda Fidelity</h1>

<p align="center">Tarjetas de fidelidad digitales para pequeños negocios.</p>

<p align="center">
  <img src="https://img.shields.io/badge/release-v1.1.0-orange" alt="Release">
  <img src="https://img.shields.io/badge/patch-1.1.x--patch-blue" alt="Patch">
  <img src="https://img.shields.io/badge/hecho%20por-Zivelo-ff6b35" alt="Hecho por">
</p>

## Stack

| Capa        | Tecnología                  |
| ----------- | --------------------------- |
| Frontend    | Next.js 16 + Tailwind CSS 4 |
| UI          | shadcn/ui (new-york)        |
| Deploy      | AWS Amplify                 |
| DB          | PostgreSQL de Amplify       |
| ORM         | Prisma                      |
| Auth        | Amplify Auth                |
| Archivos    | S3 (integración de Amplify) |

## Pages

| Ruta                    | Descripción                          |
| ----------------------- | ------------------------------------ |
| `/`                     | Landing page                         |
| `/dashboard`            | Dashboard del negocio                |
| `/dashboard/cards`      | Tarjetas de fidelidad                |
| `/dashboard/cards/new`  | Crear tarjeta                        |
| `/dashboard/customers`  | Clientes                             |
| `/dashboard/branding`   | Personalización de marca             |
| `/dashboard/qr-codes`   | Códigos QR                           |
| `/dashboard/settings`   | Configuración del negocio            |
| `/join/[cardId]`        | Flujo para que clientes agreguen tarjeta |
| `/scan`                 | Escáner de sellado para empleados    |

## Desarrollo local

Consulta el [entorno de desarrollo](docs/development-environment.md) y las
[variables de control](docs/variables-de-control.md). La versión con Supabase y
Vercel se conserva en la rama `backup/supabase-vercel`.

## Scripts

```bash
pnpm dev       # Desarrollo
pnpm build     # Build producción
pnpm start     # Servir producción
pnpm lint      # Linter
```

## Documentación

Los docs están en `docs/` en español.

## Roadmap

Ver [`roadmap.md`](roadmap.md).

---

[Hecho por Zivelo](https://zivelo.dev)
