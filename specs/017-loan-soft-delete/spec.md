# Spec 017: Eliminación lógica de préstamos anulados

**Estado:** Hecha (2026-12-25)

---

## Descripción del requerimiento

En el listado y en el detalle de préstamos debe existir la acción **«Eliminar»** únicamente cuando el préstamo está **anulado** (`status = 'voided'`). La acción pide confirmación y motivo obligatorio, y realiza una **eliminación lógica**: el registro se conserva en la base de datos para auditoría, pero el préstamo deja de aparecer en la grilla y no es accesible desde la interfaz.

Hoy `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y `AGENTS.md` indican que los préstamos no se borran y que «Eliminar» no existe para préstamos. El usuario aprobó el cambio de regla: se mantiene que los préstamos no se borran físicamente y que los activos solo se anulan; se agrega la baja lógica para préstamos previamente anulados.

## Objetivo

Permitir ocultar de la operación diaria los préstamos anulados que ya no interesan, conservando toda la trazabilidad (préstamo, pagos, devoluciones y anulaciones) y sin alterar los cálculos, reportes ni la RLS.

## Alcance

### Incluye

- Columnas `deleted_at` y `deleted_reason` en `loans` (mismo patrón que la baja lógica de personas).
- RPC `soft_delete_loan(p_loan_id, p_reason)` que solo acepta préstamos anulados no eliminados y motivo obligatorio.
- Protección en triggers para que un préstamo eliminado no se modifique ni se restaure y para que un préstamo activo no pueda marcarse como eliminado.
- Exclusión de préstamos eliminados de `v_loans_overview` (listado, detalle, alertas, reportes y beneficiarios) y de `get_catalog_usage`.
- Acción «Eliminar» en el menú de fila y en el detalle solo para préstamos anulados, con diálogo de confirmación y motivo.
- Actualización de reglas, modelo de datos, guía de interfaz, `AGENTS.md`, QA, roadmap y changelog.
- Migración 029 posterior a la 028.

### No incluye

- Borrado físico (`DELETE`) de préstamos, pagos, devoluciones o beneficiarios.
- Eliminar préstamos activos o cancelados; primero deben anularse según RN-14.
- Restaurar un préstamo eliminado desde la interfaz o mediante RPC.
- Un filtro para ver préstamos eliminados.
- Cambiar la anulación de préstamos (RN-14), sus motivos o su historial.
- Cambiar reportes, dashboard o RLS más allá de excluir los eliminados de las vistas y del uso de catálogos.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se agrega RN-57; RN-14, RN-15, RN-24, RN-54 y RN-56 se mantienen.

| ID | Regla |
|---|---|
| RN-57 | Un préstamo con estado guardado Anulado (`voided`) puede eliminarse lógicamente con motivo obligatorio. La eliminación conserva el registro, sus pagos, devoluciones y beneficiarios para auditoría; no se revierte desde la interfaz y lo oculta del listado y del detalle. Un préstamo activo no se elimina: primero se anula (RN-14). Un préstamo eliminado no cuenta como uso de catálogos (RN-24). |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | La acción «Eliminar» aparece en el menú de fila y en el pie del detalle solo cuando `loan.status = 'voided'`. No aparece en préstamos activos ni cancelados. |
| RF-02 | Al pulsar «Eliminar» se abre un diálogo con el nombre de la persona, el monto y el aviso de que el préstamo dejará de aparecer en el listado y su historial se conservará. Incluye el campo obligatorio «Motivo de eliminación», botón «Cancelar» y botón de peligro «Eliminar». |
| RF-03 | Enviar el motivo vacío o solo con espacios muestra «El motivo es obligatorio.» y no realiza peticiones. Mientras guarda, el botón se deshabilita y muestra progreso; un error de la RPC se muestra en el diálogo con lenguaje claro. |
| RF-04 | Al confirmar, se llama a `soft_delete_loan(p_loan_id, p_reason)`. En éxito se cierra el diálogo, se cierra el detalle si estaba abierto, se muestra el toast «Préstamo eliminado» / «El préstamo ya no aparece en el listado y conserva su historial.» y se recarga la grilla. Si la página queda vacía, se aplica el retroceso de página existente. |
| RF-05 | Tras eliminar, el préstamo no aparece en la grilla con ningún filtro (incluido «Anulados»), no se puede abrir su detalle, no aparece en alertas, reportes ni beneficiarios y no cuenta en `get_catalog_usage`. |
| RF-06 | La fila de `loans` permanece con `status = 'voided'`, `void_reason`, `voided_at`, pagos, devoluciones y beneficiarios intactos; se agregan `deleted_at` (timestamp del servidor) y `deleted_reason` (texto recortado). |
| RF-07 | La RPC rechaza préstamos activos, préstamos de otro usuario, préstamos ya eliminados y motivos vacíos; no inserta ni modifica otros datos. Requiere sesión autenticada. |
| RF-08 | El trigger de edición impide modificar un préstamo eliminado o restaurarlo, y solo permite la transición a eliminado desde `voided` con motivo. El alta no puede crear préstamos con campos de eliminación. |
| RF-09 | Un préstamo eliminado no impide dar de baja a su persona (RN-15 no cambia: la baja de persona solo se bloquea por préstamos activos con saldo) y no cuenta para impedir la desactivación de catálogos. |
| RF-10 | Los demás listados, filtros, orden por defecto (`created_at desc` de la spec 016), paginación y acciones de préstamos no cambian. |

## Requerimientos no funcionales

- La eliminación lógica se escribe solo mediante RPC `security definer` con `search_path` fijo, bloqueo de fila (`for update`) y comprobación de propietario; `authenticated` conserva solo lectura/escritura permitida por las reglas vigentes y sin `DELETE`.
- RLS por `owner_id` sin cambios; `anon` sin acceso.
- Migración 029 segura sobre la base de desarrollo; conserva datos existentes (los préstamos actuales quedan con `deleted_at` y `deleted_reason` nulos) y termina con `notify pgrst, 'reload schema'`.
- No se registran documentos de identidad ni datos sensibles en logs o errores.
- TypeScript estricto, sin `any`; modelos centralizados; errores traducidos en los servicios y sin `RN-XX` en textos visibles.
- Interfaz accesible AA: diálogo con foco, teclado, etiqueta asociada, error anunciado y botón de peligro con texto explícito.
- Pruebas pgTAP, unitarias, e2e, `lint`, `build` y formato en verde.

## Modelo de datos involucrado

### `loans`

| Columna | Tipo | Notas |
|---|---|---|
| `deleted_at` | timestamptz null | Baja lógica; lo fija el servidor en la RPC |
| `deleted_reason` | text null | Motivo de eliminación; obligatorio y no vacío si `deleted_at` no es nulo |

Restricciones nuevas:

- `(deleted_at is null and deleted_reason is null) or (deleted_at is not null and deleted_reason is not null and btrim(deleted_reason) <> '')`.
- `deleted_at is null or status = 'voided'`.

Triggers:

- `fn_loans_enforce_update_rules`: rechaza cambios si `old.deleted_at` no es nulo; permite únicamente la transición desde `voided` con `deleted_at` y `deleted_reason` nuevos cuando el resto de campos permanece igual (la RPC); mantiene las reglas existentes para préstamos no eliminados. Normaliza `deleted_reason` y fija `updated_at`.
- `fn_loans_enforce_insert_rules`: fuerza `deleted_at` y `deleted_reason` a `null` en el alta.
- `fn_loans_validate_ownership`: sin cambios de regla; revisar que siga bloqueando cambios no autorizados.

### Funciones

| Función | Cambio |
|---|---|
| `soft_delete_loan(p_loan_id uuid, p_reason text) returns boolean` | Nueva RPC: exige sesión y motivo no vacío; bloquea el préstamo del propietario; rechaza si no está anulado o ya está eliminado; fija `deleted_at = now()`, `deleted_reason = btrim(p_reason)` y `updated_at = now()`; devuelve `true`. |
| `get_catalog_usage(p_catalog_id uuid)` | Excluye préstamos con `deleted_at is not null` del conteo de uso. |

### Vistas

| Vista | Cambio |
|---|---|
| `v_loans_overview` | Excluye los préstamos con `deleted_at is not null` (join con `loans` o filtro equivalente). Conserva sus columnas actuales; las vistas que dependen de ella dejan de incluir eliminados. |
| `v_loan_alerts`, `v_report_loans`, `v_report_currencies`, `v_loan_beneficiary_balances`, `v_report_beneficiaries` | Sin cambio de columnas; heredan la exclusión de `v_loans_overview` o ya excluyen anulados. Verificar que no aparezcan eliminados. |
| `v_loan_movements` | Sin cambios; el historial del préstamo eliminado permanece en la base de datos para auditoría, aunque ya no sea accesible desde la interfaz. |

### Índices

- Reemplazar el índice de listado de la spec 016 por `loans (owner_id, created_at desc, id) where deleted_at is null` (si la 016 aún no se aplicó, crear directamente el índice parcial).

Migración `supabase/migrations/20261222000029_029_loan_soft_delete.sql`.

## Diseño técnico

1. Agregar `deleted_at` y `deleted_reason` a `loans` con sus restricciones y comentarios.
2. Actualizar `fn_loans_enforce_insert_rules` y `fn_loans_enforce_update_rules` según la sección anterior, sin abrir la puerta a cambios en préstamos anulados distintos de la eliminación.
3. Crear `soft_delete_loan(p_loan_id, p_reason)` con bloqueo, comprobación de propietario, estado `voided`, no eliminado y motivo obligatorio; permisos `revoke` para `public`/`anon` y `grant execute` a `authenticated`.
4. Recrear `v_loans_overview` excluyendo `deleted_at is not null`; verificar y recrear si hace falta las vistas dependientes conservando columnas. Actualizar `get_catalog_usage`.
5. Ajustar el índice de listado a su versión parcial y ejecutar `notify pgrst, 'reload schema'`.

Frontend:

| Archivo | Cambio |
|---|---|
| `features/loans/services/loans.service.ts` | Método `softDelete(id, reason)` que llama a `soft_delete_loan`; traducción de errores (préstamo no anulado, ya eliminado, motivo obligatorio, sin permiso) |
| `features/loans/components/loan-delete-dialog.component.ts` | Nuevo diálogo de confirmación con motivo obligatorio usando `ReasonDialogComponent`/`ReasonDialogBase`; textos de eliminación y salida `deleted` |
| `features/loans/components/loans.component.ts` | Estado `deleteTarget`, ítem «Eliminar» en el menú de fila solo para `status === 'voided'`, apertura del diálogo, cierre del detalle y recarga tras éxito; retroceso de página si queda vacía |
| `features/loans/components/loan-detail-dialog.component.ts` | Nueva salida `deleteRequested`; botón «Eliminar» en el pie solo cuando el préstamo está anulado |
| `features/loans/models/loan.model.ts` | Sin cambios de campos visibles; los préstamos eliminados no llegan a la UI |

## Interfaz

- `docs/UI_GUIDELINES.md` se actualiza antes de implementar: en «Acciones destructivas» se mantiene «Anular» para pagos y préstamos y «Dar de baja» para personas, y se añade «Eliminar» solo para préstamos anulados, con confirmación y motivo obligatorio. En «Detalle de préstamo» se documenta el botón «Eliminar» para préstamos anulados.
- Menú de fila de Préstamos: «Ver detalle», y si el préstamo está anulado, «Eliminar» (icono de papelera); en préstamos activos se conservan «Editar» y «Anular» según las reglas actuales.
- Pie del detalle: si el préstamo está anulado se muestra «Cerrar» y «Eliminar»; si está activo se conserva el pie actual sin «Eliminar».
- Diálogo «Eliminar préstamo» (`app-dialog-xs`): texto «Vas a eliminar el préstamo de {persona} por {monto}. Dejará de aparecer en el listado; su historial se conservará.», campo «Motivo de eliminación» obligatorio, botones «Cancelar» y «Eliminar» (peligro, icono `pi pi-trash`), estado de guardado y error.
- Toast de éxito: «Préstamo eliminado» / «El préstamo ya no aparece en el listado y conserva su historial.»

## Criterios de aceptación

1. **Dado** un préstamo anulado, **cuando** se abre el menú de fila y el detalle, **entonces** aparece «Eliminar» en ambos; en un préstamo activo o cancelado no aparece.
2. **Dado** el diálogo de eliminación, **cuando** se intenta confirmar sin motivo o solo con espacios, **entonces** se muestra «El motivo es obligatorio.» y no se llama a la RPC.
3. **Dado** un préstamo anulado, **cuando** se confirma con motivo, **entonces** la RPC fija `deleted_at`, `deleted_reason` y `updated_at`; `status` sigue siendo `voided`, `void_reason` y `voided_at` no cambian, y pagos, devoluciones y beneficiarios se conservan.
4. **Dado** un préstamo eliminado, **cuando** se consultan `v_loans_overview`, la grilla con todos los filtros (incluido «Anulados»), alertas, reportes y beneficiarios, **entonces** no aparece en ninguno.
5. **Dado** un préstamo eliminado, **cuando** se intenta acceder a su detalle o eliminarlo de nuevo, **entonces** no está disponible o la RPC lo rechaza sin cambios.
6. **Dado** un préstamo activo, **cuando** se invoca `soft_delete_loan` directamente, **entonces** la base de datos lo rechaza sin modificar la fila.
7. **Dado** un préstamo anulado de otro usuario o una sesión anónima, **cuando** se invoca la RPC, **entonces** se rechaza sin modificar datos.
8. **Dado** un préstamo eliminado, **cuando** se intenta modificar o restaurar por SQL/trigger, **entonces** la base de datos lo rechaza.
9. **Dado** un catálogo referenciado solo por préstamos eliminados, **cuando** se consulta su uso, **entonces** el conteo de préstamos no incluye los eliminados.
10. **Dado** una grilla con un préstamo anulado en la última fila de la página, **cuando** se elimina, **entonces** se muestra el toast, la grilla recarga en la página válida y el total baja en uno.
11. **Dado** el cambio completo, **cuando** se ejecuta la regresión, **entonces** pgTAP, unitarias, e2e, `lint`, `build` y formato pasan.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/loan_soft_delete.sql` (nuevo) | CP-210 a CP-219: rechazo en activo, motivo vacío, éxito en anulado, campos y datos conservados, exclusión de vistas/reportes/alertas/beneficiarios, exclusión de `get_catalog_usage`, segundo intento, usuario ajeno/anón, trigger de edición/restauración y RLS |
| `supabase/tests/loans.sql`, `reports.sql`, `beneficiaries.sql`, `catalogs.sql`, `people.sql` | Regresión de préstamos, reportes, beneficiarios, uso de catálogos y baja de personas |
| `web/src/app/features/loans/services/loans.service.spec.ts` | RPC `soft_delete_loan`, parámetros, errores traducidos |
| `web/src/app/features/loans/components/loans.component.spec.ts` | «Eliminar» solo en anulados, diálogo, recarga, cierre de detalle y retroceso de página |
| `web/src/app/features/loans/components/loan-detail-dialog.component.spec.ts` | Botón «Eliminar» solo en préstamo anulado y emisión de `deleteRequested` |
| `web/src/app/features/loans/components/loan-delete-dialog.component.spec.ts` | Validación de motivo, guardado, error y éxito |
| `web/e2e/loans.spec.ts` | CP-129: eliminar desde el menú de fila con motivo obligatorio, toast y desaparición de la grilla; CP-130: eliminar desde el detalle, cierre del detalle y ausencia en el filtro «Anulados» |

## Preguntas abiertas

Ninguna. Decisiones cerradas el 2026-12-22:

1. «Eliminar» existe solo para préstamos con estado anulado y se ofrece en el menú de fila y en el detalle.
2. La eliminación pide confirmación y motivo obligatorio.
3. Es irreversible desde la interfaz: no hay filtro de eliminados ni restauración; los datos permanecen en la base de datos para auditoría.
4. El préstamo eliminado deja de contar como uso de catálogos.
5. Se aprueba actualizar `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y la regla equivalente de `AGENTS.md`.
