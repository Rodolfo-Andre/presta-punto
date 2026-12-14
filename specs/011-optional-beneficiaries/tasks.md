# Tareas 011: Beneficiarios opcionales y deudor excluido

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Migración 024: triggers y `fn_loan_beneficiaries_replace` con cero filas y deudor excluido | backend-supabase | Hecha |
| 2 | Migración 024: vistas con fila implícita del deudor (`is_implicit`) | backend-supabase | Hecha |
| 3 | pgTAP de cero beneficiarios, deudor rechazado, fila implícita y totales | backend-supabase | Hecha |
| 4 | Seed de QA sin deudor como beneficiario y con reparto entre terceros | backend-supabase | Hecha |
| 5 | Modelo, validador y formulario con beneficiarios opcionales | frontend | Hecha |
| 6 | Detalle con fila implícita «Deudor» | frontend | Hecha |
| 7 | Reportes y cartera con fila implícita y filtro | frontend | Hecha |
| 8 | Pruebas unitarias de validador, formulario, detalle y reportes | frontend | Hecha |
| 9 | e2e CP-101 a CP-103 y ajuste de CP-39 a CP-41 y CP-84 | qa | Hecha |
| 10 | Documentación: reglas, modelo, UI, QA, changelog, arquitectura y roadmap | spec-architect | Hecha |
| 11 | Revisión de regresión y veredicto | reviewer | Hecha |

## Defectos reportados por QA
Ninguno.

## Veredicto del reviewer
Aprobada el 2026-12-14. Regresión completa: `catalogs.sql` 47/47, `people.sql` 34/34, `loans.sql` 76/76, `payments.sql` 73/73, `reports.sql` 58/58 y `beneficiaries.sql` 40/40; 350/350 unitarias, 46/46 e2e y `ng build` correctos. Migración 024 aplicada en desarrollo. Sin defectos bloqueantes.
