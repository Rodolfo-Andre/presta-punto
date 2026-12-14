# Tareas 012: Tipo de pago (capital o interés)

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Migración 025: catálogo `payment_type`, columnas y guarda de pagos existentes | backend-supabase | Hecha |
| 2 | Migración 025: motor con asignación estricta por tipo | backend-supabase | Hecha |
| 3 | Migración 025: `register_payment` v4 y `v_loan_movements` con tipo | backend-supabase | Hecha |
| 4 | pgTAP de tipo obligatorio, interés, capital, excesos, anulación y retroactivo | backend-supabase | Hecha |
| 5 | Seed de QA con pagos tipados y cancelación en dos pasos | backend-supabase | Hecha |
| 6 | Modelo, servicio y validador del pago con tipo | frontend | Hecha |
| 7 | Diálogo de pago con desplegable y disponible por tipo | frontend | Hecha |
| 8 | Historial con columna «Tipo» | frontend | Hecha |
| 9 | Pruebas unitarias de servicio, validador, diálogo e historial | frontend | Hecha |
| 10 | e2e CP-104 a CP-107 y ajuste de CP-41, CP-64 y CP-65 | qa | Hecha |
| 11 | Documentación: reglas, modelo, UI, QA, changelog, arquitectura y roadmap | spec-architect | Hecha |
| 12 | Revisión de regresión y veredicto | reviewer | Hecha |

## Defectos reportados por QA
Ninguno.

## Veredicto del reviewer
Aprobada el 2026-12-14. Regresión completa: `catalogs.sql` 47/47, `people.sql` 34/34, `loans.sql` 76/76, `payments.sql` 73/73, `reports.sql` 58/58 y `beneficiaries.sql` 40/40; 350/350 unitarias, 46/46 e2e y `ng build` correctos. Migración 025 aplicada en desarrollo. Sin defectos bloqueantes.
