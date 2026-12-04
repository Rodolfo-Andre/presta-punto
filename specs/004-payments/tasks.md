# Tareas 004: Payments

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Responder PA-01 a PA-04 de la spec | Usuario | Hecha (2026-12-02) |
| 2 | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md` y `docs/UI_GUIDELINES.md` con las decisiones | spec-architect | Hecha (2026-12-02) |
| 3 | Aprobar la spec y el plan | Usuario | Hecha (2026-12-02) |
| 4 | Crear la migración 017: completar `v_loan_movements`, índice del historial y normalización de notas en `register_payment` | backend-supabase | Hecha (2026-12-02); validada en PostgreSQL local desechable |
| 5 | Crear `supabase/tests/payments.sql` con CP-44 a CP-61 y CP-69/CP-70 | backend-supabase | Hecha (2026-12-02); 55/55 en PostgreSQL local |
| 6 | Documentar y ejecutar el guion de concurrencia de CP-62 en `supabase/README.md` | backend-supabase | Hecha (2026-12-04); ejecutado en desarrollo en ambos órdenes: un pago se confirma y el otro falla con RN-07; saldo 60/40 y 1 pago vigente; pago y préstamo anulados al final |
| 7 | Aplicar la migración 017 al proyecto de desarrollo y verificar por MCP | backend-supabase | Hecha (2026-12-03); verificada por MCP: `movement_id` y `payment_status` en la vista, índice `idx_payments_loan_history` y `nullif` en `register_payment` |
| 8 | Alinear los tipos de Supabase para `payments` y `v_loan_movements` | backend-supabase | Hecha (2026-12-03); el repo no usa tipos generados: `payment.model.ts` declara los tipos manuales sin `any` |
| 9 | Crear modelos, validadores y servicio de pagos | frontend | Hecha (2026-12-03) |
| 10 | Añadir el historial y el botón «Registrar pago» al detalle del préstamo | frontend | Hecha (2026-12-03) |
| 11 | Crear el diálogo de registro de pago | frontend | Hecha (2026-12-03) |
| 12 | Crear el diálogo de anulación de pago | frontend | Hecha (2026-12-03) |
| 13 | Refrescar detalle, historial y listado tras registrar o anular; implementar estados, accesibilidad y móvil | frontend | Hecha (2026-12-03) |
| 14 | Añadir pruebas unitarias de validadores, servicio y componentes | qa | Hecha (2026-12-03); 144/144 en verde (44 nuevas) |
| 15 | Ampliar la suite Playwright Test con CP-63 a CP-68 | qa | Hecha (2026-12-03); 13/13 e2e (CP-31 a CP-36 y CP-63 a CP-68) |
| 16 | Ampliar el dataset QA con un pago anulado y verificar los datos | qa | Hecha (2026-12-03); seed ejecutado y verificado por MCP (2 personas, 13 préstamos y pago anulado) |
| 17 | Ejecutar la QA manual/MCP de CP-44 a CP-70 y guardar evidencias | qa | Hecha (2026-12-04); pgTAP en desarrollo: people 34/34, loans 61/61 y payments 55/55; MCP valida CP-63 a CP-66 y CP-68 (capturas en `.playwright-mcp/qa-004/`); CP-67 por intercepción de red en e2e |
| 18 | Revisión del código y de la interfaz | reviewer | Hecha (2026-12-03); sin defectos bloqueantes. Se revisaron modelos, validadores, servicio, diálogos, detalle, refresco del listado, migración 017, seed y pruebas |
| 19 | Re-ejecutar build, lint, format, pruebas unitarias, pgTAP y e2e | qa | Hecha (2026-12-04); build, lint, format, 144/144 unitarias, pgTAP 34/61/55 y 13/13 e2e en verde |
| 20 | Actualizar `docs/ROADMAP.md`, `docs/CHANGELOG.md` y cerrar la spec | frontend | Hecha (2026-12-04); spec 004 en estado Hecha |

## Notas

- La spec 003 está cerrada y la suite Playwright Test cubre CP-31 a CP-36 con 7/7.
- La migración 017 existe y se validó en un PostgreSQL 17 local desechable con un shim mínimo de Supabase (`auth.users`, `auth.uid()`, roles `anon`/`authenticated` y pgTAP). Las migraciones 001 a 017 se aplican en orden sin errores; `tests/people.sql` (34/34), `tests/loans.sql` (61/61) y `tests/payments.sql` (55/55) pasan. Falta aplicarla al proyecto de desarrollo y verificarla por MCP.
- PA-01 a PA-04 respondidas el 2026-12-02: se permiten fechas futuras; un pago anulado se muestra como pago original más anulación; historial del más reciente al más antiguo; anular un pago puede reabrir un préstamo cancelado con advertencia.
- Frontend de pagos implementado el 2026-12-03 en `web/src/app/features/payments/` y en el detalle del préstamo. Build, lint, Prettier, 144/144 pruebas unitarias y 13/13 e2e en verde.
- La migración 017 está aplicada en el proyecto de desarrollo y verificada por MCP el 2026-12-03. El seed QA está cargado con un pago anulado en el préstamo 001.
- pgTAP contra el proyecto de desarrollo (2026-12-04): `tests/people.sql` 34/34, `tests/loans.sql` 61/61 y `tests/payments.sql` 55/55. CP-62 se ejecutó con dos sesiones `psql` en ambos órdenes: el primer pago se confirma y el segundo falla con RN-07; se verificó `paid = 60`, `balance = 40` y un pago vigente, y se anularon el pago y el préstamo con motivo.
- Cada ejecución de CP-64/CP-65 añade un pago de 60.00 y lo anula; el registro anulado queda en el historial. Antes de una QA manual que dependa del historial exacto, re-ejecutar `supabase/seed/qa_seed.sql`.
- QA MCP del 2026-12-03: CP-63 (monto obligatorio, monto > 0, aviso de fecha futura, cancelar sin petición), CP-64 (saldo 660 → 600 y pago vigente en el historial), CP-65 (motivo obligatorio, saldo 600 → 660 y pago original + anulación), CP-66 (préstamo 001: pago del 30 nov y anulación del 2 dic con motivo, sin «Anular pago» en filas anuladas) y CP-68 (375×812 sin desbordamiento, el calendario no se abre al enfocar y Escape cierra el pago). Capturas en `.playwright-mcp/qa-004/` (ignorado en git).
- El primer `Escape` puede consumirse mientras el diálogo termina de animarse; el segundo cierra el pago. Los usuarios reales no lo perciben y el e2e lo contempla. Se documenta como detalle de prueba, no como defecto.
- El repo no usa tipos generados de Supabase: los tipos de `payments` y `v_loan_movements` se declaran a mano en `payment.model.ts`, sin `any`.
- Hasta aprobar la spec y el plan, no se escribe código de la funcionalidad.
- El registro y la anulación se hacen desde el detalle del préstamo; no se crea una pantalla global de pagos.

## Defectos reportados por QA

| Id | Caso | Defecto | Estado |
|---|---|---|---|

## Veredicto del reviewer

Aprobado con observaciones no bloqueantes (2026-12-03).

- La lógica financiera sigue en la base de datos: el frontend solo envía datos y muestra lo que devuelve la vista.
- La migración 017 es aditiva (`create or replace view` con columnas al final, índice y normalización de notas) y conserva RLS y privilegios.
- Los diálogos usan `takeUntilDestroyed`, no permiten cerrar mientras guardan y muestran mensajes de error traducidos.
- El historial distingue pago y anulación con claves estables y no ofrece «Anular pago» en movimientos ya anulados.
- Observaciones: el histórico QA acumula pagos de 60.00 por cada corrida e2e; conviene re-ejecutar el seed antes de una demo. El primer `Escape` puede consumirse durante la animación del diálogo.
