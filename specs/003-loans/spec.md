# Spec 003: Loans

**Estado:** Hecha

---

## Descripción del requerimiento

Gestión de los préstamos otorgados a las personas: listado paginado con búsqueda y filtros, alta, detalle con montos y estado financiero derivados de la base de datos, edición acotada por RN-13 y anulación con motivo mediante la RPC `void_loan` (RN-14). Un préstamo nunca se borra físicamente.

## Objetivo

Que el prestamista registre y consulte sus préstamos con el interés fijo del MVP, sabiendo en todo momento cuánto prestó, cuánto le deben y en qué estado está cada préstamo, con las reglas garantizadas por la base de datos y una interfaz acorde a `docs/UI_GUIDELINES.md`.

## Alcance

### Incluye

- Listado paginado en servidor con búsqueda, filtros, orden estable y columnas de montos y estado.
- Alta de préstamo con persona, monto, moneda, tasa fija, fechas de desembolso y vencimiento, modalidad de pago y descripción.
- Detalle del préstamo con monto, interés, total a pagar, pagado, saldo y estado financiero, todos leídos de la base de datos.
- Edición de los campos permitidos por RN-13; monto, tasa, moneda y fecha de desembolso se bloquean con pagos vigentes.
- Anulación con motivo mediante `void_loan` (RN-14), sin borrado físico.
- Estados financieros `current`, `overdue`, `paid` y `voided` derivados de `v_loan_balances`, con las etiquetas y colores de `docs/UI_GUIDELINES.md`.
- Migración para reforzar en la base de datos las reglas de alta y edición de préstamos y para corregir la concurrencia QA-12 de la spec 002.
- Pruebas pgTAP de las reglas de préstamos y de la concurrencia, y pruebas unitarias del servicio y de los validadores.
- Estados de carga, vacío y error, accesibilidad y responsive según `docs/UI_GUIDELINES.md`.

### No incluye

- Registro o anulación de pagos (spec 004).
- Dashboard, reportes e indicadores agregados (spec 005).
- Interés compuesto, interés moratorio, cronograma de cuotas o cálculo de amortización.
- Varias monedas: el MVP solo usa PEN (PA-01 de la spec 001).
- Varios roles u organizaciones.
- Borrado físico de préstamos.
- Restauración de préstamos anulados.
- Cambio de persona de un préstamo existente (RN-20) y edición de monto, tasa, moneda o fecha de desembolso cuando RN-13 lo impide.
- Historial de pagos en el detalle: se difiere a la spec 004.

## Pre-requisitos

| # | Acción | Responsable | Estado |
|---|---|---|---|
| P-01 | Responder las preguntas abiertas PA-01 a PA-15 de esta spec. | Usuario | Hecha |
| P-02 | Confirmar que las migraciones 012, 013 y 014 están aplicadas en el proyecto de desarrollo. | Usuario / backend | Hecha (013 y 014 verificadas por MCP) |
| P-03 | Aprobar el enfoque de bloqueo propuesto para QA-12 (ver `plan.md`). | Usuario / backend | Hecha (`for share` en el alta y `for update` en la baja) |

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`.

| Referencia | Aplicación en esta spec |
|---|---|
| RN-01 | El interés se calcula una sola vez al registrar el préstamo con la columna generada `interest_amount` y no cambia con el tiempo, la edición de la descripción ni los pagos. |
| RN-02 | El total a pagar es `amount + interest_amount` y se lee de `v_loan_balances`. |
| RN-03 | El saldo es total a pagar − pagos vigentes y se lee de `v_loan_balances`; el frontend no lo recalcula. |
| RN-04 | La imputación interés/capital es acumulada y la calcula la vista; la interfaz solo muestra los importes derivados. |
| RN-05 | Montos `numeric(14,2)`; tasa `numeric(5,2)` entre 0 y 100. La tasa 0 es válida y produce interés 0. |
| RN-06 | Cada préstamo tiene una sola moneda; en el MVP solo existe PEN. |
| RN-12 | La fecha límite es obligatoria y no puede ser anterior a la fecha de desembolso. |
| RN-13 | Con al menos un pago vigente quedan bloqueados monto, tasa, moneda y fecha de desembolso. Descripción y fecha límite siguen editables. |
| RN-14 | El préstamo solo se anula con `void_loan`, con motivo obligatorio y sin pagos vigentes. No se borra. |
| RN-15 | Una persona con préstamos activos con saldo mayor que 0 no se puede dar de baja. Tampoco se puede crear un préstamo para una persona dada de baja. |
| RN-17 | El estado `overdue` se calcula con `today()`, en la zona horaria `America/Lima`; el cliente no compara fechas para derivar estados. |
| RN-19 | La fecha de desembolso no puede ser futura: debe ser igual o anterior a `today()`. |
| RN-20 | La persona de un préstamo es inmutable después del alta; para corregirla se anula el préstamo y se crea otro. |
| RN-21 | Al editar la fecha límite, no puede quedar anterior a la fecha de ningún pago vigente del préstamo. Un pago posterior al vencimiento sigue siendo válido. |
| RN-22 | Una persona puede tener varios préstamos activos al mismo tiempo. |
| RN-23 | La modalidad de pago es informativa en el MVP: no altera el vencimiento ni limita la cantidad de pagos. |
| Sección 8 | RLS por propietario; el documento de identidad no se escribe en logs ni en mensajes de error. |

### Precisión del cálculo y de los estados

- `interest_amount` es una columna generada: `round(amount × interest_rate / 100, 2)`; no se envía desde el cliente ni se edita.
- `total_due`, `paid_amount`, `balance`, `interest_recovered` y `principal_recovered` provienen de `v_loan_balances`.
- `paid_amount` suma solo los pagos con `status = 'active'`.
- Estado financiero, en este orden de precedencia: `voided` si el préstamo está anulado; `paid` si el saldo es 0; `overdue` si el saldo es mayor que 0 y la fecha límite es anterior a `today()`; `current` en el resto.
- Un préstamo con saldo 0 no puede volver a tener saldo salvo que se anule un pago; la interfaz no lo permite porque no edita pagos.
- "Pago vigente" significa `payments.status = 'active'`; el préstamo es anulable solo cuando no existe ninguno (RN-14).
- La fecha de desembolso se valida contra `today()` en la base de datos; una fecha futura se rechaza (RN-19).
- Una persona puede tener varios préstamos activos; no hay unicidad por persona (RN-22).
- `person_id` no cambia en un préstamo existente (RN-20).
- La fecha límite debe ser igual o posterior al desembolso (RN-12). Al editarla, no puede quedar anterior a un pago vigente (RN-21); un pago posterior al vencimiento sigue siendo válido.
- La modalidad de pago solo se muestra y se conserva; no interviene en el cálculo ni en el vencimiento (RN-23).
- La moneda es PEN y se muestra como dato de solo lectura; el catálogo se resuelve por código.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El listado muestra solo los préstamos del usuario autenticado. |
| RF-02 | El listado se pagina en el servidor y mantiene un orden estable mediante un desempate único. |
| RF-03 | El listado permite buscar por nombre, apellidos y documento de la persona. |
| RF-04 | El listado permite filtrar por estado financiero, persona y rango de fechas de desembolso. |
| RF-05 | Cada fila muestra persona, monto, interés, total a pagar, pagado, saldo, fecha de vencimiento y estado financiero. |
| RF-06 | El prestamista puede registrar un préstamo con persona, monto, moneda, tasa, fecha de desembolso, fecha de vencimiento, modalidad de pago y descripción opcional. |
| RF-07 | El formulario valida campos obligatorios, montos mayores que 0, tasa entre 0 y 100, longitud de `numeric(14,2)` y fecha límite no anterior al desembolso antes de enviar. |
| RF-08 | La base de datos calcula el interés y el total; el formulario no los recalcula ni los envía. |
| RF-09 | El prestamista puede consultar el detalle de un préstamo con todos los importes y el estado derivados de la base de datos. |
| RF-10 | El prestamista puede editar descripción, fecha límite y los demás campos permitidos por RN-13; monto, tasa, moneda y fecha de desembolso quedan deshabilitados cuando existen pagos vigentes. |
| RF-11 | La base de datos rechaza cualquier cambio de monto, tasa, moneda o fecha de desembolso con pagos vigentes, aunque se intente por fuera de la interfaz. |
| RF-12 | El prestamista puede anular un préstamo mediante `void_loan` con confirmación y motivo obligatorio; la operación se rechaza si hay pagos vigentes. |
| RF-13 | Un préstamo anulado no se puede editar ni volver a anular y se muestra como solo lectura. |
| RF-14 | Ninguna acción de la pantalla borra préstamos físicamente. |
| RF-15 | El sistema rechaza crear un préstamo para una persona dada de baja. |
| RF-16 | La creación de un préstamo y la baja de la persona quedan serializadas: no puede crearse un préstamo que se cuele después de la baja (QA-12). |
| RF-17 | Los préstamos de una persona dada de baja después de la operación siguen visibles en el historial, con su nombre. |
| RF-18 | Los errores de la base de datos se traducen a mensajes claros en español, sin detalles técnicos ni documentos de identidad. |
| RF-19 | La fecha de desembolso no puede ser futura; el formulario y la base de datos la rechazan. |
| RF-20 | La persona de un préstamo no se puede cambiar después del alta. |
| RF-21 | Al editar la fecha límite, no puede quedar anterior a un pago vigente existente. |
| RF-22 | Una persona puede tener varios préstamos activos. |
| RF-23 | La modalidad de pago se muestra y se conserva, pero no altera el vencimiento ni los pagos en el MVP. |

## Requerimientos no funcionales

| ID | Requerimiento |
|---|---|
| RNF-01 | TypeScript estricto; sin `any`. |
| RNF-02 | Componentes standalone, señales para el estado y control flow nativo (`@if`, `@for`). |
| RNF-03 | `inject()` en servicios y componentes; `OnPush` por defecto de Angular 22. |
| RNF-04 | Los saldos y estados se leen de la base de datos; el frontend no calcula ni infiere estados financieros. |
| RNF-05 | RLS activo; el cliente nunca recibe préstamos de otro usuario. |
| RNF-06 | El documento de identidad no se escribe en logs ni en mensajes de error y no se muestra como columna del listado. |
| RNF-07 | Migraciones versionadas en `supabase/migrations/`; nada se aplica a producción sin aprobación. |
| RNF-08 | Interfaz según `docs/UI_GUIDELINES.md`: tokens del tema, estados de carga/vacío/error, foco visible y navegación por teclado. |
| RNF-09 | Tabla usable en móvil con columnas esenciales y scroll horizontal controlado, sin desbordar la página. |
| RNF-10 | Montos alineados a la derecha, con cifras tabulares y moneda visible; fechas y porcentajes con el locale `es-PE`. |
| RNF-11 | Textos de interfaz en español y términos coherentes con `docs/BUSINESS_RULES.md`. |
| RNF-12 | Listado y detalle responden con una sola consulta a la vista de préstamos, sin N+1 por fila. |
| RNF-13 | Pruebas pgTAP y unitarias automatizadas; las comprobaciones visuales y de teclado quedan documentadas como manuales. |

## Modelo de datos involucrado

| Objeto | Uso en esta spec |
|---|---|
| `loans` | Tabla de préstamos: persona, monto, moneda, tasa, interés generado, fechas, modalidad, descripción y estado guardado `active`/`voided`. |
| `v_loan_balances` | Vista de saldos y estados: `total_due`, `paid_amount`, `balance`, `interest_recovered`, `principal_recovered` y `financial_status`. Es la única fuente de los importes derivados y del estado financiero. |
| `v_loans_overview` (nueva) | Vista definida en la migración 015 para el listado: parte de `v_loan_balances` y añade el nombre de la persona y los códigos y nombres de moneda y modalidad. No duplica cálculos. |
| `v_loan_movements` | Historial unificado de desembolso, pagos y anulaciones. Esta spec no lo consume: el historial se difiere a la spec 004. |
| `people` | Prestatario: nombre, apellidos y documento (sensible). Se usa para el selector y la búsqueda. |
| `catalogs` | Moneda (`currency`, solo PEN) y modalidad de pago (`payment_modality`: `free_payment`, `single_payment`). |
| `void_loan(p_loan_id, p_reason)` | RPC de anulación con bloqueo de fila, validación de RN-14 y comprobación de propiedad. |
| `today()` | Fecha de negocio `America/Lima` usada por `v_loan_balances` para `overdue`. |

Notas:

- `interest_amount` es generada; no se inserta ni se actualiza desde el cliente.
- `status` guarda solo `active` o `voided`; el estado financiero nunca se guarda.
- `void_reason` y `voided_at` solo existen en préstamos anulados y los fija la RPC.
- `person_id` es inmutable en un préstamo existente (RN-20).
- Una persona puede tener varios préstamos activos (RN-22); no se añade una restricción de unicidad.
- La modalidad de pago es informativa (RN-23); solo se valida que pertenezca al catálogo activo y al usuario.

## Diseño técnico

### Qué se reutiliza

- Tabla `loans` y sus `CHECK` de monto, tasa, fechas y consistencia de anulación (migración 004).
- Columna generada `interest_amount` (RN-01).
- Vista `v_loan_balances` con `security_invoker` (RN-02 a RN-04 y estados).
- RPC `void_loan` (RN-14), ya con bloqueo de fila y comprobación de pagos vigentes.
- Triggers de la migración 011: validación de propiedad de persona y catálogos y bloqueo de campos de RN-13.
- Privilegios mínimos de la migración 012: sin `DELETE` sobre `loans`; `authenticated` solo con `select`, `insert` y `update`.
- Catálogos de sistema del `seed` (PEN, `free_payment`, `single_payment`).
- Patrones de listado, tabla lazy, diálogos, formularios reactivos, toasts y estados de la spec 002.

### Migración nueva prevista: 015

Se prevé una migración `20261110000015_015_loans_rules.sql` (numeración a confirmar al implementar). No modifica las migraciones 001 a 014; las sustituye con `create or replace` donde haga falta. Contenido previsto, sin SQL final:

1. **Trigger de alta de préstamos.** Fuerza `owner_id = auth.uid()`, `status = 'active'`, `void_reason` y `voided_at` nulos, `updated_at` y normaliza la descripción (recorte de espacios y vacío a `null`). Rechaza altas para personas dadas de baja y fechas de desembolso futuras (RN-19). La fecha se compara con `today()` en el trigger porque un `CHECK` no puede depender de la fecha actual.
2. **Bloqueo de la persona al crear (QA-12).** La validación de la persona toma un bloqueo compartido de su fila (`for share`) antes de comprobar `deleted_at`. Con eso, la baja de la persona (que actualiza una columna no clave) y el alta del préstamo se serializan. `for key share` no basta: no entra en conflicto con una actualización que no toca columnas de la clave.
3. **Bloqueo en la baja de la persona (QA-12).** La función de baja de `people` toma un bloqueo exclusivo de la fila antes de comprobar RN-15. Así, si el alta del préstamo ganó la carrera, la baja espera y luego ve el préstamo; si la baja ganó, el alta espera y luego ve `deleted_at` no nulo. Se reemplaza la función de la migración 013 sin editar ese archivo.
4. **Bloqueo en la edición de RN-13.** El trigger de actualización de `loans` bloquea la fila del préstamo antes de contar pagos vigentes, para que una edición concurrente con `register_payment` no cambie monto o tasa después de que exista un pago.
5. **Persona inmutable (RN-20).** Rechaza cambiar `person_id` en un préstamo existente.
6. **Validación de la fecha límite frente a pagos (RN-21).** Rechaza una fecha límite anterior a algún pago vigente; no se puede expresar con un `CHECK` porque depende de otra tabla, así que va en el trigger.
7. **Vista de listado `v_loans_overview`.** Vista `security_invoker` que lee de `v_loan_balances` y añade nombre y apellidos de la persona, documento (solo para búsqueda, no como columna visible), código y nombre de moneda y modalidad. Evita N+1 y permite búsqueda, filtros y paginación en el servidor. No duplica cálculos: todos los importes salen de `v_loan_balances`.
8. **Índice de listado.** Índice por propietario y fecha de desembolso descendente con desempate por `id`, según el orden por defecto aprobado (PA-13). Se conserva el índice existente por vencimiento para los préstamos activos.
9. **Permisos de la vista.** `select` para `authenticated`; sin acceso para `anon`; sin escritura.
10. **Sin RPC nueva de alta.** El alta sigue siendo un `insert` con RLS y triggers; el interés lo calcula la base de datos. `void_loan` se reutiliza sin cambios; las validaciones nuevas de fecha límite y persona inmutable van en triggers.

> El SQL definitivo, los nombres de funciones y el orden exacto de los bloqueos se escriben en la implementación.

### Tipos

- Regenerar los tipos de Supabase si el proyecto ya usa `database.types.ts`; si no, declarar `Loan`, `LoanDetail`, `LoanInput`, `LoanFilters` y `LoanPage` en `loan.model.ts`, alineados con la vista y la tabla, y anotar la deuda de generación (QA-10 de la spec 002).

## Interfaz

### Pantalla Préstamos

- Cabecera: título "Préstamos" y botón primario "Registrar préstamo" a la derecha.
- Barra sobre la tabla: buscador por nombre, apellidos o documento; filtro de estado financiero; filtro de persona; rango de fechas de desembolso. Las filas por página (10, 20 y 50) se eligen en el paginador de la tabla.
- Tabla: Persona, Monto, Interés, Total a pagar, Pagado, Saldo pendiente, Vencimiento y Estado financiero.
  - Montos a la derecha, con moneda y cifras tabulares; el saldo pendiente se destaca.
  - Estado con etiqueta, color e icono: Vigente (azul/info), Vencido (rojo/danger), Cancelado (verde/success), Anulado (gris/secondary). Es la única columna de estado.
  - El nombre de la persona es un botón que abre el detalle; la fila no es clicable para no duplicar destinos de foco.
  - Menú de fila: "Ver detalle", "Editar" y "Anular". "Editar" se oculta o deshabilita según el estado y RN-13. "Anular" solo está disponible si el préstamo está activo y sin pagos vigentes; si hay pagos, se muestra deshabilitado con la explicación "Tiene pagos vigentes; anula primero los pagos."
- Orden por defecto: fecha de desembolso descendente, con `id` como desempate estable.
- Móvil: columnas reducidas a Persona, Saldo pendiente y Estado, con scroll horizontal controlado.
- **Cargando:** `p-skeleton` con la forma de la tabla.
- **Vacío:** "Aún no hay préstamos registrados." y botón "Registrar préstamo". Si no hay personas activas, se añade un enlace a Personas para registrar la primera.
- **Error:** mensaje claro y botón "Reintentar".
- **Operación en curso:** botón deshabilitado con indicador de progreso.

### Diálogo de alta y edición

- Alta: Persona, Monto, Moneda, Tasa de interés, Fecha de desembolso, Fecha de vencimiento, Modalidad de pago y Descripción.
- Persona: obligatoria; el selector solo muestra personas activas y permite buscar por nombre o documento. En edición se muestra como dato de solo lectura (RN-20).
- Monto: obligatorio, mayor que 0, hasta 2 decimales y dentro del máximo de `numeric(14,2)`. No hay un tope de negocio distinto del esquema.
- Moneda: PEN, como dato de solo lectura ("PEN — Sol peruano"); el `id` del catálogo se resuelve por código.
- Tasa: obligatoria, de 0 a 100, hasta 2 decimales; la tasa 0 es válida.
- Fechas: obligatorias. El desembolso no puede ser futuro (RN-19) y la fecha límite no puede ser anterior al desembolso (RN-12). Al editarla, tampoco puede quedar anterior a un pago vigente existente (RN-21).
- Modalidad: obligatoria; opciones del catálogo activo (`free_payment`, `single_payment`). Es informativa: no altera el vencimiento ni los pagos (RN-23).
- Descripción: opcional; se recorta y se envía como `null` si queda vacía.
- No se muestran campos editables de interés ni total: los calcula la base de datos.
- Edición con pagos vigentes: monto, tasa, moneda y fecha de desembolso se deshabilitan y se explica el motivo (RN-13). Descripción y fecha límite siguen editables.
- Errores debajo de cada campo, en lenguaje claro; se validan al salir del campo y al enviar.
- Botón primario "Guardar" / "Guardar cambios" a la derecha; se deshabilita mientras se envía y el diálogo no se cierra durante el guardado.
- Al guardar con éxito se cierra el diálogo, se refresca el listado y se muestra un toast.

### Diálogo de detalle

- Resumen superior con Monto, Interés, Total a pagar, Pagado y **Saldo pendiente** destacado; estado junto al título.
- Datos del préstamo: persona, moneda, tasa, modalidad, fecha de desembolso, fecha de vencimiento y descripción.
- Si está anulado: fecha y motivo de anulación.
- Acciones "Editar" y "Anular" según RN-13 y RN-14; "Anular" se deshabilita con pagos vigentes y muestra la explicación.
- Historial de movimientos: se difiere a la spec 004; esta spec muestra solo el resumen financiero y los datos del préstamo.
- La etiqueta "Registrar pago" no se incluye: pertenece a la spec 004.

### Diálogo de anulación

- Confirmación explícita con el texto "Anular préstamo" y el botón de peligro "Anular préstamo".
- Motivo obligatorio, con validación antes de enviar.
- Llama a la RPC `void_loan`; no hace `update` directo.
- Si la base de datos rechaza por RN-14, el diálogo permanece abierto y muestra el mensaje de la regla, sin detalles técnicos.
- Si la operación tiene éxito, el préstamo pasa a "Anulado" y se refresca listado y detalle.

### Formatos y accesibilidad

- Montos: `Intl.NumberFormat` con locale `es-PE`, 2 decimales, moneda visible y alineación a la derecha.
- Fechas: solo fecha, con `DatePipe` y locale `es-PE`; sin hora y sin formatos escritos a mano.
- Tasa: hasta 2 decimales, con el formato del locale y el símbolo `%`.
- Valores vacíos: `—`.
- Contraste AA, foco visible, etiqueta asociada a cada campo, iconos con `aria-label` y estados anunciados con `aria-live`.
- Áreas táctiles de al menos 44 px en móvil.

## Criterios de aceptación

### CA-01: Listado inicial
**Dado** que el prestamista autenticado tiene préstamos registrados,
**Cuando** abre la pantalla Préstamos,
**Entonces** ve solo sus préstamos, paginados y ordenados por fecha de desembolso descendente, con `id` como desempate.

### CA-02: Búsqueda
**Dado** que hay préstamos registrados,
**Cuando** busca por nombre, apellidos o documento de la persona,
**Entonces** el listado muestra solo las coincidencias y vuelve a la primera página.

### CA-03: Filtros
**Dado** que hay préstamos en distintos estados y fechas,
**Cuando** aplica los filtros de estado financiero, persona y rango de fechas de desembolso,
**Entonces** el listado y el total de registros reflejan la combinación elegida.

### CA-04: Alta válida
**Dado** que existe una persona activa,
**Cuando** el prestamista registra un préstamo con monto, tasa, fechas y modalidad válidos,
**Entonces** el préstamo aparece en el listado con interés, total y estado calculados por la base de datos.

### CA-05: Validaciones de alta
**Dado** que el prestamista está en el diálogo de alta,
**Cuando** deja campos obligatorios vacíos, pone un monto menor o igual que 0, una tasa fuera de 0 a 100 o una fecha límite anterior al desembolso,
**Entonces** el formulario muestra el error y no llama a Supabase; si se intenta por fuera, la base de datos lo rechaza.

### CA-06: Interés y totales
**Dado** un préstamo de 1,000.00 con tasa 10,
**Cuando** se consulta el listado o el detalle,
**Entonces** se muestran interés 100.00, total 1,100.00, pagado 0.00 y saldo 1,100.00, todos leídos de la base de datos.

### CA-07: Detalle
**Dado** un préstamo existente,
**Cuando** el prestamista abre su detalle,
**Entonces** ve monto, interés, total a pagar, pagado, saldo, estado y datos del préstamo, y el estado coincide con `v_loan_balances`.

### CA-08: Edición sin pagos
**Dado** un préstamo activo sin pagos vigentes,
**Cuando** el prestamista edita monto, tasa, moneda, fechas, modalidad o descripción,
**Entonces** los cambios se guardan y el interés y el total se recalculan en la base de datos.

### CA-09: Edición con pagos vigentes
**Dado** un préstamo con al menos un pago vigente,
**Cuando** el prestamista intenta editar monto, tasa, moneda o fecha de desembolso,
**Entonces** el formulario los muestra deshabilitados y la base de datos rechaza cualquier intento directo, con el mensaje de RN-13.

### CA-10: Edición permitida con pagos vigentes
**Dado** un préstamo con pagos vigentes,
**Cuando** el prestamista edita la descripción o la fecha límite (respetando RN-12 y RN-21),
**Entonces** el cambio se guarda y no se alteran el interés, el total ni los pagos.

### CA-11: Anulación permitida
**Dado** un préstamo activo sin pagos vigentes,
**Cuando** el prestamista confirma "Anular préstamo" con un motivo,
**Entonces** el préstamo queda en estado "Anulado", conserva su historial y no se borra ninguna fila.

### CA-12: Anulación bloqueada por pagos
**Dado** un préstamo con al menos un pago vigente,
**Cuando** se intenta anular,
**Entonces** la acción no está disponible en la interfaz y `void_loan` la rechaza con el mensaje de RN-14.

### CA-13: Anulado inmutable
**Dado** un préstamo anulado,
**Cuando** se intenta editar, volver a anular o reactivar,
**Entonces** la base de datos rechaza la operación y la interfaz lo muestra como solo lectura.

### CA-14: Persona dada de baja
**Dado** que una persona está dada de baja,
**Cuando** se intenta crear un préstamo para ella,
**Entonces** el selector no la ofrece y la base de datos rechaza el alta. Los préstamos históricos de esa persona siguen visibles.

### CA-15: Concurrencia de alta y baja (QA-12)
**Dado** que una persona no tiene préstamos con saldo,
**Cuando** una sesión la da de baja y otra intenta crearle un préstamo al mismo tiempo,
**Entonces** las operaciones se serializan: o la baja falla por RN-15, o el alta falla porque la persona ya está dada de baja; nunca quedan ambas como válidas.

### CA-16: Sin borrado físico
**Dado** un usuario autenticado,
**Cuando** intenta `DELETE` sobre `loans`,
**Entonces** la operación falla por permisos y no existe política `DELETE`.

### CA-17: Aislamiento por usuario
**Dado** que existen dos usuarios con préstamos registrados,
**Cuando** cada uno consulta la tabla o la vista,
**Entonces** solo ve sus propios préstamos y sus propios importes.

### CA-18: Estados de pantalla
**Dado** que la pantalla carga datos,
**Cuando** está esperando, no hay resultados o falla la consulta,
**Entonces** muestra esqueleto, estado vacío con acción o mensaje de error con "Reintentar", respectivamente.

### CA-19: Accesibilidad y móvil
**Dado** que se usa la pantalla con teclado o en un viewport móvil,
**Cuando** se navega, se abren los diálogos y se usa la tabla,
**Entonces** el foco es visible, el orden de tabulación es lógico, los estados no dependen solo del color y la tabla no desborda la página.

### CA-20: Tasa 0
**Dado** que el prestamista registra un préstamo con tasa 0,
**Cuando** guarda,
**Entonces** el préstamo se crea con interés 0.00 y total igual al monto.

### CA-21: Desembolso futuro
**Dado** que el prestamista está en el diálogo de alta,
**Cuando** elige una fecha de desembolso posterior a hoy,
**Entonces** el formulario muestra el error y la base de datos rechaza el alta (RN-19).

### CA-22: Persona inmutable
**Dado** un préstamo existente,
**Cuando** se intenta cambiar su persona por la interfaz o por fuera de ella,
**Entonces** el campo no es editable en el formulario y la base de datos rechaza el cambio (RN-20).

### CA-23: Varios préstamos por persona
**Dado** que una persona activa ya tiene un préstamo activo,
**Cuando** el prestamista le registra otro préstamo válido,
**Entonces** el alta se permite y ambos aparecen en el listado (RN-22).

### CA-24: Vencimiento anterior a un pago
**Dado** un préstamo con un pago vigente,
**Cuando** se edita la fecha límite a una anterior a ese pago,
**Entonces** el formulario y la base de datos rechazan el cambio (RN-21). Un pago posterior al vencimiento sigue siendo válido.

### CA-25: Modalidad informativa
**Dado** un préstamo con modalidad `free_payment` o `single_payment`,
**Cuando** se guarda y se consulta,
**Entonces** la modalidad se muestra y se conserva, pero no altera las fechas ni la cantidad de pagos permitidos (RN-23).

## Casos de prueba

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| CP-01 | Alta con todos los campos válidos | pgTAP / manual | Fila creada con `owner_id = auth.uid()`, `status = 'active'` e `interest_amount` calculado |
| CP-02 | Alta con tasa 0 | pgTAP | Permitida; `interest_amount = 0.00` y total igual al monto |
| CP-03 | Alta con monto 0 o negativo | pgTAP / unitario | Rechazada por el `CHECK` de monto y por el formulario |
| CP-04 | Alta con tasa negativa o mayor que 100 | pgTAP / unitario | Rechazada por el `CHECK` de tasa y por el formulario |
| CP-05 | Alta con tasa de 2 decimales | pgTAP | Interés redondeado a 2 decimales según RN-01 |
| CP-06 | Alta sin persona | pgTAP / unitario | Rechazada por `not null` y por el formulario |
| CP-07 | Alta con persona de otro usuario | pgTAP | Rechazada por el trigger de propiedad |
| CP-08 | Alta con persona dada de baja | pgTAP | Rechazada (RN-15) |
| CP-09 | Alta con moneda o modalidad de otro tipo | pgTAP | Rechazada por la clave foránea compuesta |
| CP-10 | Alta con moneda o modalidad de otro usuario | pgTAP | Rechazada por el trigger de propiedad |
| CP-11 | Alta con fecha límite anterior al desembolso | pgTAP / unitario | Rechazada por `loans_due_date_check` y por el formulario |
| CP-12 | Alta con tasa o monto fuera de la precisión de la columna | pgTAP / unitario | Rechazada sin desbordar el tipo |
| CP-13 | Edición de descripción sin pagos | pgTAP / manual | Cambio persistido y `updated_at` actualizado |
| CP-14 | Edición de monto con pago vigente | pgTAP | Rechazada por el trigger de RN-13 |
| CP-15 | Edición de tasa con pago vigente | pgTAP | Rechazada por el trigger de RN-13 |
| CP-16 | Edición de moneda con pago vigente | pgTAP | Rechazada por el trigger de RN-13 |
| CP-17 | Edición de fecha de desembolso con pago vigente | pgTAP | Rechazada por el trigger de RN-13 |
| CP-18 | Edición de fecha límite con pago vigente | pgTAP | Permitida, sujeta a RN-12 y RN-21 |
| CP-19 | Edición de fecha límite a una anterior a un pago vigente | pgTAP / manual | Rechazada (RN-21) |
| CP-20 | Edición de un préstamo anulado | pgTAP | Rechazada |
| CP-21 | Anulación con motivo y sin pagos vigentes | pgTAP / manual | `status = 'voided'`, motivo y fecha guardados; historial conservado |
| CP-22 | Anulación sin motivo | pgTAP / manual | Rechazada por `void_loan` y por el formulario |
| CP-23 | Anulación con pagos vigentes | pgTAP | Rechazada por `void_loan` (RN-14) |
| CP-24 | Anulación de un préstamo ya anulado | pgTAP | Rechazada |
| CP-25 | Anulación de un préstamo de otro usuario | pgTAP | No encontrado o no autorizado |
| CP-26 | Vistas y estados financieros | pgTAP | `current`, `overdue`, `paid` y `voided` se derivan según `v_loan_balances` y `today()` |
| CP-27 | Vista `v_loans_overview` con otro usuario | pgTAP | Solo filas propias |
| CP-28 | `DELETE` directo sobre `loans` | pgTAP / SQL | Error de permisos |
| CP-29 | Alta y baja concurrentes de la misma persona | SQL / manual con dos sesiones | Una de las dos falla; nunca quedan ambas válidas (QA-12) |
| CP-30 | Edición de monto concurrente con un pago | SQL / manual con dos sesiones | La edición se rechaza si el pago queda vigente primero (RN-13) |
| CP-31 | Búsqueda y filtros del listado | Unitario / manual | Devuelve las coincidencias y totales esperados |
| CP-32 | Paginación con orden estable | Unitario / manual | Sin filas duplicadas ni saltadas entre páginas |
| CP-33 | Estados de pantalla y error de red | Manual | Esqueleto, vacío con acción y error con "Reintentar" |
| CP-34 | Formato de montos, fechas y tasa | Manual / unitario | Locale `es-PE`, moneda visible, saldo destacado y `—` en vacíos |
| CP-35 | Navegación por teclado y vista móvil | Manual | Foco visible, orden lógico, estados con texto e icono y tabla sin desbordar |
| CP-36 | Validadores del formulario | Unitario | Monto, tasa, fechas y persona obligatoria se validan sin llamar a Supabase |
| CP-37 | Alta con fecha de desembolso futura | pgTAP / unitario | Rechazada por el trigger (RN-19) y por el formulario |
| CP-38 | Cambio de `person_id` en un préstamo existente | pgTAP | Rechazado por el trigger (RN-20) |
| CP-39 | Dos préstamos activos para la misma persona | pgTAP | Permitido; ambas filas existen (RN-22) |
| CP-40 | Modalidad `single_payment` o `free_payment` | pgTAP / manual | Se conserva y se muestra; no altera fechas ni pagos (RN-23) |
| CP-41 | Moneda en el formulario | Unitario / manual | Se muestra PEN como solo lectura; el formulario no permite cambiarla |
| CP-42 | Edición de un préstamo pagado de una persona dada de baja | pgTAP | Permitida: RN-15 solo aplica al alta |
| CP-43 | Alta con un catálogo inactivo | pgTAP | Rechazada; en la edición se permite conservar un catálogo desactivado |

## Decisiones adoptadas

Todas las preguntas de esta spec quedaron resueltas el 2026-11-10. No hay preguntas abiertas.

| ID | Pregunta | Decisión |
|---|---|---|
| PA-01 | Varios préstamos activos por persona | Permitidos (RN-22). |
| PA-02 | Fecha de desembolso futura | No permitida; solo hoy o anterior (RN-19). |
| PA-03 | Cambiar la persona de un préstamo | No; `person_id` inmutable (RN-20). |
| PA-04 | Efecto de la modalidad de pago | Informativa en el MVP (RN-23). |
| PA-05 | Presentación de la moneda | PEN como dato de solo lectura, con el catálogo resuelto por código. |
| PA-06 | Filtros del listado | Búsqueda por nombre, apellidos o documento; estado financiero; persona; rango de desembolso. |
| PA-07 | Historial en el detalle | Se difiere a la spec 004; esta spec muestra solo el resumen financiero. |
| PA-08 | Edición de un préstamo pagado | RN-13 sin excepciones: descripción y fecha límite editables; monto, tasa, moneda y desembolso bloqueados. |
| PA-09 | Fecha de vencimiento con pagos vigentes | Editable, sujeta a RN-12 y RN-21. |
| PA-10 | Estado en el listado | Solo el estado financiero, en una columna. |
| PA-11 | Anular con pagos vigentes | Acción deshabilitada con explicación; la base de datos sigue siendo la autoridad. |
| PA-12 | Límites de monto y tasa | Los del esquema: monto mayor que 0 hasta 999,999,999,999.99; tasa de 0 a 100. |
| PA-13 | Orden por defecto | Fecha de desembolso descendente con `id` como desempate. |
| PA-14 | Préstamo para una persona dada de baja | No permitido; el selector solo muestra personas activas y la base de datos lo rechaza. |
| PA-15 | Vencimiento anterior a un pago | Rechazado (RN-21). |

**Bloqueo de QA-12 aprobado (P-03):** `for share` al validar la persona en el alta del préstamo y `for update` en la baja de la persona. `for key share` no es suficiente.
