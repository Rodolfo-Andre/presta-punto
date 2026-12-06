# ADR 0010: Tipos de catálogo extensibles y metadatos por tipo

**Estado:** Aceptada
**Fecha:** 2026-12-05
**Spec:** `specs/006-catalogs/spec.md`

## Contexto

La tabla `catalogs` tenía un `CHECK` fijo con tres tipos (`currency`, `payment_modality`, `document_type`). La pantalla de Catálogos estaba vacía y el usuario necesita un mantenimiento genérico: registrar, actualizar y desactivar catálogos propios de cualquier tipo. Añadir un tipo nuevo no debe exigir cambiar el esquema ni reescribir la pantalla, y cada tipo necesita campos propios (el símbolo de una moneda, la longitud de un documento).

## Decisión

- Los tipos viven en la tabla `catalog_types` (`code` PK, nombre, descripción, orden y estado). `catalogs.type` es una clave foránea a `catalog_types(code)`; se elimina el `CHECK` fijo.
- Los campos específicos de cada tipo viven en `catalogs.metadata` (JSONB). Los tipos conocidos validan sus claves obligatorias en la base de datos:
  - `currency`: `symbol` obligatorio y código ISO 4217 de 3 letras.
  - `document_type`: `length` (1–30) y `numeric` (booleano).
  - `payment_modality`: sin claves obligatorias.
- `catalog_types` se mantiene por migraciones/seed. La interfaz solo lee la lista. Añadir un tipo es una fila más el desarrollo que consume sus metadatos.
- El mantenimiento es genérico: alta, edición y activación/desactivación de catálogos propios. El tipo y el código son inmutables después del alta.
- Los catálogos no se borran: se desactivan. La base de datos bloquea la desactivación cuando el catálogo está en uso por préstamos o personas.
- Los catálogos del sistema (`PEN`, `free_payment`, `single_payment`, `DNI`) son de solo lectura.

## Consecuencias

- Añadir un tipo nuevo requiere una migración/seed y el código que lo consume; no requiere tocar la pantalla de Catálogos ni el esquema de `catalogs`.
- La validación de documentos de personas deja de ser un `CHECK` fijo de 8 dígitos y pasa a un trigger que lee los metadatos del tipo.
- El formulario de préstamo deja de mostrar la moneda como texto fijo y permite elegir entre las monedas activas.
- Los metadatos son el punto de extensión; su validación específica se añade con cada tipo nuevo.
