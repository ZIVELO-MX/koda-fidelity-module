# Auditoría de controles de tarjetas para 1.3.0

El paso «Tu primera tarjeta», «Crear tarjeta» y «Editar tarjeta» deben usar el mismo componente para cada operación compartida. Cada pantalla conserva sus reglas de guardado, plan y publicación. Esta propuesta cubre los controles de los formularios y todos los botones propios del recorrido de onboarding. La barra de navegación global y las páginas ajenas a estos flujos quedan para otra auditoría.

Código revisado en 1.3.0 y capturas de la rama temporal del PR #180. Se usaron cuentas, tarjetas y datos sintéticos en Supabase local y Chromium. La matriz conserva el estado de la auditoría original. La comparación muestra la implementación de esta rama.

## Antes y después

| Flujo | Antes | Después |
| --- | --- | --- |
| Onboarding | [Primera tarjeta](./01-onboarding.jpg) | [Patrón propio, acabado y color](./04-onboarding-despues.jpg) |
| Creación | [Opciones de creación](./02-crear.jpg) | [Crear tarjeta con los controles compartidos](./05-crear-despues.jpg) |
| Edición | [Opciones de edición](./03-editar.jpg) | [Editar tarjeta con los controles compartidos](./06-editar-despues.jpg) |

Las capturas son de Chromium con datos sintéticos. En el después, los tres flujos comparten meta de sellos, color de marca con campo HEX y cuentagotas, y selector de patrón y acabado. Crear y editar muestran estos controles en el formulario principal.

El patrón y el acabado se guardan por separado. Las miniaturas de patrón mantienen su aspecto al cambiar de acabado. Se puede usar el color de marca sin patrón o repetir el ícono de la tarjeta. «Ícono de la tarjeta» está disponible en Lite. Los patrones del catálogo y los acabados especiales requieren Pro. En Lite se conservan las elecciones Pro guardadas y se aplica lo que el plan permite. Las capturas se tomaron antes de retirar la etiqueta Pro de «Ícono de la tarjeta».

## Trazabilidad de controles de tarjeta

Las referencias de implementación son [Onboarding](../../../components/onboarding/alta.tsx), [Crear tarjeta](../../../app/dashboard/%28main%29/cards/new/page.tsx) y [Editar tarjeta](../../../components/dashboard/edit-card-form.tsx).

| Control | Onboarding | Crear | Editar | Propuesta |
| --- | --- | --- | --- | --- |
| Meta de sellos | Botones 5, 8, 10 y 12 | Botones 5, 8, 10, 12 y 15 | Mismas sugerencias que creación y valor existente | Extraer una selección única con el aspecto compacto del alta. Acordar opciones con el contrato existente y conservar valores históricos al editar. |
| Recompensa | «Recompensa», autoguardado | «¿Qué se lleva el cliente?», formulario | Campo con valor guardado | Reusar el campo y su etiqueta «Recompensa». Cada pantalla mantiene su momento de guardado. |
| Nombre | Usa «Club {nombre del negocio}» por defecto | Campo «¿Cómo se llama la tarjeta?» | Campo editable | Compartir el campo donde se ofrece edición. Dejar documentado el valor inicial que usa el alta. |
| Color de marca | Selector nativo y hex de lectura | Paleta, selector nativo y hex editable | Paleta similar con etiquetas y tamaños diferentes | Un solo selector. Adoptar paleta y hex editable del panel, con foco y selección visibles, y usar la misma validación. |
| Color del texto | `TextColorPicker` y aviso de contraste | Los mismos componentes | Los mismos componentes | Conservarlos y unificar etiquetas «Automático», «Claro» y «Oscuro» si se aprueba el ajuste de texto. |
| Ícono de tarjeta | `IconPicker`, sin pasar el logo | El mismo selector admite logo | El mismo selector admite logo | Conservar el componente y proporcionar la misma opción de logo en las pantallas donde el negocio ya tenga uno. Distinguir el nombre accesible de este selector del ícono de sello. |
| Ícono del sello | `IconPicker` | El mismo selector | El mismo selector | Reusar el mismo elemento con etiqueta propia. Incluye abrir, buscar, elegir, quitar y cerrar, con foco de regreso al botón. |
| Tema | Botones visibles con etiqueta Pro y previsualización | `select` nativo con «Color de marca» | `select` nativo con tema vigente | Adoptar un selector visual único que muestre una muestra, nombre y etiqueta Pro. Incluir «Color de marca» en las tres pantallas. La posibilidad de previsualizar un tema va separada del permiso de aplicarlo. |
| Vista previa | Tarjeta en vivo, progreso ilustrativo y muestra provisoria | La misma tarjeta con interruptor «A medias / Completa» | La misma tarjeta con interruptor similar | Mantener `LoyaltyCardPreview` y extraer el interruptor duplicado. Distinguir QR ilustrativo del QR publicado y mantener sincronizados el estado anunciado y el visible. |
| Volver | Navegación por pasos del alta | Enlace «Volver a tarjetas» | Botón visual con enlace al detalle | Reusar el tratamiento visual de enlaces de retorno cuando exista la función, conservando los destinos. |
| Acción principal | «Continuar» guarda el paso y avanza | «Publicar tarjeta» o «Guardar bloqueada» | «Guardar cambios», con confirmación si cambia la meta o la principal | Usar la misma variante primaria, foco y estado de carga. Conservar verbos y confirmaciones acordes al efecto. |
| Opciones adicionales | Los campos del alta están visibles | `details/summary` | `details/summary` duplicado | Compartir el bloque plegable entre crear y editar. El alta puede mostrar sus campos en línea con los mismos componentes. |
| Principal | No aparece | Casilla para marcar como principal | Casilla según plan y estado | Compartir la casilla y su descripción donde corresponde, con la confirmación vigente. |
| Descripción | No aparece | Campo opcional | Campo opcional | Compartir el campo secundario en crear y editar. |
| Vencimiento | No aparece | `ExpirationPicker` | `ExpirationPicker` | Mantener el mismo selector. Inventario interno: abrir, opciones rápidas, calendario, elegir o quitar fecha. |
| Sorpresas | No aparece | Añadir y quitar, seleccionar sello, premio, ícono y probabilidad | Los mismos controles duplicados | Extraer un editor de recompensas sorpresa. Mantener las restricciones y la configuración guardada durante la edición. |
| Aviso de tema Pro | Permite explorar durante el alta | Aviso ante un intento restringido | Aviso ante un intento restringido | Compartir selector y etiqueta Pro. Mostrar ayuda contextual y respetar las comprobaciones de backend. |

## Botones propios de onboarding

| Pantalla | Controles inventariados | Tratamiento propuesto |
| --- | --- | --- |
| Estado de carga y alta completada | Reintentar, Ir a tu panel | Variantes estándar de acción y enlace. |
| Introducción | Saltar introducción y avance de lámina | Primario para avanzar y secundario para saltar. Los indicadores de lámina muestran progreso. |
| Tu negocio | Opciones de categoría y Continuar | Conservar selección única y el botón de avance. No hay par directo registrado en los dos formularios de tarjeta. |
| Tu primera tarjeta | Presets de sellos, color, color del texto, dos selectores de ícono, opciones de tema y Continuar | Aplicar la matriz de componentes compartidos. |
| Tarjeta lista | Vista previa, avance y controles del estado de tarjeta guardada | Compartir la previsualización según el efecto y conservar la navegación del paso. |
| Origen | Opciones de respuesta, Saltar y Continuar | Mantener la misma presentación de selección única que en otros grupos de onboarding. |
| Plan | Continuar del resumen, intervalo anual/mensual, elegir plan, Saltar sin publicar, volver a tarjeta | Mantener las opciones de plan y su semántica de selección. La contratación sigue el procedimiento manual. |
| Solicitud de activación | Escribir a soporte, Copiar el texto, Ver el texto del correo | Conservar enlace, botón y divulgación según su función. Confirmar el resultado de copiar junto al control. |

## Ejemplos de la propuesta

**Tema de la tarjeta**. Encabezado común «Tema de la tarjeta». Cada opción muestra una muestra visual, el nombre y una etiqueta «Pro» cuando aplica. «Color de marca» es la primera opción. El valor seleccionado conserva borde y marca visible. Ejemplo de composición del mismo elemento en los tres flujos:

```tsx
<CardThemePicker
  themes={themes}
  value={card.themeId}
  onChange={setThemeId}
  canApplyPro={canApplyPro}
/>
```

El componente indica «Vista previa Pro» si el usuario puede explorar el acabado y todavía carece de autorización para aplicarlo. El formulario de la pantalla decide cómo guarda. La selección única funciona con Tab, flechas y Espacio. [Patrón de grupo de opciones de W3C](https://www.w3.org/WAI/ARIA/apg/patterns/radio/)

**Meta de sellos**. Un solo grupo «Sellos para la recompensa» con el número seleccionado, foco visible y una descripción del efecto. Al elegir 8, el progreso de la tarjeta se actualiza y la selección anunciada coincide con lo que se ve. Al editar se respeta la confirmación por ciclos abiertos. En onboarding se mantiene el autoguardado.

**Acciones principales**. Mismo color, alto, contraste de texto y posición relativa al formulario. Ejemplo de copias por efecto: «Continuar», «Publicar tarjeta», «Guardar bloqueada», «Guardar cambios». El estado de carga evita envíos repetidos y conserva un nombre accesible.

## Verificación y orden de implementación

1. Compartir **meta y tema**. Son las duplicaciones más visibles y su selección cambia la vista previa desde los tres formularios.
2. Compartir **color de marca y modo de vista previa**, y verificar la configuración de logo, íconos y contraste en el componente existente.
3. Unificar las **opciones avanzadas de crear y editar** y el tratamiento de los botones principales. Conservar los límites vigentes de acceso y guardado.

Para cada componente compartido, probar que los tres formularios importan el mismo componente. Probar selección por mouse y teclado, nombre accesible, foco, valor inicial, cambio en vista previa y guardado o rechazo según plan. Comparar escritorio y móvil, claro y oscuro, seleccionado, error, deshabilitado y guardando. En edición incluir una tarjeta anterior, con configuración guardada y ciclos abiertos. El primer PR de implementación debe referenciar esta matriz y aportar nuevas capturas. La revisión local llegó hasta la selección de controles y la vista previa en Chromium. El guardado, las restricciones por plan y la comparación móvil quedan como criterios de la implementación.
