# Base de datos — PrestaPunto

`supabase/migrations/` es la **única fuente de verdad** del esquema. No hay scripts consolidados paralelos: el antiguo `supabase/001_auth_base_all.sql` se eliminó para evitar que derive de las migraciones.

## Orden de aplicación

| # | Archivo | Contenido |
|---|---|---|
| 001 | `20261108000001_001_create_today_function.sql` | `today()` en `America/Lima` |
| 002 | `20261108000002_002_create_catalogs_table.sql` | `catalogs` + RLS |
| 003 | `20261108000003_003_create_people_table.sql` | `people` + RLS + único de documento |
| 004 | `20261108000004_004_create_loans_table.sql` | `loans` + RLS + FK compuestas |
| 005 | `20261108000005_005_create_payments_table.sql` | `payments` + trigger RN-09 |
| 006 | `20261108000006_006_create_indexes.sql` | Índices |
| 007 | `20261108000007_007_create_v_loan_balances.sql` | Vista de saldos |
| 008 | `20261108000008_008_create_v_loan_movements.sql` | Vista de movimientos |
| 009 | `20261108000009_009_create_rpc_functions.sql` | RPC de pagos y anulación |
| 010 | `20261108000010_010_seed_system_catalogs.sql` | Seed de catálogos del sistema |
| 011 | `20261108000011_011_review_fixes.sql` | Correcciones del reviewer (B-02, B-03, I-01..I-04, M-06, M-07) |
| 012 | `20261108000012_012_least_privilege.sql` | Privilegios mínimos en tablas y vistas |

Las migraciones se aplican **en orden y manualmente en el SQL Editor** del proyecto de desarrollo de Supabase. No se usa Docker ni Supabase local. La 011 **debe aplicarse después de la 010** y la 012 después de la 011.

Si la 011 se detiene porque detecta documentos duplicados (RN-16), hay que resolverlos a mano y volver a ejecutarla; el mensaje no muestra los números de documento por ser datos sensibles.

## Reglas

- No se edita una migración ya aplicada: cualquier corrección va en una migración nueva.
- Supabase concede `ALL` a `anon` y `authenticated` por defecto en cada objeto nuevo de `public` (`pg_default_acl`). Toda migración que cree una tabla, vista o función debe revocar lo que no corresponda y conceder solo lo necesario. La 012 fija ese mínimo para los objetos actuales.
- Supabase en la nube: se trabaja contra el proyecto de desarrollo; nada se aplica a producción sin aprobación del usuario.
- Tras cada cambio de esquema, regenerar los tipos con `supabase gen types typescript --project-id <ref>` (el `<ref>` no se escribe en el repo).
- Toda tabla nueva debe habilitar RLS y revocar los privilegios de `anon`; `anon` no tiene acceso a datos en este proyecto.
- Tras aplicar DDL, si la API no refleja los cambios de inmediato, ejecutar `notify pgrst, 'reload schema';` en el SQL Editor.
- Pruebas de base de datos con pgTAP en `supabase/tests/`, cada archivo dentro de `begin; ... rollback;` y ejecutadas con `psql` contra el proyecto de desarrollo.

## Documentación relacionada

- `docs/DATA_MODEL.md`: tablas, vistas, funciones y RLS.
- `docs/BUSINESS_RULES.md`: reglas de negocio (RN-01 a RN-17).
- `docs/SECURITY.md`: autenticación, autorización y secretos.
