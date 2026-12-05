# Tareas 005: Reports & Dashboard

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Responder P-01 a P-08 de la spec | Usuario | Hecha (2026-12-04); decisiones en `spec.md` |
| 2 | Aprobar la spec y el plan | Usuario | Hecha (2026-12-04) |
| 3 | Crear la migración 018: `v_report_loans`, `v_report_currencies`, `get_report_summary`, permisos y recarga de esquema | backend-supabase | Hecha (2026-12-04) |
| 4 | Crear `supabase/tests/reports.sql` con CP-71 a CP-77, CP-80 y CP-84 | backend-supabase | Hecha (2026-12-04); 53/53 en verde |
| 5 | Aplicar la migración 018 al proyecto de desarrollo y verificar por MCP | backend-supabase | Hecha (2026-12-04); aplicada con `psql`, verificada por MCP y pgTAP |
| 6 | Crear modelos, servicio y filtros compartidos de reportes | frontend | Hecha (2026-12-04) |
| 7 | Implementar el dashboard con tarjetas y gráficos | frontend | Hecha (2026-12-04) |
| 8 | Implementar la tabla paginada de reportes | frontend | Hecha (2026-12-04) |
| 9 | Añadir pruebas unitarias de servicio, filtros y gráficos | qa | Hecha (2026-12-04); 168/168 en verde (24 nuevas) |
| 10 | Ampliar la suite Playwright Test con CP-71 a CP-79 y CP-81 a CP-83 | qa | Hecha (2026-12-05); 25/25 e2e |
| 11 | Ejecutar QA MCP y pgTAP contra el proyecto de desarrollo | qa | Hecha (2026-12-05); pgTAP 34/61/55/53 y capturas en `.playwright-mcp/qa-005/` |
| 12 | Revisión del código y de la interfaz | reviewer | Hecha (2026-12-05); sin defectos bloqueantes |
| 13 | Actualizar `docs/ROADMAP.md`, `docs/CHANGELOG.md` y cerrar la spec | frontend | Hecha (2026-12-05); spec 005 en estado Hecha |

## Notas

- La spec 004 está cerrada; `v_loan_balances` y `v_loans_overview` son la base de los cálculos.
- P-01 a P-08 están respondidas y la spec y el plan están aprobados (2026-12-04). La implementación empieza por la migración 018.
- La exportación de reportes queda fuera del MVP.
- El dashboard y los reportes comparten filtros; no se duplica la lógica entre pantallas.
- Frontend implementado en `web/src/app/features/reports/`: modelo, servicio, `ReportFiltersStore`, filtros compartidos, gráficos y las pantallas `DashboardComponent` y `ReportsComponent`. La ruta `/dashboard` apunta al nuevo componente y se eliminó el placeholder `features/dashboard/`.
- `chart.js` 4.6 se añadió como dependencia; los gráficos usan `p-chart` con `ChartData`/`ChartOptions` tipados y colores leídos de los tokens de PrimeNG.
- El frontend no suma importes ni recalcula estados: las tarjetas y los gráficos usan `get_report_summary` y la tabla usa `v_report_loans`.
- Pruebas unitarias nuevas: `reports.service.spec.ts`, `report-filters.store.spec.ts` y `report-chart.spec.ts` (24 casos; 168/168 en total).
- Suite e2e nueva en `web/e2e/reports.spec.ts` con CP-71 a CP-79, CP-81 a CP-83 y CP-85. El helper `pickDate` de `support.ts` abre el calendario con el botón y usa `.p-datepicker-panel`, válido también cuando el overlay se monta en `body`.
- QA MCP del 2026-12-05: dashboard con S/ 19,285.06 prestado, S/ 1,860.00 recuperado, S/ 1,674.32 de intereses generados, S/ 160.00 recuperados y S/ 19,099.38 pendiente; gráficos con `role="img"` y etiqueta accesible; reporte con 11 filas y paginación 1 a 10 de 11; móvil 375×812 sin desbordamiento. Capturas en `.playwright-mcp/qa-005/` (ignorado en git).

## Defectos reportados por QA

| Id | Caso | Defecto | Estado |
|---|---|---|---|

## Veredicto del reviewer

Aprobado sin defectos bloqueantes (2026-12-05).

- La lógica financiera sigue en la base de datos: `get_report_summary` agrega sobre `v_report_loans` y el frontend solo presenta lo que devuelve.
- La moneda es obligatoria en la RPC y el selector se alimenta de `v_report_currencies`, de modo que no se suman monedas distintas (RN-06).
- Los préstamos anulados se excluyen en la vista y los pagos anulados no suman porque `paid_amount` sale de `v_loans_overview`.
- La migración 018 es aditiva, usa `security_invoker`, concede solo `select`/`execute` a `authenticated` y recarga el esquema de PostgREST.
- Filtros, dashboard y reporte comparten un único store; limpiar filtros conserva la moneda.
- Accesibilidad: gráficos con `role="img"` y etiqueta, resúmenes textuales equivalentes y navegación por teclado verificada.
- Observación no bloqueante: el mensaje de error de red es genérico («No se pudieron cargar los reportes») también en el dashboard.
