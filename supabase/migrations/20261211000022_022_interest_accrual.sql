-- ==============================================================================
-- Migración 022: interés mensual y pagos de solo interés (spec 009)
--
-- Aplicar DESPUÉS de la 021. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Motor de devengo mensual derivado: tramos por cierre mensual y por pago.
--   - Prorrateo por días con base de 30 días por mes (RN-01 v2, RN-29).
--   - Pago aplicado primero al interés y el excedente al capital (RN-04 v2).
--   - Interés impago acumulado sin capitalización (RN-34).
--   - Vistas de periodos, saldos, alertas y reportes.
--   - `register_payment` v3: sin fechas futuras y saldo a la fecha del pago.
--
-- Todo es derivado: no se crean tablas de periodos ni de saldos (D-01).
-- ==============================================================================

-- ==============================================================================
-- 1. Dependencias que cambian de columnas
-- ==============================================================================
drop function if exists public.get_report_summary(text, date, date, uuid, text);

drop view if exists public.v_loan_alerts;
drop view if exists public.v_report_currencies;
drop view if exists public.v_report_loans;
drop view if exists public.v_loans_overview;
drop view if exists public.v_loan_interest_periods;
drop view if exists public.v_loan_balances;

-- El interés deja de ser un importe único: ahora se devenga por periodo.
alter table public.loans
  drop column if exists interest_amount;

-- ==============================================================================
-- 2. Motor de devengo
--    Recorrido único por préstamo: avanza desde el desembolso hasta `p_as_of`
--    cortando por cierres mensuales y por fechas de pago. Devuelve tramos de
--    interés y la asignación de cada pago.
-- ==============================================================================
create or replace function public.fn_loan_interest_core(
  p_loan_id uuid,
  p_as_of date
)
returns table (
  loan_id uuid,
  kind text,
  period_index integer,
  period_start date,
  period_end date,
  segment_start date,
  segment_end date,
  days integer,
  base_capital numeric,
  interest numeric,
  payment_id uuid,
  payment_date date,
  amount numeric,
  interest_portion numeric,
  capital_portion numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_as_of date := coalesce(p_as_of, public.today());
  v_loan record;
  v_event record;
  v_limit date;
  v_capital numeric(14,2);
  v_accrued numeric(14,2);
  v_paid_interest numeric(14,2);
  v_cursor date;
  v_index integer;
  v_period_start date;
  v_period_end date;
  v_period_base numeric(14,2);
  v_period_changed boolean;
  v_period_raw_total numeric(14,2);
  v_monthly_interest numeric(14,2);
  v_adjustment numeric(14,2);
  v_new_last numeric(14,2);
  v_segment_end date;
  v_segment_days integer;
  v_segment_interest numeric(14,2);
  v_interest_pending numeric(14,2);
  v_interest_portion numeric(14,2);
  v_capital_portion numeric(14,2);
  v_seg_start date[] := '{}';
  v_seg_end date[] := '{}';
  v_seg_days integer[] := '{}';
  v_seg_base numeric[] := '{}';
  v_seg_interest numeric[] := '{}';
  v_i integer;
begin
  for v_loan in
    select l.*
    from public.loans l
    where p_loan_id is null or l.id = p_loan_id
    order by l.id
  loop
    -- Un préstamo anulado deja de devengar en su fecha de anulación.
    v_limit := case
      when v_loan.status = 'voided' then least(v_as_of, v_loan.voided_at::date)
      else v_as_of
    end;

    v_capital := v_loan.amount;
    v_accrued := 0;
    v_paid_interest := 0;
    v_cursor := v_loan.disbursement_date;
    v_index := 1;
    v_period_start := v_loan.disbursement_date;
    v_period_end := (v_loan.disbursement_date + make_interval(months => 1))::date;
    v_period_base := v_capital;
    v_period_changed := false;
    v_period_raw_total := 0;
    v_seg_start := '{}';
    v_seg_end := '{}';
    v_seg_days := '{}';
    v_seg_base := '{}';
    v_seg_interest := '{}';

    -- Eventos ordenados: pagos vigentes y un cierre sintético en la fecha de
    -- corte (hoy o la fecha consultada).
    for v_event in
      select e.is_payment, e.payment_id, e.payment_date, e.amount
      from (
        select true as is_payment, p.id as payment_id, p.payment_date, p.amount,
               p.created_at, p.id
        from public.payments p
        where p.loan_id = v_loan.id
          and p.status = 'active'
          and p.payment_date <= v_limit
        union all
        select false, null::uuid, v_limit, null::numeric, null::timestamptz, null::uuid
      ) e
      order by e.payment_date, e.created_at nulls last, e.id nulls last
    loop
      -- Devengo desde el cursor hasta la fecha del evento.
      while v_cursor < v_event.payment_date and v_capital > 0 loop
        v_segment_end := least(v_event.payment_date, v_period_end);
        v_segment_days := v_segment_end - v_cursor;

        exit when v_segment_days <= 0;

        if v_loan.interest_rate is not null then
          v_segment_interest := round(
            v_capital * v_loan.interest_rate / 100.0 * v_segment_days / 30.0,
            2
          );
        else
          v_segment_interest := round(
            v_loan.fixed_interest_amount * v_segment_days / 30.0,
            2
          );
        end if;

        v_accrued := v_accrued + v_segment_interest;
        v_period_raw_total := v_period_raw_total + v_segment_interest;

        v_seg_start := array_append(v_seg_start, v_cursor);
        v_seg_end := array_append(v_seg_end, v_segment_end);
        v_seg_days := array_append(v_seg_days, v_segment_days);
        v_seg_base := array_append(v_seg_base, v_capital);
        v_seg_interest := array_append(v_seg_interest, v_segment_interest);

        v_cursor := v_segment_end;

        if v_cursor = v_period_end then
          -- Un periodo completo sin cambios de capital rinde exactamente la
          -- tasa mensual, aunque el mes tenga 28 o 31 días (RN-29).
          if not v_period_changed then
            v_monthly_interest := case
              when v_loan.interest_rate is not null
                then round(v_period_base * v_loan.interest_rate / 100.0, 2)
              else v_loan.fixed_interest_amount
            end;
            v_adjustment := v_monthly_interest - v_period_raw_total;

            if v_adjustment <> 0 then
              v_i := array_length(v_seg_interest, 1);
              v_new_last := greatest(v_seg_interest[v_i] + v_adjustment, 0);
              v_accrued := v_accrued + (v_new_last - v_seg_interest[v_i]);
              v_seg_interest[v_i] := v_new_last;
            end if;
          end if;

          for v_i in 1 .. coalesce(array_length(v_seg_start, 1), 0) loop
            loan_id := v_loan.id;
            kind := 'segment';
            period_index := v_index;
            period_start := v_period_start;
            period_end := v_period_end;
            segment_start := v_seg_start[v_i];
            segment_end := v_seg_end[v_i];
            days := v_seg_days[v_i];
            base_capital := v_seg_base[v_i];
            interest := v_seg_interest[v_i];
            payment_id := null;
            payment_date := null;
            amount := null;
            interest_portion := null;
            capital_portion := null;
            return next;
          end loop;

          v_seg_start := '{}';
          v_seg_end := '{}';
          v_seg_days := '{}';
          v_seg_base := '{}';
          v_seg_interest := '{}';

          v_index := v_index + 1;
          v_period_start := v_period_end;
          v_period_end := (v_loan.disbursement_date + make_interval(months => v_index))::date;
          v_period_base := v_capital;
          v_period_changed := false;
          v_period_raw_total := 0;
        end if;
      end loop;

      if v_event.is_payment then
        -- Se emiten los tramos parciales antes de asignar el pago.
        for v_i in 1 .. coalesce(array_length(v_seg_start, 1), 0) loop
          loan_id := v_loan.id;
          kind := 'segment';
          period_index := v_index;
          period_start := v_period_start;
          period_end := v_period_end;
          segment_start := v_seg_start[v_i];
          segment_end := v_seg_end[v_i];
          days := v_seg_days[v_i];
          base_capital := v_seg_base[v_i];
          interest := v_seg_interest[v_i];
          payment_id := null;
          payment_date := null;
          amount := null;
          interest_portion := null;
          capital_portion := null;
          return next;
        end loop;

        v_seg_start := '{}';
        v_seg_end := '{}';
        v_seg_days := '{}';
        v_seg_base := '{}';
        v_seg_interest := '{}';

        v_interest_pending := greatest(v_accrued - v_paid_interest, 0);
        v_interest_portion := least(v_event.amount, v_interest_pending);
        v_capital_portion := v_event.amount - v_interest_portion;

        v_paid_interest := v_paid_interest + v_interest_portion;
        v_capital := v_capital - v_capital_portion;

        -- Un pago al inicio del periodo fija la base sin considerarlo un
        -- cambio a mitad de periodo.
        if v_capital_portion > 0 then
          if v_period_raw_total = 0 and v_cursor = v_period_start then
            v_period_base := v_capital;
          else
            v_period_changed := true;
          end if;
        end if;

        loan_id := v_loan.id;
        kind := 'payment';
        period_index := null;
        period_start := null;
        period_end := null;
        segment_start := null;
        segment_end := null;
        days := null;
        base_capital := null;
        interest := null;
        payment_id := v_event.payment_id;
        payment_date := v_event.payment_date;
        amount := v_event.amount;
        interest_portion := v_interest_portion;
        capital_portion := v_capital_portion;
        return next;
      end if;
    end loop;

    -- Periodo en curso al corte: se emite con el prorrateo por días.
    for v_i in 1 .. coalesce(array_length(v_seg_start, 1), 0) loop
      loan_id := v_loan.id;
      kind := 'segment';
      period_index := v_index;
      period_start := v_period_start;
      period_end := v_period_end;
      segment_start := v_seg_start[v_i];
      segment_end := v_seg_end[v_i];
      days := v_seg_days[v_i];
      base_capital := v_seg_base[v_i];
      interest := v_seg_interest[v_i];
      payment_id := null;
      payment_date := null;
      amount := null;
      interest_portion := null;
      capital_portion := null;
      return next;
    end loop;
  end loop;
end;
$$;

comment on function public.fn_loan_interest_core(uuid, date) is
  'Motor de devengo mensual: tramos de interés y asignación interés/capital de cada pago hasta la fecha indicada (spec 009).';

revoke execute on function public.fn_loan_interest_core(uuid, date) from public, anon;
grant execute on function public.fn_loan_interest_core(uuid, date) to authenticated;

-- ==============================================================================
-- 3. Funciones públicas del motor
-- ==============================================================================
create or replace function public.fn_loan_interest_ledger(p_loan_id uuid default null)
returns table (
  loan_id uuid,
  period_index integer,
  period_start date,
  period_end date,
  segment_start date,
  segment_end date,
  days integer,
  base_capital numeric,
  interest numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.loan_id, c.period_index, c.period_start, c.period_end,
         c.segment_start, c.segment_end, c.days, c.base_capital, c.interest
  from public.fn_loan_interest_core(p_loan_id, public.today()) c
  where c.kind = 'segment'
  order by c.loan_id, c.segment_start;
$$;

comment on function public.fn_loan_interest_ledger(uuid) is
  'Tramos de interés devengados por préstamo hasta hoy; null devuelve todos los visibles por RLS (spec 009).';

revoke execute on function public.fn_loan_interest_ledger(uuid) from public, anon;
grant execute on function public.fn_loan_interest_ledger(uuid) to authenticated;

create or replace function public.fn_loan_payment_allocations(p_loan_id uuid default null)
returns table (
  payment_id uuid,
  loan_id uuid,
  payment_date date,
  amount numeric,
  interest_portion numeric,
  capital_portion numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.payment_id, c.loan_id, c.payment_date, c.amount,
         c.interest_portion, c.capital_portion
  from public.fn_loan_interest_core(p_loan_id, public.today()) c
  where c.kind = 'payment'
  order by c.loan_id, c.payment_date, c.payment_id;
$$;

comment on function public.fn_loan_payment_allocations(uuid) is
  'Asignación derivada de cada pago: primero interés pendiente y luego capital (RN-04 v2, spec 009).';

revoke execute on function public.fn_loan_payment_allocations(uuid) from public, anon;
grant execute on function public.fn_loan_payment_allocations(uuid) to authenticated;

create or replace function public.fn_loan_interest_summary(p_loan_id uuid)
returns table (
  capital_outstanding numeric,
  interest_accrued numeric,
  interest_paid numeric,
  interest_outstanding numeric,
  capital_paid numeric,
  next_period_end date,
  first_unpaid_period_end date,
  overdue_days integer,
  current_period_start date,
  current_period_end date
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_loan record;
  v_today date := public.today();
  v_index integer := 1;
  v_next_end date;
  v_current_start date;
  v_capital_out numeric(14,2);
  v_balance numeric(14,2);
begin
  select * into v_loan
  from public.loans
  where id = p_loan_id;

  if not found then
    return;
  end if;

  -- Próximo cierre mensual (el mismo día de cada mes, ajustado al último día).
  v_next_end := (v_loan.disbursement_date + make_interval(months => 1))::date;
  while v_next_end < v_today loop
    v_index := v_index + 1;
    v_next_end := (v_loan.disbursement_date + make_interval(months => v_index))::date;
  end loop;

  v_current_start := case
    when v_index = 1 then v_loan.disbursement_date
    else (v_loan.disbursement_date + make_interval(months => v_index - 1))::date
  end;

  return query
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, v_today)
  ),
  segments as (
    select * from core where core.kind = 'segment'
  ),
  payments as (
    select * from core where core.kind = 'payment'
  ),
  periods as (
    select s.period_index,
           max(s.period_end) as period_end,
           sum(s.interest) as interest
    from segments s
    group by s.period_index
  ),
  period_calc as (
    select p.period_index,
           p.period_end,
           p.interest,
           coalesce(
             sum(p.interest) over (
               order by p.period_index
               rows between unbounded preceding and 1 preceding
             ),
             0
           ) as previous_interest
    from periods p
  ),
  period_paid as (
    select pc.period_index,
           pc.period_end,
           pc.interest,
           greatest(
             least(
               (
                 select coalesce(sum(pay.interest_portion), 0)
                 from payments pay
               ) - pc.previous_interest,
               pc.interest
             ),
             0
           ) as interest_paid
    from period_calc pc
  ),
  totals as (
    select
      coalesce((select sum(s.interest) from segments s), 0) as accrued,
      coalesce((select sum(pay.interest_portion) from payments pay), 0) as paid,
      coalesce((select sum(pay.capital_portion) from payments pay), 0) as capital_paid,
      (
        select min(pp.period_end)
        from period_paid pp
        where pp.period_end < v_today
          and pp.interest - pp.interest_paid > 0
      ) as first_unpaid
  )
  select
    (v_loan.amount - t.capital_paid)::numeric(14,2) as capital_outstanding,
    t.accrued::numeric(14,2) as interest_accrued,
    t.paid::numeric(14,2) as interest_paid,
    (t.accrued - t.paid)::numeric(14,2) as interest_outstanding,
    t.capital_paid::numeric(14,2) as capital_paid,
    case
      when v_loan.status = 'voided' then null
      when v_loan.amount - t.capital_paid <= 0 then null
      else v_next_end
    end as next_period_end,
    t.first_unpaid,
    case
      when v_loan.status = 'voided' then 0
      when (v_loan.amount - t.capital_paid) + (t.accrued - t.paid) <= 0 then 0
      else (
        v_today - least(
          coalesce(t.first_unpaid, v_today),
          coalesce(case when v_loan.due_date < v_today then v_loan.due_date end, v_today)
        )
      )::integer
    end as overdue_days,
    case
      when v_loan.status = 'voided' then null
      when v_loan.amount - t.capital_paid <= 0 then null
      else v_current_start
    end as current_period_start,
    case
      when v_loan.status = 'voided' then null
      when v_loan.amount - t.capital_paid <= 0 then null
      else v_next_end
    end as current_period_end
  from totals t;
end;
$$;

comment on function public.fn_loan_interest_summary(uuid) is
  'Resumen derivado del préstamo: capital, interés devengado, pagado y pendiente, próximo cierre y atraso (spec 009).';

revoke execute on function public.fn_loan_interest_summary(uuid) from public, anon;
grant execute on function public.fn_loan_interest_summary(uuid) to authenticated;

-- ==============================================================================
-- 4. Saldo total a una fecha (para validar pagos retroactivos)
-- ==============================================================================
create or replace function public.fn_loan_balance_at(p_loan_id uuid, p_as_of date)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, p_as_of)
  )
  select (
    l.amount
    + coalesce((select sum(c.interest) from core c where c.kind = 'segment'), 0)
    - coalesce((select sum(c.amount) from core c where c.kind = 'payment'), 0)
  )::numeric(14,2)
  from public.loans l
  where l.id = p_loan_id;
$$;

comment on function public.fn_loan_balance_at(uuid, date) is
  'Saldo total (capital + interés devengado - pagos) de un préstamo a una fecha (RN-07 v2).';

revoke execute on function public.fn_loan_balance_at(uuid, date) from public, anon;
grant execute on function public.fn_loan_balance_at(uuid, date) to authenticated;

-- ==============================================================================
-- 5. Periodos de interés
-- ==============================================================================
create or replace view public.v_loan_interest_periods with (security_invoker = true) as
with ledger as (
  select * from public.fn_loan_interest_ledger(null)
),
paid_total as (
  select a.loan_id,
         sum(a.interest_portion)::numeric(14,2) as total_paid
  from public.fn_loan_payment_allocations(null) a
  group by a.loan_id
),
periods as (
  select l.loan_id,
         l.period_index,
         min(l.period_start) as period_start,
         max(l.period_end) as period_end,
         (array_agg(l.base_capital order by l.segment_start))[1] as base_capital,
         sum(l.days)::integer as days,
         sum(l.interest)::numeric(14,2) as interest
  from ledger l
  group by l.loan_id, l.period_index
),
calc as (
  select p.*,
         coalesce(
           sum(p.interest) over (
             partition by p.loan_id
             order by p.period_index
             rows between unbounded preceding and 1 preceding
           ),
           0
         ) as previous_interest
  from periods p
),
paid as (
  select c.*,
         greatest(
           least(coalesce(pt.total_paid, 0) - c.previous_interest, c.interest),
           0
         )::numeric(14,2) as interest_paid
  from calc c
  left join paid_total pt on pt.loan_id = c.loan_id
)
select
  p.loan_id,
  p.period_index,
  p.period_start,
  p.period_end,
  p.base_capital,
  p.days,
  p.interest,
  p.interest_paid,
  (p.interest - p.interest_paid)::numeric(14,2) as interest_outstanding,
  case
    when p.period_end >= public.today() then 'pending'
    when p.interest - p.interest_paid <= 0 then 'paid'
    when p.interest_paid <= 0 then 'due'
    else 'partial'
  end as status
from paid p;

comment on view public.v_loan_interest_periods is
  'Periodos mensuales de interés derivados: capital base, días, interés, pagado, pendiente y estado (spec 009).';

revoke all on table public.v_loan_interest_periods from public, anon, authenticated;
grant select on table public.v_loan_interest_periods to authenticated;

-- ==============================================================================
-- 6. Saldos y estado financiero (rediseñados)
-- ==============================================================================
create or replace view public.v_loan_balances with (security_invoker = true) as
select
  l.*,
  coalesce(s.capital_outstanding, 0)::numeric(14,2) as capital_outstanding,
  coalesce(s.interest_accrued, 0)::numeric(14,2) as interest_accrued,
  coalesce(s.interest_paid, 0)::numeric(14,2) as interest_paid,
  coalesce(s.interest_outstanding, 0)::numeric(14,2) as interest_outstanding,
  (l.amount + coalesce(s.interest_accrued, 0))::numeric(14,2) as total_due,
  (coalesce(s.capital_paid, 0) + coalesce(s.interest_paid, 0))::numeric(14,2) as paid_amount,
  (coalesce(s.capital_outstanding, 0) + coalesce(s.interest_outstanding, 0))::numeric(14,2) as balance,
  coalesce(s.interest_paid, 0)::numeric(14,2) as interest_recovered,
  coalesce(s.capital_paid, 0)::numeric(14,2) as principal_recovered,
  s.next_period_end as next_due_date,
  case
    when s.next_period_end is null then null
    else (s.next_period_end - public.today())::integer
  end as days_to_due,
  coalesce(s.overdue_days, 0) as overdue_days,
  case
    when coalesce(s.overdue_days, 0) > 0 then public.today() - s.overdue_days
    else null
  end as overdue_since,
  case
    when l.status = 'voided' then 'voided'
    when coalesce(s.capital_outstanding, 0) + coalesce(s.interest_outstanding, 0) <= 0 then 'paid'
    when coalesce(s.overdue_days, 0) > 0 then 'overdue'
    else 'current'
  end as financial_status
from public.loans l
left join lateral public.fn_loan_interest_summary(l.id) s on true;

comment on view public.v_loan_balances is
  'Vista que deriva en tiempo real capital pendiente, interés devengado, pagado y pendiente, saldo, próximo cierre y atraso (spec 009).';

revoke all on table public.v_loan_balances from public, anon;
grant select on table public.v_loan_balances to authenticated;

-- ==============================================================================
-- 7. Listado de préstamos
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
  'Listado de préstamos del propietario: saldos e interés desde v_loan_balances, persona, catálogos, próximo cierre y atraso (spec 009).';

revoke all on table public.v_loans_overview from public, anon, authenticated;
grant select on table public.v_loans_overview to authenticated;

-- ==============================================================================
-- 8. Alertas de vencimiento
-- ==============================================================================
create or replace view public.v_loan_alerts with (security_invoker = true) as
select
  o.id as loan_id,
  o.owner_id,
  o.person_id,
  o.person_full_name,
  o.currency_code,
  o.interest_outstanding,
  o.balance,
  case when o.overdue_days > 0 then 'overdue' else 'due_soon' end as alert_type,
  case
    when o.overdue_days > 0 then o.overdue_since
    else o.next_due_date
  end as alert_date,
  case
    when o.overdue_days > 0 then o.overdue_days
    else o.days_to_due
  end as days,
  coalesce(p.interest, 0)::numeric(14,2) as period_interest
from public.v_loans_overview o
left join lateral (
  select ip.interest
  from public.v_loan_interest_periods ip
  where ip.loan_id = o.id
    and ip.period_end >= public.today()
  order by ip.period_end
  limit 1
) p on true
where o.financial_status not in ('voided', 'paid')
  and o.balance > 0
  and (
    o.overdue_days > 0
    or (
      o.next_due_date is not null
      and o.next_due_date - public.today() <= 7
    )
  );

comment on view public.v_loan_alerts is
  'Alertas por préstamo: vencido con días de atraso o por vencer dentro de 7 días, con el interés del próximo periodo (RN-37, spec 009).';

revoke all on table public.v_loan_alerts from public, anon, authenticated;
grant select on table public.v_loan_alerts to authenticated;

-- ==============================================================================
-- 9. Reportes
-- ==============================================================================
create or replace view public.v_report_loans with (security_invoker = true) as
select
  o.id,
  o.owner_id,
  o.person_id,
  o.person_full_name,
  o.amount,
  o.interest_accrued,
  o.interest_paid,
  o.interest_outstanding,
  o.total_due,
  o.paid_amount,
  o.balance,
  o.interest_recovered,
  o.disbursement_date,
  o.due_date,
  o.next_due_date,
  o.days_to_due,
  o.overdue_days,
  o.financial_status,
  o.currency_id,
  o.currency_code,
  o.currency_name
from public.v_loans_overview o
where o.financial_status <> 'voided';

comment on view public.v_report_loans is
  'Reporte de préstamos no anulados: importes, interés acumulado y pendiente, próximo cierre y atraso (spec 009).';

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

drop function if exists public.get_report_summary(text, date, date, uuid, text);

create or replace function public.get_report_summary(
  p_currency_code text,
  p_from date default null,
  p_to date default null,
  p_person_id uuid default null,
  p_status text default null
)
returns table (
  total_lent numeric(14,2),
  total_recovered numeric(14,2),
  interest_generated numeric(14,2),
  interest_recovered numeric(14,2),
  interest_pending numeric(14,2),
  pending_balance numeric(14,2),
  current_count integer,
  overdue_count integer,
  paid_count integer,
  loan_count integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_currency_code is null or btrim(p_currency_code) = '' then
    raise exception 'La moneda es obligatoria para calcular el resumen (RN-06)';
  end if;

  if p_status is not null and p_status not in ('all', 'current', 'overdue', 'paid') then
    raise exception 'Estado financiero no válido: %', p_status;
  end if;

  return query
  select
    coalesce(sum(r.amount), 0)::numeric(14,2),
    coalesce(sum(r.paid_amount), 0)::numeric(14,2),
    coalesce(sum(r.interest_accrued), 0)::numeric(14,2),
    coalesce(sum(r.interest_recovered), 0)::numeric(14,2),
    coalesce(sum(r.interest_outstanding), 0)::numeric(14,2),
    coalesce(sum(r.balance), 0)::numeric(14,2),
    count(*) filter (where r.financial_status = 'current')::integer,
    count(*) filter (where r.financial_status = 'overdue')::integer,
    count(*) filter (where r.financial_status = 'paid')::integer,
    count(*)::integer
  from public.v_report_loans r
  where r.currency_code = p_currency_code
    and (p_from is null or r.disbursement_date >= p_from)
    and (p_to is null or r.disbursement_date <= p_to)
    and (p_person_id is null or r.person_id = p_person_id)
    and (p_status is null or p_status = 'all' or r.financial_status = p_status);
end;
$$;

comment on function public.get_report_summary(text, date, date, uuid, text) is
  'Resumen de cartera por moneda con interés acumulado, recuperado y pendiente, y filtros opcionales (spec 009).';

revoke all on function public.get_report_summary(text, date, date, uuid, text) from public, anon;
grant execute on function public.get_report_summary(text, date, date, uuid, text) to authenticated;

-- ==============================================================================
-- 10. register_payment v3: sin fechas futuras y saldo a la fecha del pago
-- ==============================================================================
create or replace function public.register_payment(
  p_loan_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_loan record;
  v_balance_at_date numeric(14,2);
  v_balance_today numeric(14,2);
  v_capital_outstanding numeric(14,2);
  v_payment_id uuid;
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto del pago debe ser mayor a 0 (RN-07)';
  end if;

  if p_payment_date is null then
    raise exception 'La fecha de pago es obligatoria';
  end if;

  -- Bloqueo del préstamo para serializar pagos concurrentes (RN-10).
  select * into v_loan
  from public.loans
  where id = p_loan_id and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  if v_loan.status <> 'active' then
    raise exception 'Solo se pueden registrar pagos en préstamos activos (RN-08)';
  end if;

  if p_payment_date < v_loan.disbursement_date then
    raise exception 'La fecha de pago no puede ser anterior a la fecha de desembolso (RN-11)';
  end if;

  -- RN-38: no se puede pagar interés que aún no se devengó.
  if p_payment_date > public.today() then
    raise exception 'La fecha de pago no puede ser futura (RN-38)';
  end if;

  -- RN-07 v2: el pago no puede superar el saldo a su fecha.
  v_balance_at_date := public.fn_loan_balance_at(p_loan_id, p_payment_date);
  if coalesce(v_balance_at_date, 0) <= 0 then
    raise exception 'El préstamo ya no tiene saldo pendiente (RN-08)';
  end if;

  if p_amount > v_balance_at_date then
    raise exception 'El monto del pago no puede superar el saldo pendiente a la fecha del pago (RN-07)';
  end if;

  -- Protección adicional: un pago retroactivo no debe dejar sin saldo a los
  -- pagos posteriores ya registrados.
  v_balance_today := public.fn_loan_balance_at(p_loan_id, public.today());
  if p_amount > coalesce(v_balance_today, 0) then
    raise exception 'El monto del pago no puede superar el saldo pendiente (RN-07)';
  end if;

  insert into public.payments (
    owner_id,
    loan_id,
    amount,
    payment_date,
    notes,
    status
  ) values (
    v_current_user_id,
    p_loan_id,
    p_amount,
    p_payment_date,
    nullif(btrim(p_notes), ''),
    'active'
  )
  returning id into v_payment_id;

  -- Verificación final: si el pago deja capital negativo, invalida el alta.
  select s.capital_outstanding
  into v_capital_outstanding
  from public.fn_loan_interest_summary(p_loan_id) s;

  if v_capital_outstanding < 0 then
    raise exception 'El monto del pago no puede superar el saldo pendiente (RN-07)';
  end if;

  return v_payment_id;
end;
$$;

comment on function public.register_payment(uuid, numeric, date, text) is
  'Registra un pago activo: valida RN-38, el saldo a la fecha del pago y aplica primero interés en las vistas (spec 009).';

revoke execute on function public.register_payment(uuid, numeric, date, text) from public, anon;
grant execute on function public.register_payment(uuid, numeric, date, text) to authenticated;

-- ==============================================================================
-- 11. RN-15: la baja de personas usa el saldo derivado
-- ==============================================================================
create or replace function public.fn_people_enforce_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_open_loan boolean;
begin
  if tg_op = 'INSERT' then
    new.owner_id := coalesce((select auth.uid()), new.owner_id);

    new.first_name := btrim(new.first_name);
    new.last_name := btrim(new.last_name);
    new.document_number := nullif(btrim(new.document_number), '');
    new.phone := nullif(btrim(new.phone), '');
    new.email := nullif(btrim(new.email), '');
    new.address := nullif(btrim(new.address), '');
    new.notes := nullif(btrim(new.notes), '');

    new.is_active := true;
    new.deleted_at := null;
    new.deleted_reason := null;
    new.created_at := now();
    new.updated_at := now();

    return new;
  end if;

  if old.deleted_at is not null then
    raise exception 'Una persona dada de baja no puede modificarse ni restaurarse (RN-15)';
  end if;

  new.owner_id := old.owner_id;

  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  new.document_number := nullif(btrim(new.document_number), '');
  new.phone := nullif(btrim(new.phone), '');
  new.email := nullif(btrim(new.email), '');
  new.address := nullif(btrim(new.address), '');
  new.notes := nullif(btrim(new.notes), '');
  new.updated_at := now();

  if new.deleted_at is null then
    if new.is_active is distinct from true then
      raise exception 'El estado de la persona debe ser activo mientras no tenga fecha de baja (RN-15)';
    end if;

    new.deleted_reason := null;
    return new;
  end if;

  if new.deleted_reason is null or btrim(new.deleted_reason) = '' then
    raise exception 'El motivo de la baja es obligatorio (RN-15)';
  end if;

  new.deleted_reason := btrim(new.deleted_reason);
  new.deleted_at := now();
  new.is_active := false;

  perform 1
  from public.people
  where id = old.id
  for update;

  select exists (
    select 1
    from public.loans l
    left join lateral (
      select coalesce(sum(p.amount), 0) as paid
      from public.payments p
      where p.loan_id = l.id
        and p.status = 'active'
    ) s on true
    where l.owner_id = old.owner_id
      and l.person_id = old.id
      and l.status = 'active'
      and (
        l.amount
        + coalesce(
            (
              select sum(c.interest)
              from public.fn_loan_interest_core(l.id, public.today()) c
              where c.kind = 'segment'
            ),
            0
          )
        - s.paid
      ) > 0
  ) into v_has_open_loan;

  if v_has_open_loan then
    raise exception 'No se puede dar de baja una persona con préstamos activos con saldo pendiente (RN-15)';
  end if;

  return new;
end;
$$;

comment on function public.fn_people_enforce_rules() is
  'Reglas de alta, edición y baja lógica de personas (RN-15) con saldo derivado de interés (spec 009).';

revoke execute on function public.fn_people_enforce_rules() from public, anon;

-- ==============================================================================
-- 12. Recarga del esquema expuesto por PostgREST
-- ==============================================================================
notify pgrst, 'reload schema';
