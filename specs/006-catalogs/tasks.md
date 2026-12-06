# Tareas 006: Catálogos

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Responder P-01 a P-09 de la spec | Usuario | Hecha (2026-12-05); decisiones en `spec.md` |
| 2 | Aprobar la spec y el plan | Usuario | Hecha (2026-12-05) |
| 3 | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y registrar la ADR 0010 | spec-architect | Hecha (2026-12-05) |
| 4 | Crear la migración 019: `catalog_types`, FK de `catalogs.type`, triggers, `get_catalog_usage`, permisos y metadatos del DNI | backend-supabase | Hecha (2026-12-05) |
| 5 | Crear `supabase/tests/catalogs.sql` con CP-86 a CP-94 y CP-96 a CP-99 | backend-supabase | Hecha (2026-12-05) |
| 6 | Aplicar la migración 019 al proyecto de desarrollo y verificar por MCP | backend-supabase | Hecha (2026-12-06); aplicada con `psql` y verificada por MCP |
| 7 | Crear modelo, servicio y pantalla con tabla única, búsqueda, filtro y acciones | frontend | Hecha (2026-12-05) |
| 8 | Crear formulario por tipo y diálogo de estado con bloqueo por uso | frontend | Hecha (2026-12-05) |
| 9 | Validar el documento de personas con los metadatos del tipo | frontend | Hecha (2026-12-05) |
| 10 | Cambiar la moneda del préstamo a selector y reforzar `formatCurrency` | frontend | Hecha (2026-12-05) |
| 11 | Añadir pruebas unitarias de servicio, validadores y componente | qa | Hecha (2026-12-06); 211/211 unitarias |
| 12 | Añadir `web/e2e/catalogs.spec.ts` con CP-86 a CP-89, CP-91, CP-95, CP-96, CP-99 y CP-100 | qa | Hecha (2026-12-06); 9/9 e2e |
| 13 | Ejecutar QA MCP y pgTAP contra el proyecto de desarrollo | qa | Hecha (2026-12-06); pgTAP 43/43, 34/34, 61/61, 55/55 y 53/53; e2e 33/33; capturas en `.playwright-mcp/qa-006/` |
| 14 | Revisión del código y de la interfaz | reviewer | Hecha (2026-12-06) |
| 15 | Actualizar `docs/ROADMAP.md`, `docs/CHANGELOG.md` y cerrar la spec | frontend | Hecha (2026-12-06) |

## Defectos reportados por QA

Ninguno. Durante la ejecución se corrigieron problemas de las propias pruebas: orden del JWT en CP-94, CTE de actualización en CP-94, códigos de moneda de prueba no ISO 4217 y expectativa del mensaje de error de carga en el e2e.

## Veredicto del reviewer

Aprobado (2026-12-06). Revisión de solo lectura sobre la migración 019, las pruebas pgTAP, la feature de catálogos y los ajustes de personas y préstamos:

- RLS y privilegios: `catalog_types` solo lectura, sin DELETE en `catalogs`, funciones de trigger sin EXECUTE para usuarios y `search_path` vacío en las funciones `security definer`.
- Validaciones en base de datos: tipo activo, metadatos por tipo, inmutabilidad de tipo/código/propietario/origen y bloqueo de desactivación en uso; CP-86 a CP-99 cubiertos.
- Frontend: sin `any`, sin secretos, mensajes en español, estados de carga/error/vacío, acciones con `aria-label` y sin desbordamiento en móvil.
- Documentación y ADR 0010 coherentes con el esquema; `docs/ROADMAP.md` y `docs/CHANGELOG.md` actualizados.
