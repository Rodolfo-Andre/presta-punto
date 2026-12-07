# Tareas 007: Sistema de diseño, estructura y modo oscuro

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Definir tokens de aplicación y preset de PrimeNG; actualizar la guía de interfaz | frontend | Hecha |
| 2 | Aplicar tokens, contenedores y espaciado a todas las pantallas | frontend | Hecha |
| 3 | Reestructurar las features por componentes, servicios, modelos y validadores | frontend | Hecha |
| 4 | Implementar el modo claro/oscuro con persistencia | frontend | Hecha |
| 5 | Verificar `build`, `lint`, unitarias y revisión visual | qa | Hecha |

## Avance de la tarea 1 (bloque de rediseño visual)

- `docs/UI_GUIDELINES.md`: paleta verde, tokens, tipografía, radios, sombras, espaciado, clases semánticas y reglas de modo oscuro.
- `web/src/app/core/theme/presta-punto-preset.ts`: preset `PrestaPunto` sobre Aura con escala verde 50–950, foco, formularios, botones, tablas, diálogos, tags, mensajes, toasts y menús.
- `web/src/app/app.config.ts`: usa `PrestaPuntoPreset` y deja `darkModeSelector: 'none'` para la tarea 3.
- `web/src/styles.css`: `@theme inline` con tokens `--app-*` y clases semánticas (`app-page-*`, `app-card*`, `app-field`, `app-label`, `app-alert`, `app-empty`, `app-table-*`, `app-stat-*`, `app-chart-*`, `app-dialog-*`, `app-login-*`).
- Pantallas y diálogos: sin anchos de diálogo ni colores inline; patrones repetidos reemplazados por clases semánticas.
- `report-chart.ts`: la paleta resuelve `light-dark()` en un elemento real antes de entregar el color a Chart.js; respaldos alineados a la paleta verde y Vigente en azul informativo.
- Verificación: `npm run lint` limpio, `npm run build` correcto, `npm test -- --watch=false` con 211/211 y revisión visual con Playwright en dashboard, listado de préstamos, diálogo de alta y acceso.

## Avance de la tarea 2 (estructura de features)

- Cada feature quedó dividida en `components/`, `models/`, `services/` y `validators/`; `utils/` en loans, payments y reports; `testing/` en payments.
- Archivos movidos con `git mv` para conservar el historial (55 archivos) e imports relativos actualizados (especificadores sin extensión `.ts`).
- `docs/ARCHITECTURE.md`: estructura de feature documentada y regla de reutilización entre features.
- Verificación: `npm run build` correcto, `npm run lint` limpio y `npm test -- --watch=false` con 211/211.

## Avance de la tarea 3 (modo claro/oscuro)

- `web/src/app/core/theme/theme.service.ts`: señal de tema, `toggle`/`setTheme`, clase `.app-dark`, `color-scheme`, persistencia en `localStorage['prestapunto-theme']` y seguimiento de `prefers-color-scheme` solo sin preferencia manual.
- `web/src/index.html`: script mínimo que aplica el tema antes del primer render y `meta color-scheme`.
- `web/src/app/app.config.ts`: `darkModeSelector: '.app-dark'` y arranque del servicio.
- `web/src/app/core/layout/app-topbar.component.ts`: botón sol/luna con `aria-label` de la acción.
- `web/src/styles.css`: variante `dark` de Tailwind, tokens oscuros de superficie y estados con `light-dark()`.
- `web/src/app/features/reports/utils/report-chart.ts` y dashboard: la paleta de Chart.js se relee al cambiar el tema.
- `web/src/app/core/theme/theme.service.spec.ts`: pruebas de persistencia, clase y alternancia.
- `docs/UI_GUIDELINES.md`: sección 3.2 y cabecera actualizadas.
- Ajuste detectado en la revisión: el tag `contrast` de Aura se pintaba con fondo blanco en oscuro; el preset lo cambia a un chip neutro oscuro (`surface-700`) para no romper la jerarquía.
- Verificación: `npm run build` correcto, `npm run lint` limpio, `npm test -- --watch=false` con 213/213 y revisión visual con Playwright en ambos modos (dashboard, préstamos, personas, reportes, catálogos, diálogo de préstamo con calendario, login y móvil).

## Ajustes de la revisión visual

- Barra superior fija: `app-topbar` usa `position: fixed` (`z-30`) y `app-layout` reserva 4rem (`pt-16`), de modo que el header no se pierde al hacer scroll sin desplazar el contenido inicial. Verificado con Playwright en escritorio (préstamos, dashboard, personas, reportes y catálogos), móvil (el menú lateral y su fondo quedan por encima), diálogos (la máscara cubre el header) y login (sin topbar ni espacio reservado).

## Defectos reportados por QA

- 2026-12-06: en Préstamos y Personas el selector de filas por página aparecía duplicado (campo «Filas» en la barra de filtros) y el desplegable del paginador no tenía opciones, por lo que mostraba «No hay resultados» y generaba scroll dentro de la tarjeta. Se retiró el campo duplicado y se habilitaron las opciones 10/20/50 en el paginador; los desplegables del paginador se abren ahora en `body` (`paginatorDropdownAppendTo`) en todas las tablas. Verificado con Playwright en Personas, Préstamos y Catálogos.

## Veredicto del reviewer

Aprobado (2026-12-06). Revisión de solo lectura sobre los tokens, el preset, el layout, la estructura por feature y el modo oscuro:

- Identidad visual: verde de marca con escala 50–950 en navegación, acciones principales y acentos; estados con su semántica (info, danger, success, secondary) y sin colores sueltos en componentes.
- Tokens: `docs/UI_GUIDELINES.md` es la fuente; Tailwind 4 los expone con `@theme inline` y PrimeNG los consume mediante el preset `PrestaPunto` sobre Aura.
- Estructura: 55 archivos movidos con `git mv` a `components/`, `models/`, `services/`, `validators/`, `utils/` y `testing/`; refactor puro sin cambios de lógica ni de nombres de clases.
- Modo oscuro: clase `.app-dark`, `prefers-color-scheme` como valor inicial, persistencia en `localStorage`, script anti-parpadeo, contraste AA y gráficos que releen la paleta al cambiar el tema.
- Layout: barra superior fija sin tapar el contenido inicial; menú móvil y diálogos por encima; login intacto.
- Calidad: sin `any`, sin secretos, textos en español y nombres de código en inglés; `build`, `lint` y 213/213 unitarias correctos; revisión visual en ambos modos.
- Documentación: `docs/UI_GUIDELINES.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` y `docs/CHANGELOG.md` actualizados.
