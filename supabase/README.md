# Base de datos — PrestaPunto

`supabase/migrations/` es la **única fuente de verdad** del esquema. No hay scripts consolidados paralelos: el antiguo `supabase/001_auth_base_all.sql` se eliminó para evitar que derive de las migraciones.

## Orden de aplicación

| # | Archivo | Contenido |
|---|---|---|
| 001 | `20261108000001_001_create_today_function.sql` | `today()` en `America/Lima` |
| 002 | `20261108000002_002_create_catalogs_table.sql` | `catalogs` + RLS |
| 003 | `20261108000003_003_create_people_table.sql` | `people` + RLS + único de documento |
| 004 | `20261108000004_004_create_loans_table.sql` | `loans` + RLS + FK compuestas |
| 005 | `20261108000005_005_create_payments_table.sql` | `payments` + trigger RN-09 |
| 006 | `20261108000006_006_create_indexes.sql` | Índices |
| 007 | `20261108000007_007_create_v_loan_balances.sql` | Vista de saldos |
| 008 | `20261108000008_008_create_v_loan_movements.sql` | Vista de movimientos |
| 009 | `20261108000009_009_create_rpc_functions.sql` | RPC de pagos y anulación |
| 010 | `20261108000010_010_seed_system_catalogs.sql` | Seed de catálogos del sistema |
| 011 | `20261108000011_011_review_fixes.sql` | Correcciones del reviewer (B-02, B-03, I-01..I-04, M-06, M-07) |
| 012 | `20261108000012_012_least_privilege.sql` | Privilegios mínimos en tablas y vistas |
| 013 | `20261109000013_013_people_rules.sql` | Reglas de personas: motivo de baja, `CHECK` de consistencia y formatos, trigger RN-15 e índice de listado |
| 014 | `20261109000014_014_people_phone_digits.sql` | Refuerza `people_phone_format`: el teléfono exige al menos 6 dígitos (QA-01) |
| 015 | `20261110000015_015_loans_rules.sql` | Reglas de préstamos: triggers de alta y edición (RN-19, RN-20, RN-21), bloqueos de concurrencia QA-12, vista `v_loans_overview` e índice del listado |
| 016 | `20261129000016_016_loans_review_fixes.sql` | Correcciones de la revisión: RN-15 solo en el alta y catálogos activos al crear (permite conservar uno desactivado al editar) |
| 017 | `20261202000017_017_payments_rules.sql` | Pagos (spec 004): `movement_id` y `payment_status` en `v_loan_movements`, índice del historial y normalización de notas en `register_payment` |
| 018 | `20261205000018_018_reports.sql` | Reportes (spec 005): `v_report_loans`, `v_report_currencies` y `get_report_summary` con permisos mínimos |
| 019 | `20261205000019_019_catalogs_rules.sql` | Catálogos (spec 006): `catalog_types`, FK de `catalogs.type`, metadatos del DNI, `get_catalog_usage`, trigger de catálogos y validación de documentos por metadatos |
| 020 | `20261210000020_020_loan_terms.sql` | Términos del préstamo (spec 008): catálogo `interest_type`, `interest_type_id`, `fixed_interest_amount`, vencimiento y tasa opcionales, RN-25, RN-21 sin vencimiento, vistas recreadas y `single_payment` desactivado |
| 021 | `20261210000021_021_loan_interest_type_default.sql` | Deduce `interest_type_id` del único valor de interés informado cuando el alta lo omite |
| 022 | `20261211000022_022_interest_accrual.sql` | Interés mensual (spec 009): motor de devengo `fn_loan_interest_ledger`, asignación de pagos `fn_loan_payment_allocations`, `register_payment` v3, vistas `v_loan_interest_periods` y `v_loan_alerts`, y balances con interés acumulado |
| 023 | `20261211000023_023_loan_beneficiaries.sql` | Beneficiarios (spec 010): tabla `loan_beneficiaries`, triggers diferidos de suma, RPC `create_loan`/`update_loan`, vistas `v_loan_beneficiary_balances` y `v_report_beneficiaries`, y revocación de escrituras directas |
| 024 | `20261214000024_024_optional_beneficiaries.sql` | Beneficiarios opcionales (spec 011): cero filas, deudor excluido e `is_implicit` (fila implícita del deudor; semántica corregida por la 026) |
| 025 | `20261214000025_025_payment_type.sql` | Tipo de pago (spec 012): catálogo `payment_type`, `payments.payment_type_id` obligatorio y asignación estricta por componente |
| 026 | `20261215000026_026_beneficiary_provider_semantics.sql` | Beneficiarios como aportantes de capital (spec 014): fila implícita del prestamista en las vistas de beneficiarios y comentarios actualizados |
| 027 | `20261215000027_027_prepaid_interest.sql` | Interés inicial, prepago y devoluciones (spec 015): `loan_refunds`, motor de interés con periodo en curso y prorrateo, `register_payment` v5, `register_interest_refund` y `void_interest_refund`, y vistas con interés recuperado y prepagado |
| 028 | `20261222000028_028_quick_interest_and_order.sql` | Pago rápido de interés y orden por acción (spec 016): `fn_loan_interest_periods`, RPC `register_period_interest_payment`, `v_report_loans.created_at`, índices de creación y comentario de `v_loan_movements` |
| 029 | `20261222000029_029_loan_soft_delete.sql` | Eliminación lógica de préstamos anulados (spec 017): `deleted_at`/`deleted_reason` y restricciones en `loans`, triggers de alta y edición, RPC `soft_delete_loan`, exclusión de eliminados en `v_loans_overview`, uso de catálogos y catálogos, e índice parcial de listado |
| 030 | `20261226000030_030_due_soon_period_interest.sql` | Alertas de vencimiento con interés del periodo pendiente (spec 018): recrea `v_loan_alerts` para exigir `period_interest > 0.00` en `due_soon` y `overdue`, conservando columnas, permisos, `security_invoker` y comentario |
| 031 | `20261227000031_031_multiselect_report_summary.sql` | Resumen de reportes con filtros múltiples (spec 019): reemplaza `get_report_summary(text, date, date, uuid, text)` por la firma con `p_person_ids uuid[]` y `p_statuses text[]`, arreglos vacíos o nulos como todos y validación de estados (`current`, `overdue`, `paid`) |
| 032 | `20261227000032_032_interest_period_payment_date.sql` | Fecha de pago del periodo y corrección auditada (spec 019): `fn_loan_interest_period_payment_dates`, `v_loan_interest_periods` con `payment_id` y `payment_date` al final, tabla `payment_date_changes` con RLS de solo lectura, ajuste de `fn_payments_prevent_edit` con marca local de transacción, RPC `update_payment_date` (RN-09 v2, RN-11, RN-38, RN-07 v4, RN-54 y RN-62) y rama `payment_date_changed` en `v_loan_movements` |

Las migraciones se aplican **en orden y manualmente en el SQL Editor** del proyecto de desarrollo de Supabase. No se usa Docker ni Supabase local. La 011 **debe aplicarse después de la 010**, la 012 después de la 011, la 013 después de la 012, la 014 después de la 013, la 015 después de la 014, la 016 después de la 015, la 017 después de la 016, la 018 después de la 017, la 019 después de la 018, la 020 después de la 019, la 021 después de la 020, la 022 después de la 021, la 023 después de la 022, la 024 después de la 023, la 025 después de la 024, la 026 después de la 025, la 027 después de la 026, la 028 después de la 027, la 029 después de la 028, la 030 después de la 029, la 031 después de la 030 y la 032 después de la 031.

Si la 011 se detiene porque detecta documentos duplicados (RN-16), hay que resolverlos a mano y volver a ejecutarla; el mensaje no muestra los números de documento por ser datos sensibles.

La 013 añade restricciones con `not valid` y las valida al final. Si el proyecto de desarrollo ya tuviera filas que incumplen `is_active = (deleted_at is null)`, el motivo de baja, el formato del documento, del email o del teléfono, la migración se detiene en el `validate constraint`; hay que corregir esas filas a mano y volver a ejecutarla. No reescribe datos. La 014 reemplaza `people_phone_format` por la misma regla más el mínimo de 6 dígitos y también valida al final.

La 015 no reescribe datos: reemplaza las funciones de triggers de préstamos y de personas, crea la vista `v_loans_overview` y el índice del listado. Es idempotente y puede volver a ejecutarse. Para aplicarla, abre el SQL Editor del proyecto de **desarrollo**, pega el contenido completo de `supabase/migrations/20261110000015_015_loans_rules.sql` y ejecútalo; termina con `notify pgrst, 'reload schema';` para refrescar la API. Después de aplicarla, ejecuta las pruebas de préstamos y las de personas (la 015 reemplaza `fn_people_enforce_rules`) antes de dar la migración por buena.

La 016 corrige el trigger de propiedad de préstamos: RN-15 solo se aplica al alta y los catálogos deben estar activos al crear un préstamo; al editar se permite conservar un catálogo desactivado. No reescribe datos, es idempotente y se aplica después de la 015. Vuelve a ejecutar `tests/loans.sql` después de aplicarla.

La 017 amplía `v_loan_movements` con `movement_id` y `payment_status`, crea `idx_payments_loan_history` y reemplaza `register_payment` para guardar las notas vacías como `null`. No reescribe datos, es idempotente y se aplica después de la 016. Las columnas nuevas van al final de la vista para conservar la compatibilidad de `create or replace view`. Termina con `notify pgrst, 'reload schema';` para refrescar la API. Después de aplicarla, vuelve a ejecutar `tests/loans.sql` y `tests/payments.sql`.

La 018 crea `v_report_loans` (préstamos no anulados, sin documento de identidad), `v_report_currencies` (monedas con datos) y la función `get_report_summary` (resumen por moneda obligatoria y filtros opcionales). No reescribe datos, es idempotente y se aplica después de la 017. Termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/reports.sql`.

La 019 crea `catalog_types`, reemplaza el `CHECK` de `catalogs.type` por una clave foránea, actualiza los metadatos del `DNI`, retira el `CHECK people_document_format` y lo sustituye por un trigger basado en metadatos, y añade `get_catalog_usage` y el trigger de reglas de catálogos. Es idempotente, se aplica después de la 018 y termina con `notify pgrst, 'reload schema';`. Antes de crear el trigger de documentos comprueba que las personas existentes cumplen los metadatos de su tipo; si no, se detiene sin mostrar documentos. Después de aplicarla, ejecuta `tests/catalogs.sql`, `tests/people.sql`, `tests/loans.sql`, `tests/payments.sql` y `tests/reports.sql`.

La 022 reemplaza el modelo de interés único por un devengo mensual prorrateado por días sobre el capital pendiente: crea `fn_loan_interest_ledger`, `fn_loan_payment_allocations` y `fn_loan_interest_summary`, redefine `register_payment` (v3), recrea `v_loan_balances`, `v_loans_overview` y `v_report_loans` con interés acumulado y pendiente, y añade `v_loan_interest_periods` y `v_loan_alerts`. Todo es derivado: no crea tablas de saldos ni de periodos. Es idempotente, se aplica después de la 021 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/loans.sql`, `tests/payments.sql` y `tests/reports.sql`.

La 023 crea `loan_beneficiaries` con RLS e índices, valida el reparto con triggers diferidos, hace backfill de los préstamos existentes, añade las RPC transaccionales `create_loan` y `update_loan`, crea `v_loan_beneficiary_balances` y `v_report_beneficiaries` y revoca las escrituras directas de `authenticated` sobre `loans` y `loan_beneficiaries`. Es idempotente, se aplica después de la 022 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/beneficiaries.sql` y toda la regresión.

La 024 hace opcionales los beneficiarios: permite cero filas, rechaza al deudor como beneficiario, retira los repartos inválidos que lo incluían y recrea `v_loan_beneficiary_balances` y `v_report_beneficiaries` con `is_implicit` y el deudor al 100 % cuando no hay reparto. Es idempotente, se aplica después de la 023 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/beneficiaries.sql`, `tests/loans.sql` y `tests/reports.sql`.

La 025 incorpora el tipo de pago: si existen pagos, aborta con un mensaje claro (los pagos de prueba se vacían antes), crea el catálogo de sistema `payment_type` (`capital`, `interest`), agrega `payments.payment_type_id` obligatorio, reescribe el motor `fn_loan_interest_core` con asignación estricta por componente, publica `register_payment` v4 con `p_payment_type_id` y agrega el tipo a `v_loan_movements`. Es idempotente, se aplica después de la 024 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta la regresión completa y recarga `seed/qa_seed.sql`.

La 026 corrige la semántica de beneficiarios (spec 014): el beneficiario es quien aporta el capital y el deudor nunca es beneficiario. Recrea `v_loan_beneficiary_balances` y `v_report_beneficiaries` con la fila implícita del prestamista (`person_id` nulo, `person_full_name = 'Prestamista'`, `beneficiary_id = loan.id`, `share = 100`, `is_implicit = true`) y actualiza los comentarios de las funciones de beneficiarios. No cambia tablas, datos ni RLS; es idempotente, se aplica después de la 025 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/beneficiaries.sql` y la regresión completa.

La 027 implementa el interés inicial pendiente y el prepago de interés (spec 015). Crea `loan_refunds` con RLS de solo lectura para `authenticated`, reescribe `fn_loan_interest_core` para reconocer el periodo en curso, prorratear por días al cambiar el capital y cortar al llegar a cero, y adapta `fn_loan_payment_allocations`, `fn_loan_interest_summary` y `fn_loan_balance_at` a la semántica de interés recuperado y prepagado. Publica `register_payment` v5, `register_interest_refund` y `void_interest_refund`, refuerza `void_payment` y `void_loan` frente a devoluciones vigentes y recrea `v_loan_interest_periods`, `v_loan_balances`, `v_loans_overview`, `v_loan_alerts`, `v_report_loans`, `v_report_currencies`, `v_loan_movements`, `v_loan_beneficiary_balances` y `v_report_beneficiaries`. No migra datos históricos: hay que vaciar pagos, préstamos y devoluciones de prueba antes de aplicarla (`seed/cleanup_keep_system_catalogs.sql`). Es idempotente, se aplica después de la 026 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/prepaid_interest.sql` y la regresión completa, y recarga `seed/qa_seed.sql`.

La 028 implementa el pago rápido de interés y el orden por acción (spec 016). Extrae el cálculo por préstamo a `fn_loan_interest_periods`, redefine `v_loan_interest_periods` sobre ella y publica `register_period_interest_payment(p_loan_id, p_period_index)`, que valida el primer periodo con interés pendiente y registra el pago de tipo «Interés» por el pendiente exacto con fecha de hoy reutilizando `register_payment` (RN-56). Desde el ajuste del 2026-12-25 la interfaz no invoca esa RPC: el pago rápido reutiliza «Registrar pago» precargado y llama a `register_payment`, mientras la RPC se conserva en la base con sus pruebas. Agrega `created_at` al final de `v_report_loans`, crea `idx_loans_owner_created_at` e `idx_people_owner_created_at`, documenta en `v_loan_movements` que `created_at` es el timestamp de la acción y termina con `notify pgrst, 'reload schema';`. No modifica datos; es idempotente, se aplica después de la 027 y conserva `idx_loans_owner_disbursement_date`. Después de aplicarla, ejecuta `tests/quick_interest.sql` y la regresión completa.

La 029 implementa la eliminación lógica de préstamos anulados (spec 017). Agrega `deleted_at` y `deleted_reason` a `loans` con restricciones de consistencia y de estado anulado, actualiza los triggers de alta y edición para que el préstamo eliminado sea inmutable y solo pueda eliminarse desde `voided` sin cambiar el resto de campos, crea la RPC `soft_delete_loan(p_loan_id, p_reason)`, excluye los eliminados de `v_loans_overview`, de `get_catalog_usage` y de `fn_catalogs_enforce_rules`, y reemplaza `idx_loans_owner_created_at` por su versión parcial `where deleted_at is null`. No reescribe datos: los préstamos existentes quedan con campos de eliminación nulos. Es idempotente, se aplica después de la 028 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/loan_soft_delete.sql` y la regresión completa.

La 030 implementa las alertas de vencimiento solo con interés pendiente del periodo (spec 018). Recrea `v_loan_alerts` con la condición `coalesce(p.interest_outstanding, 0) > 0` para `due_soon` y `overdue`, conservando columnas, `security_invoker`, comentario y permisos (`authenticated` solo lectura). No cambia tablas, datos, RLS ni otras vistas. Es idempotente, se aplica después de la 029 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/due_soon_period_interest.sql` y la regresión completa.

La 031 adapta `get_report_summary` a filtros múltiples (spec 019): elimina la firma escalar y publica `get_report_summary(text, date, date, uuid[], text[])` con `p_person_ids` y `p_statuses`; los arreglos vacíos o nulos equivalen a todos y un estado fuera de `current`, `overdue` o `paid` se rechaza. Conserva retorno, cálculos, `security invoker`, `search_path` y permisos. No cambia datos ni tablas; es idempotente, se aplica después de la 030 y termina con `notify pgrst, 'reload schema';`. Después de aplicarla, ejecuta `tests/multiselect_report_summary.sql` y `tests/reports.sql`.

La 032 añade la fecha de pago del cronograma y su corrección auditada (spec 019). Crea `fn_loan_interest_period_payment_dates(p_loan_id)`, que asigna por FIFO el último pago de interés vigente que aportó al periodo neto de devoluciones vigentes (RN-61), y recrea `v_loan_interest_periods` agregando `payment_id` y `payment_date` al final (después de `status`), conservando el resto de columnas, `security_invoker` y permisos. Crea `payment_date_changes` con RLS de solo lectura para `authenticated`, ajusta `fn_payments_prevent_edit` para permitir cambiar solo `payment_date` dentro de la RPC `update_payment_date` (marca local `prestapunto.allow_payment_date_update`), publica la RPC con motivo obligatorio, validaciones RN-11, RN-38, RN-07 v4, RN-54 y auditoría atómica (RN-62), y recrea `v_loan_movements` con la rama `payment_date_changed` (`previous_payment_date`, `new_payment_date`, `changed_by_email` y `notes` con el motivo). No reescribe datos; es idempotente, se aplica después de la 031 y termina con `notify pgrst, 'reload schema';`. **`payment_date_changes` tiene FK `on delete restrict` hacia `payments` y `loans`**: los seeds y la limpieza borran primero la auditoría (en desarrollo) antes de eliminar pagos o préstamos. Después de aplicarla, ejecuta `tests/period_payment_date.sql`, `tests/payment_date_change.sql` y la regresión completa.

## Pruebas

| Archivo | Contenido | Cómo ejecutarlo |
|---|---|---|
| `tests/people.sql` | pgTAP de personas (spec 002): alta, documento, normalización, RN-15, inmutabilidad, formatos, permisos y RLS | `psql "$SUPABASE_DB_URL" -f supabase/tests/people.sql` |
| `tests/loans.sql` | pgTAP de préstamos (specs 003, 008 y 009): CP-01 a CP-28, CP-37 a CP-39, CP-41 a CP-43 y CP-110 a CP-124 (reglas de alta y edición, términos, devengo, anulación, estados, vistas y permisos) | `psql "$SUPABASE_DB_URL" -f supabase/tests/loans.sql` |
| `tests/payments.sql` | pgTAP de pagos (specs 004, 009 y 012): CP-44 a CP-61, CP-69/CP-70, CP-71/CP-72 y CP-159 a CP-168 (registro, asignación a interés y capital, tipo de pago, anulación, reapertura, historial, notas, permisos y RLS) | `psql "$SUPABASE_DB_URL" -f supabase/tests/payments.sql` |
| `tests/reports.sql` | pgTAP de reportes (specs 005, 008 y 009): CP-71 a CP-77, CP-80, CP-84 y CP-120 a CP-122 (resumen, filtros, exclusión de anulados, moneda, interés y RLS) | `psql "$SUPABASE_DB_URL" -f supabase/tests/reports.sql` |
| `tests/catalogs.sql` | pgTAP de catálogos (spec 006): CP-86 a CP-94 y CP-96 a CP-99 (listado, alta por tipo, edición, estado, inmutabilidad, código, sin borrado, RLS, uso, `catalog_types`, metadatos y validación de documentos) | `psql "$SUPABASE_DB_URL" -f supabase/tests/catalogs.sql` |
| `tests/beneficiaries.sql` | pgTAP de beneficiarios (specs 010, 011 y 014): CP-140 a CP-152 y CP-169 a CP-173 más los casos de cero beneficiarios, deudor rechazado y fila implícita del prestamista (aportante, suma exacta, bloqueo tras pago, RPC transaccionales, proporción de intereses y pagos, vistas, filtro «Prestamista» y RLS) | `psql "$SUPABASE_DB_URL" -f supabase/tests/beneficiaries.sql` |
| `tests/prepaid_interest.sql` | pgTAP de interés inicial, prepago y devoluciones (spec 015): CP-174 a CP-192 (interés reconocido desde el desembolso, prorrateo por capital, prepago FIFO, devoluciones, anulaciones protegidas, vistas, reportes y RLS de `loan_refunds`) | `psql "$SUPABASE_DB_URL" -f supabase/tests/prepaid_interest.sql` |
| `tests/quick_interest.sql` | pgTAP de pago rápido y orden por acción (spec 016): CP-200 a CP-209 (RPC 028 conservada para periodo vencido, parcial y en curso; siguiente periodo; rechazos por periodo no primero, ya pagado, préstamo anulado, usuario ajeno y sesión anónima; semántica de `created_at` en `v_loan_movements`; `created_at` en `v_report_loans`) | `psql "$SUPABASE_DB_URL" -f supabase/tests/quick_interest.sql` |
| `tests/loan_soft_delete.sql` | pgTAP de eliminación lógica de préstamos anulados (spec 017): CP-210 a CP-219 (rechazo en activo y por motivo vacío, éxito en anulado con datos conservados, exclusión de vistas, reportes, alertas, beneficiarios y uso de catálogos, segundo intento, usuario ajeno/sesión anónima, inmutabilidad del eliminado y RLS) | `psql "$SUPABASE_DB_URL" -f supabase/tests/loan_soft_delete.sql` |
| `tests/due_soon_period_interest.sql` | pgTAP de alertas con interés del periodo pendiente (spec 018): CP-220 a CP-222 (interés pagado sin alerta y retorno al anular el pago, interés pendiente mantiene la alerta por vencer, vencidos y tasa 0 % sin interés pendiente no generan alerta y conservan su estado financiero) | `psql "$SUPABASE_DB_URL" -f supabase/tests/due_soon_period_interest.sql` |
| `tests/multiselect_report_summary.sql` | pgTAP del resumen con filtros múltiples (spec 019): CP-223 (arreglos con OR dentro del filtro y AND entre filtros, vacíos y nulos como todos, estado inválido, regresión de importes y conteos) | `psql "$SUPABASE_DB_URL" -f supabase/tests/multiselect_report_summary.sql` |
| `tests/period_payment_date.sql` | pgTAP de la fecha de pago por periodo (spec 019): CP-224 (pagado, parcial, prepagado, pago compartido, interés 0.00, sin pagos, recálculo tras anular pago o devolución y desempates de fecha) | `psql "$SUPABASE_DB_URL" -f supabase/tests/period_payment_date.sql` |
| `tests/payment_date_change.sql` | pgTAP de la corrección de fecha de pago (spec 019): CP-225 a CP-227 (corrección con auditoría, rechazos con rollback incluidos RN-07 v4 y devoluciones, bloqueo del trigger fuera de la RPC y RLS/permisos de `payment_date_changes`) | `psql "$SUPABASE_DB_URL" -f supabase/tests/payment_date_change.sql` |

Cada archivo se ejecuta dentro de `begin; ... rollback;`, así que no deja datos. Requiere `pgtap` instalado en el esquema `extensions`. Se puede ejecutar con `psql` contra el proyecto de **desarrollo** o pegar el archivo completo en el SQL Editor (no usa metacomandos de `psql`). Si alguna aserción falla, `finish(true)` corta la ejecución con el detalle. En PowerShell, usa `psql $env:SUPABASE_DB_URL -f ...`; en bash, `psql "$SUPABASE_DB_URL" -f ...`.

### Concurrencia CP-29 y CP-30 (dos sesiones)

No se simulan con una sola sesión ni con `dblink`: el objetivo es comprobar el bloqueo real. Si el proyecto de desarrollo está vacío, crea antes una persona y un préstamo activo desde la interfaz. Abre dos terminales y conecta ambas al proyecto de **desarrollo**; no escribas la cadena de conexión en el repo:

```powershell
# En cada terminal, con la cadena en la variable de entorno de la sesión
psql "$env:SUPABASE_DB_URL"
```

**CP-29 — alta de préstamo y baja de la persona (QA-12).** Elige una persona **sin préstamos activos con saldo** (si la baja fallara por RN-15 de entrada, la prueba no mediría la carrera) y obtén los ids de PEN y `free_payment`:

```sql
select p.id
from public.people p
where p.deleted_at is null
  and not exists (
    select 1
    from public.loans l
    where l.person_id = p.id
      and l.status = 'active'
      and (l.amount + l.interest_amount) > (
        select coalesce(sum(pay.amount), 0)
        from public.payments pay
        where pay.loan_id = l.id and pay.status = 'active'
      )
  )
order by p.created_at
limit 1;

select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null;
select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null;
```

- Sesión A (baja): `begin;` y luego `update public.people set deleted_at = now(), deleted_reason = 'Baja concurrente' where id = '<persona>';`. No hagas `commit` todavía.
- Sesión B (alta): `begin;` y luego `insert into public.loans (owner_id, person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id) values ('<owner>', '<persona>', 100, '<pen>', 10, public.today(), public.today() + 30, '<free_payment>');`.

Según quién llegue primero, la baja falla por RN-15 o el alta falla con «La persona está dada de baja…». Repite el guion en el orden inverso (B antes que A) y termina siempre con `rollback;` en ambas sesiones. Nunca deben quedar las dos operaciones válidas.

**CP-30 — edición de monto concurrente con un pago (RN-13).** Usa un préstamo **activo con saldo**. Toma su id de `public.loans` y su fecha de desembolso para que el pago cumpla RN-11.

- Sesión B (pago): `begin;` y `select public.register_payment('<prestamo>', 10, public.today());`. Mantén la transacción abierta.
- Sesión A (edición): `begin;` y `update public.loans set amount = amount + 100 where id = '<prestamo>';`. La edición espera al bloqueo del préstamo; cuando B confirma, A recuenta los pagos y debe fallar con RN-13.
- Repite en el orden inverso: si A edita y confirma antes, B registra el pago sobre el monto nuevo. Cierra con `rollback;` en ambas sesiones.

**CP-62 — dos pagos concurrentes (RN-07/RN-10).** Prepara un préstamo desechable con saldo para un solo pago. Ejecuta este bloque una vez en el SQL Editor del proyecto de **desarrollo** (como `postgres`), copia el id del préstamo y no lo borres: al final se anula con motivo.

```sql
begin;

-- Sesión simulada del prestamista, igual que en el seed de QA.
select set_config(
  'qa.owner_id',
  (select id::text from auth.users order by created_at limit 1),
  true
);
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('qa.owner_id'), 'role', 'authenticated')::text,
  true
);
set local role authenticated;

-- Crea una persona y un préstamo de 100 con saldo exacto para un pago de 60.
with p as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('QA', 'Concurrencia', (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null), '90909090')
  returning id, owner_id
), l as (
  insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id, description)
  select p.id, 100, (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null), 0,
         public.today(), public.today() + 30,
         (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
         'QA · concurrencia de pagos'
  from p
  returning id, owner_id
)
select id as loan_id, owner_id from l;

reset role;
commit;
```

Si el documento `90909090` ya existe, cambia el número por otro de 8 dígitos. Abre dos terminales conectadas al proyecto de **desarrollo** con `psql "$env:SUPABASE_DB_URL"`. En ambas, simula la misma sesión del prestamista con `begin;`, `set_config('request.jwt.claims', ...)` y `set local role authenticated` antes de llamar a la RPC; el bloqueo de `register_payment` es el mismo.

- Sesión A (pago 1): `begin;` y `select public.register_payment('<prestamo>', 60, public.today());`. Mantén la transacción abierta.
- Sesión B (pago 2): `begin;` y `select public.register_payment('<prestamo>', 60, public.today());`. B espera el bloqueo de la fila del préstamo.
- En A, `commit;`. B despierta, recalcula el saldo (40) y debe fallar con «El monto del pago no puede superar el saldo pendiente (RN-07)». En B, `rollback;`.

Verifica que solo hay un pago vigente y que el saldo no es negativo:

```sql
select l.id,
       (l.amount + l.interest_amount) as total_due,
       coalesce(sum(p.amount) filter (where p.status = 'active'), 0) as paid,
       (l.amount + l.interest_amount)
         - coalesce(sum(p.amount) filter (where p.status = 'active'), 0) as balance,
       count(p.id) filter (where p.status = 'active') as active_payments
from public.loans l
left join public.payments p on p.loan_id = l.id
where l.id = '<prestamo>'
group by l.id;
```

El resultado debe ser `paid = 60`, `balance = 40` y `active_payments = 1`. Repite el guion en el orden inverso (B confirma antes que A) y anula al final el pago y el préstamo con `void_payment` y `void_loan`, indicando un motivo. No borres filas.

**Combinación `void_payment` + `void_loan`.** Si una sesión anula el último pago mientras otra intenta anular el préstamo, `void_loan` puede fallar de forma conservadora con RN-14 o completarse si ya no ve pagos vigentes. En ningún caso debe quedar un préstamo anulado con pagos vigentes; repite el guion con dos sesiones y comprueba el resultado con la consulta anterior.

## Datos de QA para la interfaz

`seed/qa_seed.sql` no es una migración: es un seed **destructivo** para el proyecto de **desarrollo**. Borra pagos, devoluciones, préstamos, personas y catálogos propios del único usuario y crea 3 personas y 16 préstamos que cubren los estados Vigente, Vencido, Cancelado y Anulado, tasa 0, montos con miles y decimales, descripciones vacías, un desempate por `id`, préstamos con aportantes explícitos y con la fila implícita del prestamista, interés prepagado y una devolución de prepagado.

- Se ejecuta a mano en el SQL Editor, como `postgres`, y termina con un resumen que debe devolver `16 | 8 | 3 | 3 | 2`.
- El préstamo `QA · Compra de equipo` (deudor QA Luis) reparte 617.28 entre QA Ana y QA Rosa como capital aportado para los reportes por beneficiario (RN-44); el saldo por beneficiario con interés asciende a 694.44. El resto de préstamos no tiene aportantes explícitos y muestra al prestamista al 100 %.
- El préstamo 007 conserva interés prepagado y una devolución vigente; el 015 tiene prepagado con capital pendiente; el 016 tiene una devolución para los casos de anulación. El préstamo 013 (S/ 600.00) es el primero del listado y concentra los casos de pago con interés reconocido desde el desembolso.
- Desde la spec 016 el seed escalona `created_at` de forma determinista para el orden por creación: personas `Vega, QA Rosa` (más reciente), `Ramos, QA Luis` y `Torres, QA Ana`; préstamos `013, 011, 012, 003, 014, 002, 016, 010, 001, 015` en la página 1 y `006, 009, 004, 005, 007, 008` en la página 2. Los empates de fecha de desembolso conservan el desempate por `id` ascendente.
- Simula la sesión del prestamista con `set local role authenticated` y `request.jwt.claims`, igual que las pruebas de concurrencia.
- Las fechas son relativas a `public.today()`, así que el dataset no caduca.
- Desde la spec 019 el seed también limpia `payment_date_changes` del usuario antes de borrar pagos y préstamos (la auditoría referencia a ambos con `on delete restrict`), y deja 0 cambios de fecha.
- No se ejecuta en producción ni se incluye en `supabase db push`.
- La automatización que lo usa está en `docs/QA_AUTOMATION.md`.

## Limpieza de datos

`seed/cleanup_keep_system_catalogs.sql` no es una migración: borra beneficiarios, devoluciones de prepagado, pagos, préstamos, personas y catálogos propios del proyecto de **desarrollo**, y conserva las cuentas de `auth.users`, `catalog_types` y los catálogos con `is_system = true`. Si la migración 032 ya está aplicada, borra primero `payment_date_changes` y la incluye en el resumen final.

`seed/reset_test_loans.sql` no es una migración: borra **todos** los pagos y préstamos del proyecto de **desarrollo** y conserva personas y catálogos. Se ejecutó antes de la migración 020 (spec 008) para retirar los datos de prueba; los préstamos reales nunca se borran, se anulan (RN-09, RN-14). Si existe `payment_date_changes`, también la vacía antes de borrar los pagos.

- Se ejecuta a mano en el SQL Editor, como `postgres`, y termina con un resumen que debe devolver `0 | 0 | 0 | 0 | N` (N = catálogos del sistema).
- Todo va dentro de una transacción: si queda alguna fila de negocio o algún catálogo propio, se revierte y lanza un error.
- No borra usuarios de autenticación ni `catalog_types`; así se conserva el acceso y los tipos que usa la interfaz.
- No se ejecuta en producción.

## Reglas

- No se edita una migración ya aplicada: cualquier corrección va en una migración nueva.
- Supabase concede `ALL` a `anon` y `authenticated` por defecto en cada objeto nuevo de `public` (`pg_default_acl`). Toda migración que cree una tabla, vista o función debe revocar lo que no corresponda y conceder solo lo necesario. La 012 fija ese mínimo para los objetos actuales.
- Supabase en la nube: se trabaja contra el proyecto de desarrollo; nada se aplica a producción sin aprobación del usuario.
- Tras cada cambio de esquema, regenerar los tipos con `supabase gen types typescript --project-id <ref>` (el `<ref>` no se escribe en el repo).
- Toda tabla nueva debe habilitar RLS y revocar los privilegios de `anon`; `anon` no tiene acceso a datos en este proyecto.
- Tras aplicar DDL, si la API no refleja los cambios de inmediato, ejecutar `notify pgrst, 'reload schema';` en el SQL Editor.
- Pruebas de base de datos con pgTAP en `supabase/tests/`, cada archivo dentro de `begin; ... rollback;` y ejecutadas con `psql` contra el proyecto de desarrollo.

## Documentación relacionada

- `docs/DATA_MODEL.md`: tablas, vistas, funciones y RLS.
- `docs/BUSINESS_RULES.md`: reglas de negocio (RN-01 a RN-62).
- `docs/SECURITY.md`: autenticación, autorización y secretos.
