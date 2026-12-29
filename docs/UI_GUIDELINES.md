# Guía de interfaz — PrestaPunto

**Estado:** Aprobado
**Ubicación en el repo:** `docs/UI_GUIDELINES.md`

## 1. Propósito y reglas de uso

Este documento fija la identidad visual y los patrones de interfaz. Las skills de diseño trabajan **dentro** de esta guía, nunca por encima de ella.

- El agente `frontend` puede usar `frontend-design` para componer pantallas, pero no puede cambiar paleta, tipografía, densidad ni patrones definidos aquí (ver "Cómo se aplica `frontend-design`").
- El agente `reviewer` usa `web-design-guidelines` para auditar las pantallas y verifica además la lista de la sección 11.
- Cualquier cambio de diseño se hace primero en este documento (vía spec) y después en el código.

### Cómo se aplica `frontend-design`

La propia skill dice que, cuando el brief fija la dirección visual, se sigue al pie de la letra. Esta guía es ese brief.

**Se usa:**
- El proceso en dos pasos: plan corto antes de construir y autocrítica al final.
- Composición, jerarquía y wireframes ASCII dentro de los patrones de la sección 6.
- La guía de textos (verbos claros, errores útiles, mayúscula solo inicial).
- El piso de calidad: responsive, foco visible y respeto por el movimiento reducido.
- Su lista de vicios genéricos como referencia de qué evitar, siempre que no contradiga esta guía.

**No se aplica:**
- Elegir paleta o tipografías propias: los tokens de la sección 3 están fijados.
- "Tomar riesgos estéticos", héroes llamativos o animaciones de entrada.
- Radios, sombras o acentos distintos a los del tema.

Si hay conflicto, manda esta guía.

## 2. Principios

| Principio | Significado |
| --- | --- |
| Sobriedad | Es una herramienta financiera: sin adornos ni animaciones llamativas |
| Datos legibles | Las cifras y los estados se leen de un vistazo |
| Confianza | Las acciones que no se pueden deshacer piden confirmación y motivo |
| Consistencia | Un solo patrón por tipo de pantalla |
| Accesibilidad | Contraste, teclado y no depender solo del color |
| Móvil primero en lo básico | Consultar préstamos y registrar pagos debe funcionar bien en el teléfono |

## 3. Tema y tokens

La spec 007 sustituye dos decisiones de la versión anterior: el azul pasa a ser verde de marca y el modo único claro pasa a claro/oscuro. El resto de la guía se mantiene.

| Elemento | Definición |
| --- | --- |
| Librería de componentes | PrimeNG con preset propio **PrestaPunto**, basado en **Aura** |
| Utilidades | Tailwind CSS 4 con `tailwindcss-primeui` |
| Orden de capas CSS | `theme, base, primeng, components, utilities`: `primeng` va antes de `components` y `utilities` para que las utilidades de Tailwind sobrescriban PrimeNG sin `!important` |
| Color primario | Verde PrestaPunto; escala 50–950 declarada una sola vez en el preset. `500` (`#1A8059`) para acentos y `600` (`#14684A`) para botones y enlaces sobre blanco |
| Modo | Claro y oscuro. El sistema define el modo inicial y la persona puede cambiarlo desde la cabecera; la preferencia se guarda en `localStorage` (spec 007, tarea 3) |
| Tipografía | Inter autoalojada (400, 500, 600 y 700). Títulos en 600 con tracking `-0.015em`; cuerpo en 400 o 500 |
| Cifras | Siempre con `font-variant-numeric: tabular-nums` para que las columnas de montos se alineen |
| Escala de espaciado | Múltiplos de 4 px. Las pantallas usan clases semánticas (`app-page-stack`, `app-card-pad`, `app-form-grid`, `app-field`) que encapsulan la escala; no se usan valores arbitrarios (`p-[13px]`, `max-w-[400px]`) |
| Radios | `sm` 4 px, `md` 8 px para controles, `lg` 10 px para tarjetas y `xl` 14 px para diálogos |
| Sombras | `--app-shadow-card` y `--app-shadow-overlay`; no se inventan sombras por componente |
| Tokens de aplicación | `--app-canvas`, `--app-surface`, `--app-surface-muted`, `--app-text`, `--app-text-muted`, `--app-border`, `--app-brand`, `--app-brand-soft`, `--app-brand-strong`, `--app-success`, `--app-warning`, `--app-info` y `--app-danger` |

Los tokens viven en `web/src/styles.css` y en `web/src/app/core/theme/presta-punto-preset.ts`. Los componentes no declaran colores, fuentes, radios, sombras ni anchos de diálogo sueltos: usan las clases semánticas o los tokens.

### 3.1 Paleta verde

| Tonos | Valores |
| --- | --- |
| 50–100 | `#EFFAF4`, `#D7F3E2` |
| 200–300 | `#B0E5C8`, `#7BD3A6` |
| 400–500 | `#45BB83`, `#1A8059` |
| 600–700 | `#14684A`, `#12533D` |
| 800–950 | `#104333`, `#0D362A`, `#062019` |

El verde de marca no se usa para estados financieros: los estados conservan la semántica de la tabla siguiente.

### Colores de estado

El color nunca es la única señal: cada estado lleva siempre texto y un icono.

| Estado financiero | Color | Etiqueta |
| --- | --- | --- |
| Vigente | Azul informativo (info) | Vigente |
| Vencido | Rojo (danger) | Vencido |
| Cancelado | Verde de éxito (success) | Cancelado |
| Anulado | Gris (secondary) | Anulado |
| Pago vigente | Verde de éxito (success) | Vigente |
| Pago anulado | Gris (secondary) | Anulado |

### 3.2 Modo claro/oscuro

- La clase `.app-dark` en `<html>` activa los valores oscuros de los tokens; sin la clase se usa el modo claro.
- `ThemeService` (`web/src/app/core/theme/theme.service.ts`) guarda el modo en una señal, aplica la clase y ajusta `color-scheme`; la cabecera muestra un botón con sol o luna cuyo `aria-label` nombra la acción.
- El modo inicial sigue `localStorage['prestapunto-theme']`; si no existe, sigue `prefers-color-scheme`. La elección manual manda y se conserva.
- Un script mínimo en `index.html` aplica el tema antes del primer render para evitar parpadeo.
- En modo oscuro el primario de botones y enlaces es el verde `400`; el texto de contraste es oscuro (`surface-900`). El canvas usa `surface-950`, las tarjetas `surface-900` y los paneles atenuados `surface-800`.
- Los estados eligen su tono con `light-dark()`: `600` en claro y `400` en oscuro. El texto, los bordes y los estados de interacción salen de tokens de PrimeNG y cambian solos.
- La paleta de Chart.js se vuelve a leer cuando cambia el tema (`report-chart.ts`); el lienzo no resuelve variables CSS por sí mismo.
- Las preferencias manuales mandan sobre `prefers-color-scheme`; sin preferencia guardada, la aplicación sigue los cambios del sistema en vivo.
- Ningún componente define variantes `dark:` con colores propios: los tokens resuelven ambos modos. Contraste AA obligatorio en ambos; se revisa pantalla por pantalla.

### 3.3 Marca e icono

- El logotipo es la letra **P** en blanco sobre un cuadrado verde redondeado. En la interfaz se usa la clase `app-brand-mark`; no se agrega otro símbolo ni otro color.
- El icono del sitio repite esa marca: cuadrado verde `600` (`#14684A`) con radio de 25 % (equivalente a `8 px` sobre `32 px`) y la P blanca centrada.
- Archivos en `web/public/`:

| Archivo | Uso |
| --- | --- |
| `favicon.svg` | Pestaña del navegador (vectorial) |
| `favicon.ico` | Pestaña en 16, 32 y 48 px |
| `apple-touch-icon.png` | Acceso desde iOS, 180 px sin transparencia |
| `icon-192.png`, `icon-512.png` | Manifiesto, propósito `any` |
| `icon-maskable-512.png` | Manifiesto, propósito `maskable` |
| `site.webmanifest` | Nombre, idioma, colores e iconos |
| `robots.txt` | Bloquea la indexación: la aplicación es privada |

- `web/src/index.html` declara los iconos, el manifiesto, `theme-color` (`#14684a` en claro y `#0d362a` en oscuro), `robots` con `noindex, nofollow` y las etiquetas Open Graph básicas (`og:title`, `og:description`, `og:locale`).

## 4. Estructura de pantalla

- **Escritorio:** contenedor de altura de viewport (`h-dvh`) sin scroll de documento; menú lateral fijo a la izquierda, cabecera en flujo (sin `fixed`) con el control de tema, el usuario y el cierre de sesión, y `<main>` como único contenedor con scroll vertical. La navegación lateral tiene scroll propio cuando la ventana es baja. Contenido con ancho máximo.
- **Móvil:** menú colapsable (hamburguesa), contenido a una columna; la cabecera oculta el correo del usuario para no desbordar la página y conserva el control de tema y el cierre de sesión. El menú desplegable conserva overlay, cierre al elegir un enlace, tecla Escape, retorno de foco e `inert`/`aria-hidden`.
- **Cabecera de página:** título a la izquierda y acciones principales a la derecha; el botón primario es uno solo por pantalla.
- **Navegación:** Dashboard, Préstamos, Personas, Reportes y Catálogos. En la spec 004, los pagos se registran desde el detalle de cada préstamo.

## 5. Formato de datos

| Dato | Regla |
| --- | --- |
| Montos | Formato de moneda con `Intl.NumberFormat`, 2 decimales, alineados a la derecha, con la moneda del préstamo siempre visible |
| Monedas distintas | Nunca se suman; los totales se muestran por moneda |
| Fechas | Solo fecha, formato local del usuario; sin hora. Excepción acotada: el timestamp de auditoría del «Cambio de fecha de pago» en el historial se muestra como fecha y hora (`dd/MM/yyyy HH:mm`) en la zona `America/Lima` |
| Porcentajes | Hasta 2 decimales, con el formato del locale |
| Valores vacíos | Se muestra `—` |
| Idioma | Español, con `lang="es"` en el documento |

Locale de la aplicación: `es-PE` (separadores, formato de fecha y moneda). Se registra una sola vez como `LOCALE_ID` de Angular y no se escribe ningún formato a mano. Zona horaria de negocio: `America/Lima` (D19).

## 6. Patrones de componentes

Los patrones se implementan con clases semánticas compartidas. Si una pantalla necesita una variante, se crea una clase en `web/src/styles.css`; no se copian combinaciones de utilidades.

| Patrón | Clases |
| --- | --- |
| Contenedor de pantalla | `app-page-stack` |
| Cabecera de página | `app-page-header`, `app-page-title`, `app-page-subtitle` |
| Tarjeta | `app-card`, `app-card-pad`, `app-card-pad-sm`, `app-card-accent` |
| Tarjeta de indicador | `app-stat-card`, `app-stat-label`, `app-stat-value` |
| Tarjeta de gráfico | `app-chart-card`, `app-chart-grid` |
| Tabla | `app-table-card`, `app-table-scroll`, `app-empty-cell` |
| Formulario | `app-form-stack`, `app-form-grid`, `app-span-2`, `app-field`, `app-label`, `app-help`, `app-error`, `app-actions` |
| Estados de pantalla | `app-alert` (error), `app-empty` (vacío) |
| Diálogo | `app-dialog-xs`, `app-dialog-sm`, `app-dialog-md`, `app-dialog-lg`, `app-dialog-xl` |
| Navegación | `app-nav-link`, `app-menu-active` |
| Foco y área táctil | `app-focus`, `app-touch`, `app-touch-mobile` |

`app-dialog-xl` tiene un ancho máximo de 64 rem y se usa en el detalle del préstamo para que sus tablas no tengan scroll horizontal en escritorio. `app-touch-mobile` mantiene el área táctil de 44 px en móvil y deja el botón compacto desde 768 px. Los calendarios (`p-datepicker`) de diálogos y filtros se abren en `body` (`appendTo="body"`) para que el panel no desborde el contenedor ni genere scroll interno.

### Filtros de selección múltiple

- Se usan `p-multiselect` fluidos, con chips visibles y búsqueda por texto en Persona y Beneficiario. Etiqueta arriba, `ariaLabelledBy`/`inputId` y placeholder «Todas» en Persona y «Todos» en Estado y Beneficiario.
- No existe una opción «Todos/Todas» dentro de la lista: la selección vacía muestra el placeholder y equivale a todos.
- Semántica: OR entre valores de un mismo filtro y AND entre filtros distintos. Cambiar cualquier filtro vuelve a la página 1.
- Personas inicia con «Activas» seleccionado y «Limpiar filtros» restablece «Activas». Préstamos, Reportes y Dashboard inician sin selección y «Limpiar filtros» deja los arreglos vacíos (conservando la moneda en Dashboard y Reportes).
- Opciones de Estado: Reportes y Dashboard ofrecen Vigentes, Vencidos y Cancelados; Préstamos agrega Anulados. Personas ofrece Activas y Dadas de baja con placeholder «Todas»; su búsqueda y filtro de estado viven en la barra de filtros del listado.

### Tablas

- Búsqueda y filtros sobre la tabla, paginación y orden por columna.
- La paginación y el selector de filas por página (10, 20 y 50) viven en el paginador de la tabla; no se duplican como campos de filtro. Los desplegables del paginador se abren fuera de la tarjeta de la tabla para no recortarse ni generar scroll interno.
- El nombre de la fila es un botón que abre el detalle; las acciones secundarias van en un menú de fila. La fila no es clicable para no duplicar destinos de foco.
- En listados financieros, una sola columna de estado financiero; montos a la derecha, con moneda y cifras tabulares; el saldo pendiente se destaca. Cuando la fila tiene estado financiero y aviso de vencimiento, las etiquetas se apilan en columna dentro de la celda con 8 px de separación (`flex flex-col items-start gap-2`).
- Filtros del listado de préstamos: búsqueda por nombre, apellidos o documento (valor único) y rango de fechas de desembolso; estado financiero (selección múltiple: Vigentes, Vencidos, Cancelados y Anulados) y persona (selección múltiple con búsqueda, placeholder «Todas»). Orden por defecto de los listados de registros: creados más recientes primero (`created_at desc`), con desempates estables: Préstamos (`id asc`), Personas (`last_name asc, first_name asc, id asc`), Catálogos (`type asc, sort_order asc, name asc, id asc`) y tabla de Reportes de préstamos (`id asc`). El orden analítico por beneficiario, el dashboard, el cronograma, los beneficiarios del detalle y los selectores conservan su orden actual.
- En móvil: scroll horizontal controlado o columnas reducidas a las esenciales (persona, saldo, estado).

### Formularios

- Formularios reactivos tipados; etiqueta arriba del campo.
- Error debajo del campo, en lenguaje claro; se validan al salir del campo y al enviar.
- Botón primario a la derecha; se deshabilita y muestra progreso mientras se envía.
- La validación del formulario es ayuda de usuario; la validación real está en la base de datos.

### Acciones destructivas (anular, eliminar)

- Diálogo de confirmación con el motivo como campo obligatorio.
- Botón en color de peligro, con texto explícito ("Anular pago", no "Aceptar").
- Pagos y préstamos activos no se eliminan: se usa "Anular" con motivo obligatorio; para personas se usa "Dar de baja".
- «Eliminar» existe solo para préstamos anulados (`status = 'voided'`), desde el menú de fila y el detalle, con confirmación y motivo obligatorio. Es una baja lógica irreversible desde la interfaz: el préstamo deja de aparecer en el listado y su historial se conserva en la base de datos. No hay filtro de eliminados ni restauración. Un préstamo activo o cancelado no ofrece «Eliminar».
- Si la regla de negocio impide la acción (por ejemplo, pagos vigentes), se muestra deshabilitada con una explicación breve; no se ofrece un enlace a pantallas que aún no existen.

### Préstamos

- El tipo de interés es un desplegable obligatorio («Porcentaje» o «Monto fijo»). Con «Porcentaje» se muestra la tasa mensual (%) y con «Monto fijo» el importe mensual en la moneda del préstamo; solo se envía el valor del tipo elegido.
- La fecha límite es opcional; sin ella el préstamo no vence por calendario y el listado y los reportes muestran `—`.
- Menú de fila: «Ver detalle»; en préstamos activos conserva «Editar» y, sin pagos vigentes, «Anular»; en préstamos anulados muestra «Eliminar».
- La sección «Beneficiarios (opcional)» registra a las personas que **aportan el capital** del préstamo con «Agregar beneficiario» y «Quitar». Ayuda: «Los beneficiarios son las personas que aportan el capital del préstamo. Si no agregas ninguno, el capital lo aporta el prestamista. Si agregas, la suma debe ser igual al monto del préstamo». Sin filas se muestra «Sin beneficiarios: el capital lo aporta el prestamista». Si hay filas, no se repite ninguna persona y la suma debe ser exactamente el monto; el total asignado y los avisos «Faltan», «Sobran» o «Reparto completo» se actualizan al escribir. El deudor nunca aparece como beneficiario.
- Con pagos vigentes, monto, tipo y valor del interés, moneda y fecha de desembolso quedan bloqueados con una explicación; el reparto de beneficiarios pasa a solo lectura con su propio aviso.

### Detalle de préstamo

- Resumen superior con capital, tasa o interés fijo mensual, interés acumulado, interés pagado, interés pendiente, **interés prepagado** (cuando es mayor que cero), capital pendiente y **saldo pendiente** (el saldo se destaca). El interés prepagado se muestra aparte con la ayuda «Se aplicará automáticamente a los próximos periodos».
- Alerta de vencimiento cuando corresponde («Por vencer» o «Vencido» con los días transcurridos) y próximo cierre del periodo.
- Cronograma de periodos mensuales con capital base, días, interés, pagado, pendiente, estado, «Fecha de Pago» y columna «Acción» al final; solo periodos iniciados. Un periodo cubierto por prepagado aparece como pagado; un periodo abierto sin pago aparece como pendiente y no como vencido.
- «Fecha de Pago» va después de «Estado» y antes de «Acción»: muestra `payment_date` del último pago de interés vigente que aportó al monto pagado del periodo según FIFO (neto de devoluciones), en formato local, o `—` si el periodo no tiene pago o su interés es 0.00. La fecha se calcula en la base (`v_loan_interest_periods`) y se recalcula al recargar el cronograma.
- En la columna «Acción» del cronograma, solo la fila del primer periodo con interés pendiente mayor que cero de un préstamo activo muestra el botón «Pagar interés» (con nombre accesible que incluye el rango del periodo), compacto en escritorio y con área táctil de 44 px en móvil (`size="small"` y `app-touch-mobile`). Al pulsarlo se abre «Registrar pago» con los campos precargados: tipo de pago «Interés», monto con el interés pendiente del periodo, fecha de pago de hoy y nota «Pago de interés del periodo N». Todos los campos quedan editables como en un pago normal, sin restricciones adicionales; «Cancelar» no envía peticiones. El pago se registra mediante `register_payment` con los valores finales; tras el éxito se refrescan préstamo, cronograma, historial y beneficiarios y se muestra el toast «Pago registrado» / «El pago se registró correctamente.». Si el pago es parcial, el periodo sigue siendo el primero con pendiente.
- En la misma celda «Acción» convive el botón «Editar fecha de pago» (`pi pi-calendar`, `severity="secondary"`, `[outlined]="true"`, `size="small"`, `app-touch-mobile`, `ariaLabel` con el rango del periodo) cuando el periodo tiene `payment_id` y el préstamo está activo o cancelado (nunca anulado ni eliminado). Los botones se alinean a la derecha y hacen salto de línea sin scroll horizontal en escritorio. El botón también aparece en periodos con pago parcial y en cada periodo cubierto por un pago compartido.
- «Editar fecha de pago» abre un diálogo modal `app-dialog-sm` con el resumen del pago (tipo, monto y fecha actual), los periodos afectados y un aviso cuando el pago cubre más de un periodo, campo «Nueva fecha de pago» (obligatoria, no anterior al desembolso, no futura y distinta de la actual; calendario en `body`) y campo «Motivo» (obligatorio, sin espacios vacíos). Errores debajo de cada campo y error de servidor arriba de las acciones; «Cancelar» no envía peticiones; «Guardar cambios» se deshabilita con progreso mientras guarda. Al guardar se actualiza `payment_date` mediante `update_payment_date`, se registra la auditoría, se refrescan préstamo, cronograma, historial y beneficiarios, y se muestra el toast «Fecha de pago actualizada» / «La fecha del pago se actualizó correctamente.».
- El detalle del préstamo usa `app-dialog-xl` para evitar scroll horizontal en escritorio; en móvil las tablas de cronograma y beneficiarios conservan su scroll horizontal controlado.
- Con capital pendiente cero y prepagado mayor que cero aparece «Devolver prepagado», que abre un diálogo con monto (máximo el prepagado), fecha no futura y motivo obligatorio.
- Tabla «Beneficiarios» con persona, monto (capital aportado), porcentaje del capital, interés acumulado, interés pendiente, interés recuperado, interés prepagado, capital pendiente y saldo. Sin aportantes explícitos se muestra una fila «Prestamista» al 100 % con la etiqueta «Aporte propio»; nunca se etiqueta al deudor como beneficiario.
- Estado del préstamo visible junto al título.
- Botón primario "Registrar pago" si el préstamo está activo y tiene saldo; si está cancelado se deshabilita con una explicación breve, y si está anulado no se muestra. Si el préstamo está anulado, el pie muestra «Cerrar» y «Eliminar»; al confirmar con motivo se cierra el detalle, se muestra el toast «Préstamo eliminado» / «El préstamo ya no aparece en el listado y conserva su historial.» y se recarga la grilla.
- Historial de movimientos debajo del resumen y de los datos del préstamo (ver "Pagos").
- Después de registrar o anular un pago o una devolución se refrescan el préstamo y el historial y se muestra un toast.

### Pagos

- Se registran y anulan desde el detalle del préstamo; no hay una pantalla global de pagos.
- Formulario de registro con tipo de pago obligatorio («Capital» o «Interés»), monto, fecha y notas opcionales. Muestra el disponible del componente elegido y advierte que el pago se aplica solo a ese componente; para pagar ambos se registran dos pagos. Con «Capital», el monto no supera el capital pendiente. Con «Interés» y capital pendiente, se permite cualquier monto y el texto indica «Interés pendiente: … Puedes adelantar cualquier monto: el exceso queda prepagado»; sin capital pendiente, el monto no supera el interés pendiente. La fecha no puede ser anterior al desembolso ni futura.
- El mismo formulario se abre precargado desde «Pagar interés» del cronograma: tipo «Interés», monto del periodo, fecha de hoy y nota «Pago de interés del periodo N». Todos los campos, incluido el tipo, son editables con el mismo comportamiento y validaciones que un pago normal; no aplica ninguna restricción adicional.
- El historial muestra fecha, movimiento, tipo, monto, estado y detalle o motivo, ordenado por el timestamp de la acción desencadenada descendente (`created_at` del registro; en anulaciones, el timestamp de la anulación), con desempate por fecha del hecho, tipo e id. La fecha mostrada en cada fila sigue siendo la fecha del hecho (pago, desembolso, devolución o anulación). Un pago anulado aparece como pago original con estado "Anulado" y como movimiento de anulación con su fecha y motivo; el desembolso y la anulación del préstamo muestran «—» en el tipo.
- El «Cambio de fecha de pago» aparece en el historial con tipo «Interés», texto «Fecha de pago: dd/mm/yyyy → dd/mm/yyyy», «Motivo: …», «Usuario: correo» y la fecha y hora de la acción (`dd/MM/yyyy HH:mm` en `America/Lima`, única excepción a la regla de fechas sin hora). No muestra tag de estado, monto ni acciones y se conserva aunque el pago se anule después.
- Las devoluciones de prepagado aparecen como «Devolución de interés prepagado» con estado Vigente/Anulado y su anulación como «Anulación de devolución» con motivo; ambas se registran, nunca se borran.
- Estados del pago: Vigente (verde/success) y Anulado (gris/secondary), siempre con texto e icono.
- La anulación exige confirmación y motivo obligatorio. Si el préstamo estaba cancelado, se advierte que volverá a vigente o vencido.
- "Anular pago" solo se muestra en pagos vigentes; un pago anulado es de solo lectura. "Anular devolución" solo se muestra en devoluciones vigentes.

### Dashboard

- Selector de moneda en la parte superior; todo se calcula para la moneda elegida y nunca se suman monedas distintas.
- Tarjetas de indicadores: total prestado, total recuperado, intereses generados, intereses recuperados, interés por cobrar, interés prepagado, cobros por vencer y saldo pendiente. El saldo pendiente se destaca. El interés prepagado se muestra aparte y no se resta del saldo.
- Tabla de próximos cobros con las alertas de vencimiento y tabla de cartera por beneficiario con los mayores saldos.
- Gráficos sencillos con PrimeNG (`p-chart` + `chart.js`): préstamos por estado y recuperado frente a pendiente. Cada gráfico lleva leyenda visible y un resumen textual o tabla equivalente; la información no depende solo del color.
- Filtros compartidos con Reportes: rango de fechas de desembolso, persona, beneficiario y estado financiero, todos de selección múltiple (OR dentro de cada filtro, AND entre filtros; vacío = todos). El filtro de beneficiario (personas activas y «Prestamista») se muestra en el Dashboard y aplica **solo** a la tabla «Cartera por beneficiario»; tarjetas, gráficos y «Próximos cobros» no dependen de él. La cartera aplica todos los filtros activos, ordena por saldo descendente y `beneficiary_id` ascendente, y mantiene siempre el máximo de 5 filas; si no hay filas muestra «No hay saldos por beneficiario con esos filtros.». «Limpiar filtros» limpia fechas, personas, beneficiarios y estados, conserva la moneda y recarga tarjetas, gráficos, cartera y alertas.
- Esqueleto, vacío, error y «Reintentar» en tarjetas y gráficos.

### Reportes

- Mismos filtros múltiples y selector de moneda que el dashboard: rango de fechas, persona (con búsqueda), beneficiario (personas activas y «Prestamista», con búsqueda) y estado (Vigentes, Vencidos y Cancelados). El filtro de beneficiario aplica solo a la tabla «Por beneficiario»; persona y estado aplican a ambas tablas.
- Tabla paginada con persona, monto, interés acumulado, interés pendiente, interés prepagado, total a pagar, pagado, saldo, estado, desembolso y próximo cierre; saldo destacado y montos a la derecha con cifras tabulares.
- Tabla «Por beneficiario» con nombre, préstamo, monto (capital aportado), porcentaje, interés acumulado, interés pendiente, interés recuperado, interés prepagado, capital pendiente y saldo. La fila implícita del prestamista se muestra como «Prestamista» con la etiqueta «Aporte propio».
- Sin exportación en el MVP.
- En móvil, columnas reducidas a persona, saldo y estado, con scroll horizontal controlado.
- Esqueleto, vacío, error y «Reintentar».

### Catálogos

- Una sola tabla con todos los catálogos visibles y filtro por tipo («Todos» incluido); búsqueda por nombre o código; orden por columna y paginación.
- Columnas: Nombre, Código, Tipo, Orden, Estado, Origen, Detalle y Acciones. El origen se muestra como «Sistema» o «Propio»; los del sistema llevan candado con `aria-label` y no tienen acciones.
- El detalle depende del tipo: símbolo para monedas; «8 dígitos» o «9 alfanumérico» para tipos de documento; `—` para modalidades y tipos sin detalle.
- Alta y edición en diálogo; el tipo y el código solo se eligen en el alta y después son de solo lectura. Los campos de metadatos cambian según el tipo.
- La baja es lógica: «Desactivar» y «Activar», nunca «Eliminar». Antes de desactivar se consulta el uso; si el catálogo está en uso, el diálogo muestra cuántos préstamos y personas lo referencian y solo permite cerrar.
- Esqueleto, vacío, error y «Reintentar»; toasts de éxito y error.

### Acceso (login)

- **Escritorio:** dos columnas. Panel de marca a la izquierda con el logotipo, un titular breve y tres beneficios; formulario a la derecha dentro de una tarjeta. El panel usa verde `800` en modo claro y verde `900` en oscuro, con texto `50` y texto atenuado `200`/`300`.
- **Móvil:** una columna con la marca compacta sobre la tarjeta; el panel de marca se oculta.
- El titular de la tarjeta es «Inicia sesión»; el nombre del producto vive en la marca, no se repite como título.
- Sin enlaces a funciones que no existen (por ejemplo, recuperar contraseña). El único destino es iniciar sesión.
- Campos con etiqueta arriba; error debajo del campo; error de credenciales debajo del formulario; botón primario a ancho completo.
- Nota de confianza con icono de candado al pie de la tarjeta («Acceso protegido»).
- Sin animaciones de entrada ni adornos; la jerarquía se resuelve con composición y tipografía.

### Avisos

- Notificaciones breves (toast) para éxito y error; las de error no muestran detalles técnicos.

## 7. Estados de pantalla

| Estado | Cómo se muestra |
| --- | --- |
| Cargando | Esqueleto (skeleton) con la forma del contenido |
| Vacío | Mensaje breve y botón de la acción que lo resuelve ("Registrar el primer préstamo") |
| Error | Mensaje claro y botón "Reintentar" |
| Operación en curso | Botón deshabilitado con indicador de progreso |

Toda pantalla que carga datos implementa los cuatro estados.

## 8. Accesibilidad

- Contraste mínimo AA: 4,5:1 para texto normal y 3:1 para texto grande y componentes.
- Foco visible y orden de tabulación lógico; todo es operable con teclado.
- Etiqueta asociada a cada campo; iconos sin texto llevan `aria-label`.
- Notificaciones anunciadas con regiones `aria-live`.
- Áreas táctiles de al menos 44 px en móvil.
- Información nunca solo por color (ver estados).

## 9. Responsive

- Se usan los puntos de corte de Tailwind; se diseña primero la vista móvil de las pantallas de consulta y de registro de pagos.
- Las tablas anchas nunca desbordan la página: scroll propio o columnas reducidas.

## 10. Textos (microcopy)

- Español claro y directo; el mismo término para el mismo concepto en toda la aplicación.
- Términos fijos, coherentes con `docs/BUSINESS_RULES.md`: Monto, Capital, Tasa de interés, Interés acumulado, Interés pendiente, Total a pagar, Pagado, Saldo pendiente, Beneficiario, Anular, Dar de baja.
- Mensajes de error sin jerga ni detalles de la base de datos.
- Los botones nombran la acción ("Registrar pago", "Guardar cambios").

## 11. Lista de verificación para revisión de interfaz

El agente `reviewer` marca cada punto:

1. Usa solo colores, fuentes, radios, sombras y espaciados del tema; no hay valores hexadecimales, `px`/`rem` sueltos ni clases arbitrarias (`[...]`).
2. Los montos están alineados a la derecha, con moneda y cifras tabulares.
3. Los estados llevan texto e icono además del color.
4. La pantalla implementa carga, vacío y error.
5. Las acciones de anulación piden confirmación y motivo.
6. El saldo y los estados vienen de la base de datos; no se recalculan en el cliente.
7. Cumple contraste, foco y navegación por teclado.
8. Se ve y se usa bien en móvil.
9. Los textos usan los términos definidos.
10. El modo claro y el oscuro mantienen contraste AA, foco visible y ausencia de parpadeo al cargar.
11. El resultado de `web-design-guidelines` no tiene hallazgos bloqueantes.