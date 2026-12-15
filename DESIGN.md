---
name: Koda Fidelity
description: Programa de lealtad con sellos digitales para negocios locales, operado desde el mostrador.
colors:
  naranja-koda: "#FF6B35"
  naranja-koda-hover: "#E8552B"
  naranja-tostado: "#9A3412"
  durazno: "#FFF1E9"
  durazno-tinta: "#5A1F08"
  crema: "#FAFAF7"
  blanco: "#FFFFFF"
  arena: "#F5F4EE"
  arena-clara: "#F7F6F1"
  tinta: "#1C1B17"
  tinta-suave: "#5E5A51"
  linea: "#EBE9E0"
  linea-fuerte: "#D9D6C9"
  rojo-error: "#B91C1C"
typography:
  headline:
    fontFamily: "Switzer, Söhne, -apple-system, BlinkMacSystemFont, Segoe UI, ui-sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: "2rem"
  title:
    fontFamily: "Switzer, Söhne, -apple-system, BlinkMacSystemFont, Segoe UI, ui-sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.75rem"
  body:
    fontFamily: "Switzer, Söhne, -apple-system, BlinkMacSystemFont, Segoe UI, ui-sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  label:
    fontFamily: "Switzer, Söhne, -apple-system, BlinkMacSystemFont, Segoe UI, ui-sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: "1rem"
    letterSpacing: "0.05em"
  numeric:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontFeature: "tnum"
  accent-landing:
    fontFamily: "Playfair Display, Georgia, serif"
    fontWeight: 700
rounded:
  sm: "10px"
  md: "10px"
  lg: "14px"
  xl: "14px"
  2xl: "14px"
  3xl: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.naranja-koda}"
    textColor: "{colors.blanco}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.naranja-koda-hover}"
  button-primary-touch:
    backgroundColor: "{colors.naranja-koda}"
    textColor: "{colors.blanco}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.crema}"
    textColor: "{colors.tinta-suave}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "{colors.durazno}"
    textColor: "{colors.durazno-tinta}"
  button-destructive:
    backgroundColor: "{colors.rojo-error}"
    textColor: "{colors.blanco}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  input:
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "4px 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.xl}"
    padding: "24px"
  badge:
    backgroundColor: "{colors.naranja-koda}"
    textColor: "{colors.blanco}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  nav-item-active:
    textColor: "{colors.naranja-tostado}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  loyalty-card:
    rounded: "{rounded.3xl}"
    width: "384px"
---

# Design System: Koda Fidelity

## Overview

**Creative North Star: "El mostrador cálido"**

Koda Fidelity se usa de pie, junto a la caja, a veces con una mano y con un cliente esperando. El sistema está hecho para ese momento: superficies crema y grises cálidos que no cansan, tinta casi negra para leer de un vistazo, cifras alineadas en columna y un solo naranja que marca dónde se actúa. Todo lo demás se queda quieto para que sellar, canjear y revisar la actividad sean gestos rápidos y seguros.

La calidez viene del material, no del adorno. Los grises tiran a papel y madera, nunca a acero; el naranja Koda aparece en la acción principal y en el foco, y el color de cada negocio toma la identidad del panel sin tocar los botones ni los colores de estado. La única pieza con personalidad propia es la tarjeta de lealtad del cliente: su forma no cambia nunca y su piel es la del negocio.

Rechazos confirmados: grises fríos o azulados, degradados morados, tarjetas dentro de tarjetas y cifras inventadas. El razonamiento completo y las mediciones de contraste viven en `docs/design/design-system.md` y `docs/design/verificadores/`.

**Key Characteristics:**
- Superficies crema y grises cálidos, en claro y en oscuro.
- Un naranja de acción fijo (Naranja Koda) y un color de identidad por negocio.
- Switzer para toda la interfaz, JetBrains Mono tabular para cifras en columna.
- Destinos táctiles de 44px en navegación y en las acciones del mostrador.
- Movimiento corto con salida suave y respaldo completo para movimiento reducido.

## Colors

Una paleta cálida de dos naranjas: el de Koda para actuar y el del negocio para reconocerse, sobre crema y tinta tostada.

### Primary
- **Naranja Koda** (#FF6B35): fondo de los botones primarios (`--action`), de los controles seleccionados con fondo sólido y del contorno de foco. Hover y presión pasan a **Naranja Koda hover** (#E8552B). En oscuro, el primario de la interfaz se aclara a #FF7A47.
- **Naranja tostado** (#9A3412): texto e ícono del destino activo en la navegación (`--nav-active`), donde el naranja claro no alcanza contraste sobre fondo blanco. En oscuro sube a #FF9C73.

### Secondary
- **Durazno** (#FFF1E9) con **Durazno tinta** (#5A1F08): fondo de hover de los botones de contorno y de los elementos fantasma, y fondo de acento (`--accent`). En oscuro, #2A1810 con #FFE1CF.

### Neutral
- **Crema** (#FAFAF7): fondo de la aplicación (`--background`). En oscuro, #0D0C0A.
- **Blanco** (#FFFFFF): tarjetas, menús emergentes, barra lateral y el texto sobre el Naranja Koda. En oscuro, las superficies pasan a #1A1814.
- **Arena** (#F5F4EE) y **Arena clara** (#F7F6F1): superficies secundarias (`--secondary`) y atenuadas (`--muted`). En oscuro, ambas son #221F1A.
- **Tinta** (#1C1B17): texto principal. **Tinta suave** (#5E5A51): texto secundario, descripciones y marcadores de posición. En oscuro, #FAFAF7 y #CBC6B9.
- **Línea** (#EBE9E0): bordes y separadores. **Línea fuerte** (#D9D6C9): borde de campos (`--input`). En oscuro, #2F2B25 y #3D3830.
- **Rojo error** (#B91C1C): acciones destructivas y errores de campo. En oscuro, #F87171 con texto #0D0C0A.

### Named Rules
**La regla de los dos naranjas.** El botón primario siempre es Naranja Koda con texto blanco, en claro, en oscuro y con la marca de cualquier negocio. El color del negocio entra por `derivarMarca` (`lib/color-marca.ts`) y solo reemplaza `--primary`, `--ring`, `--sidebar-primary` y `--chart-1`, con su color de texto calculado por contraste.

**La regla del verde es verde.** Los colores de estado (éxito, aviso, error, información) nunca se tiñen con el color del negocio. Lo que requiere una decisión va en ámbar, no en rojo.

## Typography

**Interfaz:** Switzer (pesos 400 a 700, servida localmente), con respaldo `Söhne, -apple-system, BlinkMacSystemFont, Segoe UI, ui-sans-serif`. Geométrica y cálida, sin caer en lo redondeado.
**Cifras:** JetBrains Mono con `font-variant-numeric: tabular-nums` (clases `.num` y `.tabular`), solo para números que se comparan en columna.
**Acento de marketing:** Playfair Display 700 itálica, solo en la landing (`.landing-acento`), de una a tres palabras.

### Hierarchy
- **Headline** (700, 1.5rem, interlínea 2rem): título de cada pantalla del panel (`DashboardPageHeader`), con `text-balance`.
- **Title** (600, 1.125rem, interlínea 1.75rem): títulos de diálogo y de confirmación. Los estados vacíos usan el mismo tamaño en peso 500 con tracking cerrado; los títulos de tarjeta, peso 600 al tamaño del texto que los rodea.
- **Body** (400, 0.875rem, interlínea 1.25rem): el tamaño de trabajo del panel; descripciones en Tinta suave. Los campos usan 1rem en móvil para evitar el zoom y bajan a 0.875rem desde `md`.
- **Label** (600, 0.75rem, mayúsculas, tracking 0.05em): solo etiquetas de grupo en la navegación; las etiquetas de campo van en Body.
- **Numeric** (JetBrains Mono tabular): cifras de métricas, sellos y tablas.

**La regla del acento fuera del panel.** Playfair no entra nunca en botones, párrafos, etiquetas ni pantallas del panel.

## Layout

Rejilla de Tailwind 4 con sus cortes por defecto (640, 768, 1024 y 1280px) y un ritmo de espaciado en múltiplos de 4px. La barra lateral mide 256px abierta y 64px colapsada; en móvil la navegación pasa a una barra inferior con destinos en columna (ícono sobre texto). El encabezado de página apila título y acciones en móvil y los separa en fila desde 768px. Las tarjetas llevan 24px de relleno y 24px entre sus bloques. El contenido del panel entra con un desplazamiento de 4px en 220ms.

**La regla del pulgar.** Ningún destino de navegación, acción del mostrador ni campo mide menos de 44px de alto (`min-h-11`, botón por defecto, `touch`), y ningún control baja de 40px. El escáner se opera de pie y a veces con una sola mano.

## Elevation & Depth

La profundidad es baja: el panel se ordena con bordes cálidos de 1px y superficies tonales, y las sombras solo separan lo que flota. Las sombras son cálidas: se proyectan con la tinta (`rgba(28,27,23,…)`), no con negro, y reemplazan la escala de Tailwind con los mismos nombres.

**Shadow Vocabulary**
- `shadow-xs` (`0 1px 0 rgba(28,27,23,.04)`): campos y botones de contorno, apenas un asiento.
- `shadow-sm` (`0 1px 2px rgba(28,27,23,.06), 0 1px 0 rgba(28,27,23,.03)`): tarjetas.
- `shadow-md` (`0 4px 12px rgba(28,27,23,.08), 0 1px 2px rgba(28,27,23,.04)`): menús, popovers y el hover de las tarjetas de métricas.
- `shadow-lg` (`0 12px 32px rgba(28,27,23,.12), 0 2px 4px rgba(28,27,23,.04)`): diálogos.
- `shadow-xl` (`0 24px 64px rgba(28,27,23,.16), 0 4px 12px rgba(28,27,23,.08)`): la tarjeta de lealtad, el único objeto que se presenta como pieza física. En oscuro, además, un anillo blanco al 10%.

**La regla del foco que se ve.** Todo lo enfocable lleva un contorno de 2px en `--ring` con 2px de separación y un anillo interior oscuro de 1px (`rgba(28,27,23,.55)`), porque el naranja solo queda en 2.84:1 sobre superficie clara. Nunca se quita.

## Shapes

La escala de radios es 4, 6, 8, 10, 14, 18, 24 y 999, y todo lo que se dibuja cae en ella. Del radio base de 14px (`--radius`) salen dos niveles de trabajo: 10px (`sm` y `md`) para botones, campos, menús e ítems de navegación, y 14px (`lg`, `xl` y `2xl`) para tarjetas y estados vacíos. Los diálogos suben a 18px (`calc(var(--radius) + 4px)`), la tarjeta de lealtad usa 24px (`3xl`) e insignias, avatares y sellos son píldoras (`full`). Los bordes son de 1px en Línea; los campos usan Línea fuerte.

## Components

### Buttons
Directos y táctiles. Naranja Koda con texto blanco, 10px de radio y 44px de alto (`lg`, `touch` e `icon-lg` también miden 44px; `sm`, `icon` e `icon-sm`, 40px). Hover a Naranja Koda hover; al presionar baja a `scale(.97)` en 120ms `ease-out`, solo sin movimiento reducido; foco con el contorno global; deshabilitado al 45% de opacidad sin cambiar de tono. Variantes: contorno, el secundario del documento de diseño (Crema, borde Línea fuerte, texto Tinta suave, hover Durazno), secundario (Arena), fantasma (hover Durazno), destructivo (Rojo error, texto blanco, nunca solo en un diálogo: siempre con cancelar) y enlace (color del negocio, subrayado al pasar).

### Inputs
Etiqueta visible encima, siempre; el marcador de posición no hace de etiqueta. 44px de alto, como los botones, 10px de radio, borde Línea fuerte, fondo transparente. Foco con borde en `--ring` y halo de 3px al 50%. Error con `aria-invalid`, borde Rojo error y mensaje debajo del campo; el borde nunca comunica solo.

### Cards
Superficie Blanco, borde Línea, radio de 14px, `shadow-sm`, 24px de relleno y 24px entre bloques. Una tarjeta de listado con un solo destino funciona entera como enlace, con un solo foco y su llamada a la acción visible.

### Badges
Compactas y en píldora: radio completo, 2px por 8px de relleno, texto de 0.75rem en peso 500. La variante por defecto toma el color del negocio (`--primary`).

### Navigation
Barra lateral Blanco con borde Línea; ítems de 44px, radio de 10px, texto Tinta suave. El destino activo lleva `aria-current="page"`, fondo del color del negocio al 10% y texto Naranja tostado. Hover a Durazno. En móvil, barra inferior con el mismo estado activo.

### Empty states
Componente `Empty` sobre superficie de tarjeta con borde, ícono en caja Arena clara de 40px y radio de 14px, título que describe el resultado (1.125rem, peso 500) y, cuando ayudan, una descripción o una acción.

### Loyalty card (signature)
La tarjeta del cliente (`components/loyalty-card-preview.tsx`): 24px de radio, hasta 384px de ancho, `shadow-xl`. Su anatomía no cambia entre planes ni pantallas: cabecera con ícono o logo y negocio, fila de miembro, progreso, sellos en rejilla de cinco por dos, premio, QR y pie con vigencia. Lite pinta el color del negocio con el patrón de su categoría; Pro cambia solo el acabado. Los sellos nuevos entran en 250ms con la curva `cubic-bezier(0.23, 1, 0.32, 1)` y no se animan con movimiento reducido.

### Metrics
Etiqueta pequeña arriba, cifra en JetBrains Mono tabular y comparación debajo. Con densidad alta, sin caja: basta el aire y una línea.

## Do's and Don'ts

### Do:
- **Do** usar `bg-action` (Naranja Koda #FF6B35, texto blanco) para la acción principal de cada pantalla.
- **Do** dar 44px de alto (`min-h-11` o `size="touch"`) a todo destino de navegación y a las acciones del mostrador.
- **Do** poner las cifras comparables en `.num` o `.tabular` (JetBrains Mono, `tabular-nums`).
- **Do** marcar la navegación activa con `aria-current="page"` y `text-nav-active` (#9A3412).
- **Do** usar ámbar para lo que requiere una decisión y Rojo error solo para lo roto o destructivo.
- **Do** dar a cada animación su respaldo de `prefers-reduced-motion`, conservando solo opacidad y color.
- **Do** resolver los estados vacíos con `Empty`, ícono y un título que describa el resultado.

### Don't:
- **Don't** usar grises fríos o azulados, ni degradados morados.
- **Don't** anidar una tarjeta dentro de otra.
- **Don't** mostrar cifras, testimonios o logos inventados.
- **Don't** teñir los colores de estado con el color del negocio.
- **Don't** usar Playfair Display fuera de la landing.
- **Don't** quitar el contorno de foco (2px en `--ring` más el anillo interior de 1px).
- **Don't** usar el marcador de posición como etiqueta ni comunicar un error solo con el borde.
