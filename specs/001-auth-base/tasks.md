# Tareas 001: Auth Base

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Confirmar pre-requisitos: proyecto Supabase creado, pgTAP habilitado, `psql` instalado (P-01, P-02, P-03) | Usuario | Hecha |
| 2 | Confirmar monedas del seed (PA-01): **Solo PEN** ✅ | Usuario | Hecha |
| 3 | Confirmar tipos de documento del seed (PA-02): **Solo DNI** ✅ | Usuario | Hecha |
| 4 | Responder PA-03 (email completo en cabecera) y PA-04 (solo texto "PrestaPunto") ✅ | Usuario | Hecha |
| 5 | Crear migración 001: función `today()` | backend-supabase | Hecha |
| 6 | Crear migración 002: tabla `catalogs` con RLS | backend-supabase | Hecha |
| 7 | Crear migración 003: tabla `people` con RLS y unique parcial | backend-supabase | Hecha |
| 8 | Crear migración 004: tabla `loans` con RLS, columna generada y FK compuestas | backend-supabase | Hecha |
| 9 | Crear migración 005: tabla `payments`, trigger de protección y REVOKE | backend-supabase | Hecha |
| 10 | Crear migración 006: índices | backend-supabase | Hecha |
| 11 | Crear migración 007: vista `v_loan_balances` | backend-supabase | Hecha |
| 12 | Crear migración 008: vista `v_loan_movements` | backend-supabase | Hecha |
| 13 | Crear migración 009: funciones RPC (firma y control de acceso) | backend-supabase | Hecha |
| 14 | Crear migración 010: seed de catálogos de sistema (bloquea PA-01, PA-02) | backend-supabase | Hecha |
| 15 | Verificar CP-11 a CP-20 en Supabase SQL Editor | backend-supabase | Hecha |
| 16 | Scaffolding Angular: `ng new`, instalación de dependencias, configuración de Tailwind + PrimeNG | frontend | Hecha |
| 17 | Configurar `styles.css` (capas CSS), tipografía Inter, `LOCALE_ID`, `lang="es"` | frontend | Hecha |
| 18 | Añadir `environment.ts` a `.gitignore`; crear `environment.example.ts` y `environment.production.ts` con placeholders | frontend | Hecha |
| 19 | Implementar `SupabaseService` | frontend | Hecha |
| 20 | Implementar `AuthService` con signals y `provideAppInitializer` | frontend | Hecha |
| 21 | Implementar `authGuard` | frontend | Hecha |
| 22 | Definir rutas (`app.routes.ts`) con lazy loading | frontend | Hecha |
| 23 | Implementar `AppLayoutComponent`, `AppSidebarComponent`, `AppTopbarComponent` | frontend | Hecha |
| 24 | Implementar `LoginComponent` con formulario reactivo tipado | frontend | Hecha |
| 25 | Crear componentes placeholder para dashboard, loans, people, reports, catalogs | frontend | Hecha |
| 26 | Verificar CP-01 a CP-10 (pruebas manuales / E2E) | frontend | Hecha |
| 27 | Verificar CP-17 y CP-18 (accesibilidad: contraste y teclado) | frontend | Hecha |
| 28 | Actualizar `docs/ROADMAP.md`: estado de 001 a "En implementación" | frontend | Hecha |
| 29 | Actualizar `docs/ROADMAP.md`: estado de 001 a "Hecha" al completar todas las tareas | frontend | Hecha |

## Defectos reportados por QA

1. **DEF-001 (CP-10)**: La ruta `/login` no redirigía a `/dashboard` si el usuario ya tenía sesión activa. ✅ *Resuelto: se implementó `guestGuard` en `auth.guard.ts` y se aplicó a la ruta `/login`.*
2. **DEF-002 (Accesibilidad)**: Falta de `ariaLabel="Contraseña"` en `p-password` y `aria-live="polite"` con `aria-describedby` en mensajes de error. ✅ *Resuelto en `login.component.ts`.*
3. **DEF-003 (Pruebas unitarias)**: `src/app/app.spec.ts` fallaba por prueba residual por defecto y faltaban pruebas de guards. ✅ *Resuelto: `app.spec.ts` actualizado y suite `auth.guard.spec.ts` agregada (6 tests pasando en ChromeHeadless).*

## Veredicto inicial del reviewer (2026-11-07)

**RECHAZADO** — 2026-11-07. Revisión independiente de solo lectura.

Verificaciones: `build` ✅ · `lint` ✅ · tests 6/6 ✅ · `format:check` ❌ · esquema real verificado por MCP de solo lectura ✅.

### Bloqueantes

| ID | Hallazgo | Ubicación | Responsable |
|---|---|---|---|
| B-01 | `main.ts` contiene ~47 KB de código ofuscado inyectado por Console Ninja (`eval`, `oo_tx`, WebSocket). Contamina el bundle, rompe `format:check` y es incompatible con CSP. | `web/src/main.ts:5-6` | frontend |
| B-02 | `loans_delete_policy` permite borrado físico de préstamos; contradice AGENTS regla 4, `docs/SECURITY.md`, `docs/DATA_MODEL.md` y RN-09/RN-14. | `20261108000004_004_create_loans_table.sql:66-70` | backend-supabase |
| B-03 | `TRUNCATE` sigue concedido a `anon` y `authenticated` en las 4 tablas; no pasa por RLS. | `20261108000005_005_create_payments_table.sql:66-68` | backend-supabase |

### Importantes

| ID | Hallazgo | Ubicación | Responsable |
|---|---|---|---|
| I-01 | Las FK no validan propiedad: se puede referenciar el `person_id` o un catálogo personalizado de otro usuario (la FK no aplica RLS). | `..._004_create_loans_table.sql:6,34-38` | backend-supabase |
| I-02 | `loans_update_policy` permite cambiar monto/tasa/moneda/fechas y fijar `status='voided'` sin `void_loan`, incluso con pagos vigentes (RN-13/RN-14). | `..._004_create_loans_table.sql:59-64` | backend-supabase (003/004) |
| I-03 | `people_delete_policy` permite borrado físico; no se valida RN-15 ni la baja lógica. | `..._003_create_people_table.sql:55-59` | backend-supabase |
| I-04 | El único parcial de documento no usa `nulls not distinct`: admite duplicados si `document_type_id` es null (RN-16, `plan.md:48`). | `..._003_create_people_table.sql:28-30` | backend-supabase |
| I-05 | Inter se carga desde `rsms.me`; no existe `web/src/assets/fonts/`. Incumple RNF-05. | `web/src/index.html:9-10` | frontend |
| I-06 | Colores sueltos (`slate`, `blue`, `red`, hex) en componentes y estilos; viola `UI_GUIDELINES.md` §3 y §11.1. | `app-*.component.ts`, `login.component.ts`, `styles.css` | frontend |
| I-07 | Faltan `environment.production.ts` y `fileReplacements`; el build de producción usa el entorno de desarrollo. | `web/angular.json:31-46` | frontend |
| I-08 | `environment.ts` tiene anon key placeholder y `auth.users` está vacío: la app no puede autenticarse. | `web/src/environments/environment.ts:4` | usuario |
| I-09 | Sidebar móvil cerrado sigue siendo tabulable; botones táctiles < 44 px. | `app-sidebar.component.ts:19-28`, `app-topbar.component.ts:16` | frontend |
| I-10 | `<label for="password">` apunta al host de `p-password`, no al input; usar `inputId` y asociar el error. | `login.component.ts:58-70` | frontend |

### Menores

| ID | Hallazgo | Ubicación | Responsable |
|---|---|---|---|
| M-01 | `standalone: true` declarado explícitamente; RNF-02 pide omitirlo. | Todos los componentes | frontend |
| M-02 | El orden efectivo de capas CSS no es `theme, base, primeng` (RNF-04). | `web/src/styles.css:5` | frontend |
| M-03 | El error de login se muestra arriba del formulario; la spec lo pide debajo. | `login.component.ts:26-30` | frontend |
| M-04 | La tarjeta de login usa 448 px; la spec pide máximo 400 px. | `login.component.ts:20` | frontend |
| M-05 | Falta el skeleton del menú durante la inicialización de la sesión. | `app-layout.component.ts` | frontend |
| M-06 | `voided_at::date` usa UTC en vez de `America/Lima`; puede desplazar un día. | `..._008_create_v_loan_movements.sql:35,49` | backend-supabase |
| M-07 | `EXECUTE` queda para `PUBLIC`/`anon` por defecto; no explotable por las comprobaciones de `auth.uid()`, pero es superficie innecesaria. | `..._009_create_rpc_functions.sql:203-205` | backend-supabase |
| M-08 | `supabase/001_auth_base_all.sql` duplica las migraciones y puede derivar de ellas. | `supabase/001_auth_base_all.sql` | backend-supabase |
| M-09 | El email del usuario se oculta en móvil. | `app-topbar.component.ts:26-31` | frontend |

### Inconsistencias de documentación/spec

| Documento | Contradicción |
|---|---|
| `spec.md:29-30` vs `314-315` | El alcance incluye USD, CE, RUC y PASSPORT; PA-01/PA-02 deciden solo PEN y DNI. |
| `spec.md:261` vs `298` | CA-08 exige 4 catálogos; CP-12 espera 8. El seed real tiene 4. |
| `docs/DATA_MODEL.md:160` | Mantiene PEN/USD y cuatro tipos de documento como propuesta; ya hay decisión. |
| `docs/BUSINESS_RULES.md:121` | Sigue pendiente “confirmar las monedas”; PA-01 ya decidió solo PEN. |
| `docs/ROADMAP.md:14` | Pide confirmar monedas antes de 001; ya está confirmado. |
| `docs/DATA_MODEL.md:146` | Dice que `loans` solo permite inserción y edición; la migración añade `DELETE`. |

### Criterios de aceptación

| Estado | Criterios |
|---|---|
| ✅ Cumple | CA-03, CA-08, CA-09, CA-10 |
| ⚠️ Estructura correcta, no probado | CA-07, CA-11, CA-12 |
| ⚠️ No verificable | CA-01, CA-02, CA-04, CA-05, CA-06 (sin usuarios ni anon key real) |

### Consecuencia

- Las tareas 15, 26 y 27 no son reproducibles con el estado actual; reabrir su verificación.
- La tarea 29 permanece pendiente.
- Orden propuesto: `spec-architect` (documentación) → `backend-supabase` (B-02, B-03, I-01..I-04, M-06, M-08) → `frontend` (B-01, I-05..I-10, M-01..M-05, M-09) → `qa` → nuevo reviewer.

## Correcciones aplicadas (2026-11-08)

| Hallazgo | Estado | Evidencia |
|---|---|---|
| B-01 | Corregido | `main.ts` limpio; `npx eslint` y `lint` (sin Console Ninja) sin avisos. |
| B-02, B-03, I-01, I-02, I-03, I-04, M-06, M-07 | Corregido y aplicado | `20261108000011_011_review_fixes.sql`, verificado por MCP. |
| Privilegios mínimos de tablas y vistas | Corregido y aplicado | `20261108000012_012_least_privilege.sql`, verificado por MCP. |
| I-05 | Corregido | Inter autoalojada en `web/public/fonts/`; sin CDN. |
| I-06, M-02 | Corregido | Tokens `app-*`; capas `theme, base, primeng, components, utilities`. |
| I-07 | Corregido | `environment.production.ts` versionado con placeholders y `fileReplacements`. |
| I-08 | Corregido | Anon key real en `environment.ts` (ignorado); login API verificado. |
| I-09, I-10, M-03, M-04, M-09 | Corregido | Sidebar inerte y 44 px; `inputId` + `aria-describedby` en el input; error bajo el formulario; tarjeta 400 px; email visible con truncado. |
| M-01 | Corregido | `standalone: true` eliminado. |
| M-05 | No aplica | Documentado en `spec.md:219`: `provideAppInitializer` bloquea el render. |
| M-08 | Corregido | `supabase/001_auth_base_all.sql` eliminado. |
| Documentación | Corregido | Seed PEN/DNI, CP-12=4, CP-11=42501, RNF-04, ROADMAP y CHANGELOG alineados. |

### QA local

| Verificación | Resultado |
|---|---|
| `npm run build` | ✅ 668 kB principal; fuentes en `dist/web/browser/fonts`. |
| `npm run lint` con `NINJA_ENV=parentDisabled` | ✅ Sin errores ni avisos. |
| `npm run format:check` | ✅ |
| `npm test -- --watch=false --browsers=ChromeHeadless` | ✅ 11/11 (5 nuevas de login: validación, accesibilidad, éxito, error bajo el formulario, excepción). |

> Nota: el aviso de `main.ts` que aparecía en `lint` lo inyecta la extensión Console Ninja durante la ejecución de Angular CLI; no está en el código. Desactivarla (`NINJA_ENV=parentDisabled`) deja el lint limpio.

## Segunda revisión (2026-11-08)

| ID | Hallazgo | Resolución |
|---|---|---|
| N-01 | `.gitignore` raíz ignoraba `environment.production.ts` | Eliminada la regla; `git check-ignore` confirma que ya no se ignora. |
| N-02 | `DATA_MODEL.md` decía que ninguna tabla concede `DELETE` | Precisado: `catalogs` permite borrar filas propias no sistema. |
| N-03 | `tasks.md` marcaba la 012 como pendiente | Actualizado: aplicada y verificada por MCP. |
| N-04 | Documentación situaba las fuentes en `assets/fonts/` | Corregido a `public/fonts/` en `spec.md` y `plan.md`. |
| N-05 | Botones “Cerrar sesión” y “Iniciar sesión” < 44 px | Añadido `app-touch`; radios unificados en `rounded-md`. |
| N-06 | Radios mezclados (`rounded-xl`, `rounded-lg`, `rounded`) | Unificados a `rounded-md` (radio del preset). |
| N-07 | `EXECUTE` de funciones de trigger para `authenticated` | Aceptado: no son invocables fuera de un trigger. |
| N-08 | `ARCHITECTURE.md` declaraba Angular 22 y TS 6.0 | Tabla actualizada a las versiones reales instaladas. |

## Veredicto final del reviewer (2026-11-08)

**APROBADO** ✅ — Revisión independiente de solo lectura. Supera el veredicto inicial RECHAZADO.

| Verificación | Resultado |
|---|---|
| `npm run build` | ✅ main 668.27 kB |
| `npm run lint` (`NINJA_ENV=parentDisabled`) | ✅ Sin avisos |
| `npm run format:check` | ✅ |
| `npm test -- --watch=false --browsers=ChromeHeadless` | ✅ 11/11 |
| Base de datos (MCP) | ✅ 011 y 012 aplicadas; políticas, privilegios, índice, triggers, vista y seed verificados |
| B-01..B-03, I-01..I-10, M-01..M-09 | ✅ Corregidos (M-05 no aplica) |
| N-01..N-08 | ✅ Resueltos (N-07 aceptado como observación) |

Observaciones residuales no bloqueantes: Karma muestra 404 de fuentes primeicons (no afecta a las pruebas) y el repositorio aún no tiene commit, por lo que estos cambios deben confirmarse en el primer commit.

**Estado de la spec: Hecha.**

## Actualización de stack a Angular 22 (2026-11-08)

Actualización posterior al cierre de la spec, sin cambios de funcionalidad.

| Paso | Resultado |
|---|---|
| `ng update @angular/cli@21 @angular/core@21` | ✅ Angular 21.2.26 / CLI 21.2.29; `main.ts` migrado a `provideZoneChangeDetection` |
| `ng update @angular/cdk@21 primeng@21` | ✅ CDK 21.2.14 / PrimeNG 21.1.10 |
| `ng update @angular/core@22 @angular/cli@22 @angular/cdk@22 primeng@22 angular-eslint@22 typescript-eslint@8.72.1` | ✅ Angular 22.2.5, CLI 22.2.6, CDK 22.2.6, PrimeNG 22.1.4, TS 6.0.3, angular-eslint 22.6.0 |
| `p-message` | Adaptado: PrimeNG 22 eliminó el input `text`; el contenido va proyectado |
| `ChangeDetectionStrategy.Eager` | Retirado; Angular 22 usa `OnPush` por defecto y el lint rechaza el opt-out |
| `npm run build` | ✅ 1.02 MB inicial (205 kB transferido); presupuesto de aviso ajustado a 1.2 MB |
| `npm run lint` (`NINJA_ENV=parentDisabled`) | ✅ Sin avisos |
| `npm run format:check` | ✅ |
| `npm test -- --watch=false --browsers=ChromeHeadless` | ✅ 11/11 |
| Licencia PrimeNG 22 | ✅ Clave Community válida hasta 2027-11-09; configurada vía `environment.primeuiLicense` (no versionada) |

> Los 404 de fuentes de `primeicons` en Karma siguen siendo ruido cosmético y no afectan a las pruebas. El build de producción usa `environment.production.ts` con placeholders; antes de desplegar hay que inyectar ahí la clave real o desde la configuración del despliegue.



