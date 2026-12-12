-- ==============================================================================
-- Migración 023: beneficiarios del préstamo (spec 010)
--
-- Aplicar DESPUÉS de la 022. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Tabla `loan_beneficiaries` con RLS y backfill del deudor como único
--     beneficiario de los préstamos existentes (RN-41, RN-42).
--   - Altas y ediciones del préstamo atómicas con `create_loan` / `update_loan`
--     (RN-46); se retiran las escrituras directas de `authenticated` sobre
--     `loans` y `loan_beneficiaries`.
--   - Reparto proporcional derivado de intereses, capital y pagos por
--     beneficiario, con el residuo al mayor monto (RN-44, RN-45).
--   - Vistas `v_loan_beneficiary_balances` y `v_report_beneficiaries`.
-- ==============================================================================

-- ==============================================================================
-- 1. Tabla y políticas
-- ==============================================================================
create table if not exists public.loan_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  loan_id uuid not null references public.loans(id) on delete restrict,
  person_id uuid not null references public.people(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  constraint loan_beneficiaries_person_unique unique (loan_id, person_id)
);

comment on table public.loan_beneficiaries is
  'Reparto manual del capital del préstamo entre personas del módulo de personas (RN-41, spec 010).';

alter table public.loan_beneficiaries enable row level security;

drop policy if exists loan_beneficiaries_select_policy on public.loan_beneficiaries;

create policy loan_beneficiaries_select_policy
  on public.loan_beneficiaries
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create index if not exists idx_loan_beneficiaries_owner_loan
  on public.loan_beneficiaries (owner_id, loan_id);
create index if not exists idx_loan_beneficiaries_person
  on public.loan_beneficiaries (person_id);

-- Backfill: cada préstamo existente conserva al deudor como único beneficiario
-- por el capital total (RF-09). Se ejecuta antes de los triggers de validación
-- para no bloquear préstamos que ya tienen pagos.
insert into public.loan_beneficiaries (owner_id, loan_id, person_id, amount)
select l.owner_id, l.id, l.person_id, l.amount
from public.loans l
where not exists (
  select 1 from public.loan_beneficiaries b where b.loan_id = l.id
)
on conflict (loan_id, person_id) do nothing;

-- ==============================================================================
-- 2. Validación de filas (RN-42 y RN-43)
-- ==============================================================================
create or replace function public.fn_loan_beneficiaries_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loan_owner uuid;
  v_person_owner uuid;
  v_person_deleted_at timestamptz;
  v_active_payments integer;
begin
  if tg_op = 'DELETE' then
    select count(*) into v_active_payments
    from public.payments p
    where p.loan_id = old.loan_id
      and p.status = 'active';

    if v_active_payments > 0 then
      raise exception 'Con pagos vigentes no se pueden modificar los beneficiarios (RN-43)';
    end if;

    return old;
  end if;

  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.loan_id := old.loan_id;
    new.created_at := old.created_at;
  else
    new.owner_id := coalesce((select auth.uid()), new.owner_id);
  end if;

  select l.owner_id into v_loan_owner
  from public.loans l
  where l.id = new.loan_id
  for share;

  if not found or v_loan_owner is distinct from new.owner_id then
    raise exception 'El préstamo del beneficiario no pertenece al usuario (RN-42)';
  end if;

  select count(*) into v_active_payments
  from public.payments p
  where p.loan_id = new.loan_id
    and p.status = 'active';

  if v_active_payments > 0 then
    raise exception 'Con pagos vigentes no se pueden modificar los beneficiarios (RN-43)';
  end if;

  select p.owner_id, p.deleted_at
  into v_person_owner, v_person_deleted_at
  from public.people p
  where p.id = new.person_id
  for share;

  if not found or v_person_owner is distinct from new.owner_id then
    raise exception 'La persona beneficiaria no pertenece al usuario (RN-42)';
  end if;

  if v_person_deleted_at is not null then
    raise exception 'La persona beneficiaria está dada de baja (RN-42)';
  end if;

  return new;
end;
$$;

comment on function public.fn_loan_beneficiaries_validate() is
  'Valida propietario, préstamo y persona activa del beneficiario; bloquea cambios con pagos vigentes (RN-42, RN-43).';

drop trigger if exists trg_loan_beneficiaries_validate on public.loan_beneficiaries;

create trigger trg_loan_beneficiaries_validate
  before insert or update or delete
  on public.loan_beneficiaries
  for each row
  execute function public.fn_loan_beneficiaries_validate();

revoke execute on function public.fn_loan_beneficiaries_validate() from public, anon, authenticated;

-- ==============================================================================
-- 3. Invariante de suma y mínimo (RN-41)
--    Constraint trigger diferido: permite insertar el préstamo y sus
--    beneficiarios en la misma transacción (RN-46).
-- ==============================================================================
create or replace function public.fn_loan_beneficiaries_check_totals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loan_id uuid;
  v_loan_amount numeric(14,2);
  v_sum numeric(14,2);
  v_count integer;
begin
  if tg_table_name = 'loans' then
    v_loan_id := new.id;
  else
    v_loan_id := coalesce(new.loan_id, old.loan_id);
  end if;

  select l.amount into v_loan_amount
  from public.loans l
  where l.id = v_loan_id;

  if not found then
    return null;
  end if;

  select coalesce(sum(b.amount), 0), count(*)
  into v_sum, v_count
  from public.loan_beneficiaries b
  where b.loan_id = v_loan_id;

  if v_count = 0 then
    raise exception 'El préstamo debe tener al menos un beneficiario (RN-41)';
  end if;

  if v_sum <> v_loan_amount then
    raise exception 'La suma de los beneficiarios debe ser igual al capital del préstamo (RN-41)';
  end if;

  return null;
end;
$$;

comment on function public.fn_loan_beneficiaries_check_totals() is
  'Constraint trigger diferido: exige al menos un beneficiario y suma exacta del capital (RN-41).';

revoke execute on function public.fn_loan_beneficiaries_check_totals() from public, anon, authenticated;

drop trigger if exists trg_loan_beneficiaries_totals on public.loan_beneficiaries;

create constraint trigger trg_loan_beneficiaries_totals
  after insert or update or delete
  on public.loan_beneficiaries
  deferrable initially deferred
  for each row
  execute function public.fn_loan_beneficiaries_check_totals();

drop trigger if exists trg_loans_beneficiaries_totals on public.loans;

create constraint trigger trg_loans_beneficiaries_totals
  after update of amount
  on public.loans
  deferrable initially deferred
  for each row
  execute function public.fn_loan_beneficiaries_check_totals();

-- ==============================================================================
-- 4. Reemplazo transaccional del reparto
-- ==============================================================================
create or replace function public.fn_loan_beneficiaries_replace(
  p_loan_id uuid,
  p_owner_id uuid,
  p_beneficiaries jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loan_amount numeric(14,2);
  v_sum numeric(14,2);
  v_count integer;
begin
  select l.amount into v_loan_amount
  from public.loans l
  where l.id = p_loan_id;

  if not found then
    raise exception 'El préstamo no existe o no tienes permiso para verlo';
  end if;

  if p_beneficiaries is null or jsonb_typeof(p_beneficiaries) <> 'array' then
    raise exception 'El préstamo debe tener al menos un beneficiario (RN-41)';
  end if;

  if jsonb_array_length(p_beneficiaries) = 0 then
    raise exception 'El préstamo debe tener al menos un beneficiario (RN-41)';
  end if;

  select count(*), coalesce(sum(b.amount), 0)
  into v_count, v_sum
  from jsonb_to_recordset(p_beneficiaries) as b(person_id uuid, amount numeric);

  if exists (
    select 1
    from jsonb_to_recordset(p_beneficiaries) as b(person_id uuid, amount numeric)
    where b.person_id is null or b.amount is null or b.amount <= 0
  ) then
    raise exception 'Cada beneficiario debe indicar persona y un monto mayor a 0 (RN-41)';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_beneficiaries) as b(person_id uuid, amount numeric)
    group by b.person_id
    having count(*) > 1
  ) then
    raise exception 'No se puede repetir una persona como beneficiario (RN-42)';
  end if;

  if v_sum <> v_loan_amount then
    raise exception 'La suma de los beneficiarios debe ser igual al capital del préstamo (RN-41)';
  end if;

  delete from public.loan_beneficiaries where loan_id = p_loan_id;

  insert into public.loan_beneficiaries (owner_id, loan_id, person_id, amount)
  select p_owner_id, p_loan_id, b.person_id, b.amount
  from jsonb_to_recordset(p_beneficiaries) as b(person_id uuid, amount numeric);
end;
$$;

comment on function public.fn_loan_beneficiaries_replace(uuid, uuid, jsonb) is
  'Valida y reemplaza el reparto de beneficiarios de un préstamo en una sola transacción (RN-41, RN-42).';

revoke execute on function public.fn_loan_beneficiaries_replace(uuid, uuid, jsonb) from public, anon, authenticated;

-- ==============================================================================
-- 5. RPC de alta y edición
-- ==============================================================================
create or replace function public.create_loan(
  p_person_id uuid,
  p_amount numeric,
  p_currency_id uuid,
  p_interest_type_id uuid,
  p_interest_rate numeric default null,
  p_fixed_interest_amount numeric default null,
  p_disbursement_date date default null,
  p_due_date date default null,
  p_payment_modality_id uuid default null,
  p_description text default null,
  p_beneficiaries jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_loan_id uuid;
begin
  v_owner_id := (select auth.uid());
  if v_owner_id is null then
    raise exception 'No autenticado';
  end if;

  insert into public.loans (
    person_id,
    amount,
    currency_id,
    interest_type_id,
    interest_rate,
    fixed_interest_amount,
    disbursement_date,
    due_date,
    payment_modality_id,
    description
  ) values (
    p_person_id,
    p_amount,
    p_currency_id,
    p_interest_type_id,
    p_interest_rate,
    p_fixed_interest_amount,
    p_disbursement_date,
    p_due_date,
    p_payment_modality_id,
    nullif(btrim(p_description), '')
  )
  returning id into v_loan_id;

  perform public.fn_loan_beneficiaries_replace(v_loan_id, v_owner_id, p_beneficiaries);

  return v_loan_id;
end;
$$;

comment on function public.create_loan(uuid, numeric, uuid, uuid, numeric, numeric, date, date, uuid, text, jsonb) is
  'Alta atómica del préstamo y su reparto de beneficiarios (RN-46, spec 010).';

revoke execute on function public.create_loan(uuid, numeric, uuid, uuid, numeric, numeric, date, date, uuid, text, jsonb) from public, anon;
grant execute on function public.create_loan(uuid, numeric, uuid, uuid, numeric, numeric, date, date, uuid, text, jsonb) to authenticated;

create or replace function public.update_loan(
  p_loan_id uuid,
  p_amount numeric,
  p_currency_id uuid,
  p_interest_type_id uuid,
  p_interest_rate numeric default null,
  p_fixed_interest_amount numeric default null,
  p_disbursement_date date default null,
  p_due_date date default null,
  p_payment_modality_id uuid default null,
  p_description text default null,
  p_beneficiaries jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_active_payments integer;
begin
  v_owner_id := (select auth.uid());
  if v_owner_id is null then
    raise exception 'No autenticado';
  end if;

  perform 1
  from public.loans l
  where l.id = p_loan_id
    and l.owner_id = v_owner_id
  for update;

  if not found then
    raise exception 'El préstamo no existe o no tienes permiso para verlo';
  end if;

  select count(*) into v_active_payments
  from public.payments p
  where p.loan_id = p_loan_id
    and p.status = 'active';

  update public.loans
  set amount = p_amount,
      currency_id = p_currency_id,
      interest_type_id = p_interest_type_id,
      interest_rate = p_interest_rate,
      fixed_interest_amount = p_fixed_interest_amount,
      disbursement_date = p_disbursement_date,
      due_date = p_due_date,
      payment_modality_id = p_payment_modality_id,
      description = nullif(btrim(p_description), '')
  where id = p_loan_id;

  -- RN-43 / RF-08: con pagos vigentes el reparto es inmutable. Se acepta el
  -- mismo reparto que ya existe (la UI lo envía en solo lectura) y se rechaza
  -- cualquier cambio.
  if v_active_payments > 0 and p_beneficiaries is not null then
    if jsonb_typeof(p_beneficiaries) <> 'array'
       or (select count(*) from public.loan_beneficiaries lb where lb.loan_id = p_loan_id)
          <> jsonb_array_length(p_beneficiaries)
       or exists (
         select 1
         from jsonb_to_recordset(p_beneficiaries) as b(person_id uuid, amount numeric)
         where not exists (
           select 1
           from public.loan_beneficiaries lb
           where lb.loan_id = p_loan_id
             and lb.person_id = b.person_id
             and lb.amount = b.amount
         )
       ) then
      raise exception 'Con pagos vigentes no se pueden modificar los beneficiarios (RN-43)';
    end if;
  elsif p_beneficiaries is not null then
    perform public.fn_loan_beneficiaries_replace(p_loan_id, v_owner_id, p_beneficiaries);
  end if;
end;
$$;

comment on function public.update_loan(uuid, numeric, uuid, uuid, numeric, numeric, date, date, uuid, text, jsonb) is
  'Edición atómica del préstamo y su reparto; el reparto es inmutable con pagos vigentes (RN-43, RN-46).';

revoke execute on function public.update_loan(uuid, numeric, uuid, uuid, numeric, numeric, date, date, uuid, text, jsonb) from public, anon;
grant execute on function public.update_loan(uuid, numeric, uuid, uuid, numeric, numeric, date, date, uuid, text, jsonb) to authenticated;

-- ==============================================================================
-- 6. Escrituras directas: solo por RPC (RN-46)
-- ==============================================================================
revoke insert, update on table public.loans from authenticated;
revoke all on table public.loan_beneficiaries from public, anon, authenticated;
grant select on table public.loan_beneficiaries to authenticated;

-- ==============================================================================
-- 7. Reparto proporcional derivado (RN-44, RN-45)
-- ==============================================================================
create or replace view public.v_loan_beneficiary_balances with (security_invoker = true) as
with base as (
  select
    b.id as beneficiary_id,
    b.owner_id,
    b.loan_id,
    b.person_id,
    p.last_name || ', ' || p.first_name as person_full_name,
    b.amount,
    o.amount as loan_amount,
    round(b.amount / o.amount * 100.0, 2)::numeric(7,2) as share,
    o.interest_accrued as total_interest_accrued,
    o.interest_paid as total_interest_paid,
    o.interest_outstanding as total_interest_outstanding,
    o.capital_outstanding as total_capital_outstanding,
    o.paid_amount as total_paid,
    o.balance as total_balance,
    row_number() over (
      partition by b.loan_id
      order by b.amount desc, b.id asc
    ) as position
  from public.loan_beneficiaries b
  join public.v_loans_overview o on o.id = b.loan_id
  join public.people p on p.id = b.person_id
),
rounded as (
  select
    c.*,
    round(c.total_interest_accrued * c.amount / c.loan_amount, 2) as interest_accrued_part,
    round(c.total_interest_paid * c.amount / c.loan_amount, 2) as interest_paid_part,
    round(c.total_interest_outstanding * c.amount / c.loan_amount, 2) as interest_outstanding_part,
    round(c.total_capital_outstanding * c.amount / c.loan_amount, 2) as capital_outstanding_part,
    round(c.total_paid * c.amount / c.loan_amount, 2) as paid_amount_part,
    round(c.total_balance * c.amount / c.loan_amount, 2) as balance_part
  from base c
),
sums as (
  select
    r.*,
    sum(r.interest_accrued_part) over (partition by r.loan_id) as sum_interest_accrued,
    sum(r.interest_paid_part) over (partition by r.loan_id) as sum_interest_paid,
    sum(r.interest_outstanding_part) over (partition by r.loan_id) as sum_interest_outstanding,
    sum(r.capital_outstanding_part) over (partition by r.loan_id) as sum_capital_outstanding,
    sum(r.paid_amount_part) over (partition by r.loan_id) as sum_paid_amount,
    sum(r.balance_part) over (partition by r.loan_id) as sum_balance
  from rounded r
)
select
  s.beneficiary_id,
  s.owner_id,
  s.loan_id,
  s.person_id,
  s.person_full_name,
  s.amount::numeric(14,2) as amount,
  s.share,
  case when s.position = 1
    then (s.total_interest_accrued - s.sum_interest_accrued + s.interest_accrued_part)
    else s.interest_accrued_part end::numeric(14,2) as interest_accrued,
  case when s.position = 1
    then (s.total_interest_paid - s.sum_interest_paid + s.interest_paid_part)
    else s.interest_paid_part end::numeric(14,2) as interest_paid,
  case when s.position = 1
    then (s.total_interest_outstanding - s.sum_interest_outstanding + s.interest_outstanding_part)
    else s.interest_outstanding_part end::numeric(14,2) as interest_outstanding,
  case when s.position = 1
    then (s.total_capital_outstanding - s.sum_capital_outstanding + s.capital_outstanding_part)
    else s.capital_outstanding_part end::numeric(14,2) as capital_outstanding,
  case when s.position = 1
    then (s.total_paid - s.sum_paid_amount + s.paid_amount_part)
    else s.paid_amount_part end::numeric(14,2) as paid_amount,
  case when s.position = 1
    then (s.total_balance - s.sum_balance + s.balance_part)
    else s.balance_part end::numeric(14,2) as balance
from sums s;

comment on view public.v_loan_beneficiary_balances is
  'Reparto proporcional por beneficiario de interés acumulado, pagado y pendiente, capital y saldo; el residuo va al mayor monto (RN-44).';

revoke all on table public.v_loan_beneficiary_balances from public, anon, authenticated;
grant select on table public.v_loan_beneficiary_balances to authenticated;

create or replace view public.v_report_beneficiaries with (security_invoker = true) as
select
  b.beneficiary_id,
  b.owner_id,
  b.loan_id,
  b.person_id,
  b.person_full_name,
  b.amount,
  b.share,
  b.interest_accrued,
  b.interest_paid,
  b.interest_outstanding,
  b.capital_outstanding,
  b.paid_amount,
  b.balance,
  o.person_id as loan_person_id,
  o.person_full_name as loan_person_full_name,
  o.currency_id,
  o.currency_code,
  o.currency_name,
  o.disbursement_date,
  o.due_date,
  o.next_due_date,
  o.days_to_due,
  o.overdue_days,
  o.financial_status
from public.v_loan_beneficiary_balances b
join public.v_loans_overview o on o.id = b.loan_id
where o.financial_status <> 'voided';

comment on view public.v_report_beneficiaries is
  'Reporte por beneficiario de préstamos no anulados; los totales cuadran con el préstamo y la cartera (RN-45).';

revoke all on table public.v_report_beneficiaries from public, anon, authenticated;
grant select on table public.v_report_beneficiaries to authenticated;

notify pgrst, 'reload schema';
