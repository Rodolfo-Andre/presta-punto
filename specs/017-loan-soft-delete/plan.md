# Plan 017: Eliminación lógica de préstamos anulados

**Spec:** `specs/017-loan-soft-delete/spec.md`
**Estado:** Hecha (2026-12-25)

---

## 1. Enfoque técnico

- La eliminación es lógica y se apoya en `deleted_at`/`deleted_reason` en `loans`, con el mismo patrón de la baja de personas.
- Solo se eliminan préstamos con `status = 'voided'`; la operación se hace por RPC transaccional con bloqueo de fila y motivo obligatorio.
- Las vistas y `get_catalog_usage` excluyen los préstamos eliminados; los datos históricos permanecen en las tablas.
- No se toca la anulación de préstamos (RN-14) ni la de pagos/devoluciones.

## 2. Base de datos

Migración `supabase/migrations/20261222000029_029_loan_soft_delete.sql` (asume la migración 028 de la spec 016 aplicada):

1. Agregar a `loans`:
   - `deleted_at timestamptz null`, `deleted_reason text null`.
   - CHECK de consistencia de ambos campos y `deleted_at is null or status = 'voided'`.
   - Comentarios de columnas.
2. Actualizar triggers:
   - `fn_loans_enforce_insert_rules`: forzar `deleted_at` y `deleted_reason` a `null`.
   - `fn_loans_enforce_update_rules`: rechazar si `old.deleted_at` no es nulo; permitir solo la transición desde `voided` con `deleted_at`/`deleted_reason` nuevos y el resto de campos igual, normalizando `deleted_reason` y fijando `updated_at`; mantener intactas las reglas de edición y anulación para préstamos no eliminados.
3. Crear `soft_delete_loan(p_loan_id uuid, p_reason text) returns boolean`:
   - Exigir sesión y motivo no vacío.
   - Bloquear el préstamo del propietario con `for update`; rechazar si no existe, si `status <> 'voided'` o si `deleted_at` no es nulo.
   - Actualizar `deleted_at = now()`, `deleted_reason = btrim(p_reason)`, `updated_at = now()`; devolver `true`.
   - `security definer`, `search_path = ''`, `revoke` para `public`/`anon`, `grant execute` a `authenticated`.
4. Recrear `v_loans_overview` para excluir `deleted_at is not null` (mediante join con `loans` o filtro equivalente), conservando exactamente sus columnas. Verificar vistas dependientes:
   - `v_loan_alerts`, `v_report_loans`, `v_report_currencies`, `v_loan_beneficiary_balances`, `v_report_beneficiaries` sin columnas nuevas y sin eliminados.
   - `v_loan_movements` no cambia; sus filas permanecen para auditoría.
5. Actualizar `get_catalog_usage` para excluir `l.deleted_at is not null`.
6. Reemplazar el índice de listado por `loans (owner_id, created_at desc, id) where deleted_at is null`; si la 016 no se aplicó, crearlo directamente.
7. Comentarios, permisos y `notify pgrst, 'reload schema'`.

## 3. Frontend

| Archivo | Cambio |
|---|---|
| `features/loans/services/loans.service.ts` | `softDelete(id, reason)` llama a `soft_delete_loan`; reglas de traducción de errores para préstamo no anulado, ya eliminado, motivo obligatorio y permisos |
| `features/loans/components/loan-delete-dialog.component.ts` | Nuevo diálogo con `ReasonDialogComponent`/`ReasonDialogBase`: título «Eliminar préstamo», campo «Motivo de eliminación», botón de peligro «Eliminar», textos y manejo de error |
| `features/loans/components/loans.component.ts` | `deleteTarget`, ítem «Eliminar» en `rowMenuItems` solo para anulados, plantilla del diálogo, `openDelete`/`onDeleted`, cierre del detalle y ajuste de página si la grilla queda vacía |
| `features/loans/components/loan-detail-dialog.component.ts` | Salida `deleteRequested` y botón de peligro «Eliminar» en el pie solo para préstamos anulados |
| `features/loans/models/loan.model.ts` | Sin cambios de campos; los eliminados no se exponen en las vistas |

Mensajes y textos:

- Diálogo: «Eliminar préstamo», «Motivo de eliminación», «Explica por qué eliminas el préstamo», «El motivo es obligatorio.».
- Toast: «Préstamo eliminado» / «El préstamo ya no aparece en el listado y conserva su historial.».
- Actualizar `docs/UI_GUIDELINES.md` antes de implementar la interfaz.

## 4. Pruebas

- pgTAP:
  - Nuevo `supabase/tests/loan_soft_delete.sql` con CP-210 a CP-219:
    - Rechazo en préstamo activo y sin motivo; éxito en anulado; campos fijados; `status`, `void_reason`, `voided_at`, pagos, devoluciones y beneficiarios intactos.
    - Segundo intento rechazado; usuario ajeno y anón rechazados.
    - Exclusión en `v_loans_overview`, `v_loan_alerts`, `v_report_loans`, `v_report_beneficiaries` y `get_catalog_usage`; la fila de `loans` sigue existiendo.
    - Trigger impide restaurar o modificar un préstamo eliminado y crear uno con campos de eliminación.
    - Baja de persona con préstamo eliminado y regresión de RLS.
  - Regresión de `loans.sql`, `people.sql`, `catalogs.sql`, `reports.sql`, `beneficiaries.sql`, `payments.sql`.
- Unitarias:
  - `loans.service.spec.ts`: RPC, parámetros, errores traducidos.
  - `loans.component.spec.ts`: menú solo en anulados, apertura del diálogo, éxito, cierre detalle, página anterior.
  - `loan-detail-dialog.component.spec.ts`: botón solo en anulado y emisión.
  - `loan-delete-dialog.component.spec.ts`: motivo obligatorio, guardado, error, éxito.
- e2e:
  - CP-129: crear/anular un préstamo o usar un anulado del dataset, abrir «Eliminar» desde el menú, validar motivo obligatorio, confirmar y comprobar toast y desaparición de la grilla.
  - CP-130: abrir detalle de un préstamo anulado, «Eliminar», confirmar y comprobar cierre del detalle, ausencia en la grilla y en el filtro «Anulados».
  - Indicar en el runbook cómo dejar el dataset en su estado base; evitar que la eliminación altere CP posteriores.
  - Actualizar `docs/QA_AUTOMATION.md`.
- `npm run lint`, `npm run build`, `npm run format:check`, unitarias y suite e2e.

## 5. Datos de QA

- La base de desarrollo actual tiene datos propios del usuario; no se sobrescribe con `qa_seed.sql` sin autorización.
- La migración no modifica los préstamos existentes: todos quedan con `deleted_at` y `deleted_reason` nulos.
- Los CP e2e que eliminen registros deben indicar la restauración del seed o usar un préstamo aislado para no afectar los conteos de la suite.

## 6. Riesgos

| Riesgo | Mitigación |
|---|---|
| El trigger actual bloquea toda edición de préstamos anulados | Modificarlo permitiendo solo la transición de eliminación desde `voided` y probar que no se puede editar ni restaurar nada más |
| Préstamos eliminados siguen apareciendo en reportes, alertas o beneficiarios | Excluirlos en `v_loans_overview` y verificar todas las vistas dependientes con pgTAP |
| El cambio contradice reglas y guía vigentes | Actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y `AGENTS.md` (aprobado por el usuario) |
| Eliminación accidental | Confirmación, motivo obligatorio, botón de peligro y datos conservados para auditoría |
| Eliminar un préstamo anulado con pagos anulados | Se conservan pagos, devoluciones y beneficiarios; las claves foráneas no se tocan |
| Uso de catálogos bloqueado por préstamos eliminados | `get_catalog_usage` excluye eliminados; probar el flujo de desactivación |

## 7. Orden de implementación

1. Aprobar la spec 017 y cerrar el estado de tareas.
2. Migración 029 y pgTAP CP-210 a CP-219.
3. Servicio, diálogo y acciones en listado/detalle.
4. Pruebas unitarias.
5. Seed/e2e CP-129 y CP-130.
6. Documentación (incluye `AGENTS.md`), roadmap, changelog y veredicto del reviewer.
