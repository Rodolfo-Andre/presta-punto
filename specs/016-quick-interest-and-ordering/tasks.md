# Tareas 016: Pago rápido de interés y orden por acción

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Aprobar la spec 016 y cerrar preguntas abiertas | spec-architect | Hecho |
| 2 | Migración 028: `fn_loan_interest_periods`, RPC de pago rápido, `v_report_loans.created_at`, índices y comentarios | backend-supabase | Hecho |
| 3 | pgTAP CP-200 a CP-209 y regresión de préstamos, pagos, reportes y prepagado | backend-supabase | Hecho |
| 4 | Servicios y modelos: historial por timestamp de acción, órdenes por defecto y `PaymentFormPrefill` | frontend | Hecho |
| 5 | Reutilización de «Registrar pago» precargado, cronograma con acción compacta y refresco del detalle | frontend | Hecho |
| 6 | Pruebas unitarias de servicios, componentes y órdenes | frontend | Hecho |
| 7 | Seed/e2e CP-125 a CP-128 y CP-131, ajuste de CP-32 y runbooks actualizados | qa | Hecho |
| 8 | Documentación: reglas (RN-56), modelo, UI, QA, changelog y roadmap | spec-architect | Hecho |
| 9 | Revisión de regresión y veredicto | reviewer | Hecho |

## Defectos reportados por QA

| ID | Caso | Descripción | Estado |
|---|---|---|---|
| QA-1 | CP-125 | El spec e2e usaba el matcher Jasmine `toBeFalse` en Playwright; se sustituyó por `toBe(false)` | Resuelto |
| QA-2 | CP-131 | El periodo en curso conserva el estado «Pendiente» con pago parcial (RN-36); se ajustaron la expectativa e2e y el criterio de aceptación 3 de la spec | Resuelto |

## Veredicto del reviewer

Revisión del 2026-12-25: sin hallazgos bloqueantes.

- La interfaz no invoca `register_period_interest_payment` ni quedan referencias a `LoanQuickPaymentDialogComponent`; el pago rápido abre «Registrar pago» con `PaymentFormPrefill` y tipo, monto, fecha y notas editables, enviando a `register_payment`.
- El botón «Pagar interés» es compacto en escritorio y conserva 44 px en móvil (`app-touch-mobile`); el detalle usa `app-dialog-xl` y no presenta scroll horizontal a 1280 px.
- El historial ordena por `created_at` de la acción con desempate estable y conserva `movement_date` visible; los órdenes por creación de Préstamos, Personas, Catálogos y Reportes son los definidos, sin cambios analíticos.
- Validaciones reales: `format:check`, `lint`, `build`, 398/398 unitarias, 58/58 e2e (57 CP y setup) con `qa_seed.sql` restaurado, y pgTAP `quick_interest` 34/34 más regresión completa en verde.
- No quedan archivos temporales ni cambios pendientes fuera de las specs 016 y 017.
