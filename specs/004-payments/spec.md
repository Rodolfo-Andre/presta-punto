# Spec 004: Payments

**Estado:** Hecha (2026-12-04)

---

## Descripción del requerimiento

Registro de los pagos que el prestamista recibe de un préstamo, consulta de su historial de movimientos y anulación de pagos con motivo. El pago reduce el saldo pendiente y actualiza el estado financiero del préstamo de forma derivada en la base de datos. Un pago nunca se edita ni se borra: se anula y se conserva su historial.

## Objetivo

Que el prestamista registre cobros parciales o totales desde el detalle de un préstamo, vea con claridad cuánto ha cobrado y cuánto falta, y pueda corregir un pago registrado por error sin perder la trazabilidad, con las reglas garantizadas por la base de datos y una interfaz acorde a `docs/UI_GUIDELINES.md`.

## Alcance

### Incluye

- Registro de un pago desde el detalle de un préstamo activo con saldo pendiente.
- Pago parcial o pago por el saldo total; el préstamo pasa a `paid` cuando el saldo llega a 0.
- Validación de monto, fecha y saldo antes de enviar; la base de datos sigue siendo la autoridad.
- Historial de movimientos del préstamo: desembolso, pagos, anulaciones de pago y anulación del préstamo.
- Anulación de un pago vigente con confirmación y motivo obligatorio, conservando el pago original.
- Actualización automática de saldo, pagado y estado financiero después de registrar o anular.
- Migración para completar la vista de movimientos con los identificadores y estados que necesita la interfaz, y para añadir el índice del historial.
- Pruebas pgTAP de las reglas de pagos, concurrencia y permisos.
- Pruebas unitarias de validadores, servicio y componentes, y pruebas e2e de los flujos principales.
- Estados de carga, vacío y error, accesibilidad y responsive según `docs/UI_GUIDELINES.md`.

### No incluye

- Edición de un pago registrado (RN-09).
- Borrado físico de pagos o restauración de pagos anulados (RN-09).
- Una pantalla global de pagos: el registro y la consulta se hacen desde el detalle de cada préstamo, según `docs/UI_GUIDELINES.md`.
- Medios de pago, comprobantes, adjuntos, impresión o conciliación bancaria.
- Cronograma de cuotas, amortización, interés moratorio o interés compuesto.
- Pagos en monedas distintas de la del préstamo; en el MVP solo existe PEN.
- Reportes y dashboard (spec 005).
- Anulación de un préstamo con pagos vigentes; sigue siendo RN-14 y se resuelve anulando primero los pagos.

## Pre-requisitos

| # | Acción | Responsable | Estado |
|---|---|---|---|
| P-01 | Responder PA-01 a PA-04 de esta spec. | Usuario | Hecha (2026-12-02) |
| P-02 | Aprobar la spec y el plan. | Usuario | Hecha (2026-12-02) |
| P-03 | Confirmar que la spec 003 está cerrada y que las migraciones 015 y 016 están aplicadas en el proyecto de desarrollo. | Usuario / backend | Hecha (003 cerrada el 2026-12-02) |
| P-04 | Confirmar que el dataset QA incluye al menos un préstamo cancelado y uno con pago anulado para las pruebas. | Usuario / qa | Hecha (2026-12-03) |

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`.

| Referencia | Aplicación en esta spec |
|---|---|
| RN-03 | El saldo es `total a pagar − pagos vigentes`; se lee de `v_loan_balances` y el frontend no lo recalcula. |
| RN-04 | La imputación a interés y capital es acumulada y la calcula la base de datos; el pago no guarda esa imputación. |
| RN-07 | El monto del pago debe ser mayor que 0 y no puede superar el saldo pendiente en el momento de la transacción. |
| RN-08 | Solo se registran pagos en préstamos activos con saldo mayor que 0. |
| RN-09 | Los pagos no se editan ni se borran. Se anulan con un motivo obligatorio y el registro se conserva; una anulación no se revierte, se registra un pago nuevo. |
| RN-10 | Registrar y anular pagos se hace con las RPC `register_payment` y `void_payment`; no hay escritura directa desde el cliente. Las funciones bloquean las filas necesarias para evitar pagos simultáneos que superen el saldo. |
| RN-11 | La fecha de pago no puede ser anterior a la fecha de desembolso del préstamo. |
| RN-13 | Un pago vigente bloquea monto, tasa, moneda y fecha de desembolso del préstamo; la interfaz de préstamos ya lo aplica. |
| RN-14 | Un préstamo con pagos vigentes no se puede anular; hay que anular primero sus pagos. |
| RN-17 | La fecha de negocio se obtiene de `today()` en `America/Lima`; el cliente no compara fechas para derivar estados. |
| RN-23 | La modalidad de pago es informativa: no limita la cantidad de pagos ni el monto de cada uno. |
| Sección 8 | RLS por propietario; no se registran datos sensibles en logs ni en mensajes de error. |

### Precisión del registro y de la anulación

- `amount` es `numeric(14,2)`, mayor que 0 y hasta el saldo pendiente; se admiten 2 decimales. Un pago igual al saldo es válido y deja el préstamo en `paid`.
- El saldo se calcula en la base de datos con los pagos vigentes. El frontend muestra el saldo de la vista, pero no lo recalcula ni confía en el valor de pantalla para autorizar el pago.
- La fecha de pago no puede ser anterior al desembolso (RN-11). Se permiten fechas futuras (PA-01); el saldo se reduce al registrar el pago, aunque la fecha sea posterior a hoy. El formulario muestra un aviso informativo no bloqueante cuando la fecha es futura.
- No se añade una cota superior de fecha en la base de datos: `register_payment` mantiene la validación de RN-11.
- Un pago posterior a la fecha límite del préstamo es válido; RN-11 solo exige que no sea anterior al desembolso. El préstamo puede estar vencido y seguir recibiendo pagos.
- Un pago solo se registra en un préstamo `active` con saldo mayor que 0 (RN-08). No se registra en préstamos anulados ni cancelados.
- La anulación exige un motivo no vacío y se hace con `void_payment`; el pago conserva `payment_date`, `amount`, `notes`, `created_at`, `void_reason` y `voided_at`.
- Anular un pago puede devolver un préstamo de `paid` a `current` u `overdue`. Es una consecuencia derivada de RN-03 y RN-09; la interfaz lo advierte antes de confirmar (PA-04).
- El historial incluye el desembolso y, si existe, la anulación del préstamo; no se inventan movimientos ni se recalculan importes en el cliente.
- No existe una pantalla global de pagos. El detalle del préstamo es el punto de registro y consulta.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El detalle de un préstamo muestra su historial de movimientos y el botón "Registrar pago" cuando el préstamo está activo y tiene saldo. |
| RF-02 | El prestamista puede registrar un pago con monto, fecha y notas opcionales. |
| RF-03 | El formulario valida monto mayor que 0, hasta el saldo, máximo de 2 decimales y fecha no anterior al desembolso; las fechas futuras se permiten con un aviso informativo. |
| RF-04 | El registro se hace exclusivamente con la RPC `register_payment`; el cliente no inserta en `payments`. |
| RF-05 | Tras un registro exitoso se refrescan el detalle, el historial y el listado, y se muestra un toast. |
| RF-06 | Si el préstamo está cancelado o anulado, "Registrar pago" se oculta o se deshabilita con una explicación breve; la base de datos también lo rechaza. |
| RF-07 | El historial muestra fecha, tipo de movimiento, monto, estado y detalle o motivo, del más reciente al más antiguo. |
| RF-08 | El prestamista puede anular un pago vigente con confirmación explícita y motivo obligatorio mediante `void_payment`. |
| RF-09 | Un pago anulado no se puede editar, borrar, restaurar ni volver a anular. |
| RF-10 | La anulación actualiza el saldo y el estado financiero del préstamo; si el préstamo estaba cancelado, puede volver a vigente o vencido. |
| RF-11 | El historial y el detalle muestran solo datos del usuario autenticado. |
| RF-12 | Los errores de la base de datos se traducen a mensajes claros en español, sin detalles técnicos ni datos sensibles. |
| RF-13 | Ninguna acción de la pantalla borra pagos ni préstamos físicamente. |
| RF-14 | El sistema impide pagos concurrentes que en conjunto superen el saldo. |
| RF-15 | El historial no hace una consulta por movimiento; se obtiene de una vista. |
| RF-16 | El sistema conserva la fecha original del pago aunque se anule y muestra la fecha y el motivo de la anulación. |
| RF-17 | Las notas vacías se guardan como `null` y se muestran como `—` cuando faltan. |
| RF-18 | La modalidad de pago no limita la cantidad de pagos ni el monto de cada uno (RN-23). |

## Requerimientos no funcionales

| ID | Requerimiento |
|---|---|
| RNF-01 | TypeScript estricto; sin `any`. |
| RNF-02 | Componentes standalone, señales para el estado y control flow nativo (`@if`, `@for`). |
| RNF-03 | `inject()` en servicios y componentes; `OnPush` por defecto de Angular 22. |
| RNF-04 | Saldos, estados y movimientos se leen de la base de datos; el frontend no calcula importes ni infiere estados. |
| RNF-05 | RLS activo; el cliente nunca recibe pagos ni movimientos de otro usuario. |
| RNF-06 | No se escriben datos sensibles ni detalles técnicos en logs o mensajes de error. |
| RNF-07 | Migraciones versionadas en `supabase/migrations/`; nada se aplica a producción sin aprobación. |
| RNF-08 | Interfaz según `docs/UI_GUIDELINES.md`: tokens del tema, estados de carga/vacío/error, foco visible y navegación por teclado. |
| RNF-09 | El detalle y el historial son usables en móvil, sin desbordar la página y con áreas táctiles de al menos 44 px. |
| RNF-10 | Montos alineados a la derecha, con cifras tabulares y moneda visible; fechas con el locale `es-PE`. |
| RNF-11 | Textos de interfaz en español y términos coherentes con `docs/BUSINESS_RULES.md`. |
| RNF-12 | Pruebas pgTAP, unitarias y e2e automatizadas; las comprobaciones visuales y de teclado quedan documentadas como manuales. |

## Modelo de datos involucrado

| Objeto | Uso en esta spec |
|---|---|
| `payments` | Pago con `loan_id`, `amount`, `payment_date`, `notes`, `status`, `void_reason`, `voided_at`, `created_at`. Solo se escribe mediante RPC. |
| `v_loan_balances` | Fuente de `total_due`, `paid_amount`, `balance`, `interest_recovered`, `principal_recovered` y `financial_status`. |
| `v_loans_overview` | Detalle del préstamo con saldo, estado, persona, moneda y modalidad; se refresca después de cada pago o anulación. |
| `v_loan_movements` | Historial unificado. Requiere completarse con el identificador del movimiento y el estado del pago para poder anular desde la interfaz y distinguir un pago vigente de uno anulado. |
| `register_payment(p_loan_id, p_amount, p_payment_date, p_notes)` | RPC de registro con bloqueo del préstamo y validación de RN-07, RN-08 y RN-11. |
| `void_payment(p_payment_id, p_reason)` | RPC de anulación con motivo obligatorio y bloqueo del pago. |
| `today()` | Fecha de negocio `America/Lima`, usada para el estado `overdue`. No limita la fecha de pago: se permiten fechas futuras (PA-01). |

Notas:

- `payments` no se edita ni se borra. El trigger `trg_payments_prevent_edit` ya impide modificar los datos originales.
- `void_reason` y `voided_at` solo existen en pagos anulados y los fija la RPC.
- El historial no requiere una tabla nueva; sigue siendo una vista.
- La vista de movimientos no debe duplicar importes ni estados calculados: el estado del pago es `active` o `voided` y el estado financiero del préstamo sigue saliendo de `v_loan_balances`.

## Diseño técnico

### Qué se reutiliza

- Tabla `payments`, su `CHECK` de anulación, el trigger de inmutabilidad y las políticas RLS.
- RPC `register_payment` y `void_payment` con `security definer`, `search_path` fijo y comprobación de `auth.uid()`.
- Vista `v_loan_balances` como única fuente de saldos y estados.
- Vista `v_loans_overview` para refrescar el detalle después de una operación.
- Vista `v_loan_movements` como base del historial, completándola en la migración 017.
- Patrones de diálogos, formularios reactivos, toasts, estados y formatos de la spec 003.
- Suite Playwright Test y runbook de `docs/QA_AUTOMATION.md` para la capa de regresión.

### Migración nueva prevista: 017

Se prevé una migración `20261202000017_017_payments_rules.sql` (numeración a confirmar al implementar). No modifica las migraciones 001 a 016; las sustituye con `create or replace` donde haga falta.

| # | Cambio | Motivo |
|---|---|---|
| 1 | Extender `v_loan_movements` con `movement_id` y `payment_status`. | Permite identificar el pago que se quiere anular y distinguir un pago vigente de uno anulado sin consultar `payments` por cada fila. |
| 2 | Conservar el movimiento de pago original con su fecha y estado, y añadir un movimiento `payment_voided` con la fecha y el motivo de la anulación (PA-02). | Evita perder la fecha original del pago y cumple la idea de historial de `docs/DATA_MODEL.md`. |
| 3 | Añadir el índice `payments (loan_id, payment_date, created_at)` para el historial, incluidos los pagos anulados. | El índice actual solo cubre pagos vigentes; el historial lee todos. |
| 4 | Normalizar las notas vacías a `null` en `register_payment`. | Evita cadenas vacías en el historial y sigue el patrón de las descripciones de préstamos. |
| 5 | No se añade una cota superior de fecha en `register_payment`: las fechas futuras se permiten (PA-01). | La decisión mantiene RN-11 como única restricción de fecha. |
| 6 | No se añade ninguna restricción nueva a `void_payment` (PA-04); el cambio de estado del préstamo es derivado. | RN-09 permite anular y el saldo se recalcula en la vista. |
| 7 | Mantener los permisos: `select` para `authenticated` sobre las vistas y ejecución de las RPC; sin escritura directa en `payments` y sin acceso para `anon`. | Privilegios mínimos y RLS. |

> El SQL definitivo, los nombres de columnas y el orden exacto de las ramas de la vista se escriben en la implementación, después de responder las preguntas abiertas.

### Historial y anulación desde la interfaz

- La vista debe exponer un identificador estable por movimiento. Para un pago, el `movement_id` es `payments.id`; para el desembolso y la anulación del préstamo, `loans.id`.
- La interfaz usa `movement_id` y `movement_type` como clave de fila y para decidir si muestra la acción "Anular pago".
- La acción "Anular pago" solo aparece en pagos con `payment_status = 'active'`. Un pago anulado se muestra como solo lectura.
- El historial se carga al abrir el detalle y se recarga después de registrar o anular un pago. No se hace una consulta por fila.

### Concurrencia

- `register_payment` bloquea la fila del préstamo con `for update` y recalcula el saldo antes de insertar. Dos pagos simultáneos no pueden superar el saldo: el segundo espera, ve el pago confirmado y falla si excede.
- `void_payment` bloquea la fila del pago; dos anulaciones simultáneas del mismo pago se serializan y la segunda falla.
- La combinación de `void_payment` con `register_payment` o `void_loan` puede producir un rechazo conservador, pero no dejar saldos negativos ni pagos activos en préstamos anulados. Se documenta el comportamiento y se prueba con dos sesiones.
- El guion de concurrencia se añade a `supabase/README.md`, igual que CP-29 y CP-30 de la spec 003.

### Tipos

- Añadir `Payment`, `PaymentInput`, `PaymentMovement`, `PaymentMovementType` y `PaymentStatus` en `payment.model.ts`, alineados con la tabla y la vista.
- `PaymentMovementType` es `'disbursement' | 'payment' | 'payment_voided' | 'loan_voided'`.
- `PaymentStatus` es `'active' | 'voided'`.
- Si el proyecto incorpora tipos generados de Supabase, regenerarlos después de aplicar la 017; mientras tanto, mantener tipos manuales sin `any` y anotar la deuda QA-10 de la spec 002.

## Interfaz

### Detalle del préstamo

- Se mantiene el diálogo de detalle de la spec 003 y se añade:
  - Botón primario "Registrar pago" cuando el préstamo está activo y `balance > 0`.
  - Si el préstamo está cancelado, el botón se deshabilita con la explicación "El préstamo ya está cancelado.".
  - Si el préstamo está anulado, no se muestra la acción de pago.
  - Sección "Historial de movimientos" debajo del resumen y los datos del préstamo.
- El botón "Registrar pago" es la acción principal del detalle; "Editar" y "Anular" siguen disponibles según las reglas de la spec 003.
- Después de registrar o anular un pago, el diálogo se mantiene abierto, se refresca el préstamo y el historial, y se muestra un toast.

### Diálogo "Registrar pago"

- Muestra el préstamo, la persona, la moneda y el saldo pendiente.
- Campos:
  - Monto: obligatorio, mayor que 0, máximo el saldo, hasta 2 decimales, con la moneda visible.
  - Fecha de pago: obligatoria, por defecto hoy y no anterior al desembolso. Se permiten fechas futuras; cuando la fecha elegida es posterior a hoy, se muestra un aviso informativo de que el saldo se reducirá al registrar el pago.
  - Notas: opcionales; se recortan y se envían como `null` si quedan vacías.
- Errores debajo de cada campo; se validan al salir y al enviar.
- Botón primario "Registrar pago" a la derecha; se deshabilita y muestra progreso mientras envía.
- Si la base de datos rechaza por saldo o fecha, el diálogo permanece abierto y muestra el mensaje de la regla.
- Al guardar con éxito se cierra el diálogo, se refresca el detalle y se muestra un toast.

### Diálogo "Anular pago"

- Confirmación explícita con el monto y la fecha del pago y el texto de que el pago se conservará.
- Motivo obligatorio, con validación antes de enviar.
- Si el préstamo está cancelado, se advierte que volverá a quedar vigente o vencido según la fecha límite y el saldo (PA-04).
- Botón de peligro "Anular pago"; se deshabilita y muestra progreso mientras envía.
- Llama a `void_payment`; no hace `update` directo.
- Si la base de datos rechaza, el diálogo permanece abierto y muestra el mensaje de la regla.
- Al confirmar, se refresca el detalle y el historial y se muestra un toast.

### Historial de movimientos

- Tabla o lista con columnas: Fecha, Movimiento, Monto, Estado, Detalle y Acción.
- Movimientos:
  - Desembolso: monto del préstamo, sin estado financiero.
  - Pago: monto, estado "Vigente" o "Anulado", notas.
  - Anulación de pago: monto, estado "Anulado", motivo.
  - Anulación del préstamo: monto, estado "Anulado", motivo.
- Estados con etiqueta, color e icono: pago vigente en verde/success; pago anulado en gris/secondary.
- "Anular pago" solo en filas de pago vigente; abre el diálogo de anulación.
- En móvil, las columnas se reducen o el historial usa tarjetas apiladas; nunca desborda la página.
- **Cargando:** esqueleto con la forma del historial.
- **Vacío:** no aplica en la práctica porque el desembolso siempre existe; si la vista no devuelve filas, se muestra "No se pudieron cargar los movimientos." con "Reintentar".
- **Error:** mensaje claro y botón "Reintentar".

### Formatos y accesibilidad

- Montos con `Intl.NumberFormat`, locale `es-PE`, 2 decimales, moneda del préstamo visible y alineación a la derecha.
- Fechas con `DatePipe` y locale `es-PE`; sin hora.
- Valores vacíos: `—`.
- Contraste AA, foco visible, etiqueta asociada a cada campo, iconos con `aria-label`, notificaciones con `aria-live` y áreas táctiles de al menos 44 px.
- El diálogo no se cierra mientras hay una operación en curso.

## Criterios de aceptación

### CA-01: Pago parcial
**Dado** un préstamo activo con saldo pendiente,
**Cuando** el prestamista registra un pago válido menor que el saldo,
**Entonces** el pago queda vigente, el saldo disminuye y el estado financiero se mantiene vigente o vencido según corresponda.

### CA-02: Pago total
**Dado** un préstamo activo con saldo pendiente,
**Cuando** el prestamista registra un pago igual al saldo,
**Entonces** el saldo queda en 0 y el préstamo pasa a "Cancelado".

### CA-03: Pago mayor al saldo
**Dado** un préstamo con saldo pendiente,
**Cuando** se intenta registrar un pago mayor que el saldo,
**Entonces** el formulario y la base de datos lo rechazan con un mensaje claro y el saldo no cambia.

### CA-04: Validaciones del pago
**Dado** el diálogo de registro,
**Cuando** se deja el monto vacío o en 0 o se pone una fecha anterior al desembolso,
**Entonces** el formulario muestra el error y no llama a Supabase; la base de datos también rechaza la operación.

### CA-05: Pago en préstamo no disponible
**Dado** un préstamo anulado o cancelado,
**Cuando** se intenta registrar un pago,
**Entonces** la acción no está disponible en la interfaz y la base de datos la rechaza (RN-08).

### CA-06: Anulación de pago
**Dado** un pago vigente,
**Cuando** el prestamista confirma "Anular pago" con un motivo,
**Entonces** el pago queda anulado, conserva sus datos originales, el saldo aumenta y el estado del préstamo se recalcula.

### CA-07: Anulación sin motivo
**Dado** el diálogo de anulación,
**Cuando** se intenta confirmar sin motivo,
**Entonces** el formulario muestra el error y la base de datos rechaza la operación.

### CA-08: Pago anulado inmutable
**Dado** un pago anulado,
**Cuando** se intenta editar, borrar, restaurar o volver a anular,
**Entonces** la base de datos rechaza la operación y la interfaz lo muestra como solo lectura.

### CA-09: Reapertura de un préstamo cancelado
**Dado** un préstamo cancelado por un pago total,
**Cuando** se anula ese pago,
**Entonces** el saldo vuelve a ser mayor que 0 y el estado pasa a vigente o vencido según la fecha límite, con una advertencia previa.

### CA-10: Historial completo
**Dado** un préstamo con desembolso, pagos y anulaciones,
**Cuando** se abre su detalle,
**Entonces** el historial muestra todos los movimientos con fecha, tipo, monto, estado y motivo, sin consultas por fila y sin perder la fecha original de los pagos anulados.

### CA-11: Concurrencia de pagos
**Dado** un préstamo con saldo para un solo pago,
**Cuando** dos sesiones intentan registrar pagos que en conjunto superan el saldo,
**Entonces** una operación se confirma y la otra se rechaza; nunca queda un saldo negativo.

### CA-12: Aislamiento por usuario
**Dado** que existen dos usuarios con préstamos y pagos,
**Cuando** cada uno consulta el historial o intenta anular un pago,
**Entonces** solo ve y modifica sus propios pagos.

### CA-13: Sin escritura directa
**Dado** un usuario autenticado,
**Cuando** intenta insertar, actualizar o borrar directamente en `payments`,
**Entonces** la operación falla por permisos y solo las RPC pueden escribir.

### CA-14: Estados de pantalla
**Dado** que el historial carga datos,
**Cuando** está esperando o falla la consulta,
**Entonces** muestra esqueleto o mensaje de error con "Reintentar".

### CA-15: Accesibilidad y móvil
**Dado** el detalle y los diálogos en teclado o en un viewport móvil,
**Cuando** se navega y se usan las acciones,
**Entonces** el foco es visible, el orden de tabulación es lógico, los estados no dependen solo del color y la página no desborda.

### CA-16: Modalidad informativa
**Dado** un préstamo con modalidad `free_payment` o `single_payment`,
**Cuando** se registran pagos,
**Entonces** la modalidad no limita la cantidad ni el monto de los pagos (RN-23).

### CA-17: Pago con fecha futura
**Dado** un préstamo activo con saldo pendiente,
**Cuando** el prestamista registra un pago con fecha posterior a hoy y el resto de datos es válido,
**Entonces** el pago se registra, el saldo se reduce y el formulario muestra un aviso informativo no bloqueante sobre la fecha futura (PA-01).

## Casos de prueba

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| CP-44 | Pago parcial válido | pgTAP / manual | Pago vigente; saldo reducido y estado recalculado por la vista |
| CP-45 | Pago igual al saldo | pgTAP / manual | Saldo 0; préstamo en `paid` |
| CP-46 | Pago mayor al saldo | pgTAP / unitario | Rechazado por `register_payment` y por el formulario |
| CP-47 | Monto 0 o negativo | pgTAP / unitario | Rechazado por el `CHECK` y por el formulario |
| CP-48 | Fecha anterior al desembolso | pgTAP / unitario | Rechazada por RN-11 y por el formulario |
| CP-49 | Fecha futura | pgTAP / e2e | Permitida; el pago se registra, el saldo se reduce y el formulario muestra un aviso informativo |
| CP-50 | Pago en préstamo anulado | pgTAP | Rechazado por RN-08 |
| CP-51 | Pago en préstamo cancelado | pgTAP / manual | Rechazado por saldo 0; acción no disponible en la interfaz |
| CP-52 | Anulación con motivo | pgTAP / manual | Pago anulado; datos originales conservados; saldo actualizado |
| CP-53 | Anulación sin motivo | pgTAP / manual | Rechazada por `void_payment` y por el formulario |
| CP-54 | Anulación repetida | pgTAP | Rechazada; el pago ya está anulado |
| CP-55 | Anulación de un pago de otro usuario | pgTAP | No encontrado o no autorizado |
| CP-56 | Saldo y estado tras anular | pgTAP | El saldo vuelve a incluir el pago y el estado se recalcula |
| CP-57 | Reapertura de un préstamo cancelado | pgTAP / manual | Pasa de `paid` a `current` u `overdue` tras anular el pago |
| CP-58 | Escritura directa en `payments` | pgTAP / SQL | Error de permisos en `INSERT`, `UPDATE` y `DELETE` |
| CP-59 | Aislamiento por usuario | pgTAP | Cada usuario solo ve sus pagos y movimientos |
| CP-60 | Historial de movimientos | pgTAP / manual | Incluye desembolso, pagos, anulaciones y anulación del préstamo |
| CP-61 | Pago anulado en el historial | pgTAP / manual | Conserva la fecha original y muestra la anulación con motivo |
| CP-62 | Dos pagos concurrentes | SQL / manual con dos sesiones | Solo uno se confirma si juntos superan el saldo |
| CP-63 | Validación del formulario sin POST | Unitario / e2e | No se envía ninguna petición a `payments` ni a la RPC |
| CP-64 | Registro desde la interfaz | e2e / manual | El pago aparece en el historial y el saldo se refresca |
| CP-65 | Anulación desde la interfaz | e2e / manual | El pago pasa a anulado y el saldo se refresca |
| CP-66 | Formatos y estados | e2e / manual | Montos `es-PE`, fechas locales, estados con texto e icono y `—` en vacíos |
| CP-67 | Estados de carga y error del historial | e2e / manual | Esqueleto y error con "Reintentar" |
| CP-68 | Teclado y móvil | manual | Foco visible, orden lógico y sin desbordamiento |
| CP-69 | Notas opcionales y normalizadas | pgTAP / unitario | Notas vacías se guardan como `null` y se muestran como `—` |
| CP-70 | Anulación de préstamo con pagos vigentes | pgTAP / manual | Bloqueada hasta anular los pagos (RN-14) |

## Decisiones adoptadas

Todas las preguntas de esta spec quedaron resueltas el 2026-12-02.

| ID | Pregunta | Decisión |
|---|---|---|
| PA-01 | ¿Se permite una fecha de pago posterior a hoy? | Sí. Se mantiene RN-11 como única restricción de fecha; el saldo se reduce al registrar el pago y el formulario muestra un aviso informativo no bloqueante. |
| PA-02 | ¿Cómo se representa un pago anulado en el historial? | Dos movimientos: el pago original con su fecha y estado "Anulado", y la anulación con su fecha y motivo. Se amplía `v_loan_movements`. |
| PA-03 | ¿En qué orden se muestra el historial? | Del más reciente al más antiguo, con desempate por `created_at` y tipo de movimiento. |
| PA-04 | ¿Se permite anular un pago que deja un préstamo cancelado y lo reabre? | Sí, con advertencia en el diálogo. El saldo y el estado se recalculan en la base de datos. |

La spec y el plan fueron aprobados el 2026-12-02. Antes de escribir código se actualizan `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md` y `docs/UI_GUIDELINES.md` (regla 1 de `AGENTS.md`).

## Cierre

| Verificación | Resultado |
|---|---|
| Migración 017 en desarrollo | Aplicada y verificada por MCP |
| pgTAP `tests/people.sql` | 34/34 |
| pgTAP `tests/loans.sql` | 61/61 |
| pgTAP `tests/payments.sql` | 55/55 |
| CP-62 con dos sesiones `psql` | Un pago confirmado y el otro rechazado con RN-07 en ambos órdenes |
| Pruebas unitarias | 144/144 |
| Playwright Test | 13/13 (CP-31 a CP-36 y CP-63 a CP-68) |
| QA MCP | CP-63 a CP-66 y CP-68; capturas en `.playwright-mcp/qa-004/` |
| Build, lint y formato | En verde |

Spec cerrada el 2026-12-04. El detalle de tareas y el veredicto del reviewer están en `tasks.md`.
