# Changelog

Formato basado en Keep a Changelog.

## [Sin publicar]
### Agregado
- Documentación base: contexto, arquitectura, reglas de negocio, modelo de datos, guía de desarrollo, seguridad y roadmap.
- `docs/UI_GUIDELINES.md` y su integración en `AGENTS.md`, agentes, plantilla de spec y guías.
- Configuración de agentes para `agy`, skills y MCP (`.agents/`).
- ADR 0001 a 0008.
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

### Cambiado
- Nombres de tablas, columnas, funciones, archivos y código a inglés (ADR 0006); `docs/DATA_MODEL.md` reescrito.
- Flujo de base de datos sin Docker, con Supabase en la nube (ADR 0007).
- Versiones del stack verificadas en npm el 8 de noviembre de 2026 (ver `docs/ARCHITECTURE.md`).
- Stack actualizado a Angular 22.2.5 / CLI 22.2.6, PrimeNG 22.1.4, CDK 22.2.6, TypeScript 6.0.3, zone.js 0.15.1, angular-eslint 22.6.0 y typescript-eslint 8.72.1.
- Migración de Angular 20 a 22 en dos pasos (20 → 21 → 22); componentes sin `ChangeDetectionStrategy` explícita porque Angular 22 usa `OnPush` por defecto.
- `p-message` adaptado a la proyección de contenido de PrimeNG 22 (el input `text` ya no existe).
- Presupuesto de bundle inicial ajustado de 1 MB a 1.2 MB por el tamaño base de Angular 22 y PrimeNG 22.
- Licencia Community de PrimeUI configurada en `providePrimeNG({ license })` mediante `environment.primeuiLicense`; válida hasta el 9 de noviembre de 2027.
- Configuración local de MCP y de OpenCode excluida del repo; se versiona `.agents/mcp_config.example.json` con placeholders.
- Eliminado `.env.example`: el frontend usa `environment.ts` y las credenciales del CLI viven en variables de sesión o en la configuración global.
- MCP con versiones fijas; el MCP de Supabase pasa a configuración global.
- `frontend-design` queda subordinada a la guía de interfaz.
- `specs/_plantilla` renombrada a `specs/_template`.
- Zona horaria `America/Lima` y locale `es-PE` definidos (D19, ADR 0008).

### Corregido
- Documentación alineada con el veredicto del reviewer y con las decisiones PA-01 (solo PEN) y PA-02 (solo DNI): seed de 4 registros en la spec 001, RLS sin borrado físico en `people` y `loans`, y único parcial de documento con `NULLS NOT DISTINCT` (RN-16). Además, CP-11 refleja el error de permisos 42501 para `anon`, `SECURITY.md` restringe los catálogos del sistema a `authenticated` y el orden de capas CSS queda en `theme, base, primeng, components, utilities`.
- QA de la spec 002: teléfono con al menos 6 dígitos en base de datos y formulario, mutaciones que verifican filas afectadas, foco al primer error, cierre bloqueado durante el guardado, fecha con locale `es-PE`, orden estable de paginación y traducciones de PrimeNG al español.
- Revisión de la spec 003: la edición ya no envía `person_id` (I-01), el motivo de anulación vacío se traduce antes que RN-14 (M-01), «Anular» desaparece del menú de fila cuando hay pagos para no dejar una acción inaccesible (M-02), «hoy» se calcula en `America/Lima` (O-01), CP-42 y CP-43 cubren la edición de un préstamo de una persona dada de baja y los catálogos inactivos, y `people.sql` usa `public.today()` (M-05).
- Concurrencia CP-29/CP-30 verificada con dos sesiones `psql` reales en el PostgreSQL 17 desechable: el bloqueo `for share`/`for update` serializa el alta con la baja de la persona y la edición con el pago, y la operación conflictiva falla con RN-15 o RN-13.
- Listado de préstamos: con 0 préstamos se hace una única petición a `v_loans_overview` y el orden descendente por desembolso se conserva al paginar; la tabla ya no impone su orden por defecto al recrearse. Cobertura de «módulo limpio» en `loans.component.spec.ts` y en personas (98/98 unitarias).
- QA manual CP-31 a CP-36: la barra superior ya no desborda la página a 375 px porque el correo del usuario se oculta en móvil (D-02), y el diálogo de alta inyecta `DestroyRef` para no lanzar `NG0203` al inicializar (D-03). Cobertura de regresión en `loan-form-dialog.component.spec.ts` (100/100 unitarias); `docs/UI_GUIDELINES.md` documenta la cabecera móvil.
