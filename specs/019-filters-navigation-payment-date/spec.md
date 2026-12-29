# Spec 019: Filtros múltiples, beneficiario en Dashboard, navegación fija y fecha de pago del cronograma

**Estado:** Hecha (2026-12-29)

---

## Descripción del requerimiento

Cuatro mejoras de uso diario se agrupan en una sola spec con bloques independientes:

- **Bloque A — Dashboard y beneficiario:** permitir filtrar la cartera del Dashboard por beneficiario, con el mismo alcance y opciones que en Reportes, respetando además el resto de filtros.
- **Bloque B — Selects múltiples:** convertir los filtros de selección en selects múltiples con semántica OR dentro de cada filtro y AND entre filtros.
- **Bloque C — Navegación fija:** en escritorio, la cabecera y la barra lateral permanecen visibles; solo el contenido central hace scroll.
- **Bloque D — Cronograma y fecha de pago:** mostrar en el cronograma la fecha del pago que cubre o completa cada periodo, con una acción excepcional para corregir la fecha de un pago de interés con motivo y auditoría.

## Objetivo

Permitir consultas más precisas y ágiles, mantener siempre visible la navegación en escritorio y dar trazabilidad a la fecha de pago mostrada en el cronograma sin alterar saldos, estados financieros ni cálculos de interés.

## Alcance

### Incluye

- Bloque A:
  - Mostrar el filtro «Beneficiario» en el Dashboard con las mismas opciones que Reportes: personas activas y «Prestamista».
  - Aplicar el filtro de beneficiario solo a la tabla «Cartera por beneficiario».
  - Hacer que la cartera del Dashboard respete todos los filtros activos (moneda, rango de desembolso, personas, beneficiarios y estados) y mantenga siempre el límite de 5 filas.
- Bloque B:
  - Filtros múltiples de Persona, Beneficiario y Estado en Dashboard/Reportes, de Estado y Persona en Préstamos, y de Estado en Personas.
  - Semántica OR dentro de un filtro y AND entre filtros; selección vacía equivale a todos.
  - Placeholder «Todos»/«Todas» sin opción explícita «Todos/Todas» dentro de la lista.
  - Actualización de `get_report_summary` para recibir arreglos de personas y estados.
- Bloque C:
  - Contenedor de altura de viewport con scroll exclusivo en `<main>`.
  - Cabecera y barra lateral siempre visibles en escritorio; navegación lateral con scroll propio si la ventana es baja.
  - Comportamiento móvil actual sin cambios.
- Bloque D:
  - Columnas `payment_id` y `payment_date` en `v_loan_interest_periods` (calculadas por FIFO en la base).
  - Columna «Fecha de Pago» en el cronograma, después de «Estado» y antes de «Acción».
  - Botón «Editar fecha de pago» para periodos con pago (completos, prepagados o parciales) de préstamos activos o cancelados.
  - RPC `update_payment_date`, tabla de auditoría `payment_date_changes`, excepción acotada a RN-09 y registro visible en el historial de movimientos.
- Migraciones versionadas 031 y 032 posteriores a la 030.
- Pruebas pgTAP, unitarias y e2e; actualización de documentación (`docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md`, `docs/QA_AUTOMATION.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md`).

### No incluye

- Cambiar saldos, estados financieros, interés acumulado, prepagado, devoluciones, alertas, reportes, gráficos ni el cálculo de intereses.
- Aplicar el filtro de beneficiario a tarjetas, gráficos o alertas del Dashboard.
- Editar monto, tipo de pago, notas, préstamo, estado ni fecha de desembolso de un pago.
- Editar la fecha de pagos de capital, de pagos anulados, de préstamos anulados o eliminados.
- Guardar una fecha por periodo distinta de `payments.payment_date`.
- Restaurar préstamos eliminados o cambiar el comportamiento móvil del menú lateral.
- Introducir un RPC nuevo para los listados: se usan filtros `in` de PostgREST.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se mantienen RN-11, RN-38, RN-47, RN-48, RN-49 v2, RN-53, RN-54 y RN-57. Esta spec propone:

| ID | Regla |
|---|---|
| RN-09 (v2) | Los pagos no se editan ni se borran; se anulan con motivo obligatorio conservando el registro. **Excepción única:** la fecha (`payment_date`) de un pago de interés vigente puede corregirse mediante la RPC `update_payment_date`, con motivo obligatorio, validaciones y auditoría visible en el historial (RN-62). Ningún otro campo del pago es editable. |
| RN-58 | En el Dashboard, el filtro por beneficiario se aplica **solo** a la tabla «Cartera por beneficiario». La cartera respeta todos los filtros activos (moneda, rango de desembolso, personas, beneficiarios y estados), muestra como máximo 5 filas ordenadas por saldo descendente y `beneficiary_id` ascendente, y ofrece personas activas más «Prestamista». Tarjetas, gráficos y alertas no usan el filtro de beneficiario; «Próximos cobros» sigue dependiendo solo de la moneda. |
| RN-59 | En los filtros de selección múltiple, los valores de un mismo filtro se combinan con OR y los filtros distintos con AND. La selección vacía equivale a todos. No existe una opción «Todos/Todas» dentro de la lista: se muestra como placeholder. Personas inicia en «Activas» y «Limpiar filtros» vuelve a «Activas»; Préstamos, Reportes y Dashboard inician sin selección. Préstamos incluye el estado «Anulados»; Reportes y Dashboard no. |
| RN-60 | En escritorio, la cabecera y la barra lateral permanecen visibles; solo el contenido central tiene scroll. Si la altura de la ventana no alcanza, la navegación de la barra lateral hace scroll propio sin desplazar la página. En móvil se conserva el menú desplegable actual. |
| RN-61 | La «Fecha de Pago» de un periodo del cronograma es el `payment_date` del último pago de interés vigente que aportó al monto pagado del periodo según la asignación FIFO, neta de devoluciones vigentes. En un periodo pagado es el pago que lo completó; en uno parcial, el último pago parcial recibido; en uno cubierto por prepagado, el pago que lo cubre. Si el periodo tiene interés 0.00 o no tiene pagos, se muestra `—` y no hay acción de edición. La fecha se recalcula desde la base cada vez que se consulta o cambia un pago, devolución o anulación. |
| RN-62 | Se puede corregir únicamente `payment_date` de un pago de interés vigente de un préstamo activo o cancelado (nunca anulado ni eliminado), con motivo obligatorio. La nueva fecha debe cumplir RN-11 y RN-38, ser distinta de la actual, mantener la validez del pago conforme a RN-07 v4 a la nueva fecha y no dejar devoluciones de interés prepagado vigentes sin respaldo (RN-54). La operación registra fecha anterior, fecha nueva, motivo, usuario y timestamp en una auditoría visible en el historial del préstamo. El pago conserva monto, tipo, notas, préstamo y estado. |

## Requerimientos funcionales

### Bloque A — Dashboard y beneficiario

| ID | Requerimiento |
|---|---|
| RF-01 | El Dashboard muestra el filtro «Beneficiario» con las mismas opciones que Reportes: «Prestamista» y personas activas (`deleted_at is null`). |
| RF-02 | El filtro de beneficiario afecta únicamente la tabla «Cartera por beneficiario»; las tarjetas, los gráficos y «Próximos cobros» no cambian por su causa. |
| RF-03 | La cartera del Dashboard aplica moneda, rango de desembolso, personas, beneficiarios y estados con la semántica múltiple de RN-59. |
| RF-04 | La cartera del Dashboard muestra siempre como máximo 5 filas, ordenadas por `balance desc, beneficiary_id asc`, aun con filtros activos. |
| RF-05 | Con varios beneficiarios seleccionados, incluye las filas de cualquiera de ellos; «Prestamista» incluye las filas implícitas (`is_implicit = true`) y puede combinarse con personas. |
| RF-06 | Las tarjetas y gráficos del Dashboard siguen calculándose con `get_report_summary` usando moneda, fechas, personas y estados; «Próximos cobros» sigue consultando `v_loan_alerts` solo por moneda. |
| RF-07 | «Limpiar filtros» del Dashboard limpia fechas, personas, beneficiarios y estados, conserva la moneda y recarga tarjetas, gráficos, cartera y alertas. |
| RF-08 | Si la cartera no tiene filas por los filtros activos, muestra un mensaje de vacío acorde («No hay saldos por beneficiario con esos filtros.»). |

### Bloque B — Selects múltiples

| ID | Requerimiento |
|---|---|
| RF-09 | Los filtros de selección usan selección múltiple con chips visibles y búsqueda por texto en Persona y Beneficiario. |
| RF-10 | Dentro de un mismo filtro los valores se combinan con OR; entre filtros distintos, con AND. La selección vacía no aplica condición (todos). |
| RF-11 | No se ofrece una opción «Todos/Todas» en la lista. Sin selección se muestra el placeholder: «Todas» en Persona y «Todos» en Estado y Beneficiario. |
| RF-12 | Reportes y Dashboard ofrecen en Estado: Vigentes, Vencidos y Cancelados. Préstamos ofrece además Anulados. Personas ofrece Activas y Dadas de baja. |
| RF-13 | Personas inicia con «Activas» seleccionada y «Limpiar filtros» restablece «Activas». Las demás pantallas inician sin selección; «Limpiar filtros» deja las selecciones vacías (conservando la moneda en Dashboard/Reportes). |
| RF-14 | En Préstamos, la búsqueda y el rango de fechas se mantienen como filtros de valor único; Persona y Estado pasan a selección múltiple. |
| RF-15 | En Reportes, el filtro de beneficiario sigue aplicando solo a la tabla «Por beneficiario»; el filtro de personas y estados aplica a ambas tablas. |
| RF-16 | Los servicios consultan los listados con `.in` para arreglos y `.or` cuando se combinan «Prestamista» con personas; las fechas siguen con `gte`/`lte`. No se crean RPC para listados. |
| RF-17 | `get_report_summary` recibe `p_person_ids uuid[]` y `p_statuses text[]`; ambos vacíos o nulos equivalen a todos. Valida que los estados pertenezcan a `current`, `overdue` y `paid`; un valor inválido produce error de negocio. |
| RF-18 | Cambiar cualquier filtro vuelve a la página 1 y mantiene el comportamiento actual de esqueleto, vacío, error y «Reintentar». |

### Bloque C — Navegación fija

| ID | Requerimiento |
|---|---|
| RF-19 | En escritorio (desde 768 px), la cabecera y la barra lateral permanecen visibles aunque el contenido central sea largo; el scroll del documento no avanza. |
| RF-20 | Solo el contenido central (`<main>`) hace scroll vertical. La barra lateral mantiene su propia zona de navegación con scroll vertical cuando la altura de la ventana es insuficiente. |
| RF-21 | En móvil se conserva el menú lateral desplegable actual: hamburguesa, fondo, cierre al elegir un enlace, tecla Escape y retorno de foco. |
| RF-22 | El cambio es solo de estructura y clases semánticas; no altera colores, tipografía, radios ni espaciados definidos en `docs/UI_GUIDELINES.md`. |

### Bloque D — Columna «Fecha de Pago» y «Editar fecha de pago»

| ID | Requerimiento |
|---|---|
| RF-23 | `v_loan_interest_periods` expone al final `payment_id uuid` y `payment_date date`: el último pago de interés vigente que contribuyó al monto pagado del periodo, según FIFO y neto de devoluciones vigentes. Son `null` si el periodo no tiene interés pagado o su interés es 0.00. |
| RF-24 | El cronograma muestra la columna «Fecha de Pago» después de «Estado» y antes de «Acción». Muestra la fecha en formato local o `—` si es nula. |
| RF-25 | Para un periodo sin pago, con interés 0.00 o no iniciado no se muestra fecha ni botón. Para un periodo con pago parcial (incluido el periodo abierto con pago parcial) se muestra la fecha del último pago parcial y el botón. |
| RF-26 | El botón «Editar fecha de pago» aparece solo cuando `payment_id` no es nulo y el préstamo no está anulado ni eliminado (préstamos activos y cancelados). En préstamos anulados no se muestra. |
| RF-27 | Cuando el pago cubre varios periodos, el botón puede usarse desde cualquiera de ellos; el diálogo informa que el cambio afectará a todos los periodos cubiertos por ese pago y, tras guardar, todos muestran la nueva fecha. |
| RF-28 | El botón «Editar fecha de pago» convive en la celda «Acción» con «Pagar interés» cuando ambos corresponden al mismo periodo; se acomodan sin generar scroll horizontal en escritorio. |
| RF-29 | El diálogo «Editar fecha de pago» es modal, muestra la fecha actual, el monto y tipo del pago y los periodos afectados, y pide «Nueva fecha de pago» (obligatoria, no anterior al desembolso, no futura, distinta de la actual) y «Motivo» (obligatorio, sin espacios vacíos). |
| RF-30 | `update_payment_date(p_payment_id, p_new_date, p_reason)` exige sesión y propiedad, bloquea préstamo y pago, exige pago vigente de tipo Interés y préstamo activo o cancelado (no anulado ni eliminado), aplica RN-11, RN-38, fecha distinta, RN-07 v4 a la nueva fecha (sin capital pendiente, el monto no supera el interés pendiente) y la validación de devoluciones vigentes de RN-54. Cualquier fallo revierte todo. |
| RF-31 | La corrección actualiza solo `payments.payment_date`; el trigger `fn_payments_prevent_edit` sigue bloqueando cualquier otro cambio y solo permite modificar `payment_date` dentro de la RPC autorizada. |
| RF-32 | Cada corrección inserta una fila en `payment_date_changes` con `previous_date`, `new_date`, `reason`, `changed_by`, `changed_by_email`, `changed_at`, `loan_id` y `payment_id`. La tabla es de solo lectura para su propietario y no admite escritura directa. |
| RF-33 | `v_loan_movements` agrega el movimiento `payment_date_changed` con fecha anterior, fecha nueva, motivo, usuario y timestamp. El historial lo muestra como «Cambio de fecha de pago», con «Fecha de pago: anterior → nueva», «Motivo», «Usuario» y fecha y hora en `America/Lima`. No muestra monto ni acciones. |
| RF-34 | Tras guardar, se cierran el diálogo y se refrescan préstamo, cronograma, historial y beneficiarios; se muestra el toast «Fecha de pago actualizada» / «La fecha del pago se actualizó correctamente.». |
| RF-35 | Si un pago se anula, se devuelve prepagado o se registra otro pago, la fecha de los periodos se recalcula automáticamente al recargar el cronograma; no se guarda una fecha por periodo. |
| RF-36 | La auditoría permanece aunque el pago se anule después o el préstamo se elimine lógicamente; el historial de un préstamo eliminado sigue sin ser accesible desde la interfaz (RN-57). |

## Requerimientos no funcionales

- Migraciones versionadas `031` y `032`, posteriores a la `030`, con `notify pgrst, 'reload schema'` al final; sin modificar migraciones anteriores.
- RLS habilitado en `payment_date_changes`; `anon` sin acceso; escritura solo mediante RPC `security definer` con `search_path` fijo y verificación de `auth.uid()`.
- TypeScript estricto, sin `any`; modelos centralizados en `report.model.ts`, `loan.model.ts`, `person.model.ts` y `payment.model.ts`.
- La lógica financiera y la asignación de fechas viven en la base de datos; el frontend no recalcula fechas, saldos ni estados.
- Los listados usan filtros `in` de PostgREST (decenas de valores por selección, decisión M5); el resumen usa arreglos en la RPC.
- UI conforme a `docs/UI_GUIDELINES.md`: sin valores hexadecimales ni clases arbitrarias; foco visible, etiquetas asociadas, áreas táctiles de 44 px en móvil, estados de carga/vacío/error.
- No se registran documentos de identidad ni datos sensibles en logs o errores; el correo del usuario solo aparece en la auditoría visible para su propietario.
- Pruebas pgTAP, unitarias y e2e en verde, con `lint`, `build` y `format:check` correctos.

## Modelo de datos involucrado

| Objeto | Cambio |
|---|---|
| `get_report_summary` | Se reemplaza la firma `(text, date, date, uuid, text)` por `(text, date, date, uuid[], text[])`. Mismo resultado; filtros de personas y estados por arreglo. |
| `fn_loan_interest_period_payment_dates(p_loan_id)` | Nueva función `stable`, `security invoker`: devuelve `loan_id`, `period_index`, `payment_id`, `payment_date` del último pago de interés que aportó al monto pagado de cada periodo. |
| `v_loan_interest_periods` | Agrega al final `payment_id` y `payment_date`; conserva columnas, `security_invoker`, permisos y comentario. |
| `v_loan_alerts` | Sin cambios; sigue funcionando sobre la vista de periodos. |
| `payment_date_changes` | Nueva tabla de auditoría: `id`, `owner_id`, `loan_id`, `payment_id`, `previous_date`, `new_date`, `reason`, `changed_by`, `changed_by_email`, `changed_at`; RLS de solo lectura por propietario. |
| `fn_payments_prevent_edit` | Permite el cambio de `payment_date` solo cuando la RPC activa una marca local de transacción; mantiene el bloqueo del resto de campos y de pagos anulados. |
| `update_payment_date(p_payment_id, p_new_date, p_reason)` | Nueva RPC `security definer`; valida RN-09 v2, RN-11, RN-38, RN-07 v4 a la nueva fecha y RN-54; actualiza la fecha e inserta la auditoría. |
| `v_loan_movements` | Agrega al final `previous_payment_date`, `new_payment_date` y `changed_by_email`, y la rama `payment_date_changed` desde `payment_date_changes`. |
| Vistas de reportes, saldos y beneficiarios | Sin cambios de columnas ni de cálculo. |

## Diseño técnico

### Base de datos

1. **Migración 031 — `get_report_summary` con arreglos**
   - `drop function if exists public.get_report_summary(text, date, date, uuid, text)`.
   - Crear `public.get_report_summary(p_currency_code text, p_from date, p_to date, p_person_ids uuid[], p_statuses text[])` con los mismos retornos y cálculos.
   - Tratar `null` o arreglo vacío como sin filtro. Validar cada estado de `p_statuses` contra `current`, `overdue`, `paid` con error de negocio.
   - Conservar `security invoker`, `search_path = ''`, permisos de ejecución solo para `authenticated` y comentario actualizado.

2. **Migración 032 — fecha de pago del periodo y auditoría**
   - Crear `fn_loan_interest_period_payment_dates(p_loan_id uuid)`:
     - Admite `p_loan_id` nulo con el mismo criterio que `fn_loan_interest_core`: nulo procesa todos los préstamos visibles del usuario.
     - Obtener los periodos con `fn_loan_interest_periods(p_loan_id)` y los pagos de interés activos hasta `today()` desde `fn_loan_interest_core(p_loan_id, today())`, uniendo `payments` para `created_at`, ordenados por `payment_date, created_at, id`.
     - Calcular el recuperado total como suma de pagos de interés activos menos devoluciones activas (mismo criterio que `fn_loan_interest_periods`; las devoluciones recortan el extremo final del prepagado).
     - Recorrer los periodos por `loan_id` y `period_index` con su interés previo acumulado. Para cada periodo con `interest_paid > 0`, ubicar el pago cuyo rango acumulado contiene el punto `previous_interest + interest_paid`; si coincide con el borde final de un pago, ese pago es el que completa el periodo. Si `interest_paid = 0` o el interés es 0.00, devolver `null`.
     - Devolver una fila por periodo con `payment_id` y `payment_date`.
   - `create or replace view public.v_loan_interest_periods` agregando `payment_id` y `payment_date` al final mediante `left join` a `fn_loan_interest_period_payment_dates(null::uuid)` por `loan_id` y `period_index`; conservar `security_invoker` y permisos de lectura.
   - Crear tabla `payment_date_changes` con restricciones `new_date <> previous_date`, motivo no vacío y RLS de lectura por propietario; `revoke all` y `grant select` a `authenticated`; índices por `(loan_id, changed_at desc, id)` y `(owner_id, loan_id)`.
   - Ajustar `fn_payments_prevent_edit`: si `payment_date` cambia y la marca local `prestapunto.allow_payment_date_update` no vale `'on'`, rechazar; conservar el rechazo de cambios en los demás campos y de pagos anulados.
   - Crear `update_payment_date(p_payment_id uuid, p_new_date date, p_reason text) returns boolean`:
     - Validar sesión, motivo no vacío y fecha obligatoria.
     - Bloquear el préstamo y luego el pago del propietario (mismo orden que `void_payment`).
     - Exigir pago `active`, tipo `interest`, préstamo `status = 'active'` y `deleted_at is null` (incluye Vigente, Vencido y Cancelado; excluye Anulado y Eliminado).
     - Exigir `p_new_date <> payment_date`, `p_new_date >= disbursement_date` y `p_new_date <= today()`.
     - Capturar fecha anterior y correo del usuario desde `auth.users`; activar la marca local, actualizar solo `payment_date` y desactivar la marca.
     - Validar coherencia con la nueva fecha antes de insertar la auditoría: RN-07 v4 (si el capital pendiente a la nueva fecha es cero, el monto no supera el interés pendiente sin contar este pago) y RN-54 (para cada fecha de devolución vigente y para hoy, recalcular y rechazar si la suma de devoluciones vigentes hasta esa fecha supera el prepagado disponible con la misma fórmula de `register_interest_refund`). Cualquier rechazo revierte la actualización.
     - Insertar la fila de auditoría con fecha anterior, fecha nueva, motivo, usuario, correo y timestamp; `security definer`, `search_path = ''`, permisos solo para `authenticated`.
   - Recrear `v_loan_movements` agregando al final `previous_payment_date`, `new_payment_date`, `changed_by_email` y la rama `payment_date_changed` (union de `payment_date_changes` con `payments` y `catalogs`): `movement_id = change.id`, `movement_type = 'payment_date_changed'`, `movement_date = (changed_at at time zone 'America/Lima')::date`, `amount = null`, `notes = reason`, `payment_status = null`, `created_at = changed_at`, `payment_type_id = payment.payment_type_id`, `payment_type_name = catalogo.name`, fecha anterior/nueva y correo. Conservar columnas, orden y permisos.

### Frontend

1. **Bloque A/B — filtros**
   - `report.model.ts`: `ReportStatus = 'current' | 'overdue' | 'paid'`; `ReportFilters` usa `personIds: string[]`, `beneficiaryIds: string[]`, `statuses: ReportStatus[]`; actualizar `DEFAULT_REPORT_FILTERS` y `EMPTY_REPORT_SUMMARY` sin cambios.
   - `ReportFiltersStore`: clonar arreglos al guardar; `hasFilters` por longitudes; `clear()` deja `personIds`, `beneficiaryIds`, `statuses` vacíos, fechas nulas y conserva `currencyCode`.
   - `ReportFiltersComponent`: `p-multiselect` para Persona, Beneficiario y Estado con chips y búsqueda; sin opción «Todos/Todas»; placeholder según RF-11; `showBeneficiary` deja de usarse para ocultar en Dashboard (o pasa a `true` por defecto).
   - `ReportsService`: `.in` para personas/estados; lógica compartida para beneficiarios (`is_implicit = true` para «Prestamista», `.in('person_id', ...)` para personas y `.or(...)` si se combinan); `summary()` envía `p_person_ids` y `p_statuses`; `listBeneficiaryPortfolio(filters, limit = 5)` recibe todos los filtros; `listBeneficiaries()` y `list()` actualizados.
   - `DashboardComponent`: habilitar beneficiario; `load()` usa `summary(filters)`, `listAlerts(currencyCode)` y `listBeneficiaryPortfolio(filters, 5)`; mensaje de vacío de cartera según filtros.
   - `LoanFilters`/`LoanFinancialStatusFilter`: `financialStatuses: LoanFinancialStatus[]`, `personIds: string[]` (sin valor `all`); `LoansService.list` con `.in`; `LoansComponent` con `p-multiselect` de Estado (Vigentes, Vencidos, Cancelados, Anulados) y Persona (Todas como placeholder), página 1 al cambiar, limpiar deja vacíos.
   - `PersonFilters`/`PersonStatusFilter`: `statuses: PersonStatus[]` (`active`/`inactive`, sin `all`), inicial `['active']`; `PeopleService.list` con la lógica equivalente a activas/inactivas/ambas; `PeopleComponent` con `p-multiselect` (Activas, Dadas de baja), placeholder «Todas», limpiar y reinicio tras alta vuelven a `['active']`.

2. **Bloque C — layout**
   - `AppTopbarComponent`: la cabecera ocupa su altura en el flujo (`sticky top-0 shrink-0`) en lugar de `fixed` con relleno superior en el layout.
   - `AppLayoutComponent`: contenedor raíz de altura de viewport (`h-dvh`) con `overflow-hidden`; fila central `min-h-0 overflow-hidden`; `<main>` `min-h-0 flex-1 overflow-y-auto` y ancho mínimo cero.
   - `AppSidebarComponent`: `md:h-full min-h-0`; nav con `min-h-0 overflow-y-auto`; conservar overlay móvil, inert/aria-hidden, foco y Escape.

3. **Bloque D — cronograma, diálogo e historial**
   - `LoanInterestPeriod` agrega `payment_id: string | null` y `payment_date: string | null`; `LoansService.listInterestPeriods` los selecciona.
   - `LoanDetailDialogComponent`: columna «Fecha de Pago» después de «Estado»; celda de acción con «Pagar interés» y «Editar fecha de pago» (botón compacto `app-touch-mobile`, `severity="secondary"`, `[outlined]="true"`, `ariaLabel` con rango del periodo). Mostrar el botón según RF-26. Nuevo estado para el periodo/pago a editar.
   - Nuevo `PaymentDateEditDialogComponent` en `features/payments/components/`: recibe préstamo, periodo, resumen del pago (monto, tipo y fecha actual) y periodos afectados; usa `p-dialog` `app-dialog-sm`, `p-datepicker` con mínimo desembolso y máximo hoy (`appendTo="body"`), textarea de motivo, resumen del pago, aviso de periodos afectados si son más de uno, error inline y botones «Cancelar» / «Guardar cambios»; no envía peticiones si el formulario es inválido.
   - `openEditPaymentDate(period)` obtiene el resumen del pago con `PaymentsService.getPaymentSummary(period.payment_id)` (consulta `v_loan_movements` por `movement_id` y `movement_type = 'payment'`), arma los periodos afectados con el mismo `payment_id` y abre el diálogo; si la consulta falla muestra un error y no abre el diálogo.
   - `PaymentsService.updateDate(paymentId, input)` llama a `update_payment_date` y traduce errores a mensajes claros; `PaymentMovementType` agrega `payment_date_changed`; `PaymentMovement` agrega `previous_payment_date`, `new_payment_date`, `changed_by_email` y `amount: number | null`; `MOVEMENT_COLUMNS` incluye los campos nuevos; `PAYMENT_MOVEMENT_DISPLAY` agrega «Cambio de fecha de pago» y `movementStatusDisplay` devuelve `null` para ese tipo.
   - `loan-detail-dialog`: fila de historial específica para `payment_date_changed` con fecha anterior → nueva, motivo, usuario y fecha y hora; sin monto ni botones de anulación. Añadir `formatDateTime` con `America/Lima` y formato local `dd/MM/yyyy HH:mm` solo para este timestamp.
   - Tras guardar, reutilizar `afterPaymentChange('Fecha de pago actualizada', 'La fecha del pago se actualizó correctamente.')`.

## Interfaz

Pantallas involucradas: Dashboard, Reportes, Préstamos, Personas, detalle de préstamo (cronograma e historial) y nuevo diálogo «Editar fecha de pago».

- **Filtros múltiples:** `p-multiselect` fluidos, con chips y búsqueda donde aplica, label arriba, placeholder «Todas»/«Todos» y `ariaLabelledBy`/`inputId` consistentes con los filtros actuales. En móvil los controles ocupan el ancho disponible sin desbordar.
- **Dashboard:** filtro «Beneficiario» visible; la tabla «Cartera por beneficiario» conserva sus columnas y máximo 5 filas; mensaje de vacío según filtros activos. Estados de carga, vacío y error existentes se mantienen.
- **Navegación:** en escritorio la cabecera y la barra lateral quedan fijas y la barra lateral puede desplazar sus enlaces internamente; en móvil se mantiene el menú desplegable con overlay.
- **Cronograma:** columnas «Periodo», «Días», «Interés», «Pagado», «Pendiente», «Estado», «Fecha de Pago», «Acción». Fecha vacía como `—`. La celda de acción alinea sus botones a la derecha con salto de línea si hace falta y sin scroll horizontal en escritorio.
- **Diálogo «Editar fecha de pago»:** `app-dialog-sm`, resumen del pago (tipo, monto y fecha actual), campo «Nueva fecha de pago» con calendario, campo «Motivo», aviso cuando el pago cubre varios periodos, errores debajo de cada campo y error de servidor arriba de las acciones. Botón primario «Guardar cambios» con progreso y deshabilitado mientras guarda; «Cancelar» no envía peticiones.
- **Historial:** nueva fila «Cambio de fecha de pago» con etiqueta de tipo «Interés», texto «Fecha de pago: dd/mm/yyyy → dd/mm/yyyy», «Motivo: …», «Usuario: correo» y fecha y hora de la acción. Sin tag de estado, sin monto y sin acciones.
- **Microcopy:** «Fecha de Pago» (columna), «Editar fecha de pago» (botón y título del diálogo), «Nueva fecha de pago», «Motivo», «Guardar cambios», «Fecha de pago actualizada» / «La fecha del pago se actualizó correctamente.». Errores de fecha: «La fecha de pago es obligatoria.», «La fecha de pago no puede ser anterior al desembolso.», «La fecha de pago no puede ser futura.» y «La nueva fecha debe ser diferente a la actual.».
- **Actualización normativa:** `docs/UI_GUIDELINES.md` incorporará el patrón de `p-multiselect`, el filtro de beneficiario en Dashboard, la navegación fija, la columna/edición de fecha y la excepción de fecha y hora para el timestamp de auditoría.

## Criterios de aceptación

1. **Dado** el Dashboard con una moneda y datos, **cuando** se selecciona un beneficiario, **entonces** solo cambia la tabla «Cartera por beneficiario», que muestra hasta 5 filas del beneficiario; tarjetas, gráficos y «Próximos cobros» no cambian. **Cuando** se combinan fechas, personas, beneficiarios y estados, **entonces** la cartera aplica todos los filtros con AND entre ellos y OR dentro de cada uno.
2. **Dado** el filtro «Beneficiario» del Dashboard, **cuando** se abre, **entonces** ofrece «Prestamista» y personas activas, sin opción «Todos»; seleccionar «Prestamista» y una persona devuelve filas de ambos.
3. **Dado** Reportes, Préstamos, Personas o Dashboard, **cuando** se seleccionan varios valores de un filtro, **entonces** se muestran chips y los resultados incluyen cualquiera de los valores; al quitar todos se muestran todos y aparece el placeholder. No existe opción «Todos/Todas» dentro de la lista.
4. **Dado** Personas, **cuando** se abre por primera vez, **entonces** el estado muestra «Activas» seleccionado; al seleccionar «Dadas de baja» o vaciar el filtro se muestran las personas correspondientes y «Limpiar filtros» vuelve a «Activas».
5. **Dado** Préstamos, **cuando** se abre el filtro Estado, **entonces** ofrece Vigentes, Vencidos, Cancelados y Anulados; en Reportes y Dashboard ofrece solo Vigentes, Vencidos y Cancelados.
6. **Dado** un préstamo con pagos, **cuando** se consultan los listados con varios valores, **entonces** las peticiones usan filtros `in` (o `or` al combinar «Prestamista» con personas) y `get_report_summary` recibe arreglos; ningún listado llama a una RPC nueva.
7. **Dado** una pantalla con contenido largo en escritorio, **cuando** se hace scroll, **entonces** solo se desplaza el contenido central, la cabecera y la barra lateral siguen visibles y el documento no hace scroll. Con la ventana baja, la barra lateral desplaza su navegación internamente. En móvil el menú desplegable funciona como antes.
8. **Dado** un préstamo con interés 0.00 o un periodo sin pagos, **cuando** se abre el cronograma, **entonces** la columna «Fecha de Pago» muestra `—` y no hay botón «Editar fecha de pago».
9. **Dado** un periodo pagado con varios pagos, **cuando** se consulta el cronograma, **entonces** muestra la fecha del último pago que lo completó; si es parcial, muestra la del último pago parcial; si está cubierto por prepagado, la del pago que lo cubre; si el pago cubre varios periodos, todos muestran la misma fecha.
10. **Dado** un pago anulado, una devolución o un pago nuevo, **cuando** se recarga el cronograma, **entonces** la fecha del periodo se recalcula desde la base sin guardar fechas por periodo.
11. **Dado** un préstamo activo o cancelado con un pago de interés en un periodo, **cuando** se pulsa «Editar fecha de pago», **entonces** se abre el diálogo con la fecha actual y los campos de nueva fecha y motivo; con fecha vacía, anterior al desembolso, futura, igual a la actual o motivo vacío no envía peticiones y muestra el error correspondiente.
12. **Dado** el diálogo completado con datos válidos, **cuando** se guarda, **entonces** se actualiza `payments.payment_date`, se registra la auditoría con fechas, motivo, usuario y timestamp, se refrescan préstamo, cronograma, historial y beneficiarios, se muestran el toast de éxito y la nueva fecha en todos los periodos cubiertos, y el historial muestra «Cambio de fecha de pago» con los datos de auditoría.
13. **Dado** un préstamo anulado o un pago anulado, **cuando** se consulta el cronograma, **entonces** no se ofrece «Editar fecha de pago». **Dado** un pago de capital, un pago de interés anulado o un préstamo anulado/eliminado, **cuando** se invoca `update_payment_date`, **entonces** la base rechaza la operación y no deja cambios ni auditoría.
14. **Dado** un préstamo con devoluciones vigentes, **cuando** la nueva fecha dejaría una devolución sin respaldo, **entonces** la RPC rechaza con mensaje de negocio y revierte fecha y auditoría. **Dado** un préstamo cancelado sin devoluciones afectadas, **entonces** la corrección se permite. **Dado** que a la nueva fecha ya no hay capital pendiente y el monto del pago supera el interés pendiente, **entonces** la RPC rechaza por RN-07 v4 sin cambios.
15. **Dado** un cambio de fecha ya auditado, **cuando** se intenta escribir directamente en `payment_date_changes` o actualizar `payments` fuera de la RPC, **entonces** los permisos o el trigger lo impiden; otro usuario no puede leer la auditoría.

## Casos de prueba

| Capa | CP | Caso | Qué verifica |
|---|---|---|---|
| pgTAP | CP-223 | `get_report_summary` con arreglos | Varias personas y estados con OR/AND; arreglos vacíos/nulos equivalen a todos; estado inválido devuelve error; importes y conteos no cambian. |
| pgTAP | CP-224 | Fecha de pago por periodo | Periodo pagado con varios pagos muestra el último que completó; parcial muestra el último parcial; sin pago o interés 0.00 devuelve `null`; prepagado muestra el pago que lo cubre; pago compartido repite fecha; anular pago o devolución recalcula. |
| pgTAP | CP-225 | `update_payment_date` exitoso | Cambia solo `payment_date`, inserta auditoría, agrega fila `payment_date_changed` al historial con anterior/nueva/motivo/usuario/timestamp, conserva monto/tipo/notas y permite préstamo cancelado. |
| pgTAP | CP-226 | `update_payment_date` rechazos y rollback | Motivo vacío, fecha nula/igual/anterior al desembolso/futura, pago de capital, pago anulado, préstamo anulado o eliminado, pago que queda fuera de RN-07 v4 a la nueva fecha y devolución vigente sin respaldo: error y sin cambios ni auditoría. Trigger bloquea `payment_date` fuera de la RPC. |
| pgTAP | CP-227 | RLS y permisos de auditoría | Propietario lee su auditoría; otro usuario no; `anon` sin acceso; `authenticated` no puede insertar, actualizar ni borrar directamente en `payment_date_changes`. |
| Unitarias | — | Modelos, store y filtros | Defaults, `hasFilters`, limpieza, selección múltiple, placeholders, chips, página 1 y estados de Personas (`['active']`). |
| Unitarias | — | Servicios | `ReportsService` con `.in`/`.or` y arreglos en `summary`; `listBeneficiaryPortfolio` con todos los filtros y límite 5; `LoansService` y `PeopleService` con arreglos; `PaymentsService.updateDate` y traducción de errores. |
| Unitarias | — | Cronograma, diálogo e historial | Render de «Fecha de Pago» y botón según `payment_id`/estado del préstamo; validaciones del diálogo; aviso de pago compartido; fila `payment_date_changed` con formato de fecha y hora; `movementStatusDisplay` devuelve `null` para auditoría. |
| E2E | CP-228 | Dashboard y beneficiario | Filtro visible; aplicar beneficiario solo afecta la cartera; combinar fechas/persona/estado/beneficiario; máximo 5 filas; «Prestamista» + persona. |
| E2E | CP-229 | Selects múltiples | Multi-selección y chips en Dashboard, Reportes, Préstamos y Personas; OR/AND; vacío = todos; placeholders; Personas inicia en Activas; limpiar filtros; peticiones con `in`. |
| E2E | CP-230 | Navegación fija | En escritorio el scroll mueve solo `<main>`; cabecera y sidebar visibles; sidebar con scroll propio en ventana baja; en móvil el menú desplegable conserva su comportamiento. |
| E2E | CP-231 | Cronograma con fechas | Columna en la posición indicada; fechas en pagado/parcial/prepagado; `—` en impago y 0.00; botón solo en activos/cancelados con pago; convive con «Pagar interés». |
| E2E | CP-232 | Editar fecha de pago | Validaciones sin peticiones; guardado actualiza fecha, cronograma, historial y toast; pago compartido muestra aviso y actualiza todos los periodos; error de servidor se muestra en el diálogo. |
| E2E | CP-233 | Historial de auditoría | La fila «Cambio de fecha de pago» muestra anterior → nueva, motivo, usuario y fecha y hora, sin monto ni acciones; se conserva tras anular el pago. |

## Preguntas abiertas

Ninguna. Decisiones aprobadas por el usuario el 2026-12-27:

| ID | Pregunta | Decisión |
|---|---|---|
| D1 | Alcance del filtro de beneficiario en Dashboard | Solo a la tabla «Cartera por beneficiario»; tarjetas y alertas no cambian. |
| D2 | Filtros que respeta la cartera del Dashboard | Todos: moneda, fechas, persona, beneficiario y estado. |
| D3 | Filas de la cartera del Dashboard | Mantener siempre el límite de 5. |
| D4 | Opciones del filtro de beneficiario | Personas activas y «Prestamista», igual que Reportes. |
| M1 | Semántica de selects múltiples | OR dentro de cada filtro, AND entre filtros; vacío = todos. |
| M2 | Representación de «Todos/Todas» | Sin opción en la lista; placeholder cuando la selección está vacía. |
| M3 | Valores iniciales | Personas inicia en «Activas»; Préstamos, Reportes y Dashboard inician sin filtro. |
| M4 | Opciones de Estado | Préstamos: Vigentes, Vencidos, Cancelados y Anulados. Reportes y Dashboard: Vigentes, Vencidos y Cancelados. |
| M5 | Volumen de selección | Decenas como máximo; filtros `in` de PostgREST. |
| N1 | Comportamiento de navegación | Solo el contenido central hace scroll; cabecera y barra lateral siempre visibles en escritorio; menú móvil actual. |
| N2 | Scroll de la barra lateral | La navegación lateral tiene scroll propio si la ventana es baja. |
| S1 | Fecha mostrada en periodo pagado | Fecha del último pago que completó el periodo, calculada por FIFO. |
| S2 | Fecha mostrada en periodo parcial | Fecha del último pago parcial recibido. |
| S3 | Fecha mostrada en periodo prepagado | Fecha del pago que generó el prepagado. |
| S4 | Posición de la columna | Después de «Estado», antes de «Acción». |
| S5 | Origen y recálculo de la fecha | Es el mismo `payment_date` registrado en «Registrar Pago»; se calcula automáticamente desde los pagos vigentes y se recalcula si cambian pagos, devoluciones o anulaciones. |
| P1 | Excepción a RN-09 | Sí, solo para `payment_date` de un pago de interés vigente; no se edita ningún otro campo. |
| P2 | Pago que se edita con varios pagos | El último pago que completó el periodo aunque haya varios. |
| P3 | Préstamos permitidos | Activos y cancelados; nunca anulados ni eliminados. |
| P4 | Motivo y auditoría | Motivo obligatorio y auditoría con fecha anterior, fecha nueva, motivo, usuario y timestamp, visible en el historial. |
| P5 | Validaciones de la nueva fecha | RN-11, RN-38, fecha distinta y rechazo si deja devoluciones vigentes sin respaldo o cualquier inconsistencia. |
| P6 | Periodo con pago parcial | Sí muestra el botón; edita la fecha del último pago parcial recibido. |
| P7 | Pago que cubre varios periodos | Se permite editar; la nueva fecha se muestra en todos los periodos que el pago cubre. |
| — | Periodo con interés 0.00 | Sin fecha y sin botón. |
