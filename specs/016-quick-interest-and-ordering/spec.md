# Spec 016: Pago rápido de interés y orden por acción

**Estado:** Hecha (2026-12-25)

---

## Descripción del requerimiento

En el detalle de un préstamo, el cronograma de intereses debe ofrecer una acción para **registrar el pago del interés del primer periodo con interés pendiente** con el formulario de pago precargado. La acción se muestra solo en ese periodo y abre «Registrar pago» con el tipo «Interés», el monto pendiente del periodo, la fecha de hoy y la nota «Pago de interés del periodo N»; todos los campos quedan editables como en un pago normal, incluido el tipo, el monto (para permitir pagos parciales), la fecha y las notas.

Además, el historial de movimientos debe ordenarse por la **fecha y hora de la acción desencadenada** (registro del pago, devolución o anulación), no por la fecha del hecho (fecha de pago, desembolso o devolución), que se sigue mostrando en cada fila. Ejemplo con los datos de prueba de Paty:

| Orden | Movimiento | Fecha mostrada (hecho) | Timestamp de la acción |
|---|---|---|---|
| 1 | Pago Vigente Interés | 01/03/2026 | 22/12/2026 23:41:09 |
| 2 | Anulación de pago Anulado Interés | 22/12/2026 | 22/12/2026 23:40:54 |
| 3 | Pago Anulado Interés | 01/03/2026 | 22/12/2026 23:40:32 |
| 4 | Desembolso | 31/01/2026 | 22/12/2026 23:39:27 |

Por último, los listados de registros deben ordenarse por defecto por **creados más recientes primero** (`created_at` descendente): Préstamos, Personas, Catálogos y la tabla de Reportes de préstamos. Los listados analíticos, el cronograma y los selectores mantienen su orden actual.

El 2026-12-25 el usuario ajustó el pago rápido: el botón debe ser más compacto, la fecha y el monto deben poder editarse, se reutiliza «Registrar pago» en lugar de un diálogo dedicado y el detalle del préstamo debe ser más ancho para evitar scroll horizontal en escritorio.

## Objetivo

Reducir los pasos para pagar el interés pendiente del periodo más antiguo reutilizando el formulario de pago existente, permitir pagos parciales y fechas elegidas por el usuario, hacer que el historial refleje el orden real de las acciones, unificar el orden por defecto de los listados de registros por fecha de creación y evitar el desplazamiento horizontal del detalle en escritorio, manteniendo los cálculos y la validación en la base de datos.

## Alcance

### Incluye

- Botón accesible «Pagar interés» en el cronograma, solo en el primer periodo con `interest_outstanding > 0`, compacto en escritorio y con área táctil de 44 px en móvil.
- Reutilización del diálogo «Registrar pago» con campos precargados y editables: tipo «Interés», monto del periodo, fecha de hoy y nota «Pago de interés del periodo N», con el mismo comportamiento de un pago normal.
- Registro mediante la RPC normal `register_payment`; la interfaz no invoca `register_period_interest_payment`.
- Diálogo «Detalle del préstamo» más ancho (`app-dialog-xl`) para evitar scroll horizontal en escritorio.
- Orden del historial de movimientos por timestamp de la acción descendente.
- Orden por defecto `created_at desc` en Préstamos, Personas, Catálogos y Reportes de préstamos.
- Exposición de `created_at` en `v_report_loans` e índices para los nuevos órdenes.
- Migración 028 posterior a la 027 (ya aplicada; se conserva la RPC de pago rápido en la base aunque la interfaz ya no la use).
- Pruebas pgTAP, unitarias y e2e; actualización de reglas, modelo de datos, guía de interfaz, QA, roadmap y changelog.

### No incluye

- Pago rápido de capital, de varios periodos a la vez o de periodos futuros no iniciados.
- Pago mixto (capital e interés en una sola operación).
- Diálogo de confirmación dedicado para el pago rápido ni invocación de `register_period_interest_payment` desde la interfaz.
- Cambiar las reglas de pagos parciales, prepago, fechas o anulaciones.
- Cambiar el orden analítico de Reportes por beneficiario, la cartera del dashboard, Próximos cobros, el cronograma, los beneficiarios del detalle ni los selectores.
- Cambiar columnas visibles, filtros o paginación de los listados.
- Eliminar o revertir la RPC `register_period_interest_payment` de la migración 028.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se agrega RN-56; RN-07 v4, RN-08, RN-09, RN-11, RN-32 v3, RN-38, RN-47, RN-48 y RN-49 v2 se mantienen.

| ID | Regla |
|---|---|
| RN-56 | En el cronograma de un préstamo activo, el pago rápido se ofrece solo para el periodo más antiguo con `interest_outstanding > 0`, sea vencido (`due`), vencido con pago parcial (`partial`) o en curso (`pending`). La acción abre «Registrar pago» con los campos precargados: tipo «Interés», monto igual al interés pendiente del periodo, fecha `today()` y nota «Pago de interés del periodo N». Todos los campos son editables y el formulario conserva las reglas y validaciones del pago normal; no aplica ninguna restricción adicional por haber llegado desde el cronograma. El pago se registra mediante `register_payment`: se rige por RN-07 v4, RN-32 v3, RN-38, RN-47 y RN-48, y se anula con motivo como cualquier pago (RN-09). |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El cronograma muestra la acción «Pagar interés» solo en la fila del primer periodo con `interest_outstanding > 0` de un préstamo activo. No se muestra en préstamos anulados, en préstamos sin interés pendiente ni en periodos posteriores. |
| RF-02 | La acción es un botón operable con teclado, de tamaño compacto en escritorio y con área táctil de al menos 44 px en móvil, con nombre accesible que incluye la acción y el rango del periodo (por ejemplo «Pagar interés del periodo del 18/12/2026 al 18/01/2027») y sin depender del color. |
| RF-03 | Al pulsar «Pagar interés» se abre el diálogo «Registrar pago» con el préstamo actual y los campos precargados: tipo de pago «Interés» seleccionado, monto con el `interest_outstanding` del periodo, fecha de pago con la fecha de hoy en `America/Lima` y nota «Pago de interés del periodo N». Todos los campos son editables como en un pago normal; no aplica ninguna restricción adicional. «Cancelar» cierra sin enviar peticiones. |
| RF-04 | El formulario conserva íntegramente las validaciones y el comportamiento del pago normal (tipo obligatorio, monto mayor que cero, hasta 2 decimales, fecha obligatoria no futura y no anterior al desembolso, y reglas de capital o interés según el tipo elegido). Al enviar llama a `register_payment` con los valores finales elegidos. El frontend no recalcula intereses, saldos ni estados. |
| RF-05 | Si `register_payment` falla, no se inserta ningún pago y el diálogo muestra el mensaje traducido sin detalles técnicos; el detalle permanece abierto. |
| RF-06 | Si el pago se registra, se cierra el diálogo, se refresca el préstamo, el cronograma, el historial y los beneficiarios, y se muestra el toast «Pago registrado» / «El pago se registró correctamente.». Si el periodo queda pagado, el botón pasa al siguiente periodo impago o desaparece; si el pago fue parcial, el mismo periodo sigue siendo el primero con pendiente y el siguiente uso precarga el nuevo pendiente. |
| RF-07 | El historial de movimientos se ordena por timestamp de la acción descendente: `created_at` del movimiento; en anulaciones de pago, devolución o préstamo es el timestamp de la anulación. Desempate estable: `movement_date desc`, `movement_type asc`, `movement_id asc`. |
| RF-08 | La fecha mostrada en cada fila del historial sigue siendo `movement_date` (fecha del pago, desembolso, devolución o anulación). El orden no altera importes, textos, estados ni tipos de movimiento. |
| RF-09 | Orden por defecto de los listados de registros: Préstamos `created_at desc, id asc`; Personas `created_at desc, last_name asc, first_name asc, id asc`; Catálogos `created_at desc, type asc, sort_order asc, name asc, id asc`; Reportes de préstamos `created_at desc, id asc`. |
| RF-10 | El orden por defecto se aplica al cargar cada listado y al restablecer filtros tras crear un préstamo. La búsqueda, los filtros, la paginación y el ordenamiento por columnas existente se conservan; el orden elegido por el usuario no se pisa al paginar o filtrar. |
| RF-11 | Reportes por beneficiario (`balance desc, beneficiary_id asc`), dashboard (Próximos cobros por `alert_date asc, loan_id asc`; Cartera por beneficiario por `balance desc, beneficiary_id asc` con límite 5), cronograma (`period_index asc`), tabla de beneficiarios del detalle (`amount desc, beneficiary_id asc`) y selectores (nombre u orden configurado) mantienen su orden actual. |
| RF-12 | El diálogo «Detalle del préstamo» usa `app-dialog-xl` para que, en escritorio (1280 px de ancho), las tablas de cronograma y beneficiarios no tengan scroll horizontal. En móvil conservan su scroll horizontal controlado. |

## Requerimientos no funcionales

- El cálculo del pendiente, la validación y el registro viven en la base de datos; el frontend solo muestra los valores derivados, precarga el formulario y llama a `register_payment`. No recalcula intereses, saldos ni estados.
- `register_payment` es transaccional y mantiene su contrato; la RPC `register_period_interest_payment` de la migración 028 se conserva en la base con sus permisos, pero la interfaz no la invoca.
- Se mantiene RLS por `owner_id` y no se conceden permisos de escritura directa sobre `payments`.
- Fechas con `public.today()` en `America/Lima`; sin fechas futuras.
- Migración 028 segura sobre la base de desarrollo, con comentarios y `notify pgrst, 'reload schema'`.
- Índices para los órdenes por creación en `loans` y `people`; sin degradar el listado.
- TypeScript estricto, sin `any`; modelos centralizados; errores traducidos en los servicios y sin referencias `RN-XX` en textos visibles.
- Accesibilidad AA: foco visible, teclado, nombre accesible, contraste y textos e iconos para los estados.
- El área táctil de los botones es de al menos 44 px en móvil; en escritorio el botón «Pagar interés» usa tamaño compacto.
- Pruebas pgTAP, unitarias, e2e, `lint`, `build` y formato en verde.

## Modelo de datos involucrado

### Funciones

| Función | Cambio |
|---|---|
| `fn_loan_interest_periods(p_loan_id uuid)` | Nueva función interna por préstamo con la misma lógica derivada de `v_loan_interest_periods` (periodos iniciados, interés, pagado FIFO, pendiente y estado). La vista la reutiliza para no duplicar el cálculo. |
| `register_period_interest_payment(p_loan_id uuid, p_period_index integer)` | Nueva RPC de la migración 028 que bloquea el préstamo, valida la regla de primer periodo y registra el pago exacto con `register_payment`. Se conserva en la base con sus permisos; la interfaz ya no la invoca tras el ajuste del 2026-12-25. |
| `register_payment` | Sin cambios de firma ni de reglas. Es la RPC que usa el pago rápido precargado. |

### Vistas

| Vista | Cambio |
|---|---|
| `v_loan_interest_periods` | Se redefine sobre `fn_loan_interest_periods` conservando exactamente sus columnas y semántica. |
| `v_report_loans` | Agrega `created_at` al final (desde `v_loans_overview.created_at`) para ordenar el reporte. `v_report_currencies` y las columnas existentes no cambian. |
| `v_loan_movements` | Sin cambios estructurales; se actualiza el comentario para documentar que `created_at` es el timestamp de la acción (en anulaciones, el de la anulación). |

### Índices

- `loans (owner_id, created_at desc, id)`.
- `people (owner_id, created_at desc, id)`.

Sin tablas ni columnas nuevas en esta spec. Migración `supabase/migrations/20261222000028_028_quick_interest_and_order.sql`.

## Diseño técnico

1. Crear `fn_loan_interest_periods(p_loan_id)` extrayendo el cálculo por préstamo de `v_loan_interest_periods` con `fn_loan_interest_core(p_loan_id, public.today())`; la vista pasa a usarla por préstamo conservando columnas, nombres y permisos (`select` para `authenticated`).
2. Crear `register_period_interest_payment(p_loan_id, p_period_index)` en la migración 028 según el diseño original. La interfaz no la invoca; el pago rápido reutiliza `register_payment`.
3. Recrear `v_report_loans` agregando `created_at` al final; verificar que `v_report_currencies`, `get_report_summary`, `v_loan_alerts` y las vistas de beneficiarios sigan funcionando.
4. Crear los índices de orden por creación y actualizar comentarios; `comment on view public.v_loan_movements` documenta el timestamp de acción.
5. `notify pgrst, 'reload schema'`.

Frontend (ajuste del 2026-12-25):

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `LoanSortField` incluye `created_at` como orden por defecto. |
| `features/loans/services/loans.service.ts` | Listado con orden por defecto `created_at desc, id asc`; whitelist y fallback de orden; sin cambios en filtros. |
| `features/payments/models/payment.model.ts` | Nuevo `PaymentFormPrefill` (código de tipo, monto y notas). |
| `features/payments/components/payment-form-dialog.component.ts` | Input `prefill`; al cargar los tipos selecciona el tipo indicado y precarga el monto y las notas; la fecha sigue siendo hoy. Todos los campos incluido el tipo permanecen editables y el envío usa `register_payment`. |
| `features/payments/services/payments.service.ts` | Se retira `registerPeriodInterest` y sus traducciones exclusivas; `listMovements` ordena por `created_at desc`, `movement_date desc`, `movement_type asc`, `movement_id asc`. |
| `features/loans/components/loan-detail-dialog.component.ts` | Primera fila con pendiente, columna de acción, botón «Pagar interés» compacto, apertura de «Registrar pago» con `PaymentFormPrefill` del periodo y refresco tras el pago. Usa `app-dialog-xl`. |
| `features/loans/components/loans.component.ts` | Orden inicial y restablecimiento tras alta con `created_at desc`. |
| `features/people/services/people.service.ts` | Orden por defecto `created_at desc, last_name asc, first_name asc, id asc`. |
| `features/catalogs/services/catalogs.service.ts` | Orden por defecto `created_at desc, type asc, sort_order asc, name asc, id asc`. |
| `features/reports/models/report.model.ts` | `ReportLoan.created_at`. |
| `features/reports/services/reports.service.ts` | Incluye `created_at` en columnas y ordena el reporte de préstamos por `created_at desc, id asc`; no cambia beneficiarios ni dashboard. |
| `web/src/styles.css` | Nuevas clases `app-dialog-xl` (64 rem) y `app-touch-mobile` (44 px en móvil, compacta en escritorio). |

Se retira `features/loans/components/loan-quick-payment-dialog.component.ts` y su spec.

## Interfaz

- En «Cronograma de intereses» se agrega una columna «Acción» al final. Solo la fila del primer periodo con `interest_outstanding > 0` muestra el botón «Pagar interés» con `size="small"` y `styleClass="app-touch-mobile"`; las demás celdas quedan vacías. El botón lleva `aria-label` con el rango del periodo.
- El detalle usa `app-dialog-xl` (`min(64rem, calc(100vw - 2rem))`). Las tablas de cronograma y beneficiarios conservan su `app-table-scroll` para móvil, pero en escritorio no deben desbordar.
- Al pulsar «Pagar interés» se abre «Registrar pago» (`app-dialog-md`) con los campos precargados: tipo «Interés» seleccionado, monto del periodo, fecha de hoy y nota «Pago de interés del periodo N». Todos los campos son editables como en un pago normal; los mensajes de ayuda y validación existentes del formulario se mantienen.
- Toast de éxito del pago: «Pago registrado» / «El pago se registró correctamente.».
- El historial no cambia de diseño; solo cambia el orden y conserva la fecha del hecho en cada fila.
- Los listados conservan sus columnas y controles; solo cambia el orden inicial.

## Criterios de aceptación

1. **Dado** un préstamo activo con un periodo vencido impago y otro periodo posterior, **cuando** se abre el detalle, **entonces** el cronograma muestra «Pagar interés» solo en el primer periodo con `interest_outstanding > 0`.
2. **Dado** ese cronograma, **cuando** se pulsa «Pagar interés», **entonces** se abre «Registrar pago» con tipo «Interés», monto igual al pendiente del periodo, fecha de hoy y nota «Pago de interés del periodo N», todos editables; «Cancelar» no registra ningún pago.
3. **Dado** el formulario precargado, **cuando** se cambia el monto a una parte del pendiente y la fecha a una fecha válida anterior a hoy, **entonces** se registra un pago vigente de tipo «Interés» por ese monto y fecha mediante `register_payment`; el periodo muestra lo pagado y el nuevo pendiente, conserva su estado derivado («Pendiente» si está en curso o «Parcial» si está vencido) y el botón sigue en el mismo periodo con el nuevo pendiente precargado en el siguiente intento.
4. **Dado** el formulario precargado sin cambios, **cuando** se envía, **entonces** se registra un pago vigente de tipo «Interés» por el pendiente del periodo, con la fecha de hoy y la nota indicada; se muestran toast y datos refrescados y el periodo queda «Pagado».
5. **Dado** un periodo en curso (`pending`) como primer pendiente, **cuando** se usa la acción, **entonces** se permite y el periodo puede quedar pagado o parcial.
6. **Dado** un préstamo con capital pendiente, **cuando** el monto supera el interés pendiente del periodo, **entonces** se permite y el exceso queda prepagado según las reglas vigentes; sin capital pendiente, el formulario y la base de datos rechazan el exceso sobre el interés pendiente.
7. **Dado** un pago exitoso, **cuando** el siguiente periodo sigue impago, **entonces** el botón aparece en ese nuevo primer periodo; si no quedan periodos con pendiente, no aparece.
8. **Dado** un préstamo anulado o con todos los periodos pagados, **entonces** no se muestra «Pagar interés».
9. **Dado** un pago con fecha futura o anterior al desembolso, **cuando** se intenta enviar, **entonces** el formulario muestra el error y no llama a `register_payment`.
10. **Dado** un pago rechazado por la base de datos, **cuando** se envía, **entonces** no se inserta ningún pago y el diálogo muestra el mensaje traducido.
11. **Dado** el préstamo de Paty con pagos y anulación registrados en fechas distintas a las fechas del hecho, **cuando** se abre el historial, **entonces** el orden es Pago Vigente Interés → Anulación de pago Anulado Interés → Pago Anulado Interés → Desembolso.
12. **Dado** un pago retroactivo registrado después de otros movimientos, **cuando** se abre el historial, **entonces** aparece según su timestamp de registro (el más reciente arriba) y muestra su fecha de pago original.
13. **Dado** registros con `created_at` distintos, **cuando** se abren Préstamos, Personas, Catálogos y Reportes de préstamos sin ordenar manualmente, **entonces** aparecen primero los creados más recientemente, con los desempates definidos y sin cambiar filtros ni paginación.
14. **Dado** los listados de Reportes por beneficiario, Dashboard, cronograma, beneficiarios del detalle y selectores, **cuando** se abren, **entonces** conservan el orden definido en RF-11.
15. **Dado** el detalle del préstamo en escritorio a 1280 px, **cuando** se abre, **entonces** las tablas de cronograma y beneficiarios no tienen scroll horizontal; en móvil el botón «Pagar interés» conserva un área táctil de al menos 44 px.
16. **Dado** el cambio completo, **cuando** se ejecuta la regresión, **entonces** pgTAP, unitarias, e2e, `lint`, `build` y formato pasan.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/quick_interest.sql` (nuevo) | CP-200 a CP-209: RPC 028 conservada (periodo vencido, parcial y en curso; siguiente periodo; rechazos; permisos); semántica de `created_at` en `v_loan_movements`; `created_at` en `v_report_loans`; cálculo de `fn_loan_interest_periods` |
| `supabase/tests/loans.sql`, `payments.sql`, `reports.sql` | Regresión de periodos, pagos, reportes y balances tras extraer `fn_loan_interest_periods` |
| `web/src/app/features/payments/**/*.spec.ts` | `PaymentFormPrefill`: tipo, monto y notas precargados, todos editables, fecha editable y pago parcial; orden de `listMovements`; sin método de RPC de pago rápido |
| `web/src/app/features/loans/**/*.spec.ts` | Botón solo en el primer periodo pendiente, apertura de «Registrar pago» precargado, refresco, orden por defecto de Préstamos y clases de ancho/compacto |
| `web/src/app/features/people/**/*.spec.ts`, `catalogs/**/*.spec.ts`, `reports/**/*.spec.ts` | Órdenes por defecto y orden analítico sin cambios |
| `web/e2e/payments.spec.ts` | CP-125: pago completo con «Registrar pago» precargado, refresco y anulación; CP-126: cancelar y ausencia del botón cuando no aplica; CP-131: pago parcial con fecha editada, refresco y anulación |
| `web/e2e/loans.spec.ts` | CP-127: orden del historial con pago, anulación y pago posterior; CP-128: orden por defecto de listados y ajuste de CP-32 |

## Preguntas abiertas

Ninguna. Decisiones cerradas el 2026-12-25:

1. Se reutiliza «Registrar pago» precargado en lugar del diálogo dedicado; se retira el componente de diálogo de pago rápido y la interfaz deja de invocar `register_period_interest_payment` (la RPC 028 se conserva en la base).
2. No aplica ninguna restricción adicional al reutilizar «Registrar pago»: tipo, monto, fecha y notas se precargan y quedan editables con el mismo comportamiento y validaciones de un pago normal. El monto admite pago parcial y, si supera el pendiente, aplica la regla de prepago existente; la fecha conserva las validaciones de no futura y no anterior al desembolso.
4. El botón «Pagar interés» usa tamaño compacto en escritorio y conserva 44 px de área táctil en móvil.
5. El diálogo «Detalle del préstamo» usa `app-dialog-xl` (64 rem como máximo) para eliminar el scroll horizontal en escritorio.

Decisiones cerradas el 2026-12-22 que se mantienen:

1. El botón se muestra en el primer periodo con `interest_outstanding > 0`, incluidos vencidos, parciales (`partial`) y el periodo en curso (`pending`).
2. El historial se ordena por timestamp de la acción descendente y mantiene visible la fecha del hecho.
3. «Creados más recientes» significa `created_at desc`; se aplica a Préstamos, Personas, Catálogos y Reportes de préstamos; los listados analíticos, el cronograma y los selectores no cambian.
