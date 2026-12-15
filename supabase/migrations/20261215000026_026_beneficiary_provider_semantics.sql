-- ==============================================================================
-- Migración 026: beneficiarios como aportantes de capital (spec 014)
--
-- Aplicar DESPUÉS de la 025. No modifica las migraciones anteriores.
--
-- Alcance:
--   - El beneficiario es la persona que aporta el capital del préstamo; el
--     deudor lo recibe y nunca es beneficiario (RN-42 v3).
--   - Sin aportantes explícitos, la fila implícita es el prestamista al 100 %
--     (RN-41 v3, RN-45 v3).
--   - No hay cambios de tabla ni de datos: los repartos explícitos ya
--     representan aportes.
-- ==============================================================================

-- ==============================================================================
-- 1. Comentarios de las funciones de beneficiarios
-- ==============================================================================
comment on function public.fn_loan_beneficiaries_validate() is
  'Valida propietario, préstamo, persona activa y que el deudor no sea aportante; bloquea cambios con pagos vigentes (RN-42 v3, RN-43).';

comment on function public.fn_loan_beneficiaries_check_totals() is
  'Constraint trigger diferido: permite cero aportantes y, si hay filas, exige que la suma del capital aportado sea el capital del préstamo (RN-41 v3).';

comment on function public.fn_loan_beneficiaries_replace(uuid, uuid, jsonb) is
  'Valida y reemplaza los aportantes; acepta cero beneficiarios y excluye al deudor (RN-41 v3, RN-42 v3, RN-46).';

-- ==============================================================================
-- 2. Vistas con fila implícita del prestamista (RN-44, RN-45 v3)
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
    null::uuid as person_id,
    'Prestamista'::text as person_full_name,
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
  'Aportantes de capital por préstamo; sin reparto explícito muestra al prestamista al 100 % como fila implícita (RN-44, RN-45 v3).';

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
  'Reporte por aportante de préstamos no anulados, incluido el prestamista implícito; los totales cuadran con el préstamo y la cartera (RN-45 v3).';

revoke all on table public.v_report_beneficiaries from public, anon, authenticated;
grant select on table public.v_report_beneficiaries to authenticated;

notify pgrst, 'reload schema';
