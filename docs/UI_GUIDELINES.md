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

| Elemento | Definición |
| --- | --- |
| Librería de componentes | PrimeNG con preset **Aura** |
| Utilidades | Tailwind CSS 4 con `tailwindcss-primeui` |
| Orden de capas CSS | `theme, base, primeng, components, utilities`: `primeng` va antes de `components` y `utilities` para que las utilidades de Tailwind sobrescriban PrimeNG sin `!important` |
| Color primario | Azul; se define una sola vez en el preset |
| Modo | Solo claro en el MVP; el modo oscuro queda para después |
| Tipografía | Inter autoalojada con respaldo a fuentes del sistema |
| Cifras | Siempre con `font-variant-numeric: tabular-nums` para que las columnas de montos se alineen |
| Escala de espaciado | Múltiplos de 4 px (escala de Tailwind) |
| Radio de bordes | El del preset; no mezclar radios distintos |

Los colores y la tipografía se declaran en un único lugar (tema de PrimeNG y variables CSS). Está prohibido escribir colores o fuentes sueltos en los componentes.

### Colores de estado

El color nunca es la única señal: cada estado lleva siempre texto y un icono.

| Estado financiero | Color | Etiqueta |
| --- | --- | --- |
| Vigente | Azul (info) | Vigente |
| Vencido | Rojo (danger) | Vencido |
| Cancelado | Verde (success) | Cancelado |
| Anulado | Gris (secondary) | Anulado |
| Pago vigente | Verde (success) | Vigente |
| Pago anulado | Gris (secondary) | Anulado |

## 4. Estructura de pantalla

- **Escritorio:** menú lateral fijo a la izquierda, cabecera con el usuario y el cierre de sesión, contenido con ancho máximo.
- **Móvil:** menú colapsable (hamburguesa), contenido a una columna.
- **Cabecera de página:** título a la izquierda y acciones principales a la derecha; el botón primario es uno solo por pantalla.
- **Navegación:** Dashboard, Préstamos, Personas, Reportes y Catálogos. Los pagos se registran desde el detalle de cada préstamo.

## 5. Formato de datos

| Dato | Regla |
| --- | --- |
| Montos | Formato de moneda con `Intl.NumberFormat`, 2 decimales, alineados a la derecha, con la moneda del préstamo siempre visible |
| Monedas distintas | Nunca se suman; los totales se muestran por moneda |
| Fechas | Solo fecha, formato local del usuario; sin hora |
| Porcentajes | Hasta 2 decimales, con el formato del locale |
| Valores vacíos | Se muestra `—` |
| Idioma | Español, con `lang="es"` en el documento |

Locale de la aplicación: `es-PE` (separadores, formato de fecha y moneda). Se registra una sola vez como `LOCALE_ID` de Angular y no se escribe ningún formato a mano. Zona horaria de negocio: `America/Lima` (D19).

## 6. Patrones de componentes

### Tablas

- Búsqueda y filtros sobre la tabla, paginación y orden por columna.
- El nombre de la fila es un botón que abre el detalle; las acciones secundarias van en un menú de fila. La fila no es clicable para no duplicar destinos de foco.
- En móvil: scroll horizontal controlado o columnas reducidas a las esenciales (persona, saldo, estado).

### Formularios

- Formularios reactivos tipados; etiqueta arriba del campo.
- Error debajo del campo, en lenguaje claro; se validan al salir del campo y al enviar.
- Botón primario a la derecha; se deshabilita y muestra progreso mientras se envía.
- La validación del formulario es ayuda de usuario; la validación real está en la base de datos.

### Acciones destructivas (anular)

- Diálogo de confirmación con el motivo como campo obligatorio.
- Botón en color de peligro, con texto explícito ("Anular pago", no "Aceptar").
- Se usa siempre "Anular"; "Eliminar" no existe para pagos ni préstamos. Para personas se usa "Dar de baja".

### Detalle de préstamo

- Resumen superior con: monto, interés, total a pagar, pagado y **saldo pendiente** (el saldo se destaca).
- Estado del préstamo visible junto al título.
- Historial de movimientos debajo, con los pagos anulados marcados pero visibles.
- Botón "Registrar pago" solo si el préstamo está activo y tiene saldo.

### Dashboard

- Selector de moneda en la parte superior; todo se calcula para la moneda elegida.
- Tarjetas de indicadores: total prestado, total recuperado, intereses generados, saldo pendiente.
- Gráficos sencillos con PrimeNG: préstamos por estado y recuperado frente a pendiente; cada gráfico con su tabla o leyenda accesible.
- Filtros por fechas, persona y estado.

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
- Términos fijos, coherentes con `docs/BUSINESS_RULES.md`: Monto, Interés, Total a pagar, Pagado, Saldo pendiente, Anular, Dar de baja.
- Mensajes de error sin jerga ni detalles de la base de datos.
- Los botones nombran la acción ("Registrar pago", "Guardar cambios").

## 11. Lista de verificación para revisión de interfaz

El agente `reviewer` marca cada punto:

1. Usa solo colores, fuentes y espaciados del tema; no hay valores sueltos.
2. Los montos están alineados a la derecha, con moneda y cifras tabulares.
3. Los estados llevan texto e icono además del color.
4. La pantalla implementa carga, vacío y error.
5. Las acciones de anulación piden confirmación y motivo.
6. El saldo y los estados vienen de la base de datos; no se recalculan en el cliente.
7. Cumple contraste, foco y navegación por teclado.
8. Se ve y se usa bien en móvil.
9. Los textos usan los términos definidos.
10. El resultado de `web-design-guidelines` no tiene hallazgos bloqueantes.