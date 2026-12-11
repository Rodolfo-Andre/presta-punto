# Tareas 008: Términos del préstamo

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Migración 020: catálogos `interest_type`, columnas nuevas, vencimiento opcional, recreación de vistas y `get_report_summary` | backend-supabase | Hecha |
| 2 | Triggers RN-25 (coherencia tipo/valor) y RN-21 sin vencimiento; `get_catalog_usage` con `interest_type_id` | backend-supabase | Hecha |
| 3 | `supabase/seed/reset_test_loans.sql` documentado (solo desarrollo) | backend-supabase | Hecha |
| 4 | pgTAP de préstamos, catálogos y reportes | backend-supabase | Hecha |
| 5 | Modelos, validadores y servicio de préstamos | frontend | Hecha |
| 6 | Formulario con tipo de interés y vencimiento opcional | frontend | Hecha |
| 7 | Detalle, listado, reportes y catálogos con valores nulos | frontend | Hecha |
| 8 | Pruebas unitarias de validadores, formulario y formato | frontend | Hecha |
| 9 | e2e de alta con monto fijo, alta sin vencimiento y modalidades | qa | Hecha |
| 10 | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y `docs/ROADMAP.md` | spec-architect | Hecha |
| 11 | Revisión de regresión y veredicto | reviewer | Hecha |

## Notas de implementación

- Migración `20261210000020_020_loan_terms.sql` aplicada en desarrollo; la `021_loan_interest_type_default.sql` permite omitir `interest_type_id` y lo deduce del valor informado.
- Datos de prueba eliminados con `supabase/seed/reset_test_loans.sql` (2 préstamos y 3 pagos). Para e2e, volver a ejecutar `supabase/seed/qa_seed.sql`.
- pgTAP: préstamos 71/71 (CP-110 a CP-119), personas 34/34, pagos 55/55, reportes 55/55 (CP-120) y catálogos 47/47.
- Unitarias: 319/319; lint y `ng build` (producción) correctos.
- e2e: suite completa 35/35 en verde con `qa_seed.sql` recién restaurado; incluye CP-36 (validación), CP-37 (tipo de interés y solo Pago libre), CP-38 (monto fijo sin vencimiento) y CP-100 (monedas del préstamo).

## Defectos reportados por QA

- CP-68 era inestable por una carrera con el autofoco del diálogo de pago: PrimeNG enfoca el monto al terminar de abrirse y robaba el foco durante la navegación con Tab. La prueba ahora espera ese autofoco antes de comprobar el orden de tabulación.

## Veredicto del reviewer

Aprobado. Backend (migraciones 020 y 021, vistas, trigger RN-25 y `get_catalog_usage`), frontend (modelos, validadores, formulario, detalle, listado, reportes), documentación y pruebas cumplen la spec 008 y las reglas de negocio. Sin hallazgos bloqueantes; pgTAP, unitarias y e2e en verde. Las specs 009 y 010 quedan aprobadas y pendientes de implementación.
