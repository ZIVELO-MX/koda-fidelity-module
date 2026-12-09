# Entorno local de Koda Fidelity

Usa Node.js 22, pnpm 11, la CLI de Supabase y Docker en ejecución. La primera
instalación descarga dependencias e imágenes públicas. Los flujos de la app
usan PostgreSQL, Auth y Storage locales. Si usas Colima u otra VM para
Docker, trabaja en un directorio compartido con la VM para que Supabase
pueda montar la plantilla de recuperación.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm local:dev
```

Abre http://localhost:3000. El comando arranca Supabase, obtiene las claves de
la instancia local, aplica las migraciones de Prisma y prepara un negocio,
una tarjeta de dos sellos y un operador de ejemplo. Pasa las variables a la
app en el entorno del proceso. Las claves y URLs remotas que ya tengas en
archivos locales no reemplazan las conexiones de Supabase y Prisma del comando.

- Operador de ejemplo: `operator.local@dev.invalid` / `KodaLocal123!`.
- Alta de cliente: http://localhost:3000/join/card-local-fidelity.
- Bandeja de correo de Supabase Auth: http://127.0.0.1:55434.

`pnpm local:setup` prepara el entorno sin arrancar Next.js. La preparación es
repetible y conserva las inscripciones y los movimientos existentes. Detén
Next.js con Ctrl+C y ejecuta `supabase stop` para detener los contenedores
conservando los datos locales. Para reconstruir el proyecto local desde cero,
usa `supabase stop --no-backup` antes de `pnpm local:setup`. La opción
`--no-backup` elimina los datos del proyecto local.

## Propuesta: simulación de eventos en el panel

El menú flotante **Demos** ya permite elegir un perfil de prueba. Reutilizar su
patrón visual en el panel autenticado para un menú **Eventos**, con una opción
por escenario y un estado pendiente mientras se aplica. Ejecutar sobre el
negocio de la sesión actual, conservando el perfil que está viendo el panel.

| Evento | Cómo forzarlo en local | Resultado esperado |
| --- | --- | --- |
| **Pro → Lite** | Partir de un negocio demo con acceso efectivo Pro y aplicar Lite sin acceso Pro incluido mediante el servicio de suscripciones. | Actualizar el acceso y las tarjetas según Lite. Mostrar el aviso de cambio de plan en la barra lateral. |
| **Lite → Pro** | Partir de acceso efectivo Lite y aplicar Pro mediante el mismo servicio. | Actualizar el acceso a Pro y mostrar el aviso de cambio en el sentido inverso. |
| **El mes Pro está por terminar** | Preparar una suscripción Lite con Pro incluido y fijar el fin dentro de los próximos siete días, con la zona horaria del negocio. | Mostrar el aviso en Panel y conservar el acceso Pro. |
| **El mes Pro terminó** | Usar la misma suscripción demo y fijar el fin en el día anterior según la zona horaria del negocio, bajo la política manual vigente. | Mostrar el aviso de que terminó. El acceso sigue en Pro hasta aplicar un cambio de plan. |
| **Aviso de un cambio anterior** | Preparar una transición histórica elegible y usar el flujo de `notify-plan-change` para registrar el aviso. | Mostrar el aviso en la barra lateral con el plan efectivo actual. La suscripción conserva su estado. |

Para el primer escenario, el servicio registra `previousPlan: "PRO"` y
`effectivePlan: "LITE"` en `BillingAuditEvent`. Al refrescar el panel, su
layout comprueba que la auditoría corresponde al plan efectivo actual y que
es posterior a `planChangeNoticeSeenAt` del usuario. Así se prueba el aviso
real dentro de la app, incluido marcarlo como visto. La entrega por correo
queda fuera de este escenario. Si más adelante se prueba correo, usar
Mailpit como destino local.

Validar en el servidor las mismas condiciones de `localDemoEnabled()` y
origen local que usa el menú actual. Limitar las operaciones a negocios
sembrados de demostración y a sus administradores. Resolver el negocio en
servidor desde la sesión y aceptar únicamente escenarios predefinidos. Usar
una clave de idempotencia por ejecución y disponer de un restablecimiento
del negocio demo para repetir cada escenario con el mismo estado de partida.
Al validar, comprobar que volver a cargar el panel conserva el cambio y que
marcar el aviso como visto lo oculta para ese usuario. Preparar un segundo
negocio de prueba para verificar que sus datos y avisos quedan intactos.

Referencias de implementación:
[menú Demos](../components/auth/local-demo-menu.tsx),
[servicio de suscripciones](../lib/account-lifecycle.ts),
[avisos de cambio de plan](../lib/plan-change-notice.ts) y
[flujo de aviso manual](fidelity-admin-cli.md).

## Pruebas

```sh
pnpm exec playwright install chromium
pnpm local:test
```

Detén el servidor de desarrollo si está usando el puerto 3000. El comando
prepara Supabase, compila la app y ejecuta las pruebas de Playwright con una
instancia de Next.js en modo producción. Crea clientes distintos para que
puedas repetirlo con la misma base. Las pruebas cubren alta, sesiones
separadas de cliente y operador, sellado idempotente, canje, avatares privados y recuperación de correo en Mailpit.

## Integraciones

| Integración | En local | Para validar el proveedor |
| --- | --- | --- |
| PostgreSQL, Auth por correo y Storage | Supabase en Docker | Credenciales del proyecto de destino al desplegar |
| Correo de Supabase Auth | Mailpit captura los mensajes | Configuración de entrega real de correo |
| SMTP de la aplicación | El envío SMTP directo queda desactivado. Las operaciones de Auth que entregan por Mailpit siguen disponibles. | Credenciales SMTP para el reenvío de invitaciones a cuentas existentes |
| OAuth de Google | Usar el alta y la sesión por correo | Cliente OAuth y redirecciones registradas |
| Apple y Google Wallet | Emisión desactivada con la configuración local | Certificado o credenciales del emisor y validación con cada proveedor |
