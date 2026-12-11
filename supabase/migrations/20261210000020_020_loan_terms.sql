-- ==============================================================================
-- Migración 020: términos del préstamo (spec 008)
--
-- Aplicar DESPUÉS de la 019. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Catálogo de sistema `interest_type` con `percentage` y `fixed_amount`.
--   - `loans.interest_type_id` (FK compuesta), `interest_rate` opcional y
--     `fixed_interest_amount` opcional; `interest_amount` se deriva del tipo.
--   - Fecha de vencimiento opcional (RN-12 v2) y estado sin vencimiento
--     (RN-26).
--   - RN-25: exactamente un valor de interés, coherente con el tipo.
--   - RN-23 v2: se desactiva la modalidad `single_payment`.
--   - `get_catalog_usage` cuenta también el tipo de interés.
--
-- Requisito previo: ningún préstamo puede usar `single_payment`. En el
-- proyecto de desarrollo se eliminan los datos de prueba con
-- `supabase/seed/reset_test_loans.sql` antes de aplicar esta migración.
-- ==============================================================================

-- ==============================================================================
-- 1. Tipo de catálogo y valores del sistema
--    Los seeds corren sin sesión (auth.uid() nulo), por lo que el trigger de
--    catálogos permite escribir filas del sistema.
-- ==============================================================================
insert into public.catalog_types (code, name, description, sort_order, is_active)
values (
  'interest_type',
  'Tipo de interés',
  'Forma de calcular el interés: porcentaje sobre el monto o monto fijo en soles',
  4,
  true
)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  updated_at = now();

insert into public.catalogs (type, code, name, sort_order, is_active, is_system, metadata, owner_id)
values
  ('interest_type', 'percentage', 'Porcentaje', 1, true, true, '{}'::jsonb, null),
  ('interest_type', 'fixed_amount', 'Monto fijo', 2, true, true, '{}'::jsonb, null)
on conflict (type, code, owner_id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_system = excluded.is_system,
  metadata = excluded.metadata,
  updated_at = now();

-- ==============================================================================
-- 2. Modalidad única (RN-23 v2)
--    Se detiene con un mensaje claro si algún préstamo todavía la usa: la
--    desactivación no puede romper préstamos históricos.
-- ==============================================================================
do $$
declare
  v_in_use bigint;
begin
  select count(*)
  into v_in_use
  from public.loans l
  join public.catalogs c on c.id = l.payment_modality_id
  where c.type = 'payment_modality'
    and c.code = 'single_payment'
    and c.owner_id is null;

  if v_in_use > 0 then
    raise exception
      'La modalidad "Pago único" está en uso por % préstamos; elimine o migre esos datos antes de aplicar la migración 020 (spec 008)',
      v_in_use;
  end if;

  update public.catalogs
  set is_active = false
  where type = 'payment_modality'
    and code = 'single_payment'
    and owner_id is null;
end;
$$;

-- ==============================================================================
-- 3. Vistas dependientes de `loans.interest_amount`
--    Se eliminan en orden inverso de dependencia y se recrean al final.
-- ==============================================================================
drop view if exists public.v_report_currencies;
drop view if exists public.v_report_loans;
drop view if exists public.v_loans_overview;
drop view if exists public.v_loan_balances;

-- ==============================================================================
-- 4. Columnas nuevas y relajación de restricciones
-- ==============================================================================
alter table public.loans
  drop constraint if exists loans_interest_type_check;

alter table public.loans
  drop column if exists interest_amount,
  drop column if exists interest_type;

alter table public.loans
  add column if not exists interest_type_catalog_type text not null default 'interest_type',
  add column if not exists fixed_interest_amount numeric(14,2) null,
  add column if not exists interest_type_id uuid null;

-- Backfill: los préstamos existentes usan tasa porcentual.
update public.loans l
set interest_type_id = c.id
from public.catalogs c
where c.type = 'interest_type'
  and c.code = 'percentage'
  and c.owner_id is null
  and l.interest_type_id is null;

alter table public.loans
  alter column interest_type_id set not null,
  alter column interest_rate drop not null,
  alter column due_date drop not null;

alter table public.loans
  add constraint loans_interest_type_catalog_type_check
    check (interest_type_catalog_type = 'interest_type'),
  add constraint fk_loans_interest_type
    foreign key (interest_type_id, interest_type_catalog_type)
    references public.catalogs (id, type) on delete restrict,
  add constraint loans_interest_values_check
    check (num_nonnulls(interest_rate, fixed_interest_amount) = 1),
  add constraint loans_fixed_interest_amount_check
    check (fixed_interest_amount is null or fixed_interest_amount > 0);

-- `loans_interest_rate_check` y `loans_due_date_check` ya aceptan NULL: un
-- CHECK solo falla cuando la expresión es falsa.

alter table public.loans
  add column interest_amount numeric(14,2)
    generated always as (
      coalesce(round(amount * interest_rate / 100.0, 2), fixed_interest_amount)
    ) stored;

comment on column public.loans.interest_type_id is
  'Tipo de interés: catálogo del sistema `percentage` o `fixed_amount` (RN-25).';
comment on column public.loans.interest_rate is
  'Tasa porcentual sobre el monto. Obligatoria con tipo porcentaje y nula con monto fijo (RN-25).';
comment on column public.loans.fixed_interest_amount is
  'Interés fijo en la moneda del préstamo. Obligatorio con tipo monto fijo y nulo con porcentaje (RN-25).';
comment on column public.loans.interest_amount is
  'Interés derivado: porcentaje sobre el monto o el monto fijo ingresado (RN-01).';
comment on column public.loans.due_date is
  'Fecha límite opcional; si existe no es anterior al desembolso (RN-12).';

-- ==============================================================================
-- 5. RN-25: coherencia entre el tipo de interés y su valor
--    Un CHECK no puede leer el código del catálogo referenciado, así que la
--    coherencia se valida en un trigger.
-- ==============================================================================
create or replace function public.fn_loans_enforce_interest_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_is_active boolean;
  v_unchanged boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_unchanged :=
      new.interest_type_id is not distinct from old.interest_type_id
      and new.interest_rate is not distinct from old.interest_rate
      and new.fixed_interest_amount is not distinct from old.fixed_interest_amount;
  end if;

  select c.code, c.is_active
  into v_code, v_is_active
  from public.catalogs c
  where c.id = new.interest_type_id
    and c.type = 'interest_type'
    and (c.owner_id is null or c.owner_id = new.owner_id);

  if not found then
    raise exception
      'El tipo de interés no es un catálogo del sistema ni pertenece al usuario (RN-25)';
  end if;

  if not v_is_active and not v_unchanged then
    raise exception 'El tipo de interés está desactivado y no admite altas ni cambios (RN-25)';
  end if;

  if v_code = 'percentage' then
    if new.interest_rate is null then
      raise exception 'La tasa de interés es obligatoria para el tipo Porcentaje (RN-25)';
    end if;
    if new.fixed_interest_amount is not null then
      raise exception 'Un préstamo con tipo Porcentaje no puede tener monto fijo de interés (RN-25)';
    end if;
  elsif v_code = 'fixed_amount' then
    if new.fixed_interest_amount is null then
      raise exception 'El monto fijo de interés es obligatorio para el tipo Monto fijo (RN-25)';
    end if;
    if new.interest_rate is not null then
      raise exception 'Un préstamo con tipo Monto fijo no puede tener tasa porcentual (RN-25)';
    end if;
  else
    raise exception 'El tipo de interés % no está soportado (RN-25)', v_code;
  end if;

  return new;
end;
$$;

comment on function public.fn_loans_enforce_interest_terms() is
  'Valida que el valor del interés corresponda al tipo elegido: exactamente tasa o monto fijo (RN-25).';

drop trigger if exists trg_loans_enforce_interest_terms on public.loans;

create trigger trg_loans_enforce_interest_terms
  before insert or update of interest_type_id, interest_rate, fixed_interest_amount
  on public.loans
  for each row
  execute function public.fn_loans_enforce_interest_terms();

comment on trigger trg_loans_enforce_interest_terms on public.loans is
  'Coherencia entre tipo de interés y valor (RN-25).';

revoke execute on function public.fn_loans_enforce_interest_terms() from public, anon;

-- ==============================================================================
-- 6. Reglas de edición (RN-13 y RN-21 v2)
--    - RN-13 también bloquea el tipo de interés y el monto fijo con pagos.
--    - RN-21 no aplica cuando el vencimiento queda vacío.
-- ==============================================================================
create or replace function public.fn_loans_enforce_update_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_payments integer;
begin
  perform 1
  from public.loans
  where id = old.id
  for update;

  if old.status = 'voided' then
    raise exception 'Un préstamo anulado no puede modificarse (RN-14)';
  end if;

  -- RN-20: la persona es inmutable después del alta.
  if new.person_id is distinct from old.person_id then
    raise exception 'La persona de un préstamo no puede cambiarse; anule el préstamo y cree uno nuevo (RN-20)';
  end if;

  select count(*) into v_active_payments
  from public.payments
  where loan_id = old.id
    and status = 'active';

  if v_active_payments > 0 and (
    new.amount is distinct from old.amount or
    new.interest_type_id is distinct from old.interest_type_id or
    new.interest_rate is distinct from old.interest_rate or
    new.fixed_interest_amount is distinct from old.fixed_interest_amount or
    new.currency_id is distinct from old.currency_id or
    new.disbursement_date is distinct from old.disbursement_date
  ) then
    raise exception 'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)';
  end if;

  -- RN-19: el desembolso tampoco puede quedar en el futuro al editar.
  if new.disbursement_date > public.today() then
    raise exception 'La fecha de desembolso no puede ser futura (RN-19)';
  end if;

  -- RN-21: al editar la fecha límite, no puede quedar antes de un pago
  -- vigente. Sin fecha límite la regla no aplica (RN-12 v2).
  if new.due_date is distinct from old.due_date
     and new.due_date is not null
     and exists (
       select 1
       from public.payments p
       where p.loan_id = old.id
         and p.status = 'active'
         and p.payment_date > new.due_date
     ) then
    raise exception 'Al editar la fecha límite, no puede quedar anterior a la fecha de un pago vigente (RN-21)';
  end if;

  if new.status = 'voided' then
    if new.void_reason is null or btrim(new.void_reason) = '' then
      raise exception 'El motivo de anulación es obligatorio (RN-14)';
    end if;

    if new.voided_at is null then
      raise exception 'La fecha de anulación es obligatoria (RN-14)';
    end if;

    if v_active_payments > 0 then
      raise exception 'No se puede anular un préstamo con pagos vigentes; anule primero sus pagos (RN-14)';
    end if;
  end if;

  new.description := nullif(btrim(new.description), '');
  new.updated_at := now();

  return new;
end;
$$;

comment on function public.fn_loans_enforce_update_rules() is
  'Reglas de edición de préstamos: bloquea la fila, impide cambiar la persona (RN-20), aplica RN-13 incluido el interés, RN-14, RN-19 y RN-21 solo con fecha límite.';

revoke execute on function public.fn_loans_enforce_update_rules() from public, anon;

-- ==============================================================================
-- 7. Saldos y estado financiero (RN-26)
--    Sin fecha límite el préstamo nunca es Vencido por fecha.
-- ==============================================================================
create or replace view public.v_loan_balances with (security_invoker = true) as
select
  l.*,
  (l.amount + l.interest_amount)::numeric(14,2)                             as total_due,
  coalesce(s.paid_amount, 0)::numeric(14,2)                                 as paid_amount,
  (l.amount + l.interest_amount - coalesce(s.paid_amount, 0))::numeric(14,2) as balance,
  least(coalesce(s.paid_amount, 0), l.interest_amount)::numeric(14,2)       as interest_recovered,
  (coalesce(s.paid_amount, 0)
    - least(coalesce(s.paid_amount, 0), l.interest_amount))::numeric(14,2)  as principal_recovered,
  case
    when l.status = 'voided' then 'voided'
    when (l.amount + l.interest_amount - coalesce(s.paid_amount, 0)) = 0 then 'paid'
    when l.due_date is not null and l.due_date < public.today() then 'overdue'
    else 'current'
  end                                                                       as financial_status
from public.loans l
left join lateral (
  select coalesce(sum(amount), 0)::numeric(14,2) as paid_amount
  from public.payments
  where loan_id = l.id and status = 'active'
) s on true;

comment on view public.v_loan_balances is
  'Vista que deriva en tiempo real saldos, importes recuperados y estado financiero (current, overdue, paid, voided). Sin vencimiento nunca es overdue (RN-26).';

revoke all on table public.v_loan_balances from public, anon;
grant select on table public.v_loan_balances to authenticated;

-- ==============================================================================
-- 8. Listado con el tipo de interés
-- ==============================================================================
create or replace view public.v_loans_overview with (security_invoker = true) as
select
  b.*,
  p.last_name || ', ' || p.first_name as person_full_name,
  p.document_number,
  c.code as currency_code,
  c.name as currency_name,
  pm.code as payment_modality_code,
  pm.name as payment_modality_name,
  it.code as interest_type_code,
  it.name as interest_type_name,
  pay.active_payments_count,
  pay.latest_active_payment_date
from public.v_loan_balances b
join public.people p on p.id = b.person_id
left join public.catalogs c on c.id = b.currency_id
left join public.catalogs pm on pm.id = b.payment_modality_id
left join public.catalogs it on it.id = b.interest_type_id
left join lateral (
  select
    count(*)::integer as active_payments_count,
    max(payment_date) as latest_active_payment_date
  from public.payments
  where loan_id = b.id
    and status = 'active'
) pay on true;

comment on view public.v_loans_overview is
  'Listado de préstamos del propietario: importes y estado financiero desde v_loan_balances, más persona, documento (solo búsqueda), catálogos de moneda, modalidad y tipo de interés, y número y fecha del último pago vigente.';

revoke all on table public.v_loans_overview from public, anon, authenticated;
grant select on table public.v_loans_overview to authenticated;

-- ==============================================================================
-- 9. Vistas de reportes
-- ==============================================================================
create or replace view public.v_report_loans with (security_invoker = true) as
select
  o.id,
  o.owner_id,
  o.person_id,
  o.person_full_name,
  o.amount,
  o.interest_amount,
  o.total_due,
  o.paid_amount,
  o.balance,
  o.interest_recovered,
  o.disbursement_date,
  o.due_date,
  o.financial_status,
  o.currency_id,
  o.currency_code,
  o.currency_name
from public.v_loans_overview o
where o.financial_status <> 'voided';

comment on view public.v_report_loans is
  'Reporte de préstamos no anulados: importes y estado desde v_loans_overview, sin documento de identidad ni recálculos (spec 005).';

revoke all on table public.v_report_loans from public, anon, authenticated;
grant select on table public.v_report_loans to authenticated;

create or replace view public.v_report_currencies with (security_invoker = true) as
select distinct
  r.currency_id,
  r.currency_code,
  r.currency_name
from public.v_report_loans r
where r.currency_code is not null;

comment on view public.v_report_currencies is
  'Monedas con al menos un préstamo no anulado del usuario; alimenta el selector de reportes (spec 005).';

revoke all on table public.v_report_currencies from public, anon, authenticated;
grant select on table public.v_report_currencies to authenticated;

-- ==============================================================================
-- 10. Uso del catálogo: se cuenta el tipo de interés
-- ==============================================================================
create or replace function public.get_catalog_usage(p_catalog_id uuid)
returns table (loans_count bigint, people_count bigint, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with loan_refs as (
    select count(*)::bigint as loans_count
    from public.loans l
    where l.currency_id = p_catalog_id
       or l.payment_modality_id = p_catalog_id
       or l.interest_type_id = p_catalog_id
  ),
  people_refs as (
    select count(*)::bigint as people_count
    from public.people p
    where p.document_type_id = p_catalog_id
  )
  select
    loan_refs.loans_count,
    people_refs.people_count,
    loan_refs.loans_count + people_refs.people_count
  from loan_refs, people_refs;
$$;

comment on function public.get_catalog_usage(uuid) is
  'Cuenta los préstamos y personas visibles que referencian un catálogo de moneda, modalidad, tipo de interés o documento (RN-24).';

revoke execute on function public.get_catalog_usage(uuid) from public, anon;
grant execute on function public.get_catalog_usage(uuid) to authenticated;

-- Refresca el esquema expuesto por PostgREST para que las columnas nuevas de
-- la vista estén disponibles sin reiniciar el proyecto.
notify pgrst, 'reload schema';
