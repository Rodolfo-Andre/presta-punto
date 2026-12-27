# Tareas 017: Eliminación lógica de préstamos anulados

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Aprobar la spec 017 y cerrar preguntas abiertas | spec-architect | Hecho |
| 2 | Migración 029: columnas y restricciones de eliminación, triggers, RPC `soft_delete_loan`, vistas, `get_catalog_usage` e índice parcial | backend-supabase | Hecho |
| 3 | pgTAP CP-210 a CP-219 y regresión de préstamos, reportes, catálogos, personas y beneficiarios | backend-supabase | Hecho |
| 4 | Servicio `softDelete` y diálogo de eliminación | frontend | Hecho |
| 5 | Acción «Eliminar» en menú de fila y detalle; refresco y manejo de página | frontend | Hecho |
| 6 | Pruebas unitarias de servicio, componentes y diálogo | frontend | Hecho |
| 7 | Seed/e2e CP-129 y CP-130; runbooks actualizados | qa | Hecho |
| 8 | Documentación: reglas (RN-57), modelo, UI, QA, `AGENTS.md`, changelog y roadmap | spec-architect | Hecho |
| 9 | Revisión de regresión y veredicto | reviewer | Hecho |

## Defectos reportados por QA

| ID | Caso | Descripción | Estado |
|---|---|---|---|
| — | CP-129, CP-130 | Sin defectos de producto; ambos CP quedaron en verde en la suite completa del 2026-12-25 | — |

## Veredicto del reviewer

Revisión del 2026-12-25: sin hallazgos bloqueantes.

- «Eliminar» aparece solo en préstamos anulados, desde el menú de fila y el pie del detalle; el diálogo exige motivo y llama a `soft_delete_loan`, sin borrado físico ni restauración desde la interfaz.
- La migración 029 excluye los eliminados de `v_loans_overview`, `get_catalog_usage` y `fn_catalogs_enforce_rules`; CP-129 y CP-130 confirman que desaparecen de «Todos» y «Anulados» y que el total visible vuelve a 16.
- Validaciones reales: `format:check`, `lint`, `build`, 398/398 unitarias, 58/58 e2e (57 CP y setup) con `qa_seed.sql` restaurado, y pgTAP `loan_soft_delete` 41/41 más regresión completa en verde.
- No quedan temporales ni cambios pendientes fuera de las specs 016 y 017.
