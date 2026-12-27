# Tareas 018: Alertas de vencimiento solo con interés del periodo pendiente

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Aprobar la spec 018 y cerrar preguntas abiertas (PA-01 a PA-03) | spec-architect | Hecha |
| 2 | Migración 030: recrear `v_loan_alerts` con la condición de interés del periodo | backend-supabase | Hecha |
| 3 | pgTAP CP-220 a CP-222 y regresión de reportes y prepagado | backend-supabase | Hecha |
| 4 | Ajustar `dueSoonLabel` y sus llamadas en listado, reportes y detalle | frontend | Hecha |
| 5 | Pruebas unitarias de `dueSoonLabel` y componentes | frontend | Hecha |
| 6 | Regresión e2e y actualización de runbooks | qa | Hecha |
| 7 | Documentación: RN-37, `docs/DATA_MODEL.md`, `docs/QA_AUTOMATION.md`, changelog y roadmap | spec-architect | Hecha |
| 8 | Revisión de regresión y veredicto | reviewer | Hecha |

## Evidencia QA (2026-12-26)

| Comprobación | Resultado |
|---|---|
| pgTAP `due_soon_period_interest.sql` | 13/13 (CP-220 a CP-222) |
| pgTAP regresión (`reports`, `prepaid_interest`, `loan_soft_delete`, `quick_interest`) | 60/60, 44/44, 41/41 y 34/34 |
| Unitarias (`npm run test:coverage`) | 408/408 |
| E2E (`npm run test:e2e`) | 58/58 con `qa_seed.sql` restaurado |
| Seed restaurado | 16 totales, 8 vigentes, 3 vencidos, 3 cancelados y 2 anulados |
| Lint, build y formato | `npm run lint`, `npm run build` y `npm run format:check` en verde |

## Defectos reportados por QA

Ninguno.

## Veredicto del reviewer

Aprobado. La migración 030 conserva columnas, permisos, `security_invoker` y comentario de `v_loan_alerts`; la base y el frontend aplican el mismo criterio (`interest_outstanding > 0`) y no se alteran saldos, días de atraso ni estados financieros. Sin defectos abiertos.
