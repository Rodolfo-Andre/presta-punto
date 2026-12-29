# Tareas 019: Filtros múltiples, beneficiario en Dashboard, navegación fija y fecha de pago del cronograma

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Aprobar la spec 019 y confirmar que no quedan preguntas abiertas | spec-architect | Hecho |
| 2 | Documentación normativa previa: `docs/BUSINESS_RULES.md` (RN-09 v2 y RN-58 a RN-62) y `docs/UI_GUIDELINES.md` (multiselect, beneficiario en Dashboard, navegación fija, «Fecha de Pago», diálogo y auditoría en historial) | spec-architect | Hecho |
| 3 | Migración 031: reemplazar `get_report_summary(text, date, date, uuid, text)` por la firma con `p_person_ids uuid[]` y `p_statuses text[]`, con validación de estados, permisos y `reload schema`; aplicar en desarrollo | backend-supabase | Hecho |
| 4 | Migración 032: `fn_loan_interest_period_payment_dates(p_loan_id)` y `v_loan_interest_periods` con `payment_id` y `payment_date` al final, conservando permisos y `security_invoker` | backend-supabase | Hecho |
| 5 | Migración 032: tabla `payment_date_changes` con RLS de solo lectura, ajuste de `fn_payments_prevent_edit` con marca local de transacción y RPC `update_payment_date` con validaciones RN-11, RN-38, RN-07 v4, RN-54 y auditoría | backend-supabase | Hecho |
| 6 | Migración 032: recrear `v_loan_movements` con `previous_payment_date`, `new_payment_date`, `changed_by_email` y la rama `payment_date_changed`; aplicar en desarrollo y verificar `notify pgrst, 'reload schema'` | backend-supabase | Hecho |
| 7 | pgTAP CP-223 en `supabase/tests/multiselect_report_summary.sql`: arreglos con OR/AND, vacíos/nulos como todos, estado inválido y regresión de importes y conteos | backend-supabase | Hecho |
| 8 | pgTAP CP-224 en `supabase/tests/period_payment_date.sql`: pagado, parcial, prepagado, pago compartido, interés 0.00, sin pagos, recálculo tras anular pago o devolución y desempates de fecha | backend-supabase | Hecho |
| 9 | pgTAP CP-225 a CP-227 en `supabase/tests/payment_date_change.sql`: corrección exitosa y auditoría, rechazos con rollback (incluido RN-07 v4 y devoluciones), bloqueo del trigger fuera de la RPC y RLS/permisos | backend-supabase | Hecho |
| 10 | Regresión pgTAP de `reports`, `prepaid_interest`, `quick_interest`, `loan_soft_delete`, `due_soon_period_interest` y `payments` | backend-supabase | Hecho |
| 11 | Modelos, store y `ReportFiltersComponent`: `ReportStatus`, arreglos en `ReportFilters`, `p-multiselect` con chips/búsqueda, placeholders, sin opción «Todos/Todas», beneficiario habilitado en Dashboard | frontend | Hecho |
| 12 | `ReportsService`, `DashboardComponent` y `ReportsComponent`: `summary` con arreglos, `.in`/`.or`, cartera del Dashboard con todos los filtros y límite 5, mensajes de vacío y limpieza de filtros | frontend | Hecho |
| 13 | Préstamos: `LoanFilters` con arreglos, estados Vigentes/Vencidos/Cancelados/Anulados, persona y estado con `p-multiselect`, `.in` en `LoansService`, página 1 y limpieza | frontend | Hecho |
| 14 | Personas: `PersonFilters` con `statuses`, selección inicial y limpieza en `['active']`, `p-multiselect` Activas/Dadas de baja, placeholder «Todas» y `PeopleService` con la condición correspondiente | frontend | Hecho |
| 15 | Layout de navegación fija: `app-topbar` en flujo, `app-layout` con `h-dvh`/`overflow-hidden`, `<main>` como único scroll central y `app-sidebar` con scroll propio; conservar menú móvil, foco e inert | frontend | Hecho |
| 16 | Cronograma: `LoanInterestPeriod` con `payment_id`/`payment_date`, selección en `LoansService.listInterestPeriods`, columna «Fecha de Pago» después de «Estado» y botón «Editar fecha de pago» según préstamo y pago | frontend | Hecho |
| 17 | Nuevo `PaymentDateEditDialogComponent`, `PaymentsService.getPaymentSummary` y `updateDate`, validadores de fecha distinta/límites, mapeo de errores y aviso de pago compartido; integración y refresco/toast en `LoanDetailDialogComponent` | frontend | Hecho |
| 18 | Historial: `PaymentMovementType` con `payment_date_changed`, columnas nuevas en modelo/servicio, `PAYMENT_MOVEMENT_DISPLAY`, `movementStatusDisplay` nulo para auditoría, fila con anterior → nueva, motivo, usuario y fecha/hora en `America/Lima` | frontend | Hecho |
| 19 | Pruebas unitarias de filtros múltiples, servicios, `DashboardComponent`, layout, cronograma, diálogo, historial y `formatDateTime`; actualizar pruebas afectadas | frontend | Hecho |
| 20 | E2E CP-228 y CP-229: beneficiario en Dashboard, cartera con todos los filtros y límite 5; multiselect, OR/AND, vacío = todos, placeholders, valores iniciales y limpieza; actualizar CP-84 afectado | qa | Hecho |
| 21 | E2E CP-230: navegación fija en escritorio, scroll exclusivo de `<main>`, scroll propio de la barra lateral en ventana baja y menú móvil sin cambios | qa | Hecho |
| 22 | E2E CP-231 a CP-233: «Fecha de Pago» y botón en cronograma, diálogo y validaciones, guardado con refresco/toast, error de servidor y auditoría en historial | qa | Hecho |
| 23 | Regresión e2e completa con seed restaurado y actualización de runbooks/evidencia en `docs/QA_AUTOMATION.md` | qa | Hecho |
| 24 | Documentación final: `docs/DATA_MODEL.md`, `docs/QA_AUTOMATION.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md` y estado de la spec 019 | spec-architect | Hecho |
| 25 | Revisión de regresión, seguridad/RLS, permisos, migraciones y veredicto | reviewer | Hecho |

## Defectos reportados por QA

Ninguno.

## Veredicto del reviewer

**Aprobado** (2026-12-29). Migraciones 031 y 032 revisadas: `get_report_summary` conserva `security invoker`, `search_path` fijo y permisos solo para `authenticated`; `payment_date_changes` tiene RLS de solo lectura por propietario, sin escritura directa y con FK `on delete restrict`; `fn_payments_prevent_edit` mantiene el bloqueo de campos y pagos anulados permitiendo solo `payment_date` bajo la marca local; `update_payment_date` es `security definer` con `search_path = ''`, bloquea préstamo y pago, valida RN-09 v2, RN-11, RN-38, RN-07 v4 y RN-54 y revierte todo ante error. Regresión pgTAP en verde (CP-223 24/24, CP-224 26/26, CP-225 a CP-227 46/46 y suites existentes), 469/469 unitarias, cobertura 75.57 % statements / 59.76 % branches / 72.44 % functions / 75.58 % lines, `lint`, `ng build` y `format:check` correctos, y 64/64 e2e con `qa_seed.sql` restaurado (16 préstamos: 8 vigentes, 3 vencidos, 3 cancelados y 2 anulados; 0 cambios de fecha). Documentación actualizada y sin defectos bloqueantes.
