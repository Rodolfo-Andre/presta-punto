# Modelo de datos — PrestaPunto

**Estado:** Aprobado
**Ubicación en el repo:** `docs/DATA_MODEL.md`
**Base:** Supabase en la nube (PostgreSQL 15 o superior). Las reglas citadas (RN-xx) están en `docs/BUSINESS_RULES.md`.

## 1. Principios

- Tablas, columnas, vistas y funciones en inglés y `snake_case`. El glosario español-inglés está en `docs/BUSINESS_RULES.md`, sección 2.
- El saldo y los estados financieros se **derivan** de los datos, nunca se guardan (RN-03).
- Pagos y préstamos no se borran físicamente: los pagos y préstamos activos se anulan (`voided`) y los préstamos anulados admiten baja lógica (`deleted_at`, RN-57).
- Todas las tablas de negocio llevan `owner_id` (referencia a `auth.users`) y RLS.
- No hay tabla `profiles` en el MVP: con un solo usuario y un solo rol no hace falta.
- El historial de movimientos de un préstamo es una **vista**, no una tabla.

## 2. Relaciones

```
auth.users 1───* people 1───* loans 1───* payments
catalog_types 1───* catalogs
catalogs ──(currency, payment_modality)──> loans
catalogs ──(document_type)───────────────> people
```

## 3. Tablas

> Las columnas de `loans` y las vistas de esta sección y de las secciones 4 a 7 describen el modelo previo a las specs 009 y 010. Los cambios vigentes están en las secciones 11 a 16.

### 3.1 `catalog_types` (tipos extensibles)

| Columna | Tipo | Notas |
|---|---|---|
| code | text PK | Identificador estable: `currency`, `payment_modality`, `document_type` |
| name | text | Nombre visible |
| description | text null | Ayuda breve para la interfaz |
| sort_order | int | Orden en filtros y formularios |
| is_active | boolean | Un tipo inactivo no admite altas nuevas |
| created_at, updated_at | timestamptz | Auditoría |

Se mantiene por migraciones/seed; la interfaz solo la lee. Añadir un tipo es una fila más el desarrollo que consume sus metadatos (ADR 0010). RLS: `select` para `authenticated`, sin escritura para usuarios.

### 3.2 `catalogs` (desplegables informativos)

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid null | `null` = catálogo del sistema (solo lectura); con valor = creado por el usuario. Default `auth.uid()` |
| type | text | FK a `catalog_types(code)` |
| code | text | Estable e inmutable después del alta (ej. `free_payment`, `single_payment`) |
| name | text | Texto visible y editable |
| sort_order | int | Orden en el desplegable |
| is_active | boolean | Oculta sin borrar; se puede reactivar |
| is_system | boolean | Las filas de sistema no se editan |
| metadata | jsonb | Campos específicos del tipo (ej. `{"symbol":"S/"}` o `{"length":8,"numeric":true}`) |

Restricciones: `unique nulls not distinct (type, code, owner_id)` y `unique (id, type)` (se usa en las claves foráneas compuestas, sección 4).

El trigger `trg_catalogs_enforce_rules` (migración 019) recorta textos, valida el tipo activo y los metadatos, impide cambiar `type`, `code`, `owner_id` o `is_system`, bloquea la edición de catálogos del sistema y bloquea la desactivación cuando hay préstamos o personas que lo referencian (RN-24). Los catálogos no tienen `DELETE` para `authenticated`.

### 3.3 `people`

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid | FK a `auth.users`, RLS |
| first_name, last_name | text | Obligatorios |
| document_type_id | uuid null | FK compuesta a `catalogs` (tipo `document_type`) |
| document_number | text null | Sensible (RN-16) |
| phone, email, address | text null | Contacto |
| notes | text null | |
| is_active | boolean | Reflejo de `deleted_at`: activa ⇔ `deleted_at is null` |
| deleted_at | timestamptz null | Baja lógica (RN-15) |
| deleted_reason | text null | Obligatorio si `deleted_at` no es nulo (RN-15) |
| created_at, updated_at | timestamptz | |

Restricciones: `is_active = (deleted_at is null)`; `deleted_reason` no vacío cuando hay baja; `document_number` con `document_type_id` obligatorio y validado por el trigger `trg_people_validate_document_format` según `metadata.length` y `metadata.numeric` del tipo (`DNI` = 8 dígitos numéricos); email con formato estándar (máximo 254 caracteres); teléfono de 6 a 20 caracteres con dígitos, `+`, espacios, guiones y paréntesis y al menos 6 dígitos (RN-18). Los textos vacíos se guardan como `null`.

El trigger `trg_people_enforce_rules` (creado en la 013 y reemplazado en la 015) recorta espacios, convierte textos vacíos en `null`, fuerza `owner_id = auth.uid()` en el alta, fija `updated_at`, mantiene `is_active` como reflejo de `deleted_at`, impide modificar una persona dada de baja y bloquea la baja con préstamos activos con saldo (RN-15). La baja exige `deleted_reason`, fija `deleted_at` en el servidor y toma un bloqueo exclusivo de la fila antes de comprobar RN-15 para serializarse con el alta de préstamos (QA-12).

Único parcial: `(owner_id, document_type_id, document_number)` con `nulls not distinct`, donde `document_number is not null` y `deleted_at` es nulo (RN-16).

### 3.4 `loans`

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid | RLS |
| person_id | uuid | FK a `people` (prestatario); inmutable después del alta (RN-20) |
| amount | numeric(14,2) | `> 0` |
| currency_id | uuid | FK compuesta a `catalogs` (tipo `currency`) |
| interest_type_id | uuid | FK compuesta a `catalogs` (tipo `interest_type`): `percentage` o `fixed_amount` (RN-25) |
| interest_type_catalog_type | text | `CHECK (interest_type_catalog_type = 'interest_type')` |
| interest_rate | numeric(5,2) null | `0 a 100` (RN-05); obligatoria solo con tipo `percentage` (RN-25) |
| fixed_interest_amount | numeric(14,2) null | `> 0`; obligatorio solo con tipo `fixed_amount` (RN-25) |
| interest_amount | numeric(14,2) | **Columna generada**: `coalesce(round(amount * interest_rate / 100.0, 2), fixed_interest_amount)` (RN-01) |
| disbursement_date | date | No futura en el alta ni en la edición (RN-19), validada por trigger |
| due_date | date null | Opcional; `CHECK (due_date is null or due_date >= disbursement_date)` (RN-12). Al editarla, no anterior a pagos vigentes (RN-21), validada por trigger |
| payment_modality_id | uuid | FK compuesta a `catalogs` (tipo `payment_modality`); informativa (RN-23) |
| description | text null | |
| status | text | `active` o `voided` |
| void_reason, voided_at | text, timestamptz null | Obligatorios si `status = 'voided'` |
| deleted_at | timestamptz null | Baja lógica (RN-57); solo si `status = 'voided'` |
| deleted_reason | text null | Obligatorio y no vacío si `deleted_at` no es nulo (RN-57) |
| created_at, updated_at | timestamptz | |

Una persona puede tener varios préstamos activos (RN-22); no hay restricción de unicidad por `person_id`. La migración 015 añade los triggers de alta y edición que validan persona activa, desembolso no futuro (RN-19), persona inmutable (RN-20), fecha límite frente a pagos vigentes (RN-21) y los bloqueos de concurrencia de QA-12. La 016 precisa que RN-15 solo se aplica al alta y exige catálogos activos al crear un préstamo, permitiendo conservar uno desactivado al editar. La 020 reemplaza la columna de texto `interest_type` por el catálogo `interest_type_id`, añade `fixed_interest_amount`, hace opcionales `interest_rate` y `due_date`, deriva `interest_amount` del tipo (RN-25) y desactiva la modalidad `single_payment` (RN-23 v2). La 021 permite omitir `interest_type_id` en el alta y lo deduce del único valor de interés informado. La 029 agrega `deleted_at` y `deleted_reason` con las restricciones `loans_deleted_reason_check` y `loans_deleted_status_check`, fuerza ambos campos a `null` en el alta y hace inmutable el préstamo eliminado; la eliminación solo se permite desde `voided` mediante `soft_delete_loan` (RN-57).

### 3.5 `payments`

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid | RLS |
| loan_id | uuid | FK a `loans` |
| amount | numeric(14,2) | `> 0` (RN-07) |
| payment_type_id | uuid | FK compuesta a `catalogs (id, type)`; obligatorio (RN-47) |
| payment_type_catalog_type | text | `not null default 'payment_type'`, CHECK `= 'payment_type'` |
| payment_date | date | No anterior al desembolso (RN-11); puede ser futura (PA-01 de la spec 004) |
| notes | text null | |
| status | text | `active` o `voided` |
| void_reason, voided_at | text, timestamptz null | Obligatorios si `status = 'voided'` |
| created_at | timestamptz | |

Un trigger impide modificar cualquier campo salvo los de anulación (RN-09); desde la migración 032 permite cambiar únicamente `payment_date` cuando la RPC `update_payment_date` activa la marca local de transacción (RN-09 v2, RN-62).

### 3.6 `loan_refunds` (spec 015)

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | `gen_random_uuid()` |
| owner_id | uuid | FK a `auth.users`, RLS |
| loan_id | uuid | FK a `loans` |
| amount | numeric(14,2) | `> 0`; no supera el prepagado vigente (RN-53) |
| refund_date | date | No futura ni anterior al desembolso |
| reason | text | Obligatorio, no vacío |
| status | text | `active` o `voided` |
| void_reason, voided_at | text, timestamptz null | Obligatorios si `status = 'voided'` |
| created_at | timestamptz | `now()` |

Un trigger valida fecha, motivo y que el préstamo no esté anulado; otro impide modificar la fila salvo la anulación (RN-54). Se escribe solo por las RPC `register_interest_refund` y `void_interest_refund`.

### 3.7 `payment_date_changes` (spec 019)

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | `gen_random_uuid()` |
| owner_id | uuid | FK a `auth.users`, RLS; `default auth.uid()` |
| loan_id | uuid | FK a `loans` con `on delete restrict` |
| payment_id | uuid | FK a `payments` con `on delete restrict` |
| previous_date, new_date | date | Obligatorias; `new_date <> previous_date` |
| reason | text | Obligatorio, no vacío |
| changed_by | uuid | FK a `auth.users` con `on delete restrict`; `default auth.uid()` |
| changed_by_email | text | Correo del usuario que corrigió la fecha; no vacío |
| changed_at | timestamptz | `now()`; timestamp de la acción |

Tabla append-only: solo la inserta la RPC `update_payment_date` (`security definer`); `authenticated` solo tiene `select` con RLS por `owner_id`. Las claves `on delete restrict` obligan a limpiar la auditoría antes de borrar pagos o préstamos en scripts de seed/limpieza.

## 4. Validar el tipo de catálogo con una clave foránea

Para que `currency_id` solo pueda apuntar a un catálogo de tipo `currency`, la tabla `loans` lleva una columna auxiliar `currency_catalog_type text not null default 'currency' check (currency_catalog_type = 'currency')` y una clave foránea compuesta `(currency_id, currency_catalog_type) → catalogs (id, type)`. Lo mismo se hace con `payment_modality`, `interest_type` y `document_type`. Se valida en las pruebas de base de datos.

## 5. Vista de saldos y estados

```sql
create view v_loan_balances with (security_invoker = true) as
select
  l.*,
  l.amount + l.interest_amount                                         as total_due,
  coalesce(s.paid_amount, 0)                                           as paid_amount,
  l.amount + l.interest_amount - coalesce(s.paid_amount, 0)            as balance,
  least(coalesce(s.paid_amount, 0), l.interest_amount)                 as interest_recovered,
  coalesce(s.paid_amount, 0)
    - least(coalesce(s.paid_amount, 0), l.interest_amount)             as principal_recovered,
  case
    when l.status = 'voided' then 'voided'
    when l.amount + l.interest_amount - coalesce(s.paid_amount, 0) = 0 then 'paid'
    when l.due_date is not null and l.due_date < today() then 'overdue'
    else 'current'
  end                                                                  as financial_status
from loans l
left join lateral (
  select sum(amount) as paid_amount
  from payments
  where loan_id = l.id and status = 'active'
) s on true;
```

`today()` es una función única que devuelve la fecha actual en la zona horaria de negocio, `America/Lima` (D19): `(now() at time zone 'America/Lima')::date`. Con `security_invoker`, la vista respeta la RLS del usuario que consulta.

### 5.1 `v_loans_overview`

Vista `security_invoker = true` para el listado de préstamos. Parte de `v_loan_balances` y añade el nombre completo de la persona, su documento (solo para búsqueda, no como columna visible), los códigos y nombres de moneda, modalidad y tipo de interés (`interest_type_code`, `interest_type_name`), y `active_payments_count` / `latest_active_payment_date` de los pagos vigentes. No replica cálculos: `total_due`, `paid_amount`, `balance`, `interest_recovered`, `principal_recovered` y `financial_status` siguen saliendo de `v_loan_balances`. Los dos campos de pagos permiten que la interfaz aplique RN-13, RN-14 y RN-21 sin consultar `payments` ni inferir estados. Excluye los préstamos con `deleted_at` no nulo (migración 029, RN-57); las vistas que dependen de ella dejan de incluir eliminados.

## 6. Vista de movimientos

`v_loan_movements` une, por préstamo: el desembolso (desde `loans`), cada pago con su fecha original, estado y tipo (desde `payments`), cada anulación de pago con su fecha y motivo, cada devolución de prepagado como `interest_refund`, cada anulación de devolución como `interest_refund_voided`, la anulación del préstamo si existe y cada corrección de fecha como `payment_date_changed` (desde `payment_date_changes`, migración 032). Un pago anulado aparece como dos movimientos: el pago original con estado `voided` y la anulación. Incluye `movement_id` (id del pago, la devolución, el préstamo o el cambio), `movement_type`, `movement_date`, `amount`, `notes`, `void_reason`, `payment_status`, `payment_type_id`, `payment_type_name`, `created_at`, `previous_payment_date`, `new_payment_date` y `changed_by_email`. El desembolso, la anulación del préstamo y las devoluciones llevan el tipo en `null`; en `payment_date_changed`, `amount` es `null`, `notes` es el motivo y las tres columnas finales llevan fecha anterior, fecha nueva y correo del usuario. No requiere tabla propia. `created_at` es el timestamp de la acción: el registro del movimiento o, en anulaciones y cambios de fecha, el momento de la acción; la fecha del hecho sigue en `movement_date`. El historial se ordena por `created_at desc`, `movement_date desc`, `movement_type asc`, `movement_id asc` (spec 016). El historial de un préstamo eliminado permanece en la base de datos para auditoría, aunque no es accesible desde la interfaz.

## 6. Vistas de reportes

### 6.1 `v_report_loans`

Vista `security_invoker = true` sobre `v_loans_overview` que excluye los préstamos anulados (`financial_status = 'voided'`, incluidos los eliminados). Expone solo las columnas del reporte: `id`, `owner_id`, `person_id`, `person_full_name`, `amount`, `interest_accrued`, `interest_paid`, `interest_refunded`, `interest_recovered`, `interest_prepaid`, `interest_outstanding`, `total_due`, `paid_amount`, `balance`, `disbursement_date`, `due_date`, `next_due_date`, `financial_status`, `currency_id`, `currency_code`, `currency_name` y `created_at` (desde la 028, para el orden por defecto). No incluye el documento de identidad. No recalcula importes ni estados.

### 6.2 `v_report_currencies`

Vista `security_invoker = true` con las monedas que tienen al menos un préstamo no anulado del usuario (`distinct currency_id, currency_code, currency_name`). Alimenta el selector de moneda del dashboard y de reportes.

## 7. Funciones (RPC)

| Función | Qué hace |
|---|---|
| `fn_loan_interest_periods(p_loan_id)` | Nueva función (028): periodos de interés iniciados por préstamo, con interés, pagado FIFO (incluye prepagado neto de devoluciones), pendiente y estado. La comparten `v_loan_interest_periods` y el pago rápido. `security invoker`, `stable`. |
| `fn_loan_interest_period_payment_dates(p_loan_id)` | Nueva función (032): por cada periodo devuelve `payment_id` y `payment_date` del último pago de interés vigente que aportó al monto pagado FIFO, neto de devoluciones vigentes; `null` si el periodo no tiene interés pagado o su interés es 0.00. `security invoker`, `stable`. |
| `register_payment(p_loan_id, p_amount, p_payment_date, p_payment_type_id, p_notes)` | v5: bloquea la fila del préstamo y valida RN-07 v4, RN-08, RN-11, RN-38, RN-47, RN-48 y RN-49 v2; permite adelantar interés si hay capital pendiente. Normaliza notas vacías a `null` e inserta el pago. |
| `register_period_interest_payment(p_loan_id, p_period_index)` | RPC de la migración 028 (conservada): bloquea el préstamo, valida el primer periodo con `interest_outstanding > 0` a hoy y registra un pago de tipo «Interés» por el pendiente exacto con `register_payment`. Desde el ajuste del 2026-12-25 la interfaz no la invoca: el pago rápido reutiliza «Registrar pago» y llama a `register_payment`. |
| `soft_delete_loan(p_loan_id, p_reason)` | Nueva RPC (029): exige sesión y motivo no vacío, bloquea el préstamo del propietario, rechaza si no está anulado o ya está eliminado, fija `deleted_at`, `deleted_reason` y `updated_at` y devuelve `true` (RN-57). |
| `register_interest_refund(p_loan_id, p_amount, p_refund_date, p_reason)` | Nueva RPC transaccional: valida RN-53 y registra la devolución del prepagado con motivo. |
| `void_interest_refund(p_refund_id, p_reason)` | Nueva RPC: anula una devolución con motivo, sin borrarla (RN-54). |
| `void_payment(p_payment_id, p_reason)` | Marca el pago como anulado con motivo (RN-09); rechaza la anulación si deja devoluciones de prepagado vigentes sin respaldo (RN-54). |
| `void_loan(p_loan_id, p_reason)` | Valida RN-14 y anula el préstamo; rechaza la anulación si tiene devoluciones vigentes (RN-54). |
| `update_payment_date(p_payment_id, p_new_date, p_reason)` | Nueva RPC (032, `security definer`): corrige solo `payment_date` de un pago de interés vigente de un préstamo no anulado ni eliminado, con motivo obligatorio; valida RN-11, RN-38, fecha distinta, RN-07 v4 a la nueva fecha y devoluciones vigentes RN-54; inserta auditoría en `payment_date_changes` y revierte todo ante cualquier fallo (RN-09 v2, RN-62). |
| `get_report_summary(p_currency_code, p_from, p_to, p_person_ids, p_statuses)` | Resumen de cartera para una moneda obligatoria y filtros opcionales: total prestado, recuperado, intereses generados, recuperados y prepagados, saldo pendiente y conteos por estado. Desde la migración 031 recibe arreglos (`uuid[]`, `text[]`) con OR dentro de cada filtro, AND entre filtros y vacío/nulo como todos; valida estados `current`, `overdue` y `paid`. `security invoker` |
| `get_catalog_usage(p_catalog_id)` | Devuelve `loans_count`, `people_count` y `total_count` de las referencias visibles al catálogo; excluye préstamos con `deleted_at` no nulo. `security invoker`, `stable`; alimenta el bloqueo de desactivación (RN-24, RN-57) |
| `today()` | Fecha actual en la zona horaria de negocio (`America/Lima`) |

Las funciones de escritura son `security definer`, con `search_path` fijo y comprobación explícita de que el registro pertenece a `auth.uid()`. Se retira a `authenticated` el permiso de `INSERT`, `UPDATE` y `DELETE` directo sobre `payments`.

## 8. RLS

| Tabla | Lectura | Escritura |
|---|---|---|
| people | `owner_id = (select auth.uid())` | Mismo criterio; `INSERT` y `UPDATE`. Sin `DELETE`: la baja es lógica (`deleted_at`, RN-15). |
| loans | `owner_id = (select auth.uid())` | Mismo criterio; `INSERT` y `UPDATE` acotado por RN-13. La anulación va por `void_loan` (RN-14) y la baja lógica por `soft_delete_loan` (RN-57). Sin `DELETE`. |
| payments | `owner_id = (select auth.uid())` | Solo mediante las funciones RPC |
| loan_refunds | `owner_id = (select auth.uid())` | Solo mediante las funciones RPC; `authenticated` solo tiene `select` |
| payment_date_changes | `owner_id = (select auth.uid())` | Solo mediante `update_payment_date`; `authenticated` solo tiene `select` (append-only) |
| catalogs | `owner_id is null or owner_id = (select auth.uid())` | Solo filas propias con `is_system = false`; sin `DELETE` |
| catalog_types | `true` para `authenticated` | Sin escritura para usuarios; se mantiene por migración/seed |

`people`, `loans`, `payments` y `catalogs` no conceden `DELETE` a `authenticated`: los pagos y préstamos activos se anulan, los préstamos anulados se eliminan lógicamente, las personas se dan de baja de forma lógica (RN-09, RN-14, RN-15, RN-57) y los catálogos se desactivan (RN-24). Ninguna tabla concede `TRUNCATE`, `REFERENCES` ni `TRIGGER`.

`anon` no tiene privilegios sobre las tablas, vistas ni funciones del esquema `public`: cualquier consulta sin sesión falla con error de permisos (42501). Los catálogos del sistema se leen solo con sesión iniciada (`authenticated`).

## 9. Índices

- `people (owner_id)` y el único parcial de documento.
- `people (owner_id, last_name, first_name)` donde `deleted_at is null`, para el listado de activas.
- `people (owner_id, created_at desc, id)` (`idx_people_owner_created_at`) para el orden por creación (spec 016).
- `loans (owner_id, person_id)`.
- `loans (owner_id, due_date)` donde `status = 'active'`.
- `loans (owner_id, disbursement_date desc, id)` (`idx_loans_owner_disbursement_date`) para el orden por desembolso, que sigue disponible.
- `loans (owner_id, created_at desc, id)` donde `deleted_at is null` (`idx_loans_owner_created_at`, parcial desde la 029) para el listado por creación (specs 016 y 017).
- `payments (loan_id)` donde `status = 'active'`.
- `payments (loan_id, payment_date, created_at)` para el historial completo, incluidos los pagos anulados.
- `loan_refunds (loan_id)` y `loan_refunds (owner_id, loan_id)` para el historial y las devoluciones vigentes.
- `payment_date_changes (loan_id, changed_at desc, id)` y `payment_date_changes (owner_id, loan_id)` para la auditoría y el historial (spec 019).
- `catalogs (type, is_active, sort_order)`.

## 10. Datos iniciales (seed)

Tipos de catálogo: `currency`, `payment_modality`, `interest_type`, `document_type` y `payment_type`. Catálogos de sistema: moneda `PEN` (PA-01) con `metadata = {"symbol":"S/"}`, modalidad `free_payment`, modalidad `single_payment` (inactiva desde la 020, RN-23 v2), tipo de interés `percentage` y `fixed_amount`, tipo de documento `DNI` (PA-02) con `metadata = {"length":8,"numeric":true}` y tipo de pago `capital` e `interest` (RN-47). Total: 8 registros con `is_system = true` y `owner_id = null`.

## 11. Cambios de las specs 009 y 010 (aplicados)

Documentados en `specs/009-interest-accrual/` y `specs/010-loan-beneficiaries/`. Sustituyen al modelo de las secciones anteriores. Aplicados en desarrollo con las migraciones 020 y 021 (spec 008), 022 (spec 009) y 023 (spec 010).

| Elemento | Cambio |
|---|---|
| `loans` | Se elimina `interest_amount` al pasar al devengo mensual; `interest_rate` y `fixed_interest_amount` mantienen su nombre con semántica mensual |
| `payments` | Sin columnas nuevas; la parte de interés y la de capital se derivan |
| `loan_beneficiaries` (nueva) | `owner_id`, `loan_id`, `person_id`, `amount`; único por préstamo y persona; suma = capital |
| Funciones | `fn_loan_interest_ledger`, `fn_loan_payment_allocations`, `fn_loan_interest_summary`, `create_loan`, `update_loan` |
| Vistas | `v_loan_interest_periods`, `v_loan_alerts`, `v_loan_beneficiary_balances`, `v_report_beneficiaries`; `v_loan_balances`, `v_loans_overview` y `v_report_loans` redefinidas |
| Escrituras | `loans` y `loan_beneficiaries` pasan a escribirse solo por RPC; sin `INSERT` ni `UPDATE` directos para `authenticated` |

## 12. Cambios de las specs 011 y 012 (aplicados)

Documentados en `specs/011-optional-beneficiaries/` y `specs/012-payment-type/`. Aplicados en desarrollo con las migraciones 024 (spec 011) y 025 (spec 012). La semántica de beneficiarios de esta sección se corrige con la spec 014 (sección 13).

| Elemento | Cambio |
|---|---|
| `loan_beneficiaries` | Cero filas es válido; el deudor no puede figurar como beneficiario; si hay filas, la suma sigue siendo el capital (RN-41 v2, RN-42 v2) |
| `v_loan_beneficiary_balances` / `v_report_beneficiaries` | Agregan `is_implicit`; los préstamos sin reparto exponen al deudor al 100 % con `beneficiary_id = loan.id` (RN-45 v2) |
| `payments` | `payment_type_id` obligatorio con FK compuesta a `catalogs` y CHECK del tipo `payment_type` (RN-47) |
| Catálogos | Tipo `payment_type` con `capital` e `interest`, ambos de sistema |
| Funciones | `fn_loan_interest_core` asigna por tipo; `register_payment` v4 recibe `p_payment_type_id` y valida el componente (RN-07 v3, RN-47 a RN-49) |
| `v_loan_movements` | Expone `payment_type_id` y `payment_type_name` |

## 13. Cambios de la spec 014 (aplicados)

Documentados en `specs/014-beneficiary-capital-provider/`. Aplicados en desarrollo con la migración 026. Corrigen la semántica de las specs 010 y 011: el beneficiario aporta el capital y el deudor nunca es beneficiario.

| Elemento | Cambio |
|---|---|
| `loan_beneficiaries` | Sin cambios estructurales; `amount` representa el capital aportado y la suma, si hay filas, sigue siendo el capital (RN-41 v3) |
| `v_loan_beneficiary_balances` | La fila implícita pasa a ser el prestamista: `person_id = null`, `person_full_name = 'Prestamista'`, `beneficiary_id = loan.id`, `amount = capital`, `share = 100`, `is_implicit = true`. El deudor nunca aparece como beneficiario (RN-42 v3, RN-45 v3) |
| `v_report_beneficiaries` | Conserva `is_implicit`; expone la fila del prestamista en préstamos no anulados sin aportantes explícitos. El filtro «Prestamista» usa `is_implicit = true` |
| Reportes | El filtro por una persona solo devuelve los préstamos donde esa persona aportó capital |

## 14. Cambios de la spec 015 (aplicados)

Documentados en `specs/015-initial-and-prepaid-interest/`. Aplicados en desarrollo con la migración 027. El interés se reconoce al iniciar cada periodo, se prorratea por días ante cambios de capital y el excedente de un pago de interés queda prepagado.

| Elemento | Cambio |
|---|---|
| `loan_refunds` (nueva) | Devoluciones del prepagado con `amount`, `refund_date`, `reason`, `status` y datos de anulación; RLS por `owner_id` y solo lectura para `authenticated` |
| `fn_loan_interest_core` | Reconoce el periodo en curso completo, proyecta los días restantes con el capital vigente, corta al llegar a capital cero y divide el periodo en tramos por pagos de capital |
| `fn_loan_payment_allocations` | Los pagos de interés cubren periodos reconocidos en orden FIFO; `prepaid_portion` expone el excedente |
| `fn_loan_interest_summary` | Agrega `interest_prepaid` e `interest_refunded`; `interest_outstanding = max(generado − recuperado, 0)` |
| `fn_loan_balance_at` | Saldo de capital e interés con la semántica de RN-40 v3 |
| Funciones | `register_payment` v5; `register_interest_refund` y `void_interest_refund`; `void_payment` y `void_loan` protegidos frente a devoluciones vigentes; `get_report_summary` con `interest_prepaid` |
| `v_loan_interest_periods` | Estado `paid` si el periodo está cubierto (incluido el prepagado), `pending` si sigue abierto sin pago, luego `due`/`partial` |
| `v_loan_balances` / `v_loans_overview` | Exponen `interest_paid`, `interest_refunded`, `interest_recovered`, `interest_prepaid`; `balance` sin negativos |
| `v_loan_alerts` | La alerta usa el interés pendiente del primer periodo iniciado; un periodo abierto no se marca vencido |
| `v_report_loans` / `v_report_currencies` | Columnas de interés recuperado y prepagado; las monedas se derivan de la cartera vigente |
| `v_loan_movements` | Incluye `interest_refund` e `interest_refund_voided` |
| `v_loan_beneficiary_balances` / `v_report_beneficiaries` | Reparten interés recuperado, prepagado y devuelto según el capital aportado (RN-44, RN-55) |

## 15. Cambios de las specs 016 y 017 (aplicados)

Documentados en `specs/016-quick-interest-and-ordering/` y `specs/017-loan-soft-delete/`. Aplicados en desarrollo con las migraciones 028 y 029.

| Elemento | Cambio |
|---|---|
| `fn_loan_interest_periods` (028) | Cálculo por préstamo de los periodos iniciados, con interés, pagado FIFO, pendiente y estado; lo comparten la vista y la RPC conservada (RN-56) |
| `register_period_interest_payment` (028) | RPC transaccional conservada que bloquea el préstamo, exige el primer periodo con pendiente y registra el pago de tipo «Interés» por el pendiente exacto con fecha `today()`; la interfaz ya no la invoca y el pago rápido usa `register_payment` con el formulario precargado |
| `v_loan_interest_periods` (028) | Se redefine sobre `fn_loan_interest_periods` conservando columnas y permisos |
| `v_loan_movements` (028) | Sin cambios estructurales; `created_at` documenta el timestamp de la acción (en anulaciones, el de la anulación) |
| `v_report_loans` (028) | Agrega `created_at` al final para el orden por creación; `v_report_currencies` no cambia |
| `loans` (029) | `deleted_at` y `deleted_reason` con `loans_deleted_reason_check` y `loans_deleted_status_check` (solo préstamos anulados) |
| `fn_loans_enforce_insert_rules` / `fn_loans_enforce_update_rules` (029) | El alta fuerza los campos de eliminación a `null`; el préstamo eliminado es inmutable y no se restaura, y solo se permite eliminar desde `voided` con motivo y sin cambiar el resto de campos (RN-57) |
| `soft_delete_loan` (029) | RPC de baja lógica con bloqueo, propietario, estado anulado, no eliminado y motivo obligatorio (RN-57) |
| `v_loans_overview` y vistas dependientes (029) | El listado excluye préstamos con `deleted_at` no nulo; `v_loan_alerts`, `v_report_loans`, `v_report_currencies`, beneficiarios y reportes dejan de incluirlos |
| `fn_catalogs_enforce_rules` / `get_catalog_usage` (029) | No cuentan préstamos eliminados para bloquear la desactivación de catálogos (RN-24, RN-57) |
| Índices (028 y 029) | `idx_people_owner_created_at` y `idx_loans_owner_created_at` (parcial `where deleted_at is null`); se conserva `idx_loans_owner_disbursement_date` |

## 16. Cambio de la spec 018 (aplicado)

Documentado en `specs/018-due-soon-period-interest/`. Aplicado en desarrollo con la migración 030.

| Elemento | Cambio |
|---|---|
| `v_loan_alerts` (030) | Las alertas `due_soon` y `overdue` exigen `coalesce(period_interest, 0) > 0` (RN-37 v2). Conserva columnas, `security_invoker`, comentario y permisos de solo lectura para `authenticated`. |
| `v_loans_overview`, `v_report_loans` | Sin cambios: ya exponen `interest_outstanding`, `days_to_due` y `next_due_date`. |
| `fn_loan_interest_summary`, `v_loan_balances` | Sin cambios. |

## 17. Cambios de la spec 019 (aplicados)

Documentado en `specs/019-filters-navigation-payment-date/`. Aplicado en desarrollo con las migraciones 031 y 032.

| Elemento | Cambio |
|---|---|
| `get_report_summary` (031) | Nueva firma `(text, date, date, uuid[], text[])`; arreglos vacíos o nulos equivalen a todos, OR dentro de cada filtro y AND entre filtros; valida estados `current`, `overdue` y `paid`. Se elimina la firma anterior. |
| `fn_loan_interest_period_payment_dates` (032) | Asignación FIFO en base de datos del último pago de interés vigente que aporta a cada periodo, neto de devoluciones vigentes (RN-61). |
| `v_loan_interest_periods` (032) | Agrega al final `payment_id` y `payment_date`; conserva `security_invoker` y permisos. `v_loan_alerts` no cambia. |
| `payment_date_changes` (032) | Nueva tabla de auditoría con RLS de solo lectura por propietario, FK `on delete restrict` e índices por préstamo y propietario. |
| `fn_payments_prevent_edit` (032) | Permite cambiar solo `payment_date` con la marca local `prestapunto.allow_payment_date_update = 'on'`; mantiene el bloqueo del resto de campos y de pagos anulados. |
| `update_payment_date` (032) | Nueva RPC `security definer` con bloqueo de préstamo y pago, validaciones RN-09 v2, RN-11, RN-38, RN-07 v4 y RN-54, actualización de `payment_date` y auditoría transaccional. |
| `v_loan_movements` (032) | Agrega al final `previous_payment_date`, `new_payment_date` y `changed_by_email`, y la rama `payment_date_changed` desde `payment_date_changes`. |
