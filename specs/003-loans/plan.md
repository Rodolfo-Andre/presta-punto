# Plan 003: Loans

## Enfoque técnico

La spec se implementa en tres bloques, en este orden:

1. **Decisiones:** PA-01 a PA-15 están resueltas y la spec está aprobada. Se actualizaron `docs/BUSINESS_RULES.md` (RN-19 a RN-23), `docs/DATA_MODEL.md` y `docs/UI_GUIDELINES.md` con las decisiones que afectan reglas, modelo y patrones de interfaz.
2. **Backend (`backend-supabase`):** migración 015 con los triggers de alta y edición de préstamos, la corrección de concurrencia QA-12, la vista de listado y las pruebas pgTAP. No se reescriben las migraciones 001 a 014.
3. **Frontend (`frontend`):** modelo, servicio y componentes de la funcionalidad Préstamos; se reemplaza el componente placeholder de `web/src/app/features/loans/`.

La autoridad de las reglas es la base de datos. El frontend valida para la experiencia de usuario, traduce errores y presenta los importes y estados que calcula la base de datos.

## Cambios en base de datos (migraciones, RLS, funciones)

### Migración 015 — `20261110000015_015_loans_rules.sql`

Numeración a confirmar al implementar. Contenido previsto:

| # | Cambio | Motivo |
|---|---|---|
| 1 | Trigger de alta en `loans` que fuerza `owner_id = auth.uid()`, `status = 'active'`, `void_reason` y `voided_at` nulos, `updated_at`, y normaliza la descripción (recorte y vacío a `null`). Rechaza personas dadas de baja y desembolsos futuros comparando con `today()` (RN-19). | Consistencia de la fila y evitar altas con estado, anulación o fechas inválidas. |
| 2 | Reemplazo de `fn_loans_validate_ownership` para que la comprobación de la persona tome un bloqueo compartido (`for share`) de su fila antes de verificar `deleted_at` (solo en el alta) y la propiedad; los catálogos deben estar activos al crear. | Corrige QA-12: serializa el alta del préstamo con la baja de la persona. |
| 3 | Reemplazo de `fn_people_enforce_rules` (migración 013) para que la baja de la persona bloquee su fila (`for update`) antes de comprobar RN-15. | Cierra la carrera por el otro lado: la baja espera al alta y luego ve el préstamo. |
| 4 | Ajuste de `fn_loans_enforce_update_rules` para bloquear la fila del préstamo antes de contar pagos vigentes, rechazar un desembolso futuro al editar (RN-19) y normalizar la descripción como en el alta. | Evita que una edición concurrente con `register_payment` cambie monto o tasa después de que exista un pago (RN-13); mantiene la coherencia de fechas y textos. |
| 5 | Rechazo de cambio de `person_id` en un préstamo existente (RN-20). | Persona inmutable y trazabilidad. |
| 6 | Rechazo de una edición de `due_date` a una fecha anterior a un pago vigente (RN-21). Va en trigger porque depende de otra tabla; los pagos posteriores al vencimiento siguen permitidos. | Cronología coherente entre pagos y vencimiento sin impedir cobrar préstamos vencidos. |
| 7 | Vista `v_loans_overview` con `security_invoker = true`, construida sobre `v_loan_balances`, que añade nombre y apellidos de la persona, documento (solo para búsqueda), código y nombre de moneda y modalidad, y el número y la fecha del último pago vigente. | Listado con una sola consulta, búsqueda y filtros en el servidor, sin duplicar cálculos. El número de pagos vigentes permite deshabilitar RN-13/RN-14 y la fecha del último pago permite validar RN-21 en el formulario sin que el cliente infiera estados. |
| 8 | Índice por `owner_id` y fecha de desembolso descendente con `id` como desempate (PA-13). | Orden por defecto y paginación estables. Se conserva el índice existente por vencimiento. |
| 9 | `select` de la vista para `authenticated`; sin acceso para `anon` y sin escritura. | Mismos privilegios mínimos que el resto del esquema. |
| 10 | Sin restricción de unicidad por persona (RN-22). | Varios préstamos activos por persona están permitidos. |

Notas de diseño:

- **Sin RPC nueva de alta.** El alta sigue siendo un `insert` con RLS y triggers; el interés lo calcula la columna generada. Una RPC `create_loan` sería una alternativa, pero duplicaría la validación del trigger y no aporta nada que el bloqueo de fila no resuelva.
- **`void_loan` se reutiliza sin cambios**; las validaciones nuevas de fecha límite van en el trigger de edición.
- **No se toca `v_loan_balances`**: sigue siendo la única fuente de importes y estados.
- **Pagos vigentes en la vista:** `v_loans_overview` expone `active_payments_count` y `latest_active_payment_date` para que la interfaz aplique RN-13, RN-14 y RN-21 sin consultar pagos ni inferir estados.
- **No se añaden políticas `DELETE`** ni se conceden privilegios de escritura sobre la vista.
- **Modalidad informativa (RN-23):** no se añaden reglas que limiten pagos por modalidad ni cálculos de vencimiento asociados.
- **Moneda PEN:** solo se lee el catálogo; la interfaz no permite cambiarla en el MVP.

### Corrección de QA-12 (concurrencia persona ↔ préstamo)

Situación actual:

- El trigger de `loans` comprueba que la persona existe, es del usuario y no está dada de baja, sin bloquearla.
- La baja de la persona comprueba que no haya préstamos con saldo, sin bloquear una coordinación con el alta.

Ambas comprobaciones pueden ejecutarse antes de que la otra transacción confirme, y las dos terminan bien: la persona queda dada de baja y el préstamo creado.

Enfoque aprobado:

| Paso | Quién | Acción |
|---|---|---|
| 1 | Alta del préstamo | El trigger de propiedad selecciona la persona con `for share` y verifica `deleted_at is null`. El bloqueo compartido entra en conflicto con la actualización de la fila de la persona. |
| 2 | Baja de la persona | El trigger de baja toma `for update` de la fila de la persona antes de contar préstamos con saldo. |
| 3 | Ambas | Se serializan sobre la misma fila: si la baja confirma primero, el alta ve `deleted_at` no nulo y falla; si el alta confirma primero, la baja ve el préstamo y falla por RN-15. |

Detalle importante: **`for key share` no es suficiente** en este caso. La baja modifica `deleted_at`, que no es una columna de la clave; esa actualización toma un bloqueo `for no key update`, que no conflictúa con `for key share`. Por eso el alta debe usar `for share` o `for update`. Se recomienda `for share` para no bloquear otras lecturas.

La baja de la persona debe tomar el bloqueo dentro del trigger, no confiar en el bloqueo implícito del `UPDATE`: los triggers `before update` se ejecutan antes de que la fila quede bloqueada por la actualización.

**Corrección de la revisión (016).** RN-15 solo se evalúa en el alta: la persona de un préstamo existente es inmutable (RN-20), así que editar descripción, fecha límite o modalidad de un préstamo de una persona dada de baja debe seguir permitido. Los catálogos de moneda y modalidad deben estar activos al crear el préstamo; al editar se permite conservar uno desactivado para no bloquear préstamos históricos.

El mismo patrón se aplica a la edición de RN-13: el trigger de `loans` bloquea la fila del préstamo antes de contar pagos, igual que hace `register_payment`, para que una edición concurrente no se cuele entre el conteo y la escritura.

### Pruebas pgTAP

- Nuevo `supabase/tests/loans.sql`, ejecutable pegando el archivo en el SQL Editor (sin metacomandos de `psql`), con `plan(N)`.
- Cobertura mínima: CP-01 a CP-28 (reglas, RLS, permisos, estados y vista).
- Concurrencia CP-29 y CP-30: si el proyecto no tiene `dblink`, se documenta un guion con dos sesiones `psql` en `supabase/README.md`; no se simula con una sola sesión porque el objetivo es probar el bloqueo real.
- Datos de prueba con usuarios sintéticos; sin documentos reales en mensajes ni logs.

### Tipos

- Si el proyecto ya usa `database.types.ts`, regenerarlo tras aplicar la 015.
- Si no existe, declarar los tipos manuales alineados con la vista y la tabla, y mantener la deuda QA-10 de la spec 002.

## Cambios en frontend (componentes, servicios, rutas)

### Estructura

```
web/src/app/features/loans/
  loans.component.ts                 ← listado, búsqueda, filtros, paginación y estados
  loans.service.ts                   ← consultas, mutaciones y traducción de errores
  loan.model.ts                      ← Loan, LoanDetail, LoanInput, LoanFilters, LoanPage
  loan-form-dialog.component.ts      ← alta y edición
  loan-detail-dialog.component.ts    ← resumen, datos y acciones
  loan-void-dialog.component.ts      ← confirmación y motivo
  loan-form.validators.ts            ← validadores puros del formulario
  loan-form.validators.spec.ts
  loans.service.spec.ts
```

### Modelo

| Tipo | Campos principales |
|---|---|
| `Loan` | `id`, `person_id`, `person_full_name`, `amount`, `interest_rate`, `interest_amount`, `total_due`, `paid_amount`, `balance`, `disbursement_date`, `due_date`, `description`, `status`, `financial_status`, `currency_code`, `payment_modality_code`, `active_payments_count`, `latest_active_payment_date`, `void_reason`, `voided_at`, `created_at`, `updated_at` |
| `LoanInput` | `person_id`, `amount`, `currency_id`, `interest_rate`, `disbursement_date`, `due_date`, `payment_modality_id`, `description` |
| `LoanFilters` | `search`, `financialStatus`, `personId`, `disbursementFrom`, `disbursementTo`, `page`, `pageSize`, `sortField`, `sortOrder` |
| `LoanPage` | `rows`, `total` |

- `financial_status` se tipa como unión `'current' | 'overdue' | 'paid' | 'voided'`.
- `status` se tipa como `'active' | 'voided'`.
- Los tipos no incluyen `any` ni campos calculados localmente.

### Servicio

| Método | Comportamiento |
|---|---|
| `list(filters)` | Consulta `v_loans_overview` con `count: 'exact'`, filtros, orden y `range()`. |
| `getById(id)` | Detalle desde `v_loans_overview`; `null` si no existe o RLS lo oculta. |
| `create(input)` | `insert` en `loans`; normaliza descripción vacía a `null`; no envía interés ni total. |
| `update(id, input)` | `update` con `.eq('id').eq('status', 'active').select('id').maybeSingle()`; error si no afecta filas. |
| `void(id, reason)` | `rpc('void_loan', { p_loan_id, p_reason })`; no hace `update` directo. |
| `listPeople()` | Personas activas (`deleted_at is null`), ordenadas por apellidos y nombre. |
| `listCurrencies()` / `listPaymentModalities()` | Catálogos activos por tipo y `sort_order`; en el MVP la moneda es PEN. |

- La búsqueda se sanea igual que en Personas (recorte, límite de longitud y eliminación de caracteres que rompen PostgREST).
- Orden por defecto por fecha de desembolso descendente, siempre con `id` como desempate.
- Los errores se traducen sin detalles técnicos:
  - `23514` de monto, tasa o fechas → mensaje del campo correspondiente.
  - `P0001` de RN-13 → "Con pagos vigentes no se pueden modificar monto, tasa, moneda ni fecha de desembolso."
  - `P0001` de RN-14 → "No se puede anular: el préstamo tiene pagos vigentes."
  - Persona dada de baja → "La persona está dada de baja y no puede recibir préstamos."
  - `42501` → "No tienes permiso para realizar esta acción."
  - Resto → "No se pudo guardar el préstamo. Inténtalo de nuevo."
- No se registra el documento de identidad en logs ni en mensajes.

### Componentes

| Archivo | Responsabilidad |
|---|---|
| `loans.component.ts` | Señales de filas, total, carga, error y filtros; búsqueda con retardo; tabla lazy; menú de fila; apertura de diálogos; toasts. |
| `loan-form-dialog.component.ts` | Formulario reactivo tipado para alta y edición; persona de solo lectura en edición; moneda PEN de solo lectura; desembolso no futuro; fecha límite sujeta a RN-12 y RN-21; campos deshabilitados según RN-13; foco al primer error; bloqueo del cierre mientras guarda. |
| `loan-detail-dialog.component.ts` | Resumen financiero, datos, estado, anulación y acciones. |
| `loan-void-dialog.component.ts` | Confirmación, motivo obligatorio y llamada a `void_loan`. |

- `p-table` en modo servidor (`[lazy]="true"`, `[totalRecords]`, `(onLazyLoad)`), `p-skeleton`, `p-tag`, `p-menu`, `p-dialog`, `p-select`, `p-datepicker`, `p-inputnumber`, `p-textarea`, `p-button` y `p-toast`.
- El formulario usa `p-inputnumber` para monto y tasa; la tasa se muestra con `%` y hasta 2 decimales. El monto no se formatea como moneda mientras se escribe.
- Fechas: se envían como `YYYY-MM-DD` y se construyen como fecha local para evitar el desplazamiento de un día por UTC. La presentación usa `DatePipe` con `es-PE`.
- Montos: `Intl.NumberFormat` con `es-PE`, 2 decimales y moneda visible; alineación a la derecha y cifras tabulares.
- Estados: mapa `financial_status` → etiqueta, severidad e icono de PrimeNG. `voided` usa gris/secondary; nunca solo color.
- "Anular" se deshabilita con una explicación cuando el préstamo tiene pagos vigentes (PA-11).
- El detalle se abre en diálogo, igual que en Personas; si la 004 necesita una página propia para registrar pagos, se migra en esa spec.
- El listado y el detalle se refrescan después de crear, editar o anular.
- La pantalla implementa carga, vacío, error y operación en curso.
- Si no hay personas activas, el alta muestra un aviso con enlace a Personas.

### Rutas

- Se mantiene `/loans` con carga diferida.
- No se añade una ruta de detalle en esta spec; el detalle va en diálogo.
- El enlace desde el detalle de una persona a sus préstamos queda para cuando se decida en una spec posterior; no se modifica la spec 002.

### Pruebas unitarias

- `loans.service.spec.ts`: construcción de filtros, saneamiento de búsqueda, orden, rango, normalización de la descripción, traducción de errores y `void` por RPC.
- `loan-form.validators.spec.ts`: monto, tasa 0 y límites, fechas, persona obligatoria y campos bloqueados por RN-13.
- No se prueban cálculos financieros en el cliente porque no existen.

## Riesgos y dependencias

| Riesgo / dependencia | Mitigación |
|---|---|
| QA-12 sigue abierto hasta aplicar la 015; el alta de préstamos no debe implementarse antes. | La 015 es el primer entregable del backend y las pruebas de concurrencia son obligatorias. |
| Cambiar `fn_people_enforce_rules` en la 015 puede divergir de la 013. | Se reemplaza con la misma lógica más el bloqueo, se documenta la sustitución y se repiten los pgTAP de personas. |
| `for key share` no serializa con la baja; usarlo daría falsa seguridad. | El plan fija `for share` en el alta y `for update` en la baja, con prueba de dos sesiones. |
| Una edición concurrente con un pago puede saltarse RN-13. | El trigger de edición bloquea la fila del préstamo antes de contar pagos. |
| Filtrar por estado financiero derivado no usa un índice directo. | Índice por propietario y desembolso; medir con el volumen real y ajustar si hace falta. |
| El listado necesita nombre de persona y catálogos; PostgREST no embebe relaciones desde una vista. | La vista `v_loans_overview` resuelve el join y el conteo en el servidor. |
| La vista expone el documento para búsqueda. | No se muestra como columna, no se registra en logs y RLS sigue limitando al propietario. |
| La validación de fecha de desembolso no futura depende de `today()`, no de un `CHECK`. | Se implementa en el trigger de alta y se prueba con pgTAP usando fechas relativas a `today()`. |
| Dependencia de la spec 004 para pagos y de la 005 para reportes. | Esta spec no registra pagos ni agrega indicadores; el saldo y el estado se leen de la base de datos. |
| Los tipos generados de Supabase siguen pendientes (QA-10 de 002). | Se regeneran si es posible; si no, tipos manuales alineados y deuda anotada. |
| Las pruebas de concurrencia requieren dos sesiones. | Guion documentado con `psql`; no se finge la concurrencia en una sola sesión. |
