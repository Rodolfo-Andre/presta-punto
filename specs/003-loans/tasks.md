# Tareas 003: Loans

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Responder las preguntas abiertas PA-01 a PA-15 | Usuario | Hecha (todas las recomendaciones aprobadas) |
| 2 | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md` y `docs/UI_GUIDELINES.md` con las decisiones | spec-architect | Hecha |
| 3 | Aprobar la spec 003 y el enfoque de bloqueo de QA-12 | Usuario | Hecha |
| 4 | Crear migración 015: triggers de alta y edición, bloqueos de concurrencia, vista `v_loans_overview`, índice y permisos | backend-supabase | Hecha (validada en PostgreSQL 17 desechable) |
| 5 | Crear `supabase/tests/loans.sql` con las pruebas pgTAP de CP-01 a CP-28, CP-37 a CP-39 y CP-41 a CP-43 | backend-supabase | Hecha (61/61 en local) |
| 6 | Crear el guion de concurrencia de CP-29 y CP-30 y documentarlo en `supabase/README.md` | backend-supabase | Hecha |
| 7 | Aplicar la migración 015 al proyecto de desarrollo y verificar | backend-supabase | Hecha (aplicada en el SQL Editor; pgTAP 57/57 y 34/34; verificada por MCP) |
| 8 | Regenerar o alinear los tipos de Supabase para `loans` y `v_loans_overview` | backend-supabase | Hecha (tipos manuales alineados; deuda QA-10 anotada) |
| 9 | Implementar `loan.model.ts` y `loans.service.ts` | frontend | Hecha |
| 10 | Implementar `loans.component.ts`: tabla lazy, búsqueda, filtros, paginación y estados | frontend | Hecha |
| 11 | Implementar `loan-form-dialog.component.ts` para alta y edición con las reglas de RN-13 | frontend | Hecha |
| 12 | Implementar `loan-detail-dialog.component.ts` con el resumen financiero | frontend | Hecha |
| 13 | Implementar `loan-void-dialog.component.ts` con confirmación y motivo, llamando a `void_loan` | frontend | Hecha |
| 14 | Verificar estados de carga, vacío y error, responsive, formatos y accesibilidad | frontend | Hecha (revisión de código y comprobación visual en CP-31 a CP-36) |
| 15 | Añadir pruebas unitarias del servicio y de los validadores | frontend | Hecha (91/91 unitarias) |
| 16 | Ejecutar build, lint, format:check, pruebas unitarias y pgTAP | qa | Hecha (build, lint, format y 91/91 unitarias en local; pgTAP 61/61 y 34/34 en el proyecto de desarrollo) |
| 17 | Verificar CP-01 a CP-43 (pgTAP, unitarias, concurrencia y manuales) | qa | Hecha (CP-29/CP-30 con dos sesiones reales; CP-31 a CP-36 ejecutados con Playwright MCP el 2026-12-02) |
| 18 | Revisión independiente de la spec, el código, la seguridad y las migraciones | reviewer | Hecha (veredicto abajo) |
| 19 | Actualizar `docs/ROADMAP.md`: 003 a "En implementación" al empezar y a "Hecha" al cerrar | frontend | Hecha (003 cerrada el 2026-12-02) |
| 20 | Cerrar la spec: `tasks.md` y `docs/ROADMAP.md` en "Hecha" | frontend | Hecha (2026-12-02) |
| 21 | Corregir I-01, M-01, M-02 y O-01 de la revisión: payload de edición sin `person_id`, motivo antes que RN-14, «Anular» accesible y «hoy» en `America/Lima` | frontend | Hecha |
| 22 | Crear la migración 016: RN-15 solo en el alta y catálogos activos al crear | backend-supabase | Hecha (aplicada en el proyecto de desarrollo y verificada por MCP) |
| 23 | Añadir CP-42 y CP-43 a `loans.sql` y ajustar M-04/M-05 | backend-supabase | Hecha (61/61 y 34/34 en local) |
| 24 | Re-ejecutar build, lint, format y pruebas unitarias tras las correcciones | qa | Hecha (build, lint, format y 100/100 unitarias; re-ejecutado tras D-01 a D-03) |
| 25 | Corregir D-01: peticiones repetidas a `v_loans_overview` con el listado vacío y pérdida del orden descendente al paginar | frontend | Hecha (1 petición con 0 préstamos, orden estable al paginar y 100/100 unitarias) |
| 26 | Ejecutar CP-31 a CP-36 con Playwright MCP y guardar evidencias | qa | Hecha (2026-12-02; defectos D-02 y D-03 corregidos) |
| 27 | Implementar la suite Playwright Test local (capa de regresión) | qa | Hecha (7/7 en `web/e2e/`; `npm run test:e2e`) |

## Notas

- La spec está **Aprobada** desde el 2026-11-10; PA-01 a PA-15 están resueltas y el bloqueo de QA-12 fue aprobado.
- Decisiones clave: varios préstamos por persona, desembolso no futuro, persona inmutable, modalidad informativa, PEN de solo lectura, filtros por búsqueda/estado/persona/fechas, estado financiero único, anulación deshabilitada con pagos, orden por desembolso descendente y, al editar la fecha límite, no anterior a pagos vigentes.
- La migración 015 es el primer entregable del backend porque corrige QA-12 y define la vista del listado.
- La numeración quedó confirmada en la 015 y la 016; ambas están aplicadas en el proyecto de desarrollo.
- La 015 se validó en un PostgreSQL 17 desechable con la simulación mínima de Supabase y se aplicó en el proyecto de desarrollo: `loans.sql` 57/57 y `people.sql` 34/34 en ambos entornos.
- La 016 se validó en el mismo PostgreSQL 17 desechable y se aplicó en el proyecto de desarrollo; `loans.sql` 61/61 y `people.sql` 34/34 en el proyecto real.
- El detalle del préstamo no incluye pagos ni el botón "Registrar pago": pertenecen a la spec 004.
- La spec no modifica las funcionalidades de 001 ni de 002; la 015 sustituye funciones existentes solo para añadir los bloqueos de concurrencia, sin editar los archivos anteriores.
- Frontend implementado: modelo, servicio, listado con tabla lazy y filtros, diálogos de alta/edición, detalle y anulación, validadores y pruebas. `npm run build`, `npm run lint`, `npm run format:check` y `ng test` (100/100) pasan en local.
- Verificación por MCP (solo lectura): `v_loans_overview` expone las columnas esperadas (incluidas `active_payments_count` y `latest_active_payment_date`), `security_invoker=true`, solo `authenticated` tiene `SELECT`, los tres triggers de préstamos existen y no hay discrepancias entre la vista y `payments`.
- El dataset QA de `supabase/seed/qa_seed.sql` se ejecutó en el SQL Editor del proyecto de desarrollo y se verificó por MCP: 2 personas, 13 préstamos (6 vigentes, 3 vencidos, 2 cancelados y 2 anulados) y 2 pagos.
- CP-29 y CP-30 se verificaron con dos sesiones `psql` reales sobre el PostgreSQL 17 desechable con las migraciones 001-016: en ambos órdenes la operación conflictiva esperó al bloqueo (~6 s) y falló con el mensaje esperado (RN-15 en CP-29a/CP-29b, RN-13 en CP-30a); nunca quedaron las dos operaciones válidas. En CP-30b la edición confirmada primero dejó registrar el pago.
- D-01: el listado de préstamos ya no reacciona al orden por defecto que emite la tabla al recrearse; el orden de la consulta lo fija la primera carga o un clic en una cabecera. Con 0 préstamos se hace una única petición a `v_loans_overview` y al paginar se conserva el desembolso descendente. La regresión queda cubierta por `loans.component.spec.ts` (100/100 unitarias) y por una comprobación de red con `page.route`.
- QA manual CP-31 a CP-36 ejecutada con Playwright MCP el 2026-12-02 sobre el dataset de 13 préstamos: filtros, paginación, vacío, esqueleto, error con «Reintentar», detalle, formatos, teclado, móvil y validación del alta. Evidencias en `.playwright-mcp/` (ignorado en git). Los únicos errores de consola fueron los `ERR_FAILED` provocados a propósito al abortar la vista en CP-33.
- La capa de regresión está en `web/e2e/` (`npm run test:e2e`): 7/7 pruebas (sesión + CP-31 a CP-36) contra el dataset real, de solo lectura y con un worker. El `setup` reutiliza las credenciales del dotenv externo y guarda `e2e/.auth/state.json`; el reporte HTML queda en `.playwright-report/`. El runbook y los selectores están en `docs/QA_AUTOMATION.md`.
- Los tipos de `loans` y `v_loans_overview` son manuales y están alineados con las migraciones; la generación automática desde Supabase sigue como deuda QA-10.

## Defectos reportados por QA

| Id | Caso | Defecto | Estado |
|---|---|---|---|
| D-01 | Listado de préstamos sin datos y paginación | Con 0 préstamos la tabla emitía eventos de orden alternos y el listado repetía peticiones a `v_loans_overview`. Al paginar con datos, la tabla imponía su orden por defecto (ascendente) y se perdía el desembolso descendente. | Corregido: una sola petición con el listado vacío, orden estable al paginar y cobertura en `loans.component.spec.ts` (100/100). |
| D-02 | CP-35, vista móvil | A 375 px la barra superior desbordaba la página (418 px) por el correo del usuario; el documento completo hacía scroll horizontal aunque la tabla ya tuviera scroll interno. | Corregido: el correo se oculta en móvil (`sm:inline-block`) y sigue visible en escritorio. Verificado: página a 375 px sin desbordamiento y tabla con scroll interno. |
| D-03 | CP-36, alta de préstamo | Al abrir el diálogo, `takeUntilDestroyed()` se llamaba en `ngOnInit` sin contexto de inyección y lanzaba `NG0203` en consola. | Corregido: se inyecta `DestroyRef` y se pasa a `takeUntilDestroyed(this.destroyRef)`. Cobertura en `loan-form-dialog.component.spec.ts` (100/100 unitarias). |

## Resultados de la QA manual

Ejecutada con Playwright MCP el 2026-12-02 en `http://localhost:4200`, con sesión persistente y el dataset de 13 préstamos.

| CP | Resultado | Evidencia | Notas |
|---|---|---|---|
| CP-31 | Pasa | `CP-31-calendario.png`, `CP-31-rango-fechas.png`, `CP-31-menu-fila.png` | Búsqueda «Ana» → 7; estados 6/3/2/2; persona 7/6; rango 01–30 nov → 6 con `disbursement_date` dentro del rango; «Limpiar filtros» vuelve a 13 y a la página 1. |
| CP-32 | Pasa | `CP-32-inicial.png`, `CP-32-pagina2.png` | 10 + 3 ids sin duplicados (13 únicos); `order=disbursement_date.desc,id.asc`; página 2 con `offset=10`; 10/20/50 sin saltos. |
| CP-33 | Pasa | `CP-33-vacio.png`, `CP-33-esqueleto.png`, `CP-33-error.png` | Vacío con «Limpiar filtros»; esqueleto con la vista retrasada 4 s; error con «Reintentar» y recuperación a 13. Los 4 `ERR_FAILED` de consola son los abortos provocados. |
| CP-34 | Pasa | `CP-34-detalle.png`, `CP-34-vacio.png` | Importes y fechas coinciden con `Intl` `es-PE`; saldo con peso 600; descripción nula → «—»; Esc cierra. |
| CP-35 | Pasa tras D-02 | `CP-35-movil.png` | Orden de tabulación lógico; foco visible en enlaces (outline 2 px), inputs y selects (borde azul); Enter abre el detalle y Esc lo cierra; 375×812 sin desbordamiento de página y tabla con scroll interno. |
| CP-36 | Pasa tras D-03 | `CP-36-validacion.png` | Vacío → mensajes por campo y 0 POST; monto 0, tasa 101 (recorta a 100) y vencimiento anterior → errores; el diálogo permanece abierto. |

## Veredicto del reviewer

**Aprobado con cambios** (la 015 y la 016 están aplicadas y verificadas por MCP; las correcciones se validaron en local y en el proyecto de desarrollo).

- **I-01 (corregido):** editar un préstamo pagado de una persona dada de baja fallaba porque el `UPDATE` revalidaba `deleted_at`. Se eliminó `person_id` del payload de edición y la 016 limita RN-15 al alta.
- **M-01 (corregido):** el motivo de anulación vacío se traduce antes que RN-14.
- **M-02 (corregido):** «Anular» ya no aparece deshabilitado en el menú de fila; el detalle conserva la explicación visible y el botón deshabilitado.
- **M-03 (corregido):** la 016 exige catálogos activos al crear y permite conservar uno desactivado al editar.
- **M-04 (corregido):** la prueba del documento ahora comprueba una búsqueda por coincidencia.
- **M-05 (corregido):** `people.sql` usa `public.today()`.
- **O-01 (corregido):** `startOfToday()` calcula el día en `America/Lima`.
- **Deuda aceptada:** O-02 (recorte de `p-inputnumber`), O-03 (tope de PostgREST en `listPeople()`), O-04 (tipos manuales, QA-10), O-05, O-06, O-07 (CP-40 sin aserción directa) y O-08 (corregido en `BUSINESS_RULES.md`).
- La re-revisión automática no pudo ejecutarse por el límite de uso del proveedor; las correcciones se validaron con las migraciones 001-016 en local (61/61 y 34/34), build, lint, format y 91/91 unitarias.
