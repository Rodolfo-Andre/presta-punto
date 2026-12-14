# Plan 012: Tipo de pago (capital o interés)

**Spec:** `specs/012-payment-type/spec.md`
**Estado:** Hecha (2026-12-14)

---

## 1. Catálogo y columna

Migración `supabase/migrations/20261214000025_025_payment_type.sql`, después de la 024.

```sql
insert into public.catalog_types (code, name, description, sort_order, is_active)
values ('payment_type', 'Tipo de pago', 'Componente al que se aplica el pago: capital o interés', 5, true)
on conflict (code) do update set ...;

insert into public.catalogs (type, code, name, sort_order, is_active, is_system, metadata, owner_id)
values
  ('payment_type', 'capital', 'Capital', 1, true, true, '{}'::jsonb, null),
  ('payment_type', 'interest', 'Interés', 2, true, true, '{}'::jsonb, null)
on conflict (type, code, owner_id) do update set ...;
```

Antes de agregar la columna obligatoria:

```sql
do $$
begin
  if exists (select 1 from public.payments) then
    raise exception 'Hay pagos registrados. Ejecuta seed/cleanup_keep_system_catalogs.sql antes de aplicar la migración 025 (RN-47).';
  end if;
end
$$;
```

Columnas:

- `payment_type_catalog_type text not null default 'payment_type'`
- `payment_type_id uuid not null`
- CHECK `payment_type_catalog_type = 'payment_type'`
- FK `(payment_type_id, payment_type_catalog_type)` → `catalogs (id, type)`

## 2. Motor de devengo

`fn_loan_interest_core`:

- La consulta de eventos agrega `c.code as payment_type_code` con `join public.catalogs c on c.id = p.payment_type_id`.
- En la asignación:

```sql
if v_event.payment_type_code = 'interest' then
  v_interest_portion := v_event.amount;
  v_capital_portion := 0;
elsif v_event.payment_type_code = 'capital' then
  v_interest_portion := 0;
  v_capital_portion := v_event.amount;
else
  raise exception 'El pago no tiene un tipo válido (RN-47)';
end if;
```

- `v_paid_interest` solo sube con pagos de interés.
- `v_capital` solo baja con pagos de capital.
- El bloque `v_period_changed` se mantiene solo para pagos de capital.
- El resto del prorrateo, residuo mensual y anulaciones no cambia.

`fn_loan_payment_allocations` no cambia de firma; las porciones ya reflejan el tipo.

## 3. `register_payment` v4

Firma: `register_payment(p_loan_id uuid, p_amount numeric, p_payment_date date, p_payment_type_id uuid, p_notes text default null)`.

Pasos:

1. Autenticación, monto > 0, fecha obligatoria.
2. Bloquear el préstamo `for update`; validar dueño, estado activo, fecha ≥ desembolso y fecha ≤ hoy.
3. Leer el catálogo: `type = 'payment_type'`, activo; obtener `code`.
4. Calcular componentes a la fecha con `fn_loan_interest_core(p_loan_id, p_payment_date)`:
   - `interest_pending = sum(interest de segmentos) - sum(interest_portion de pagos)`.
   - `capital_outstanding = loans.amount - sum(capital_portion de pagos)`.
5. Validar:
   - `code = 'interest'` → `p_amount <= interest_pending`, si no «El monto supera el interés pendiente a la fecha (RN-07)».
   - `code = 'capital'` → `p_amount <= capital_outstanding`, si no «El monto supera el capital pendiente a la fecha (RN-07)».
6. Insertar el pago con `payment_type_id`.
7. Consistencia posterior:
   - `fn_loan_interest_summary` con `capital_outstanding >= 0`.
   - Para cada pago vigente, `interest_portion = amount` si es interés y `capital_portion = amount` si es capital.
   - Si falla, `raise exception` y se revierte el insert.

`drop function if exists public.register_payment(uuid, numeric, date, text);` para que no quede la versión sin tipo.

## 4. Vista de movimientos

`v_loan_movements` agrega:

- `payment_type_id uuid`
- `payment_type_name text`

En las ramas `payment` y `payment_voided`, `left join public.catalogs c on c.id = p.payment_type_id`. En desembolso y anulación de préstamo, `null`.

## 5. Frontend

| Archivo | Cambio |
|---|---|
| `models/payment.model.ts` | `payment_type_id` en `PaymentInput`; `payment_type_name` en `PaymentMovement` |
| `services/payments.service.ts` | `listPaymentTypes()` (catálogo activo); `register` envía `p_payment_type_id`; select del historial incluye el tipo |
| `components/payment-form-dialog.component.ts` | `p-select` obligatorio, opciones del catálogo, disponible por tipo, error y ayuda |
| `validators/payment-form.validators.ts` | Tipo obligatorio; tope según tipo con el disponible recibido |
| `components/loan-detail-dialog.component.ts` | Columna «Tipo» en el historial |

El diálogo recibe los saldos actuales (`interest_outstanding`, `capital_outstanding`) desde el préstamo ya cargado.

## 6. Seed y pruebas

`supabase/seed/qa_seed.sql`:

- Los préstamos cancelados se pagan en dos pasos: interés pendiente y luego capital pendiente.
- Los pagos de CP-64 y CP-65 usan un tipo explícito.
- Ajustar los conteos que devuelve el seed.

Pruebas:

- `payments.sql`: CP-159 a CP-168 para tipo obligatorio, interés, capital, excesos, anulación y retroactivo.
- `loans.sql`: cancelación con dos pagos y saldo con interés pendiente.
- `reports.sql`: totales con ambos tipos.
- Unitarias: servicio, validador, diálogo e historial.
- e2e: CP-104 a CP-107 y ajuste de CP-41, CP-64 y CP-65.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un pago retroactivo invalida pagos posteriores | Consistencia posterior dentro de la misma transacción |
| El pago de capital deja interés pendiente y el préstamo no se cancela | Criterio de aceptación 6 y seed con dos pagos |
| El motor redondea distinto al cambiar la base de capital | Reutilizar el ajuste mensual existente y probar con 28/30/31 días |
| La migración corre con pagos existentes | Guarda explícita que aborta con instrucciones |

## 8. Orden de implementación

1. Migración 025 (catálogo, columnas, motor, RPC, vista).
2. pgTAP de pagos y préstamos.
3. Seed con tipos.
4. Modelos, servicio y validador.
5. Diálogo de pago e historial.
6. Unitarias y e2e.
7. Documentación y veredicto.
