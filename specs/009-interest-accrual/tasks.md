# Tareas 009: Interés mensual y pagos de solo interés

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Migración 022: `fn_loan_interest_ledger`, `fn_loan_payment_allocations`, `fn_loan_interest_summary` | backend-supabase | Hecha |
| 2 | Vistas: `v_loan_interest_periods`, `v_loan_alerts`, `v_loan_balances`, `v_loans_overview`, `v_report_loans` | backend-supabase | Hecha |
| 3 | `register_payment` v3 (RN-38, saldo a la fecha) y `get_report_summary` con `interest_pending` | backend-supabase | Hecha |
| 4 | pgTAP de devengo, prorrateo, asignación de pagos, anulaciones y reportes | backend-supabase | Hecha |
| 5 | Modelos, servicio de periodos y alertas | frontend | Hecha |
| 6 | Detalle del préstamo: resumen, alerta y cronograma | frontend | Hecha |
| 7 | Listado con alerta y saldo compuesto | frontend | Hecha |
| 8 | Diálogo de pago: interés pendiente, saldo y fecha máxima | frontend | Hecha |
| 9 | Dashboard: tarjetas de vencimiento y tabla de próximos cobros | frontend | Hecha |
| 10 | Reportes: columnas y tarjeta de interés por cobrar | frontend | Hecha |
| 11 | Pruebas unitarias de formatos, validadores y componentes | frontend | Hecha |
| 12 | e2e de pago de solo interés, pago de capital, anulación y reportes | qa | Hecha |
| 13 | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md`, `docs/CHANGELOG.md` y `docs/ROADMAP.md` | spec-architect | Hecha |
| 14 | Revisión de regresión y veredicto | reviewer | Hecha |

## Defectos reportados por QA
Ninguno.

## Veredicto del reviewer
Aprobada el 2026-12-12. Regresión completa: `catalogs.sql` 47/47, `people.sql` 34/34, `loans.sql` 76/76, `payments.sql` 58/58, `reports.sql` 58/58 y `beneficiaries.sql` 27/27; 333/333 unitarias, 39/39 e2e, `lint` y `ng build` correctos. Migraciones 022 y 023 aplicadas en desarrollo. Sin defectos bloqueantes.
