-- ==============================================================================
-- Migración 024: beneficiarios opcionales y deudor excluido (spec 011)
--
-- Aplicar DESPUÉS de la 023. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Cero beneficiarios permitido; si hay filas, la suma sigue siendo el
--     capital del préstamo (RN-41 v2).
--   - El deudor no puede figurar como beneficiario en alta ni en edición
--     (RN-42 v2).
--   - Las vistas por beneficiario agregan una fila implícita del deudor al
--     100 % cuando el préstamo no tiene reparto explícito (RN-45 v2).
--   - El reparto existente que incluye al deudor se retira completo y el
--     préstamo pasa a beneficiario implícito.
-- ==============================================================================

-- ==============================================================================
-- 1. Triggers fuera de servicio durante la migración de datos
-- ==============================================================================
drop trigger if exists trg_loan_beneficiaries_validate on public.loan_beneficiaries;
drop trigger if exists trg_loan_beneficiaries_totals on public.loan_beneficiaries;
drop trigger if exists trg_loans_beneficiaries_totals on public.loans;

-- ==============================================================================
-- 2. Datos existentes
--    Un reparto que incluye al deudor deja de ser válido. Se retira completo
--    para no romper la suma; el préstamo queda con beneficiario implícito.
-- ==============================================================================
delete from public.loan_beneficiaries b
using public.loans l
where b.loan_id = l.id
  and exists (
    select 1
    from public.loan_beneficiaries d
    where d.loan_id = l.id
      and d.person_id = l.person_id
  );

-- ==============================================================================
-- 3. Validación de filas (RN-42 v2 y RN-43)
-- ==============================================================================
create or replace function public.fn_loan_beneficiaries_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loan_owner uuid;
  v_loan_person_id uuid;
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

  select l.owner_id, l.person_id
  into v_loan_owner, v_loan_person_id
  from public.loans l
  where l.id = new.loan_id
  for share;

  if not found or v_loan_owner is distinct from new.owner_id then
    raise exception 'El préstamo del beneficiario no pertenece al usuario (RN-42)';
  end if;

  if new.person_id = v_loan_person_id then
    raise exception 'El deudor no puede ser beneficiario de su propio préstamo (RN-42)';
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
  'Valida propietario, préstamo, persona activa y que el deudor no sea beneficiario; bloquea cambios con pagos vigentes (RN-42 v2, RN-43).';

revoke execute on function public.fn_loan_beneficiaries_validate() from public, anon, authenticated;

create trigger trg_loan_beneficiaries_validate
  before insert or update or delete
  on public.loan_beneficiaries
  for each row
  execute function public.fn_loan_beneficiaries_validate();

-- ==============================================================================
-- 4. Invariante de suma (RN-41 v2)
--    Cero filas es válido; con filas, la suma debe ser exactamente el capital.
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

  -- Beneficiarios opcionales: sin filas no hay nada que validar.
  if v_count = 0 then
    return null;
  end if;

  if v_sum <> v_loan_amount then
    raise exception 'La suma de los beneficiarios debe ser igual al capital del préstamo (RN-41)';
  end if;

  return null;
end;
$$;

comment on function public.fn_loan_beneficiaries_check_totals() is
  'Constraint trigger diferido: permite cero beneficiarios y, si hay filas, exige la suma exacta del capital (RN-41 v2).';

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
-- 5. Reemplazo transaccional del reparto (RN-41, RN-42, RN-46)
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
  v_loan_person_id uuid;
  v_sum numeric(14,2);
  v_count integer;
begin
  select l.amount, l.person_id
  into v_loan_amount, v_loan_person_id
  from public.loans l
  where l.id = p_loan_id;

  if not found then
    raise exception 'El préstamo no existe o no tienes permiso para verlo';
  end if;

  -- Sin reparto explícito: se borran las filas y el préstamo queda con el
  -- beneficiario implícito del deudor.
  if p_beneficiaries is null
     or jsonb_typeof(p_beneficiaries) <> 'array'
     or jsonb_array_length(p_beneficiaries) = 0 then
    delete from public.loan_beneficiaries where loan_id = p_loan_id;
    return;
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
    where b.person_id = v_loan_person_id
  ) then
    raise exception 'El deudor no puede ser beneficiario de su propio préstamo (RN-42)';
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
  'Valida y reemplaza el reparto; acepta cero beneficiarios y excluye al deudor (RN-41 v2, RN-42 v2, RN-46).';

revoke execute on function public.fn_loan_beneficiaries_replace(uuid, uuid, jsonb) from public, anon, authenticated;

-- ==============================================================================
-- 6. Vistas con beneficiario implícito (RN-44, RN-45 v2)
-- ==============================================================================
drop view if exists public.v_report_beneficiaries;
drop view if exists public.v_loan_beneficiary_balances;

create view public.v_loan_beneficiary_balances with (security_invoker = true) as
with explicit as (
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
    false as is_implicit,
    row_number() over (
      partition by b.loan_id
      order by b.amount desc, b.id asc
    ) as position
  from public.loan_beneficiaries b
  join public.v_loans_overview o on o.id = b.loan_id
  join public.people p on p.id = b.person_id
),
implicit as (
  select
    o.id as beneficiary_id,
    o.owner_id,
    o.id as loan_id,
    o.person_id,
    o.person_full_name,
    o.amount,
    o.amount as loan_amount,
    100.00::numeric(7,2) as share,
    o.interest_accrued as total_interest_accrued,
    o.interest_paid as total_interest_paid,
    o.interest_outstanding as total_interest_outstanding,
    o.capital_outstanding as total_capital_outstanding,
    o.paid_amount as total_paid,
    o.balance as total_balance,
    true as is_implicit,
    1 as position
  from public.v_loans_overview o
  where not exists (
    select 1
    from public.loan_beneficiaries b
    where b.loan_id = o.id
  )
),
base as (
  select * from explicit
  union all
  select * from implicit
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
    else s.balance_part end::numeric(14,2) as balance,
  s.is_implicit
from sums s;

comment on view public.v_loan_beneficiary_balances is
  'Reparto proporcional por beneficiario; los préstamos sin reparto explícito muestran al deudor al 100 % como fila implícita (RN-44, RN-45 v2).';

revoke all on table public.v_loan_beneficiary_balances from public, anon, authenticated;
grant select on table public.v_loan_beneficiary_balances to authenticated;

create view public.v_report_beneficiaries with (security_invoker = true) as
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
  b.is_implicit,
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
  'Reporte por beneficiario de préstamos no anulados, incluido el deudor implícito; los totales cuadran con el préstamo y la cartera (RN-45 v2).';

revoke all on table public.v_report_beneficiaries from public, anon, authenticated;
grant select on table public.v_report_beneficiaries to authenticated;

notify pgrst, 'reload schema';
