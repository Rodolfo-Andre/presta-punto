# Plan 016: Pago rápido de interés y orden por acción

**Spec:** `specs/016-quick-interest-and-ordering/spec.md`
**Estado:** Hecha (2026-12-25)

---

## 1. Enfoque técnico

- El cronograma sigue siendo derivado en la base de datos. Se extrajo el cálculo por préstamo de `v_loan_interest_periods` a `fn_loan_interest_periods`; la RPC de la migración 028 se conserva aplicada, pero la interfaz ya no la invoca.
- El pago rápido reutiliza el diálogo existente «Registrar pago» con un `PaymentFormPrefill` (tipo Interés, monto del periodo, notas y fecha de hoy implícita). Todos los campos quedan editables con el mismo comportamiento y validaciones de un pago normal; el envío usa `register_payment`.
- El historial no cambia de estructura: se ordena en la consulta por el timestamp de la acción (`created_at` del movimiento; en anulaciones, el timestamp de la anulación) y no por `movement_date`.
- Los listados de registros cambian solo su orden por defecto a `created_at desc`; los listados analíticos conservan su orden.
- No hay tablas ni columnas nuevas. La migración 028 agrega una función auxiliar, una RPC, una columna al final de `v_report_loans`, comentarios e índices.

## 2. Base de datos

Migración `supabase/migrations/20261222000028_028_quick_interest_and_order.sql` (aplicada):

1. `fn_loan_interest_periods(p_loan_id uuid)` con la lógica de periodos iniciados, interés, pagado FIFO, pendiente y estado; `v_loan_interest_periods` conserva columnas, nombres y permisos.
2. `register_period_interest_payment(p_loan_id uuid, p_period_index integer) returns uuid`: se conserva en la base con sus permisos y pruebas pgTAP, pero la interfaz no la invoca tras el ajuste del 2026-12-25.
3. `v_report_loans` agrega `created_at` al final; verificar dependencias (`v_report_currencies`, `get_report_summary`, `v_loan_alerts`, vistas de beneficiarios).
4. Comentarios de funciones y de `v_loan_movements` (timestamp de acción).
5. Índices `loans (owner_id, created_at desc, id)` y `people (owner_id, created_at desc, id)`.
6. `notify pgrst, 'reload schema'`.

Sin migración nueva para el ajuste del 2026-12-25.

## 3. Frontend

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `LoanSortField` incluye `created_at` |
| `features/loans/services/loans.service.ts` | Orden por defecto `created_at desc, id asc`; whitelist y fallback de orden |
| `features/payments/models/payment.model.ts` | `PaymentFormPrefill` con código de tipo, monto y notas |
| `features/payments/components/payment-form-dialog.component.ts` | Input `prefill`; selecciona el tipo al cargar el catálogo y precarga monto y notas; fecha de hoy; todos los campos editables; envío por `register_payment` |
| `features/payments/services/payments.service.ts` | Sin `registerPeriodInterest`; `listMovements` con `.order('created_at', ...)`, `.order('movement_date', ...)`, `.order('movement_type', ...)`, `.order('movement_id', ...)` |
| `features/loans/components/loan-detail-dialog.component.ts` | Periodo habilitado para pago rápido, columna Acción, botón compacto, apertura de «Registrar pago» con prefill y refresco con `afterPaymentChange`; `styleClass="app-dialog-xl"` |
| `features/loans/components/loans.component.ts` | Orden inicial y `resetFiltersForCreate` con `created_at desc`; `normalizeSortField` con fallback `created_at` |
| `features/people/services/people.service.ts` | Orden por defecto `created_at desc, last_name asc, first_name asc, id asc` |
| `features/catalogs/services/catalogs.service.ts` | Orden por defecto `created_at desc, type asc, sort_order asc, name asc, id asc` |
| `features/reports/models/report.model.ts` | `ReportLoan.created_at` |
| `features/reports/services/reports.service.ts` | Incluir `created_at`; ordenar `list` por `created_at desc, id asc`; no cambiar beneficiarios ni dashboard |
| `web/src/styles.css` | `app-dialog-xl` (`min(64rem, calc(100vw - 2rem))`) y `app-touch-mobile` (44 px solo por debajo de 768 px) |

Se retira `loan-quick-payment-dialog.component.ts` y su spec.

Detalles de UI:

- Columna nueva «Acción» al final del cronograma; celda vacía para las filas no habilitadas.
- Botón «Pagar interés» con `aria-label` que incluye el rango del periodo, `size="small"` y `styleClass="app-touch-mobile"`.
- Diálogo «Detalle del préstamo» con `app-dialog-xl`; sin scroll horizontal en las tablas a 1280 px.
- Diálogo «Registrar pago» existente con tipo, monto y notas precargados y fecha de hoy; todos editables.
- El historial no cambia de plantilla; solo el orden de la consulta.
- Actualizar `docs/UI_GUIDELINES.md` (Tablas, Detalle de préstamo, Pagos y patrones) antes de la implementación.

## 4. Pruebas

- pgTAP:
  - `supabase/tests/quick_interest.sql` con CP-200 a CP-209 para la RPC 028 conservada, `fn_loan_interest_periods`, semántica de `created_at` en `v_loan_movements` y `v_report_loans`.
  - Regresión completa de `loans.sql`, `payments.sql`, `reports.sql`, `prepaid_interest.sql` y `beneficiaries.sql`.
- Unitarias:
  - Servicios de préstamos, personas, catálogos y reportes: orden por defecto y `listMovements` por timestamp de acción.
  - `PaymentFormDialogComponent`: precarga de tipo, monto y notas; tipo editable; fecha editable; pago parcial; validaciones existentes; envío por `register_payment`.
  - Detalle: botón solo en la primera fila con pendiente; préstamo anulado/pagado sin botón; apertura de «Registrar pago» con prefill del periodo; refresco; ancho `app-dialog-xl`.
  - `loans.component`: orden por defecto y restablecimiento tras alta.
- e2e:
  - CP-125: pago completo con «Registrar pago» precargado, toast y refresco; reversión anulando el pago para no alterar el seed.
  - CP-126: cancelar sin petición; ausencia del botón en préstamo anulado o sin pendiente y en periodos posteriores.
  - CP-131: pago parcial con fecha editada y anulación para restaurar el seed.
  - CP-127: historial ordenado por acción con pago, anulación y pago posterior.
  - CP-128: orden por defecto de Préstamos, Personas, Catálogos y Reportes de préstamos; ajustar CP-32 a `created_at desc, id asc`.
  - Actualizar `docs/QA_AUTOMATION.md` (runbooks, CP-107/CP-66 si aplica, CP-32, módulos limpios y estado).
- `npm run lint`, `npm run build`, `npm run format:check`, `npm run test:coverage`, suite e2e.

## 5. Datos de QA

- La base de desarrollo actual contiene datos propios del usuario; no se sobrescribe con `qa_seed.sql` sin autorización explícita.
- Si se autoriza restaurar el seed para e2e, revisar que los registros tengan `created_at` distintos cuando un CP dependa del orden y actualizar conteos/runbooks; preservar los 16 préstamos y los totales de reportes si aplica.
- Los CP que mutan el historial o el listado deben indicar cómo restaurar el estado.

## 6. Riesgos

| Riesgo | Mitigación |
|---|---|
| El tipo de pago se carga de forma asíncrona y la precarga podría no aplicarse | Aplicar el prefill dentro de `loadPaymentTypes` y cubrirlo con unitarias y e2e |
| El cambio de orden rompe CP existentes que asumen orden por desembolso o primera página | Actualizar CP-32 y runbooks; usar búsqueda para aislar préstamos cuando corresponda |
| `created_at` empatados en el seed | Desempates estables y timestamps distintos en los registros de prueba si el CP lo requiere |
| El orden del historial cambia expectativas de CP-66/CP-107 | Revisar y actualizar expectativas de orden sin cambiar el contenido; probar el caso de Paty |
| Nueva columna en `v_report_loans` afecta dependencias | Recrear la vista conservando columnas existentes y ejecutar regresión de reportes |
| El detalle sigue desbordando en escritorio | Medir `scrollWidth`/`clientWidth` de las tablas a 1280 px en e2e y ajustar el ancho de `app-dialog-xl` |
| Un pago parcial deja el periodo abierto | CP-131 anula el pago al final; el botón permanece en el mismo periodo y el siguiente uso precarga el nuevo pendiente |

## 7. Orden de implementación

1. Aprobar la spec 016 y cerrar el estado de tareas (hecho).
2. Migración 028 y pgTAP CP-200 a CP-209 (hecho).
3. Servicios, modelos, `PaymentFormPrefill` y órdenes por defecto (hecho).
4. Ajuste 2026-12-25: reutilizar «Registrar pago» con prefill, botón compacto, `app-dialog-xl` y retiro del diálogo dedicado (hecho).
5. Pruebas unitarias y e2e del ajuste (CP-125, CP-126 y CP-131) (hecho).
6. Documentación, roadmap, changelog y veredicto del reviewer (hecho).
