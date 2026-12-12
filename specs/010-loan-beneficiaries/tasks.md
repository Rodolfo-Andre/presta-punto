# Tareas 010: Beneficiarios del préstamo

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Migración 023: tabla `loan_beneficiaries`, índices, RLS y backfill | backend-supabase | Hecha |
| 2 | Triggers de validación y constraint triggers diferidos de suma | backend-supabase | Hecha |
| 3 | RPC `create_loan` y `update_loan`; retirar escrituras directas sobre `loans` | backend-supabase | Hecha |
| 4 | Vistas `v_loan_beneficiary_balances` y `v_report_beneficiaries` | backend-supabase | Hecha |
| 5 | pgTAP de invariantes, reparto y reportes | backend-supabase | Hecha |
| 6 | Modelos, servicio y validador de beneficiarios | frontend | Hecha |
| 7 | Sección de beneficiarios en el formulario de préstamo | frontend | Hecha |
| 8 | Desglose por beneficiario en el detalle | frontend | Hecha |
| 9 | Tabla y filtro por beneficiario en reportes | frontend | Hecha |
| 10 | Cartera por beneficiario en el dashboard | frontend | Hecha |
| 11 | Pruebas unitarias de validador, formulario y tablas | frontend | Hecha |
| 12 | e2e de alta con beneficiarios, bloqueo tras pago y reporte | qa | Hecha |
| 13 | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md`, `docs/CHANGELOG.md` y `docs/ROADMAP.md` | spec-architect | Hecha |
| 14 | Revisión de regresión y veredicto | reviewer | Hecha |

## Defectos reportados por QA
Ninguno.

## Veredicto del reviewer
Aprobada el 2026-12-12. Regresión completa: `catalogs.sql` 47/47, `people.sql` 34/34, `loans.sql` 76/76, `payments.sql` 58/58, `reports.sql` 58/58 y `beneficiaries.sql` 27/27; 333/333 unitarias, 39/39 e2e, `lint` y `ng build` correctos. Migraciones 022 y 023 aplicadas en desarrollo. Sin defectos bloqueantes.
