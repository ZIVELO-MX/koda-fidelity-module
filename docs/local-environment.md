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

## Simulación de eventos en el panel

Entra como **Administrador** desde el menú flotante **Demos**. En el panel
encontrarás **Eventos** en la esquina inferior derecha. Cada opción se aplica
al negocio local del perfil con el que entraste.

| Evento | Cómo forzarlo en local | Resultado esperado |
| --- | --- | --- |
| **Pro → Lite** | Partir de un negocio demo con acceso efectivo Pro y aplicar Lite sin acceso Pro incluido mediante el servicio de suscripciones. | Actualizar el acceso y las tarjetas según Lite. Mostrar el aviso de cambio de plan en la barra lateral. |
| **Lite → Pro** | Partir de acceso efectivo Lite y aplicar Pro mediante el mismo servicio. | Actualizar el acceso a Pro y mostrar el aviso de cambio en el sentido inverso. |
| **El mes Pro está por terminar** | Preparar una suscripción Lite con Pro incluido y fijar el fin dentro de los próximos siete días, con la zona horaria del negocio. | Mostrar el aviso en Panel y en Notificaciones. Se conserva el acceso Pro. |
| **El mes Pro terminó** | Usar la misma suscripción demo y fijar el fin en una fecha pasada, bajo la política manual vigente. | Mostrar el aviso en Panel y en Notificaciones. El acceso sigue en Pro hasta aplicar un cambio de plan. |
| **Aviso de un cambio anterior** | Preparar una transición histórica elegible y usar el flujo de `notify-plan-change` para registrar el aviso. | Mostrar el aviso en la barra lateral con el plan efectivo actual. La suscripción conserva su estado. |
| **Estadísticas de prueba** | Reemplazar los clientes y la actividad de Koda Local por escenarios con fechas relativas a su zona horaria. Conserva tarjetas, equipo, plan y la membresía del cliente demo, sin historial. Agrega la tarjeta «Visitas de prueba». Detalle: [SDD](sdd/1.3.0-estadisticas-de-prueba.md). | El aviso trae **Ver Estadísticas**, que abre el último mes cerrado: 120 sellos, 15 tarjetas llenadas y 15 canjes, +20 %, +25 % y +25 %, y 7 días para llenar una tarjeta. Repetir la carga da las mismas cifras. |
| **Restablecer escenario** | Aplicar Pro al negocio demo y marcar sus avisos actuales como vistos para este perfil. | Volver a un punto de partida con Pro y sin avisos de cambio pendientes para ese perfil. Se conserva el historial y los datos de clientes. |

Para el primer escenario, el servicio registra `previousPlan: "PRO"` y
`effectivePlan: "LITE"` en `BillingAuditEvent`. Al refrescar el panel, su
layout comprueba que la auditoría corresponde al plan efectivo actual y que
es posterior a `planChangeNoticeSeenAt` del usuario. Así se prueba el aviso
real dentro de la app, incluido marcarlo como visto. La entrega por correo
queda fuera de este escenario. Si más adelante se prueba correo, usar
Mailpit como destino local.

El servidor valida `localDemoEnabled()`, el origen local y que la sesión
corresponda al administrador sembrado de Koda Local. Cada ejecución tiene
una clave de idempotencia y sus cambios se guardan en una sola transacción.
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
instancia de Next.js en modo producción. La prueba de **Eventos →
Estadísticas de prueba** corre al final con `next dev`, porque ese menú solo
existe en desarrollo. Crea clientes distintos para que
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
