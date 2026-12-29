# Plan 019: Filtros múltiples, beneficiario en Dashboard, navegación fija y fecha de pago del cronograma

## Enfoque técnico

Implementar la spec 019 en cuatro bloques funcionales y dos migraciones:

1. **031:** adaptar `get_report_summary` a arreglos de personas y estados.
2. **032:** exponer la fecha del último pago que cubre cada periodo (`payment_id`, `payment_date`), crear la auditoría `payment_date_changes` y la RPC `update_payment_date`, con la excepción acotada a RN-09.
3. **Frontend:** filtros múltiples y cartera del Dashboard con todos los filtros, layout de altura de viewport con scroll central, cronograma con «Fecha de Pago» y diálogo de edición con auditoría en el historial.

La lógica de asignación FIFO, validaciones (RN-11, RN-38, RN-07 v4, RN-54), anulación, devoluciones y auditoría permanece en PostgreSQL; el frontend solo presenta datos y envía las RPC.

## Cambios en base de datos (migraciones, RLS, funciones)

### Migración `20261227000031_031_multiselect_report_summary.sql`

- `drop function if exists public.get_report_summary(text, date, date, uuid, text);`
- Crear `public.get_report_summary(p_currency_code text, p_from date, p_to date, p_person_ids uuid[], p_statuses text[])` con los mismos retornos y cálculos que la versión 027.
  - Tratar `null` o arreglo vacío como sin filtro.
  - Validar que cada elemento (no nulo) de `p_statuses` esté en `current`, `overdue`, `paid`; error de negocio con código `P0001` si no.
  - Filtrado: `(p_person_ids is null or cardinality(p_person_ids) = 0 or r.person_id = any(p_person_ids))` y condición equivalente para estados.
  - `security invoker`, `search_path = ''`; `revoke all` y `grant execute` solo a `authenticated`; comentario actualizado.
- `notify pgrst, 'reload schema';`

### Migración `20261227000032_032_interest_period_payment_date.sql`

1. **`fn_loan_interest_period_payment_dates(p_loan_id uuid)`**
   - Retorna `(loan_id uuid, period_index integer, payment_id uuid, payment_date date)`.
   - `stable`, `security invoker`, `search_path = ''`; `revoke`/`grant execute` para `authenticated`. Admite `p_loan_id` nulo con el mismo criterio que `fn_loan_interest_core`: nulo procesa todos los préstamos visibles del usuario.
   - Obtiene los periodos desde `fn_loan_interest_periods(p_loan_id)` y los pagos de interés activos hasta hoy desde `fn_loan_interest_core(p_loan_id, public.today())`, uniendo `payments` para `created_at`, ordenados por `payment_date, created_at, id`.
   - Recuperado total = suma de pagos de interés activos menos devoluciones activas (`loan_refunds.status = 'active'`), igual que `fn_loan_interest_periods`; las devoluciones recortan el final del prepagado.
   - Recorre periodos por `period_index` con interés previo acumulado; para `interest_paid > 0` ubica el pago cuyo rango acumulado contiene `previous_interest + interest_paid`; un borde exacto pertenece al pago que termina. `interest_paid = 0` o interés 0.00 devuelve `null`.
   - Pruebas de borde: pagos múltiples al mismo periodo, pagos en la misma fecha (desempate `created_at, id`), pago compartido entre periodos, prepagado, devolución parcial del prepagado.

2. **Vista `v_loan_interest_periods`**
   - `create or replace view` agregando al final `payment_id uuid` y `payment_date date` mediante `left join` a `fn_loan_interest_period_payment_dates(null::uuid)` por `loan_id` y `period_index`.
   - Conservar `security_invoker = true`, columnas existentes en el mismo orden, permisos de `select` a `authenticated` y comentario.
   - `v_loan_alerts` no se modifica y sigue dependiendo de la vista.

3. **Tabla `payment_date_changes`**
   - Columnas:
     - `id uuid primary key default gen_random_uuid()`
     - `owner_id uuid not null references auth.users(id) on delete cascade default auth.uid()`
     - `loan_id uuid not null references public.loans(id) on delete restrict`
     - `payment_id uuid not null references public.payments(id) on delete restrict`
     - `previous_date date not null`
     - `new_date date not null`
     - `reason text not null check (length(btrim(reason)) > 0)`
     - `changed_by uuid not null references auth.users(id) on delete restrict default auth.uid()`
     - `changed_by_email text not null check (length(btrim(changed_by_email)) > 0)`
     - `changed_at timestamptz not null default now()`
     - `check (new_date <> previous_date)`
   - Índices: `(loan_id, changed_at desc, id)` y `(owner_id, loan_id)`.
   - RLS habilitado; política `select` para `authenticated` con `owner_id = (select auth.uid())`; `revoke all` y `grant select`; sin `insert`, `update` ni `delete` directos.
   - Tabla append-only; solo la RPC inserta filas.

4. **Trigger `fn_payments_prevent_edit`**
   - Mantener el bloqueo de `id`, `owner_id`, `loan_id`, `amount`, `notes`, `created_at` y de pagos con `old.status = 'voided'`.
   - Permitir el cambio de `payment_date` solo si `current_setting('prestapunto.allow_payment_date_update', true) = 'on'`; en cualquier otro caso conservar el error de RN-09.
   - `revoke execute` de la función trigger para roles públicos/authenticated como en migraciones previas.

5. **RPC `update_payment_date(p_payment_id uuid, p_new_date date, p_reason text) returns boolean`**
   - `security definer`, `search_path = ''`, `revoke`/`grant execute` solo a `authenticated`.
   - Valida sesión, motivo no vacío y fecha obligatoria.
   - Bloquea el préstamo y después el pago del propietario (`for update`), en el mismo orden que `void_payment`.
   - Rechaza si el pago no está `active`, si su tipo no es `interest`, si el préstamo no tiene `status = 'active'` o si `deleted_at` no es nulo (incluye Vigente, Vencido y Cancelado; excluye Anulado y Eliminado).
   - Valida `p_new_date <> payment_date`, `p_new_date >= disbursement_date` (RN-11) y `p_new_date <= public.today()` (RN-38).
   - Captura `previous_date` y el correo del usuario en `auth.users`; activa la marca local (`set_config('prestapunto.allow_payment_date_update', 'on', true)`), actualiza solo `payment_date`, desactiva la marca y valida con la nueva fecha antes de insertar la auditoría.
   - Validación de coherencia con la nueva fecha:
     - **RN-07 v4:** si a la nueva fecha el capital pendiente es cero, el monto del pago no puede superar el interés pendiente a esa fecha calculado sin contar este pago (mismo criterio que `register_payment`).
     - **RN-54:** para cada fecha de devolución vigente y para hoy, recalcula con `fn_loan_interest_core` y la fórmula de `register_interest_refund` (`interest_paid - refunded - generated`); rechaza si alguna devolución queda sin respaldo.
   - Si cualquier validación falla, una excepción revierte la actualización; no se inserta auditoría. Si pasa, inserta la fila de auditoría con `changed_at = now()` y devuelve `true`.

6. **Vista `v_loan_movements`**
   - `create or replace view` agregando al final `previous_payment_date date`, `new_payment_date date` y `changed_by_email text`; en las ramas existentes van `null`.
   - Nueva rama `payment_date_changed` desde `payment_date_changes` unida a `payments` y `catalogs`:
     - `movement_id = change.id`, `movement_type = 'payment_date_changed'`, `movement_date = (changed_at at time zone 'America/Lima')::date`, `amount = null`, `notes = reason`, `void_reason = null`, `created_at = changed_at`, `payment_status = null`, `payment_type_id = payment.payment_type_id`, `payment_type_name = catalogo.name`, `previous_payment_date = previous_date`, `new_payment_date = new_date`, `changed_by_email`.
   - Conservar `security_invoker`, permisos de lectura y orden del historial (`created_at desc, movement_date desc, movement_type asc, movement_id asc`).
   - `notify pgrst, 'reload schema';`

## Cambios en frontend (componentes, servicios, rutas)

### Modelos y estado

- `web/src/app/features/reports/models/report.model.ts`
  - `ReportStatus = 'current' | 'overdue' | 'paid'`; eliminar `'all'` de `ReportStatusFilter` o reemplazarlo por el tipo de elemento.
  - `ReportFilters`: `personIds: string[]`, `beneficiaryIds: string[]`, `statuses: ReportStatus[]`.
  - `DEFAULT_REPORT_FILTERS` con arreglos vacíos.
- `web/src/app/features/loans/models/loan.model.ts`
  - `LoanFinancialStatusFilter` deja de ser valor único; usar `LoanFinancialStatus[]` en `LoanFilters.financialStatuses` y `personIds: string[]`.
  - `LoanInterestPeriod` agrega `payment_id: string | null` y `payment_date: string | null`.
- `web/src/app/features/people/models/person.model.ts`
  - `PersonStatus = 'active' | 'inactive'`; `PersonFilters.statuses: PersonStatus[]` (inicial `['active']`).
- `web/src/app/features/payments/models/payment.model.ts`
  - `PaymentMovementType` agrega `'payment_date_changed'`.
  - `PaymentMovement` agrega `previous_payment_date: string | null`, `new_payment_date: string | null`, `changed_by_email: string | null`; `amount: number | null`.
  - Nuevo `PaymentDateChangeInput { payment_date: string; reason: string }`.

### Servicios

- `ReportsService`:
  - `summary(filters)` llama a `get_report_summary` con `p_person_ids: filters.personIds` y `p_statuses: filters.statuses`.
  - Helper privado para aplicar filtros comunes de `v_report_beneficiaries` (moneda, fechas, `loan_person_id` con `.in`, beneficiarios con «Prestamista» y `.or`, estados con `.in`). Cada `.in`/`.or`/`.eq` se aplica solo si el arreglo correspondiente tiene elementos; un arreglo vacío no agrega condición.
  - `listBeneficiaries(filters, page, pageSize)` usa el helper.
  - `listBeneficiaryPortfolio(filters, limit = 5)` usa el helper, orden `balance desc, beneficiary_id asc` y `.limit(limit)`.
  - `list(filters, page, pageSize)` usa `.in('person_id', ...)` y `.in('financial_status', ...)` solo con arreglos no vacíos.
- `LoansService.list`: `.in('financial_status', filters.financialStatuses)` y `.in('person_id', filters.personIds)` solo con arreglos no vacíos; `listInterestPeriods` selecciona `payment_id, payment_date`.
- `PeopleService.list`: según `statuses`: `['active']` → `deleted_at is null`; `['inactive']` → `deleted_at not null`; ambas o vacío → sin condición.
- `PaymentsService`:
  - `MOVEMENT_COLUMNS` incluye los tres campos nuevos; `amount` admite `null`.
  - `getPaymentSummary(paymentId)` consulta `v_loan_movements` por `movement_id` y `movement_type = 'payment'` (con `limit(1)`/`maybeSingle`) y devuelve el movimiento del pago con monto, tipo y fecha; lanza `PaymentsError('No se pudo cargar el pago.')` si no existe o falla.
  - `updateDate(paymentId, input)` llama a `update_payment_date` con `p_payment_id`, `p_new_date`, `p_reason`; motivo obligatorio en cliente y mapeo de errores en `PAYMENT_BUSINESS_RULES` (fecha anterior al desembolso, futura, igual, pago no disponible, fuera de RN-07 v4, devoluciones sin respaldo).

### Componentes

- `ReportFiltersStore`: clona arreglos en `set`; `hasFilters` usa `length > 0`; `clear` deja arreglos vacíos, fechas nulas y conserva `currencyCode`.
- `ReportFiltersComponent`:
  - Reemplazar `p-select` de Persona, Beneficiario y Estado por `p-multiselect` con chips, `optionLabel`, `optionValue`, `[filter]="true"` en Persona y Beneficiario, placeholder «Todas»/«Todos» y sin opción «Todos/Todas».
  - `FormControl<string[]>`/`FormControl<ReportStatus[]>`; comparar arreglos en el `effect` y emitir copias.
  - Dejar de ocultar Beneficiario en Dashboard (`showBeneficiary` por defecto `true` o eliminar el input y el uso `[showBeneficiary]="false"`).
- `DashboardComponent`:
  - Habilitar el filtro de beneficiario; `load()` llama `summary(filters)`, `listAlerts(currencyCode)` y `listBeneficiaryPortfolio(filters, 5)`.
  - Mensaje de cartera vacía: «No hay saldos por beneficiario con esos filtros.» si `isFiltering()`, si no el actual.
- `LoansComponent`:
  - `statusControl` y `personControl` como `p-multiselect`; estado con Vigentes, Vencidos, Cancelados, Anulados; persona con placeholder «Todas» y sin opción «Todas».
  - `hasFilters`, `load`, `clearFilters` y `resetFilterControls` adaptados a arreglos; página 1 al cambiar.
- `PeopleComponent`:
  - `statusControl` como `p-multiselect` con Activas/Dadas de baja; valor inicial `['active']`; placeholder «Todas»; `hasFilters` verdadero si el arreglo difiere de `['active']` o hay búsqueda; `clearFilters` y reinicio tras alta vuelven a `['active']`; `onDeactivated` usa `status().length === 1 && status()[0] === 'active'`.
- Layout:
  - `AppTopbarComponent`: `sticky top-0 z-30 h-16 shrink-0` (sin `fixed inset-x-0`).
  - `AppLayoutComponent`: `<div class="h-dvh flex flex-col overflow-hidden app-shell">`; fila central `flex flex-1 min-h-0 overflow-hidden` (sin `pt-16`); `<main class="flex-1 min-w-0 min-h-0 overflow-y-auto p-4 md:p-6 lg:p-8">`; contenido interno igual.
  - `AppSidebarComponent`: `aside` con `md:static ... md:h-full min-h-0`; `nav` con `min-h-0 overflow-y-auto`; conservar comportamiento móvil y foco.
- Cronograma y diálogo:
  - `LoanDetailDialogComponent`: columna «Fecha de Pago» después de «Estado» antes de «Acción»; celda con `formatDateOnly(period.payment_date)` o `—`; celda «Acción» con flex wrap y botones `Pagar interés` y `Editar fecha de pago` (label, icono `pi pi-calendar`, `size="small"`, `severity="secondary"`, `[outlined]="true"`, `styleClass="app-touch-mobile"`, `ariaLabel` con rango del periodo). Mostrar edición si `period.payment_id` y `!isVoided()` (y préstamo no eliminado, ya que el detalle no muestra eliminados).
  - `openEditPaymentDate(period)`: con `PaymentsService.getPaymentSummary(period.payment_id)` obtiene el resumen del pago; calcula los periodos con el mismo `payment_id` para el aviso de pago compartido y abre el diálogo con el préstamo, periodo, pago y periodos afectados. Si la consulta falla, muestra el error con `MessageService` y no abre el diálogo.
  - Nuevo `web/src/app/features/payments/components/payment-date-edit-dialog.component.ts`: `p-dialog` `app-dialog-sm`, reactive form con `payment_date: Date | null` (required, `paymentDateValidator`, validador de fecha distinta a la actual) y `reason` (`requiredTrimmed`), resumen de pago (tipo, monto, fecha actual), aviso si cubre más de un periodo, error de servidor y botones «Cancelar»/«Guardar cambios» con estado de guardado; al éxito emite `saved`.
  - `LoanDetailDialogComponent.onPaymentDateChanged()`: cierra diálogo y llama `afterPaymentChange('Fecha de pago actualizada', 'La fecha del pago se actualizó correctamente.')`.
  - Historial: `PAYMENT_MOVEMENT_DISPLAY` agrega `payment_date_changed: { label: 'Cambio de fecha de pago', icon: 'pi pi-calendar' }`; `movementStatusDisplay` devuelve `null` para ese tipo; plantilla muestra rama específica con fechas anterior → nueva, motivo, usuario y `formatDateTime(created_at)`; oculta monto y acciones. Añadir `formatDateTime` en `loan-format.ts` (locale `es-PE`, zona `America/Lima`, `dd/MM/yyyy HH:mm`).
  - `loan-format.ts`/validadores: reutilizar `paymentDateValidator` y agregar el validador de fecha distinta; mensajes de error en el diálogo.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| El store de filtros es compartido entre Dashboard y Reportes; cambiar `beneficiaryId` por `beneficiaryIds` afecta ambos. | Actualizar modelo, store, componente, servicio y pruebas en el mismo bloque; conservar persistencia al navegar y limpiar sin cambiar moneda. |
| El filtro de beneficiario en Dashboard cambia el CP-84 existente (que esperaba el filtro oculto). | Actualizar `docs/QA_AUTOMATION.md` y `web/e2e/reports.spec.ts`; el nuevo CP-228 cubre el alcance. |
| URL de PostgREST con muchos valores `in`. | Decisión M5: decenas de valores; construir listas con IDs válidos, sin vacíos y sin duplicados. |
| Cambiar la firma de `get_report_summary` rompe llamadas antiguas. | `drop function` explícito y actualizar el único consumidor (`ReportsService.summary`) en el mismo despliegue. |
| Recrear `v_loan_interest_periods` puede afectar `v_loan_alerts`. | `create or replace view` agregando columnas solo al final; no se elimina la vista; regresión pgTAP de alertas y reportes. |
| Trigger RN-09 bloquea el cambio de fecha de la RPC. | Marca local de transacción `prestapunto.allow_payment_date_update` activada y desactivada dentro de `update_payment_date`; prueba de que un `UPDATE` directo sigue fallando. |
| Las devoluciones de prepagado y la validez RN-07 v4 dependen de la fecha de los pagos de interés. | Validar devoluciones vigentes, prepagado a hoy y RN-07 v4 con la nueva fecha antes de insertar la auditoría; rollback total ante cualquier fallo. |
| Pago compartido por varios periodos: editar la fecha modifica todos. | Decisión P7: el diálogo avisa y el cronograma se recarga completo; prueba e2e de pago que cubre varios periodos. |
| La columna «Fecha de Pago» usa el mismo `payment_id` para el botón; tras cambiar la fecha puede cambiar qué pago es el último. | La vista se recalcula en la base y el detalle se refresca tras guardar; pruebas con varios pagos en fechas distintas. |
| UI_GUIDELINES indica fechas sin hora; la auditoría exige timestamp visible. | Actualizar la guía en la tarea de documentación para la excepción acotada al timestamp de auditoría; el resto de fechas sigue sin hora. |

Dependencias: migraciones 031 y 032 aplicadas en el proyecto de desarrollo antes de las pruebas frontend; backup previo ya disponible en `Backups/` (fuera de git). No se aplica nada a producción sin aprobación del usuario.
