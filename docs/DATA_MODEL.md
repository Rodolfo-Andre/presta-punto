# Modelo de datos — PrestaPunto

**Estado:** Aprobado
**Ubicación en el repo:** `docs/DATA_MODEL.md`
**Base:** Supabase en la nube (PostgreSQL 15 o superior). Las reglas citadas (RN-xx) están en `docs/BUSINESS_RULES.md`.

## 1. Principios

- Tablas, columnas, vistas y funciones en inglés y `snake_case`. El glosario español-inglés está en `docs/BUSINESS_RULES.md`, sección 2.
- El saldo y los estados financieros se **derivan** de los datos, nunca se guardan (RN-03).
- Pagos y préstamos no se borran; se anulan (`voided`).
- Todas las tablas de negocio llevan `owner_id` (referencia a `auth.users`) y RLS.
- No hay tabla `profiles` en el MVP: con un solo usuario y un solo rol no hace falta.
- El historial de movimientos de un préstamo es una **vista**, no una tabla.

## 2. Relaciones

```
auth.users 1───* people 1───* loans 1───* payments
catalogs ──(currency, payment_modality)──> loans
catalogs ──(document_type)───────────────> people
```

## 3. Tablas

### 3.1 `catalogs` (desplegables informativos)

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid null | `null` = catálogo del sistema (solo lectura); con valor = creado por el usuario |
| type | text | `currency`, `payment_modality`, `document_type` |
| code | text | Estable (ej. `free_payment`, `single_payment`) |
| name | text | Texto visible |
| sort_order | int | Orden en el desplegable |
| is_active | boolean | Oculta sin borrar |
| is_system | boolean | Las filas de sistema no se editan |
| metadata | jsonb | Datos extra (ej. símbolo de moneda) |

Restricciones: `unique nulls not distinct (type, code, owner_id)` y `unique (id, type)` (se usa en las claves foráneas compuestas, sección 4).

### 3.2 `people`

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

Restricciones: `is_active = (deleted_at is null)`; `deleted_reason` no vacío cuando hay baja; `document_number` de 8 dígitos con `document_type_id` obligatorio; email con formato estándar (máximo 254 caracteres); teléfono de 6 a 20 caracteres con dígitos, `+`, espacios, guiones y paréntesis y al menos 6 dígitos (RN-18). Los textos vacíos se guardan como `null`.

El trigger `trg_people_enforce_rules` (migración 013) recorta espacios, convierte textos vacíos en `null`, fuerza `owner_id = auth.uid()` en el alta, fija `updated_at`, mantiene `is_active` como reflejo de `deleted_at`, impide modificar una persona dada de baja y bloquea la baja con préstamos activos con saldo (RN-15). La baja exige `deleted_reason` y fija `deleted_at` en el servidor.

Único parcial: `(owner_id, document_type_id, document_number)` con `nulls not distinct`, donde `document_number is not null` y `deleted_at` es nulo (RN-16).

### 3.3 `loans`

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid | RLS |
| person_id | uuid | FK a `people` (prestatario) |
| amount | numeric(14,2) | `> 0` |
| currency_id | uuid | FK compuesta a `catalogs` (tipo `currency`) |
| interest_rate | numeric(5,2) | `0 a 100` (RN-05) |
| interest_type | text | `CHECK (interest_type = 'fixed')`; se amplía con una migración cuando haya más tipos |
| interest_amount | numeric(14,2) | **Columna generada**: `round(amount * interest_rate / 100, 2)` (RN-01) |
| disbursement_date | date | |
| due_date | date | `CHECK (due_date >= disbursement_date)` (RN-12) |
| payment_modality_id | uuid | FK compuesta a `catalogs` (tipo `payment_modality`) |
| description | text null | |
| status | text | `active` o `voided` |
| void_reason, voided_at | text, timestamptz null | Obligatorios si `status = 'voided'` |
| created_at, updated_at | timestamptz | |

### 3.4 `payments`

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid | RLS |
| loan_id | uuid | FK a `loans` |
| amount | numeric(14,2) | `> 0` (RN-07) |
| payment_date | date | No anterior al desembolso (RN-11) |
| notes | text null | |
| status | text | `active` o `voided` |
| void_reason, voided_at | text, timestamptz null | Obligatorios si `status = 'voided'` |
| created_at | timestamptz | |

Un trigger impide modificar cualquier campo salvo los de anulación (RN-09).

## 4. Validar el tipo de catálogo con una clave foránea

Para que `currency_id` solo pueda apuntar a un catálogo de tipo `currency`, la tabla `loans` lleva una columna auxiliar `currency_catalog_type text not null default 'currency' check (currency_catalog_type = 'currency')` y una clave foránea compuesta `(currency_id, currency_catalog_type) → catalogs (id, type)`. Lo mismo se hace con `payment_modality` y `document_type`. Se valida en las pruebas de base de datos.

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
    when l.due_date < today() then 'overdue'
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

## 6. Vista de movimientos

`v_loan_movements` une, por préstamo y ordenados por fecha: el desembolso (desde `loans`), cada pago y cada anulación de pago (desde `payments`) y la anulación del préstamo si existe. No requiere tabla propia.

## 7. Funciones (RPC)

| Función | Qué hace |
|---|---|
| `register_payment(p_loan_id, p_amount, p_payment_date, p_notes)` | Bloquea la fila del préstamo, valida RN-07, RN-08 y RN-11, inserta el pago |
| `void_payment(p_payment_id, p_reason)` | Marca el pago como anulado con motivo (RN-09) |
| `void_loan(p_loan_id, p_reason)` | Valida RN-14 y anula el préstamo |
| `today()` | Fecha actual en la zona horaria de negocio (`America/Lima`) |

Las funciones de escritura son `security definer`, con `search_path` fijo y comprobación explícita de que el registro pertenece a `auth.uid()`. Se retira a `authenticated` el permiso de `INSERT`, `UPDATE` y `DELETE` directo sobre `payments`.

## 8. RLS

| Tabla | Lectura | Escritura |
|---|---|---|
| people | `owner_id = (select auth.uid())` | Mismo criterio; `INSERT` y `UPDATE`. Sin `DELETE`: la baja es lógica (`deleted_at`, RN-15). |
| loans | `owner_id = (select auth.uid())` | Mismo criterio; `INSERT` y `UPDATE` acotado por RN-13. La anulación va por `void_loan` (RN-14). Sin `DELETE`. |
| payments | `owner_id = (select auth.uid())` | Solo mediante las funciones RPC |
| catalogs | `owner_id is null or owner_id = (select auth.uid())` | Solo filas propias con `is_system = false` |

`people`, `loans` y `payments` no conceden `DELETE` a `authenticated`: los pagos y préstamos se anulan y las personas se dan de baja de forma lógica (RN-09, RN-14, RN-15). `catalogs` solo permite borrar filas propias con `is_system = false`. Ninguna tabla concede `TRUNCATE`, `REFERENCES` ni `TRIGGER`.

`anon` no tiene privilegios sobre las tablas, vistas ni funciones del esquema `public`: cualquier consulta sin sesión falla con error de permisos (42501). Los catálogos del sistema se leen solo con sesión iniciada (`authenticated`).

## 9. Índices

- `people (owner_id)` y el único parcial de documento.
- `people (owner_id, last_name, first_name)` donde `deleted_at is null`, para el listado de activas.
- `loans (owner_id, person_id)`.
- `loans (owner_id, due_date)` donde `status = 'active'`.
- `payments (loan_id)` donde `status = 'active'`.
- `catalogs (type, is_active, sort_order)`.

## 10. Datos iniciales (seed)

Catálogos de sistema: moneda `PEN` (PA-01), modalidades `free_payment` y `single_payment`, y tipo de documento `DNI` (PA-02). Total: 4 registros con `is_system = true` y `owner_id = null`.
