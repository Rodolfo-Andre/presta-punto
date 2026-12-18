# Changelog

Formato basado en Keep a Changelog.

## [Sin publicar]
### Agregado
- Documentación base: contexto, arquitectura, reglas de negocio, modelo de datos, guía de desarrollo, seguridad y roadmap.
- `docs/UI_GUIDELINES.md` y su integración en `AGENTS.md`, agentes, plantilla de spec y guías.
- Configuración de agentes para `agy`, skills y MCP (`.agents/`).
- ADR 0001 a 0010 (incluye 0009 de automatización de QA con Playwright y 0010 de tipos de catálogo y metadatos).
- Glosario español-inglés en `docs/BUSINESS_RULES.md`.
- Spec 001 (`auth-base`) implementada y aprobada: Angular + Supabase Auth, layout, RLS base, migraciones 001 a 012 y pruebas unitarias iniciales.
- Spec 002 (`people`) implementada y aprobada: migraciones 013 y 014, pantalla de personas con búsqueda, filtros, paginación y diálogos, validadores alineados con la base de datos y pruebas pgTAP/unitarias.
- Spec 003 (`loans`) implementada y aprobada: alcance de alta, listado, detalle, edición y anulación de préstamos; reglas RN-19 a RN-23; vista `v_loans_overview` con `active_payments_count` y `latest_active_payment_date`; bloqueos de concurrencia de QA-12.
- Migración 015 (`20261110000015_015_loans_rules.sql`): triggers de alta y edición de préstamos, validación de persona y bloqueos `for share`/`for update`, índice del listado y permisos. Validada en PostgreSQL 17 desechable y aplicada en el proyecto de desarrollo (pgTAP 57/57 y 34/34).
- Migración 016 (`20261129000016_016_loans_review_fixes.sql`): RN-15 solo se aplica al alta, catálogos activos al crear un préstamo y conservación de un catálogo desactivado al editar. Validada en PostgreSQL 17 desechable y aplicada en el proyecto de desarrollo (pgTAP 61/61 y 34/34).
- `supabase/tests/loans.sql` con CP-01 a CP-28, CP-37 a CP-39 y CP-41 a CP-43 (`plan(61)`); guion de concurrencia CP-29/CP-30 en `supabase/README.md`.
- Frontend de préstamos: `loans` con tabla lazy, búsqueda, filtros por estado, persona y fechas, y orden por desembolso; diálogos de alta/edición, detalle y anulación; validadores de RN-21 y pruebas unitarias.
- Suite de regresión Playwright Test en `web/e2e/`: `setup` de sesión y CP-31 a CP-36 con aserciones, red interceptada, teclado y móvil; scripts `test:e2e` y `test:e2e:ui`, reporte HTML y credenciales desde el dotenv externo.
- Spec 004 (`payments`) aprobada: registro y anulación de pagos desde el detalle del préstamo, historial de movimientos con pagos anulados como dos eventos y decisión de permitir fechas de pago futuras con aviso informativo.
- Migración 017 (`20261202000017_017_payments_rules.sql`): `movement_id` y `payment_status` en `v_loan_movements`, índice `idx_payments_loan_history` y normalización de notas vacías en `register_payment`. Validada en PostgreSQL 17 desechable (55/55 pgTAP de pagos) y aplicada en el proyecto de desarrollo; verificada por MCP.
- `supabase/tests/payments.sql` con CP-44 a CP-61 y CP-69/CP-70 (`plan(55)`); guion de concurrencia CP-62 en `supabase/README.md` y pago anulado en `supabase/seed/qa_seed.sql`.
- Frontend de pagos: modelos, validadores y servicio en `web/src/app/features/payments/`; diálogos «Registrar pago» y «Anular pago»; historial de movimientos con estados, esqueleto, error y «Reintentar» en el detalle del préstamo; refresco del detalle y del listado tras registrar o anular.
- Suite Playwright Test ampliada con CP-63 a CP-68 en `web/e2e/payments.spec.ts`; 13/13 e2e (CP-31 a CP-36 y CP-63 a CP-68) el 2026-12-03.
- Spec 004 (`payments`) cerrada el 2026-12-04: pgTAP contra el proyecto de desarrollo (personas 34/34, préstamos 61/61 y pagos 55/55), CP-62 de concurrencia ejecutado con dos sesiones `psql` en ambos órdenes (un pago se confirma y el otro falla con RN-07), QA MCP de CP-63 a CP-66 y CP-68, y `.env.qa.example` con la variable `SUPABASE_DB_URL`.
- Spec 005 (`reports-dashboard`) aprobada el 2026-12-04: dashboard con cinco tarjetas y dos gráficos, reporte paginado y filtros compartidos por moneda, rango de desembolso, persona y estado.
- Migración 018 (`20261205000018_018_reports.sql`): vistas `v_report_loans` y `v_report_currencies` y función `get_report_summary` con moneda obligatoria, filtros opcionales, `security_invoker`, permisos mínimos y recarga de esquema. Aplicada y verificada por MCP.
- `supabase/tests/reports.sql` con CP-71 a CP-77, CP-80 y CP-84 (`plan(53)`).
- Frontend de reportes en `web/src/app/features/reports/`: modelo, servicio, store de filtros, filtros compartidos, gráficos accesibles con `p-chart`/`chart.js` y pantallas de dashboard y reportes; se retiró el placeholder de dashboard.
- Suite Playwright Test ampliada con CP-71 a CP-79, CP-81 a CP-83 y CP-85 en `web/e2e/reports.spec.ts`.
- Spec 005 cerrada el 2026-12-05: pgTAP 34/34, 61/61, 55/55 y 53/53; 168/168 unitarias; 25/25 e2e; QA MCP con capturas en `.playwright-mcp/qa-005/`.
- Spec 006 (`catalogs`) aprobada el 2026-12-05: migración 019 con `catalog_types`, metadatos por tipo, `get_catalog_usage` y validación de documentos por metadatos; feature de catálogos con tabla, filtros, formulario por tipo y bloqueo por uso; selector de moneda en préstamos y `formatCurrency` con respaldo.
- `supabase/tests/catalogs.sql` con CP-86 a CP-94 y CP-96 a CP-99 (`plan(43)`); ajuste de las pruebas existentes a códigos ISO 4217 y metadatos de moneda.
- Suite Playwright Test ampliada con CP-86 a CP-89, CP-91, CP-95, CP-96, CP-99 y CP-100 en `web/e2e/catalogs.spec.ts`.
- Spec 006 cerrada el 2026-12-06: migración 019 aplicada en desarrollo; pgTAP 43/43 de catálogos y 34/34, 61/61, 55/55 y 53/53 de las suites existentes; 211/211 unitarias; 33/33 e2e; QA MCP con capturas en `.playwright-mcp/qa-006/`.
- Spec 007 (`design-system`) aprobada el 2026-12-06: sistema visual verde con tokens y preset `PrestaPunto`, estructura de features por capas y modo claro/oscuro persistente con detección del sistema.
- Modo claro/oscuro: control sol/luna en la barra superior, clase `.app-dark`, `prefers-color-scheme` como valor inicial, persistencia en `localStorage['prestapunto-theme']`, script anti-parpadeo y paleta de los gráficos que se recalcula al cambiar el tema.
- Spec 007 cerrada el 2026-12-06: 213/213 unitarias, `build` y `lint` correctos y revisión visual con Playwright en ambos modos (dashboard, préstamos, personas, reportes, catálogos, diálogo de préstamo con calendario, login y móvil).
- Análisis manual con SonarQube Cloud (`docs/QUALITY.md`) y `scripts/sonar.mjs`: quality gate, cobertura desde `lcov.info`, issues, duplicación y dependency risks.
- Refactor de duplicación (2026-12-08): utilidades compartidas en `web/src/app/core/` (fechas, texto, paginación, errores PostgREST y validadores) y `web/src/app/shared/` (diálogo de motivo y estado de diálogo), más `ReportPageBase` para dashboard y reportes. La duplicación bajó de 5,2 % a 0,0 % y quedaron 0 issues.
- 19 Dependency risks cerrados con actualizaciones compatibles: `cross-spawn`, `engine.io`, `socket.io-adapter`, `ws`, `css-what`, `domutils`, `vite`, `parse5-html-rewriting-stream` y `minimatch` 10.x. Quedan 11 riesgos de desarrollo sin fix asequible, documentados en `docs/QUALITY.md`.
- Script `supabase/seed/cleanup_keep_system_catalogs.sql`: limpia beneficiarios, pagos, préstamos, personas y catálogos propios del proyecto de desarrollo, conserva las cuentas y los catálogos del sistema y revierte si queda algún dato de negocio.
- Icono del sitio acorde a la marca: `web/public/favicon.svg` (cuadrado verde con la P), `favicon.ico` de 16, 32 y 48 px, `apple-touch-icon.png` y los iconos del manifiesto; `site.webmanifest` y `robots.txt`.
- Metadatos de la aplicación en `web/src/index.html`: descripción, `noindex, nofollow`, `theme-color` para claro y oscuro y los enlaces a los iconos y al manifiesto.
- Spec 008 (`loan-terms`) implementada: migraciones 020 y 021 con el catálogo de sistema `interest_type` (`percentage`, `fixed_amount`), `loans.interest_type_id` y `fixed_interest_amount`, vencimiento opcional, `interest_amount` derivado del tipo (RN-25), RN-21 sin vencimiento y `single_payment` desactivado (RN-23 v2).
- `supabase/seed/reset_test_loans.sql`: elimina los préstamos y pagos de prueba del proyecto de desarrollo y conserva personas y catálogos; ejecutado antes de la 020 (2 préstamos y 3 pagos).
- Frontend de préstamos adaptado: desplegable de tipo de interés con campos alternos, fecha límite opcional, detalle con «10 %» o «S/ 60.00 fijo», valores nulos como `—` y orden con nulos al final.
- pgTAP ampliado: préstamos 71/71 (CP-110 a CP-119), reportes 55/55 (CP-120), catálogos 47/47 (tipo de interés y uso) y suites existentes en verde; 319 pruebas unitarias, lint y `ng build` de producción correctos.
- e2e de préstamos ampliado con CP-37 (alternancia de tipo y modalidad única) y CP-38 (monto fijo sin vencimiento con la petición interceptada). Spec 008 cerrada el 2026-12-11 con la suite completa en verde (35/35) sobre `qa_seed.sql` restaurado.
- Spec 009 (`interest-accrual`) implementada: migración 022 con `fn_loan_interest_ledger`, `fn_loan_payment_allocations` y `fn_loan_interest_summary`; interés mensual prorrateado por días sobre el capital pendiente, pago aplicado primero al interés, acumulación sin interés compuesto, `register_payment` v3, alertas «por vencer»/«vencido» y reportes con interés generado, recuperado y pendiente.
- Frontend de la 009: saldos derivados y alertas en modelos y servicios, resumen y cronograma de intereses en el detalle, alerta y saldo en el listado, interés pendiente y saldo en el diálogo de pago, tarjetas de vencimiento y próximos cobros en el dashboard, y columnas y tarjeta de interés por cobrar en reportes.
- Spec 010 (`loan-beneficiaries`) implementada: migración 023 con `loan_beneficiaries`, triggers diferidos de suma, backfill, RPC transaccionales `create_loan`/`update_loan`, vistas `v_loan_beneficiary_balances` y `v_report_beneficiaries` y revocación de escrituras directas sobre `loans`.
- Frontend de la 010: reparto manual de beneficiarios en el formulario con suma exacta, bloqueo tras el primer pago (RN-43), desglose en el detalle, tabla y filtro «Por beneficiario» en reportes y cartera por beneficiario en el dashboard (filtro oculto en el dashboard).
- pgTAP de las specs 009 y 010: `loans.sql` 76/76, `payments.sql` 58/58, `reports.sql` 58/58 y `beneficiaries.sql` 27/27 (CP-140 a CP-152). Regresión completa de las seis suites en verde.
- e2e ampliado con CP-39 (reparto incompleto y envío de dos beneficiarios), CP-40 (desglose en el detalle), CP-41 (bloqueo tras pago y anulación), CP-84 (reporte y cartera por beneficiario) y ajustes de la 009 en CP-34, CP-63 a CP-65 y CP-81/CP-82. Suite completa **39/39** el 2026-12-12, con 333/333 unitarias, `lint` y `ng build` correctos.
- `supabase/seed/qa_seed.sql` actualizado con beneficiarios (préstamo compartido 617.28/617.28) y saldos con interés acumulado; termina con `13 | 6 | 3 | 2 | 2`.
- Spec 011 (`optional-beneficiaries`) implementada: migración 024 con beneficiarios opcionales, deudor excluido como beneficiario y fila implícita del deudor (`is_implicit`) en `v_loan_beneficiary_balances` y `v_report_beneficiaries`; formulario, detalle, reportes y cartera adaptados; CP-101 a CP-103 en la suite e2e.
- Spec 012 (`payment-type`) implementada: migración 025 con el catálogo de sistema `payment_type`, `payments.payment_type_id` obligatorio, asignación estricta por componente en el motor de intereses, `register_payment` v4 y tipo en `v_loan_movements`; desplegable obligatorio, disponible por tipo y columna «Tipo» en el historial; CP-104 a CP-107 en la suite e2e.
- Spec 013 (`ui-rule-labels`) implementada: `stripRuleReferences` en `core/utils/postgrest-error.ts`, saneo de los mensajes de los servicios y eliminación de las referencias `RN-XX` de las plantillas visibles; trazabilidad conservada en `docs/`, especificaciones, comentarios y pruebas.
- Spec 014 (`beneficiary-capital-provider`) implementada: migración 026 que sustituye la fila implícita del deudor por la del prestamista (`person_id` nulo, «Prestamista» y `is_implicit`) en `v_loan_beneficiary_balances` y `v_report_beneficiaries`; el beneficiario pasa a documentarse como aportante del capital. Formulario, detalle, reportes y cartera adaptados; filtro «Prestamista» con `is_implicit = true`, etiqueta «Aporte propio» y textos de aporte. pgTAP de beneficiarios 47/47 (CP-169 a CP-173), 355/355 unitarias, 48/48 e2e (CP-108 y CP-109) y `lint`/`ng build` correctos el 2026-12-15.
- Spec 015 (`initial-and-prepaid-interest`) implementada: migración 027 con `loan_refunds`, interés del periodo reconocido al inicio, prorrateo por días ante cambios de capital, prepago de interés consumido en orden FIFO y RPC `register_interest_refund`/`void_interest_refund`; `void_payment` y `void_loan` protegidos frente a devoluciones vigentes; vistas, reportes y beneficiarios con interés recuperado, prepagado y devuelto. Formulario de interés sin tope con capital pendiente, tarjeta «Interés prepagado» y diálogos de devolución y anulación; `qa_seed.sql` ampliado a 16 préstamos con prepago y devolución; CP-110 a CP-112 en la suite e2e y CP-174 a CP-192 en `tests/prepaid_interest.sql` (44/44). Cierre del 2026-12-16: pgTAP 34/34, 47/47, 76/76, 74/74, 60/60, 47/47 y 44/44; 372/372 unitarias; 51/51 e2e; `lint`, `ng build` y `format` correctos.

### Cambiado
- Nombres de tablas, columnas, funciones, archivos y código a inglés (ADR 0006); `docs/DATA_MODEL.md` reescrito.
- Flujo de base de datos sin Docker, con Supabase en la nube (ADR 0007).
- Versiones del stack verificadas en npm el 8 de noviembre de 2026 (ver `docs/ARCHITECTURE.md`).
- Stack actualizado a Angular 22.2.5 / CLI y build 22.3.0, PrimeNG 22.1.4, CDK 22.2.6, TypeScript 6.0.3, zone.js 0.15.1, angular-eslint 22.8.0 y typescript-eslint 8.75.0.
- Migración de Angular 20 a 22 en dos pasos (20 → 21 → 22); componentes sin `ChangeDetectionStrategy` explícita porque Angular 22 usa `OnPush` por defecto.
- `p-message` adaptado a la proyección de contenido de PrimeNG 22 (el input `text` ya no existe).
- Presupuesto de bundle inicial ajustado de 1 MB a 1.2 MB por el tamaño base de Angular 22 y PrimeNG 22.
- Licencia Community de PrimeUI configurada en `providePrimeNG({ license })` mediante `environment.primeuiLicense`; válida hasta el 9 de noviembre de 2027.
- Configuración local de MCP y de OpenCode excluida del repo; se versiona `.agents/mcp_config.example.json` con placeholders.
- Eliminado `.env.example`: el frontend usa `environment.ts` y las credenciales del CLI viven en variables de sesión o en la configuración global.
- MCP con versiones fijas; el MCP de Supabase pasa a configuración global.
- `frontend-design` queda subordinada a la guía de interfaz.
- Acceso rediseñado (2026-12-09): composición en dos columnas con panel de marca y beneficios, marca compacta en móvil, titular «Inicia sesión» y nota «Acceso protegido». Se mantienen paleta, tipografía, radios y sombras del tema.
- `specs/_plantilla` renombrada a `specs/_template`.
- Zona horaria `America/Lima` y locale `es-PE` definidos (D19, ADR 0008).
- La ruta `/dashboard` carga el nuevo `DashboardComponent` de `features/reports/`; el placeholder anterior se eliminó.
- `chart.js` 4.6 se añade como dependencia para los gráficos del dashboard.
- El azul primario se sustituye por el verde de marca; tipografía, radios, sombras, espaciado y estados quedan definidos como tokens en `docs/UI_GUIDELINES.md` y `web/src/styles.css`.
- PrimeNG usa el preset `PrestaPunto` sobre Aura (escala verde 50–950, foco, formularios, tablas, diálogos, tags, mensajes, toasts y menús) con `darkModeSelector: '.app-dark'`.
- Cada feature reorganiza sus carpetas en `components/`, `models/`, `services/`, `validators/`, `utils/` y `testing/`; refactor puro de 55 archivos con `git mv`, imports actualizados y sin cambios de lógica.

### Corregido
- Semántica de beneficiarios (spec 014): `loan_beneficiaries.amount` es el capital aportado y el deudor nunca es beneficiario. Los préstamos sin aportantes explícitos muestran al prestamista al 100 % con la etiqueta «Aporte propio» en el detalle y los reportes; el filtro «Beneficiario» añade «Prestamista» y filtrar por una persona solo devuelve los préstamos donde aportó capital.
- pgTAP de catálogos: CP-96 usa `public.today()` en el alta del préstamo de prueba para no fallar de noche, cuando la fecha UTC ya pertenece al día siguiente y RN-19 la rechaza como futura.
- Documentación alineada con el veredicto del reviewer y con las decisiones PA-01 (solo PEN) y PA-02 (solo DNI): seed de 4 registros en la spec 001, RLS sin borrado físico en `people` y `loans`, y único parcial de documento con `NULLS NOT DISTINCT` (RN-16). Además, CP-11 refleja el error de permisos 42501 para `anon`, `SECURITY.md` restringe los catálogos del sistema a `authenticated` y el orden de capas CSS queda en `theme, base, primeng, components, utilities`.
- QA de la spec 002: teléfono con al menos 6 dígitos en base de datos y formulario, mutaciones que verifican filas afectadas, foco al primer error, cierre bloqueado durante el guardado, fecha con locale `es-PE`, orden estable de paginación y traducciones de PrimeNG al español.
- Revisión de la spec 003: la edición ya no envía `person_id` (I-01), el motivo de anulación vacío se traduce antes que RN-14 (M-01), «Anular» desaparece del menú de fila cuando hay pagos para no dejar una acción inaccesible (M-02), «hoy» se calcula en `America/Lima` (O-01), CP-42 y CP-43 cubren la edición de un préstamo de una persona dada de baja y los catálogos inactivos, y `people.sql` usa `public.today()` (M-05).
- Concurrencia CP-29/CP-30 verificada con dos sesiones `psql` reales en el PostgreSQL 17 desechable: el bloqueo `for share`/`for update` serializa el alta con la baja de la persona y la edición con el pago, y la operación conflictiva falla con RN-15 o RN-13.
- Listado de préstamos: con 0 préstamos se hace una única petición a `v_loans_overview` y el orden descendente por desembolso se conserva al paginar; la tabla ya no impone su orden por defecto al recrearse. Cobertura de «módulo limpio» en `loans.component.spec.ts` y en personas (98/98 unitarias).
- QA manual CP-31 a CP-36: la barra superior ya no desborda la página a 375 px porque el correo del usuario se oculta en móvil (D-02), y el diálogo de alta inyecta `DestroyRef` para no lanzar `NG0203` al inicializar (D-03). Cobertura de regresión en `loan-form-dialog.component.spec.ts` (100/100 unitarias); `docs/UI_GUIDELINES.md` documenta la cabecera móvil.
- Pagos: el calendario del formulario no se abre al enfocar (`showOnFocus=false`), de modo que el foco por teclado no abre un overlay inesperado y `Escape` cierra el diálogo; el detalle del préstamo no cierra por `Escape` mientras hay un diálogo de pago abierto. El helper e2e de desplegables espera a que el anterior termine de cerrarse para evitar clics sobre overlays en animación.
- Fecha de pago y de devolución: el calendario se abre al pulsar el campo (además del icono) aunque el input siga siendo de solo lectura; se conserva `showOnFocus=false` para que tabular no abra el overlay. Cobertura en CP-63 (cambia la fecha desde el campo), CP-110 y pruebas unitarias de ambos diálogos.
- Paginación de las tablas: se retiró el campo duplicado de filas por página de la barra de filtros, el paginador ofrece 10/20/50 y sus desplegables se abren en `body` para no generar scroll interno en la tarjeta.
- Tag `contrast` de Aura: en modo oscuro se pintaba con fondo blanco; el preset lo resuelve como chip neutro oscuro.
- Barra superior: queda fija al hacer scroll con 4rem reservados en el layout, sin afectar al menú móvil, los diálogos ni el login.
- SonarQube Cloud: 0 líneas duplicadas, 0 issues abiertos, `new_coverage` 90,0 % y quality gate OK; 310 pruebas unitarias en verde tras el refactor.
