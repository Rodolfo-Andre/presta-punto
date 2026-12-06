# Plan 006: Catálogos

## Enfoque técnico

Se implementa en tres bloques, en este orden:

1. **Decisiones y documentación:** aprobar la spec y este plan; actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y registrar la ADR 0010.
2. **Backend (`backend-supabase`):** migración 019 con `catalog_types`, la FK de `catalogs.type`, los triggers de catálogos y de documentos, la función de uso, los permisos y las pruebas pgTAP.
3. **Frontend (`frontend`):** feature de catálogos con modelo, servicio, tabla, formulario y diálogo de estado; ajuste de personas para validar documentos por metadatos y de préstamos para elegir moneda.

La autoridad de las validaciones es la base de datos. El frontend no replica reglas de negocio: anticipa errores de experiencia de usuario y muestra lo que devuelve la base de datos.

## Cambios en base de datos (migraciones, RLS, funciones)

### Migración 019 — `20261205000019_019_catalogs_rules.sql`

| # | Cambio | Motivo |
|---|---|---|
| 1 | Crear `public.catalog_types` (`code` PK, `name`, `description`, `sort_order`, `is_active`, `created_at`, `updated_at`). | Lista de tipos extensible y data-driven. |
| 2 | Sembrar `currency`, `payment_modality` y `document_type` con `on conflict (code) do update`. | Mantener los tipos actuales sin cambios funcionales. |
| 3 | Habilitar RLS en `catalog_types`: `select` para `authenticated`, sin escritura para usuarios; `revoke all` de `anon`. | Los tipos se mantienen por migración/seed. |
| 4 | Eliminar `catalogs_type_check` y añadir `catalogs_type_fk` (`type` → `catalog_types.code`, `on update restrict`, `on delete restrict`). | Validar el tipo contra la tabla y permitir crecer sin cambiar el CHECK. |
| 5 | `alter table public.catalogs alter column owner_id set default auth.uid();`. | Simplificar el alta de catálogos propios y mantener el patrón de `people`/`loans`. |
| 6 | Actualizar los metadatos del `DNI` del sistema a `{"length": 8, "numeric": true}`. | La validación de documentos pasa a ser metadata-driven. |
| 7 | Crear `public.get_catalog_usage(p_catalog_id uuid)` `security invoker`, `stable`, `set search_path = ''`, que devuelve `loans_count`, `people_count` y `total_count`. | La interfaz y el trigger consultan el uso real. |
| 8 | Crear `public.fn_catalogs_enforce_rules()` y `trg_catalogs_enforce_rules` `before insert or update`. | Normalización, validación de tipo/metadatos, inmutabilidad y bloqueo de desactivación en uso. |
| 9 | Retirar el `CHECK people_document_format` y crear `fn_people_validate_document_format()` con `trg_people_validate_document_format`. | Validar el documento con `metadata.length` y `metadata.numeric`. |
| 10 | `revoke delete on table public.catalogs from authenticated` y `drop policy "catalogs_delete_policy"`. | La baja es lógica; nunca se borra un catálogo. |
| 11 | `notify pgrst, 'reload schema';`. | Refrescar la API. |

Notas de diseño:

- No se crean tablas de estados ni se duplican las vistas de reportes.
- `catalog_types` es system-managed: añadir un tipo nuevo es una migración/seed y el desarrollo que lo consume. La interfaz solo lee la lista.
- Los tipos inactivos no se ofrecen para altas nuevas; los catálogos existentes de ese tipo se conservan y se ven con el filtro «Todos».
- El trigger de catálogos valida los metadatos de los tipos conocidos y exige un objeto JSON para los futuros. Los tipos futuros añaden su validación específica en su propio desarrollo. La comprobación de colisión de código se aplica a las filas propias; las filas del sistema se siembran con `on conflict`.
- El trigger de catálogos impide cambiar `type`, `code`, `owner_id` e `is_system`, actualiza `updated_at` y bloquea la desactivación si `get_catalog_usage` devuelve un total mayor que cero.
- El trigger de personas se ejecuta después de `trg_people_enforce_rules` (orden alfabético), de modo que el número ya está normalizado. Se comprueban las filas existentes antes de cerrar la migración.
- `get_catalog_usage` cuenta todos los préstamos y personas que referencian el catálogo, incluidos anulados y dados de baja, porque la referencia sigue existiendo y la baja no debe ocultar historial.
- No se modifican las migraciones 001–018.

### Pruebas pgTAP

- Nuevo `supabase/tests/catalogs.sql`, ejecutable en el SQL Editor, con `begin ... rollback` y `plan(N)`.
- Cobertura CP-86 a CP-94 y CP-96 a CP-99: listado, alta por tipo, edición, estado, inmutabilidad, código, sin borrado, RLS, uso, `catalog_types`, metadatos y validación de personas.
- Usuarios sintéticos, `set_config('request.jwt.claims', ...)` y sin documentos reales en mensajes.

## Cambios en frontend (componentes, servicios, rutas)

### Estructura

```
web/src/app/features/catalogs/
  catalog.model.ts                    ← tipos, catálogos, metadatos, uso y entradas
  catalogs.service.ts                 ← listado, alta, edición, uso y traducción de errores
  catalogs.component.ts               ← tabla única, búsqueda, filtro y acciones
  catalog-form-dialog.component.ts    ← alta y edición con campos por tipo
  catalog-status-dialog.component.ts  ← confirmación y bloqueo por uso
```

- `web/src/app/app.routes.ts`: la ruta `/catalogs` ya existe; se reemplaza el placeholder.
- `web/src/app/features/catalogs/catalogs.component.ts`: se reescribe con el módulo real.
- Sin nuevas dependencias: se usan `p-table`, `p-dialog`, `p-button`, `p-tag`, `p-select`, `p-inputtext`, `p-inputnumber`, `p-checkbox`, `p-menu`, `p-toast`, `p-skeleton` y `p-message` de PrimeNG.

### Modelo y servicio

- `CatalogType`: `code`, `name`, `description`, `sort_order`, `is_active`.
- `CatalogMetadata`: `symbol?`, `length?`, `numeric?` y claves futuras tipadas como `unknown` (sin `any`).
- `Catalog`: `id`, `owner_id`, `type`, `code`, `name`, `sort_order`, `is_active`, `is_system`, `metadata`, `created_at`, `updated_at`.
- `CatalogInput`: `type`, `code`, `name`, `sort_order`, `is_active`, `metadata`.
- `CatalogUpdateInput`: `name`, `sort_order`, `is_active`, `metadata`.
- `CatalogUsage`: `loans_count`, `people_count`, `total_count`.
- `catalogs.service.ts`:
  - `listTypes()`: lee `catalog_types` ordenado por `sort_order`.
  - `listCatalogs()`: lee `catalogs` ordenado por `type`, `sort_order` y `name`.
  - `create(input)`: inserta sin `owner_id` ni `is_system`; los completa la base de datos.
  - `update(id, input)`: actualiza solo nombre, orden, estado y metadatos.
  - `usage(id)`: llama a `get_catalog_usage`.
  - `translateCatalogsError`: mensajes claros para unicidad, permisos, validaciones y red.

### Pantalla

- `catalogs.component.ts`:
  - Carga tipos y catálogos en paralelo; estados de carga, error y reintento.
  - Filtro por tipo con «Todos», búsqueda por nombre o código, orden y paginación si supera 10 filas.
  - Tabla con Nombre, Código, Tipo, Orden, Estado, Origen, Detalle y Acciones.
  - Los catálogos del sistema muestran un candado y no tienen acciones.
  - Menú de fila con «Editar» y «Desactivar»/«Activar» para los propios.
  - «Limpiar filtros» cuando hay búsqueda o tipo seleccionado.
  - Vacío con «Nuevo catálogo» o «Limpiar filtros»; error con «Reintentar».
  - Toasts de éxito y error.

### Formulario

- `catalog-form-dialog.component.ts`:
  - Tipo (solo alta) desde `catalog_types` activos; en edición se muestra como texto de solo lectura.
  - Código (solo alta) con formato `^[A-Za-z0-9_]{2,40}$`; monedas en mayúsculas ISO 4217.
  - Nombre, orden y estado.
  - Metadatos por tipo:
    - Moneda: símbolo obligatorio.
    - Tipo de documento: longitud 1–30 y «Solo números».
    - Modalidad de pago: sin campos extra.
    - Tipos futuros: sin campos extra hasta que su desarrollo los añada.
  - Validación al salir y al enviar; errores debajo del campo; botón deshabilitado con progreso.

### Diálogo de estado

- `catalog-status-dialog.component.ts`:
  - Al desactivar, consulta `get_catalog_usage`.
  - Si hay uso, muestra «No se puede desactivar: está en uso por X préstamos y Y personas» y solo permite cerrar.
  - Si no hay uso, confirma la desactivación y ejecuta el cambio.
  - Al reactivar, confirma y ejecuta el cambio.
  - La base de datos vuelve a validar; si el uso cambió entre la consulta y la escritura, muestra el error.

### Integración con personas

- `person.model.ts`: `DocumentType` incluye `metadata`.
- `people.service.ts`: `listDocumentTypes()` selecciona `metadata`.
- `person-form.validators.ts`: validador de documento basado en el tipo seleccionado; mensaje dinámico según longitud y numericidad.
- `person-form-dialog.component.ts`: `inputmode` y `maxlength` dinámicos; el mensaje de error deja de estar fijo a «DNI de 8 dígitos».
- La validación real sigue en la base de datos; el formulario solo anticipa el error.

### Integración con préstamos

- `loan-form-dialog.component.ts`: la moneda pasa de un `input` de solo lectura a un `p-select` con las monedas activas. En alta usa `PEN` si está disponible y, si no, la primera moneda activa; en edición usa la moneda del préstamo.
- Se elimina el texto «La moneda del MVP es PEN.» y se reemplaza por una ayuda breve.
- `loan-format.ts`: `formatCurrency` captura el error de `Intl.NumberFormat` y usa un respaldo legible si el código no es reconocido.
- El dashboard y los reportes no cambian: ya se calculan y filtran por moneda; `v_report_currencies` muestra las monedas con datos.

### Pruebas

- Unitarias: `catalogs.service.spec.ts`, validadores de catálogo y `catalogs.component.spec.ts`; ajustes en las pruebas de personas y préstamos si cambian sus modelos.
- e2e: `web/e2e/catalogs.spec.ts` con CP-86 a CP-89, CP-91, CP-95, CP-96, CP-99 y CP-100; ajustes en `people.spec.ts` y `loans.spec.ts` si el flujo cambia.
- QA MCP: capturas de la tabla, el formulario por tipo, el bloqueo por uso y la vista móvil en `.playwright-mcp/qa-006/`.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| RLS permite `delete` y el módulo no borra | Revocar el privilegio y retirar la política en la migración 019. |
| Un catálogo propio con el mismo código que uno del sistema genera duplicados en los desplegables | Validación en el trigger sin distinguir mayúsculas y mensaje claro en el formulario. |
| Cambiar la validación de documentos rompe personas existentes | Actualizar el metadato del DNI antes del trigger y comprobar las filas existentes en la migración. |
| Desactivar un catálogo en uso deja formularios existentes sin opción | Bloquear la desactivación en la base de datos y en la interfaz; los registros existentes conservan la referencia. |
| Monedas con códigos no reconocidos por `Intl.NumberFormat` | Validar ISO 4217 en el formulario y añadir respaldo en `formatCurrency`. |
| El alcance toca las specs 002 y 003 | Cambios acotados: metadatos de tipo de documento y selector de moneda; se ejecutan las suites existentes. |
| Los tipos futuros no tienen campos específicos | `metadata` es el punto de extensión; cada tipo nuevo se acompaña de su desarrollo. |
| `catalog_types` requiere migración para añadir tipos | Es intencional: los tipos son estructurales y su consumo requiere código. La tabla evita hardcodearlos en el frontend. |
| El seed QA no incluye catálogos propios | Las pruebas e2e crean y limpian sus propios catálogos con prefijo «QA ·». |

## Orden de implementación

1. Aprobar la spec y el plan.
2. Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y la ADR 0010.
3. Migración 019 y `supabase/tests/catalogs.sql`.
4. Modelo, servicio, pantalla, formulario y diálogo de estado.
5. Validación de personas por metadatos.
6. Selector de moneda en préstamos y respaldo de `formatCurrency`.
7. Pruebas unitarias, e2e y QA MCP.
8. Revisión y cierre.
