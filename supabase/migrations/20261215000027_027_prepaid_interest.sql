-- ==============================================================================
-- Migración 027: interés inicial pendiente y prepago de interés (spec 015)
--
-- Aplicar DESPUÉS de la 026. No modifica las migraciones anteriores.
--
-- Alcance:
--   - El interés de cada periodo se reconoce completo al iniciar el periodo.
--   - El primer periodo queda pendiente desde la fecha de desembolso.
--   - Un pago de capital recalcula el periodo en curso por días (base 30):
--     días transcurridos con el capital anterior y días restantes con el nuevo.
--   - Los pagos de tipo interés cubren los periodos reconocidos en orden FIFO;
--     el excedente queda como interés prepagado y se consume al iniciar los
--     siguientes periodos.
--   - Devoluciones de interés prepagado con motivo y anulación (loan_refunds).
--   - Vistas, alertas, reportes y beneficiarios actualizados.
--
-- Los datos de prueba deben eliminarse antes de aplicar esta migración con
-- `supabase/seed/cleanup_keep_system_catalogs.sql` (no hay historial que migrar).
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. Verificación previa: sin pagos ni devoluciones de prueba que migrar
-- ==============================================================================
do $$
declare
  v_has_refunds boolean := false;
begin
  if exists (select 1 from public.payments) then
    raise exception
      'Hay pagos registrados. Ejecuta supabase/seed/cleanup_keep_system_catalogs.sql antes de aplicar la migración 027 (spec 015)';
  end if;

  if to_regclass('public.loan_refunds') is not null then
    execute 'select exists (select 1 from public.loan_refunds)'
      into v_has_refunds;
    if v_has_refunds then
      raise exception
        'Hay devoluciones registradas. Ejecuta supabase/seed/cleanup_keep_system_catalogs.sql antes de aplicar la migración 027 (spec 015)';
    end if;
  end if;
end
$$;

-- ==============================================================================
-- 2. Tabla de devoluciones de interés prepagado (RN-53, RN-54)
-- ==============================================================================
create table if not exists public.loan_refunds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  loan_id uuid not null references public.loans(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  refund_date date not null,
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text null,
  voided_at timestamptz null,
  created_at timestamptz not null default now(),

  constraint loan_refunds_void_check check (
    (status = 'voided' and void_reason is not null and voided_at is not null) or
    (status = 'active' and void_reason is null and voided_at is null)
  )
);

comment on table public.loan_refunds is
  'Devoluciones de interés prepagado cuando no hay capital pendiente. Solo se registran y anulan mediante RPC; no se editan (RN-53, RN-54).';

comment on column public.loan_refunds.reason is
  'Motivo obligatorio de la devolución (RN-53).';
comment on column public.loan_refunds.status is
  'Estado de la devolución: active o voided (RN-54).';

create index if not exists idx_loan_refunds_loan_id
  on public.loan_refunds (loan_id, refund_date, created_at);
create index if not exists idx_loan_refunds_owner_id
  on public.loan_refunds (owner_id, loan_id);

create or replace function public.fn_loan_refunds_prevent_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or
     new.owner_id is distinct from old.owner_id or
     new.loan_id is distinct from old.loan_id or
     new.amount is distinct from old.amount or
     new.refund_date is distinct from old.refund_date or
     new.reason is distinct from old.reason or
     new.created_at is distinct from old.created_at then
    raise exception 'No está permitido modificar los datos originales de una devolución registrada';
  end if;

  if old.status = 'voided' then
    raise exception 'Una devolución ya anulada no puede ser modificada';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_loan_refunds_prevent_edit on public.loan_refunds;
create trigger trg_loan_refunds_prevent_edit
  before update on public.loan_refunds
  for each row
  execute function public.fn_loan_refunds_prevent_edit();

revoke execute on function public.fn_loan_refunds_prevent_edit() from public, anon, authenticated;

alter table public.loan_refunds enable row level security;

drop policy if exists "loan_refunds_select_policy" on public.loan_refunds;
create policy "loan_refunds_select_policy"
  on public.loan_refunds
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

revoke all on table public.loan_refunds from public, anon, authenticated;
grant select on table public.loan_refunds to authenticated;

-- ==============================================================================
-- 3. Dependencias que cambian de columnas o de firma
-- ==============================================================================
drop view if exists public.v_loan_alerts;
drop view if exists public.v_report_currencies;
drop view if exists public.v_report_loans;
drop view if exists public.v_report_beneficiaries;
drop view if exists public.v_loan_beneficiary_balances;
drop view if exists public.v_loans_overview;
drop view if exists public.v_loan_balances;
drop view if exists public.v_loan_interest_periods;
drop view if exists public.v_loan_movements;

drop function if exists public.get_report_summary(text, date, date, uuid, text);
drop function if exists public.fn_loan_interest_summary(uuid);
drop function if exists public.fn_loan_payment_allocations(uuid);

-- ==============================================================================
-- 4. Motor de devengo: interés reconocido al iniciar el periodo
--    - Periodos mensuales desde el desembolso; solo los iniciados hasta la
--      fecha de corte generan interés.
--    - Un periodo sin cambios de capital rinde la tasa mensual exacta (RN-29).
--    - Un pago de capital corta el periodo en tramos por días (base 30):
--      días transcurridos con el capital anterior y días restantes con el
--      capital nuevo; si el capital llega a cero, solo se cobran los días
--      transcurridos (RN-30 v3, RN-33 v2).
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
  v_limit date;
  v_capital numeric(14,2);
  v_index integer;
  v_period_start date;
  v_period_end date;
  v_cutoff date;
  v_event record;
  v_interest_portion numeric(14,2);
  v_capital_portion numeric(14,2);
  v_seg_start date[] := '{}';
  v_seg_end date[] := '{}';
  v_seg_days integer[] := '{}';
  v_seg_base numeric[] := '{}';
  v_seg_interest numeric[] := '{}';
  v_last_date date;
  v_last_elapsed integer;
  v_elapsed integer;
  v_weight integer;
  v_period_changed boolean;
  v_calc_interest numeric(14,2);
  v_actual_days integer;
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
      when v_loan.status = 'voided' then least(
        v_as_of,
        coalesce((timezone('America/Lima', v_loan.voided_at))::date, v_as_of)
      )
      else v_as_of
    end;

    -- Pagos vigentes hasta la fecha de corte, en orden cronológico.
    -- La asignación es estricta por tipo (RN-47, RN-48).
    for v_event in
      select p.id, p.payment_date, p.amount, c.code
      from public.payments p
      join public.catalogs c on c.id = p.payment_type_id
      where p.loan_id = v_loan.id
        and p.status = 'active'
        and p.payment_date <= v_limit
      order by p.payment_date, p.created_at, p.id
    loop
      if v_event.code = 'interest' then
        v_interest_portion := v_event.amount;
        v_capital_portion := 0;
      elsif v_event.code = 'capital' then
        v_interest_portion := 0;
        v_capital_portion := v_event.amount;
      else
        raise exception 'El pago no tiene un tipo válido (RN-47)';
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
      payment_id := v_event.id;
      payment_date := v_event.payment_date;
      amount := v_event.amount;
      interest_portion := v_interest_portion;
      capital_portion := v_capital_portion;
      return next;
    end loop;

    if v_limit < v_loan.disbursement_date then
      continue;
    end if;

    v_capital := v_loan.amount;
    v_index := 1;
    v_period_start := v_loan.disbursement_date;
    v_period_end := (v_loan.disbursement_date + make_interval(months => 1))::date;

    while v_period_start <= v_limit and v_capital > 0 loop
      -- Si el préstamo está anulado, el periodo en curso se corta en la
      -- fecha de anulación; un préstamo activo proyecta el periodo completo.
      v_cutoff := case
        when v_loan.status = 'voided' then least(v_period_end, v_limit)
        else v_period_end
      end;

      v_seg_start := '{}';
      v_seg_end := '{}';
      v_seg_days := '{}';
      v_seg_base := '{}';
      v_seg_interest := '{}';

      v_last_date := v_period_start;
      v_last_elapsed := 0;
      v_period_changed := false;

      for v_event in
        select p.id, p.payment_date, p.amount
        from public.payments p
        join public.catalogs c on c.id = p.payment_type_id
        where p.loan_id = v_loan.id
          and p.status = 'active'
          and c.code = 'capital'
          and p.payment_date >= v_period_start
          and p.payment_date < v_period_end
          and p.payment_date <= v_limit
        order by p.payment_date, p.created_at, p.id
      loop
        v_elapsed := v_event.payment_date - v_period_start;
        if v_elapsed > 30 then
          v_elapsed := 30;
        end if;

        if v_elapsed > 0 then
          v_weight := v_elapsed - v_last_elapsed;
          if v_weight > 0 then
            if v_loan.interest_rate is not null then
              v_calc_interest := round(
                v_capital * v_loan.interest_rate / 100.0 * v_weight / 30.0,
                2
              );
            else
              v_calc_interest := round(
                v_loan.fixed_interest_amount * v_weight / 30.0,
                2
              );
            end if;

            v_seg_start := array_append(v_seg_start, v_last_date);
            v_seg_end := array_append(v_seg_end, v_event.payment_date);
            v_seg_days := array_append(v_seg_days, v_weight);
            v_seg_base := array_append(v_seg_base, v_capital);
            v_seg_interest := array_append(v_seg_interest, v_calc_interest);
          end if;

          v_last_date := v_event.payment_date;
          v_last_elapsed := v_elapsed;
          v_period_changed := true;
        end if;

        -- Un pago en el inicio del periodo cambia la base del periodo sin
        -- considerarse un cambio a mitad de periodo.
        v_capital := v_capital - v_event.amount;
        if v_capital < 0 then
          v_capital := 0;
        end if;

        exit when v_capital <= 0;
      end loop;

      if v_capital > 0 then
        if not v_period_changed then
          -- Periodo sin cambios de capital a mitad de periodo: se reconoce
          -- completo con la tasa mensual exacta (RN-29); si el préstamo se
          -- anuló antes del cierre, solo los días transcurridos.
          v_actual_days := v_cutoff - v_period_start;
          if v_actual_days > 0 then
            if v_cutoff = v_period_end then
              if v_loan.interest_rate is not null then
                v_calc_interest := round(v_capital * v_loan.interest_rate / 100.0, 2);
              else
                v_calc_interest := v_loan.fixed_interest_amount;
              end if;
            else
              if v_loan.interest_rate is not null then
                v_calc_interest := round(
                  v_capital * v_loan.interest_rate / 100.0 * v_actual_days / 30.0,
                  2
                );
              else
                v_calc_interest := round(
                  v_loan.fixed_interest_amount * v_actual_days / 30.0,
                  2
                );
              end if;
            end if;

            v_seg_start := array_append(v_seg_start, v_period_start);
            v_seg_end := array_append(v_seg_end, v_cutoff);
            v_seg_days := array_append(v_seg_days, v_actual_days);
            v_seg_base := array_append(v_seg_base, v_capital);
            v_seg_interest := array_append(v_seg_interest, v_calc_interest);
          end if;
        else
          -- Periodo con cambio de capital: días transcurridos con capital
          -- anterior y días restantes (base 30) con el capital nuevo.
          v_elapsed := case
            when v_loan.status = 'voided' then least(v_cutoff - v_period_start, 30)
            else 30
          end;
          v_weight := greatest(v_elapsed - v_last_elapsed, 0);

          if v_weight > 0 then
            if v_loan.interest_rate is not null then
              v_calc_interest := round(
                v_capital * v_loan.interest_rate / 100.0 * v_weight / 30.0,
                2
              );
            else
              v_calc_interest := round(
                v_loan.fixed_interest_amount * v_weight / 30.0,
                2
              );
            end if;

            v_seg_start := array_append(v_seg_start, v_last_date);
            v_seg_end := array_append(v_seg_end, v_cutoff);
            v_seg_days := array_append(v_seg_days, v_weight);
            v_seg_base := array_append(v_seg_base, v_capital);
            v_seg_interest := array_append(v_seg_interest, v_calc_interest);
          end if;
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

      v_index := v_index + 1;
      v_period_start := v_period_end;
      v_period_end := (v_loan.disbursement_date + make_interval(months => v_index))::date;
    end loop;
  end loop;
end;
$$;

comment on function public.fn_loan_interest_core(uuid, date) is
  'Motor de interés: reconoce el periodo iniciado completo y lo prorratea por días ante cambios de capital; asigna cada pago solo a su tipo (RN-30 v3, RN-33 v2, RN-47, RN-48).';

revoke execute on function public.fn_loan_interest_core(uuid, date) from public, anon;
grant execute on function public.fn_loan_interest_core(uuid, date) to authenticated;

-- ==============================================================================
-- 5. Asignación FIFO de pagos y excedente prepagado (RN-32 v3, RN-51)
--    - Cada pago de interés se aplica a los periodos reconocidos en orden
--      cronológico; lo que excede el interés reconocido queda prepagado.
--    - Los pagos de capital se mantienen separados y no consumen interés.
-- ==============================================================================
create or replace function public.fn_loan_payment_allocations(p_loan_id uuid default null)
returns table (
  payment_id uuid,
  loan_id uuid,
  payment_date date,
  amount numeric,
  interest_portion numeric,
  capital_portion numeric,
  prepaid_portion numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, public.today())
  ),
  generated as (
    select
      c.loan_id,
      coalesce(sum(c.interest), 0)::numeric(14,2) as total_generated
    from core c
    where c.kind = 'segment'
    group by c.loan_id
  ),
  pays as (
    select
      c.payment_id,
      c.loan_id,
      c.payment_date,
      c.amount,
      c.interest_portion,
      c.capital_portion,
      sum(c.interest_portion) over (
        partition by c.loan_id
        order by c.payment_date, c.payment_id
        rows between unbounded preceding and current row
      )::numeric(14,2) as cumulative_interest
    from core c
    where c.kind = 'payment'
  )
  select
    p.payment_id,
    p.loan_id,
    p.payment_date,
    p.amount,
    case
      when p.interest_portion > 0 then
        greatest(least(p.cumulative_interest, coalesce(g.total_generated, 0)), 0)
        - greatest(
            least(p.cumulative_interest - p.interest_portion, coalesce(g.total_generated, 0)),
            0
          )
      else 0
    end::numeric(14,2) as interest_portion,
    p.capital_portion::numeric(14,2) as capital_portion,
    case
      when p.interest_portion > 0 then
        p.amount - (
          greatest(least(p.cumulative_interest, coalesce(g.total_generated, 0)), 0)
          - greatest(
              least(p.cumulative_interest - p.interest_portion, coalesce(g.total_generated, 0)),
              0
            )
        )
      else 0
    end::numeric(14,2) as prepaid_portion
  from pays p
  left join generated g on g.loan_id = p.loan_id
  order by p.loan_id, p.payment_date, p.payment_id;
$$;

comment on function public.fn_loan_payment_allocations(uuid) is
  'Asignación derivada de cada pago: el interés cubre periodos reconocidos en orden FIFO y el excedente queda prepagado; el capital no consume interés (RN-32 v3, RN-48, RN-51).';

revoke execute on function public.fn_loan_payment_allocations(uuid) from public, anon;
grant execute on function public.fn_loan_payment_allocations(uuid) to authenticated;

-- ==============================================================================
-- 6. Resumen derivado por préstamo (RN-40 v3, RN-50, RN-51, RN-52)
-- ==============================================================================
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
  current_period_end date,
  interest_prepaid numeric,
  interest_refunded numeric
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
begin
  select * into v_loan
  from public.loans
  where id = p_loan_id;

  if not found then
    return;
  end if;

  -- Periodo en curso: el que inicia en o antes de hoy y cierra después de hoy.
  v_next_end := (v_loan.disbursement_date + make_interval(months => 1))::date;
  while v_next_end <= v_today loop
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
  totals as (
    select
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
        as accrued,
      coalesce(sum(c.interest_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as paid,
      coalesce(sum(c.capital_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as capital_paid
    from core c
  ),
  refunds as (
    select coalesce(sum(r.amount), 0)::numeric(14,2) as refunded
    from public.loan_refunds r
    where r.loan_id = p_loan_id
      and r.status = 'active'
      and r.refund_date <= v_today
  ),
  figures as (
    select
      (v_loan.amount - t.capital_paid)::numeric(14,2) as capital_outstanding,
      t.accrued as interest_accrued,
      t.paid as interest_paid,
      greatest(t.accrued - (t.paid - rf.refunded), 0)::numeric(14,2)
        as interest_outstanding,
      t.capital_paid as capital_paid,
      rf.refunded as interest_refunded,
      greatest((t.paid - rf.refunded) - t.accrued, 0)::numeric(14,2)
        as interest_prepaid
    from totals t
    cross join refunds rf
  ),
  periods as (
    select
      c.period_index,
      max(c.period_end) as period_end,
      sum(c.interest)::numeric(14,2) as interest
    from core c
    where c.kind = 'segment'
    group by c.period_index
  ),
  period_calc as (
    select
      p.period_index,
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
    select
      pc.period_index,
      pc.period_end,
      pc.interest,
      greatest(
        least((f.interest_paid - f.interest_refunded) - pc.previous_interest, pc.interest),
        0
      )::numeric(14,2) as interest_paid
    from period_calc pc
    cross join figures f
  ),
  unpaid as (
    select min(pp.period_end) as first_unpaid
    from period_paid pp
    where pp.period_end < v_today
      and pp.interest - pp.interest_paid > 0
  )
  select
    f.capital_outstanding,
    f.interest_accrued,
    f.interest_paid,
    f.interest_outstanding,
    f.capital_paid,
    case
      when v_loan.status = 'voided' then null
      when f.capital_outstanding <= 0 then null
      else v_next_end
    end,
    u.first_unpaid,
    case
      when v_loan.status = 'voided' then 0
      when f.capital_outstanding + f.interest_outstanding <= 0 then 0
      else greatest(
        (
          v_today - least(
            coalesce(u.first_unpaid, v_today),
            coalesce(
              case when v_loan.due_date < v_today then v_loan.due_date end,
              v_today
            )
          )
        )::integer,
        0
      )
    end,
    case
      when v_loan.status = 'voided' then null
      when f.capital_outstanding <= 0 then null
      else v_current_start
    end,
    case
      when v_loan.status = 'voided' then null
      when f.capital_outstanding <= 0 then null
      else v_next_end
    end,
    f.interest_prepaid,
    f.interest_refunded
  from figures f
  cross join unpaid u;
end;
$$;

comment on function public.fn_loan_interest_summary(uuid) is
  'Resumen derivado del préstamo: capital pendiente, interés generado, recuperado, pendiente y prepagado, devoluciones, próximo cierre y atraso (RN-40 v3, spec 015).';

revoke execute on function public.fn_loan_interest_summary(uuid) from public, anon;
grant execute on function public.fn_loan_interest_summary(uuid) to authenticated;

-- ==============================================================================
-- 7. Saldo a una fecha con la nueva semántica (RN-03 v2, RN-40 v3)
-- ==============================================================================
create or replace function public.fn_loan_balance_at(p_loan_id uuid, p_as_of date)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  with v_date as (
    select coalesce(p_as_of, public.today()) as as_of
  ),
  core as (
    select *
    from public.fn_loan_interest_core(
      p_loan_id,
      (select as_of from v_date)
    )
  ),
  totals as (
    select
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
        as generated,
      coalesce(sum(c.interest_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as interest_paid,
      coalesce(sum(c.capital_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as capital_paid
    from core c
  ),
  refunds as (
    select coalesce(sum(r.amount), 0)::numeric(14,2) as refunded
    from public.loan_refunds r
    where r.loan_id = p_loan_id
      and r.status = 'active'
      and r.refund_date <= (select as_of from v_date)
  )
  select (
    (l.amount - t.capital_paid)
    + greatest(t.generated - (t.interest_paid - rf.refunded), 0)
  )::numeric(14,2)
  from public.loans l
  cross join totals t
  cross join refunds rf
  where l.id = p_loan_id;
$$;

comment on function public.fn_loan_balance_at(uuid, date) is
  'Saldo total a una fecha: capital pendiente más interés pendiente (sin restar el prepagado), con la semántica de RN-03 v2 y RN-40 v3.';

revoke execute on function public.fn_loan_balance_at(uuid, date) from public, anon;
grant execute on function public.fn_loan_balance_at(uuid, date) to authenticated;

-- ==============================================================================
-- 8. register_payment v5 (RN-07 v4, RN-38, RN-49 v2, RN-51, RN-52)
--    - Capital: no supera el capital pendiente a la fecha del pago.
--    - Interés: con capital pendiente acepta cualquier monto (el excedente
--      queda prepagado); sin capital pendiente no supera el interés pendiente.
-- ==============================================================================
create or replace function public.register_payment(
  p_loan_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_payment_type_id uuid,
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
  v_type_code text;
  v_capital_outstanding numeric(14,2);
  v_interest_outstanding numeric(14,2);
  v_capital_after numeric(14,2);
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

  if p_payment_date > public.today() then
    raise exception 'La fecha de pago no puede ser futura (RN-38)';
  end if;

  -- Tipo obligatorio del catálogo de sistema `payment_type` (RN-47).
  select c.code into v_type_code
  from public.catalogs c
  where c.id = p_payment_type_id
    and c.type = 'payment_type'
    and c.is_active;

  if not found then
    raise exception 'Selecciona un tipo de pago válido (RN-47)';
  end if;

  -- Componentes pendientes a la fecha del pago (RN-07 v4).
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, p_payment_date)
  ),
  totals as (
    select
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
        as generated,
      coalesce(sum(c.interest_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as interest_paid,
      coalesce(sum(c.capital_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as capital_paid
    from core c
  ),
  refunds as (
    select coalesce(sum(r.amount), 0)::numeric(14,2) as refunded
    from public.loan_refunds r
    where r.loan_id = p_loan_id
      and r.status = 'active'
      and r.refund_date <= p_payment_date
  )
  select
    (v_loan.amount - t.capital_paid)::numeric(14,2),
    greatest(t.generated - (t.interest_paid - rf.refunded), 0)::numeric(14,2)
  into v_capital_outstanding, v_interest_outstanding
  from totals t
  cross join refunds rf;

  if v_type_code = 'interest' then
    -- Con capital pendiente se permite adelantar interés sin tope superior;
    -- sin capital pendiente el pago se limita al interés pendiente (RN-07 v4).
    if v_capital_outstanding <= 0 and p_amount > v_interest_outstanding then
      raise exception 'El monto supera el interés pendiente a la fecha del pago (RN-07)';
    end if;
  elsif v_type_code = 'capital' then
    if p_amount > greatest(v_capital_outstanding, 0) then
      raise exception 'El monto supera el capital pendiente a la fecha del pago (RN-07)';
    end if;
  else
    raise exception 'Selecciona un tipo de pago válido (RN-47)';
  end if;

  insert into public.payments (
    owner_id,
    loan_id,
    amount,
    payment_date,
    payment_type_id,
    notes,
    status
  ) values (
    v_current_user_id,
    p_loan_id,
    p_amount,
    p_payment_date,
    p_payment_type_id,
    nullif(btrim(p_notes), ''),
    'active'
  )
  returning id into v_payment_id;

  -- Verificación posterior: el capital no puede quedar negativo. El exceso
  -- de interés es prepagado válido y no se rechaza (RN-49 v2, RN-51).
  select s.capital_outstanding
  into v_capital_after
  from public.fn_loan_interest_summary(p_loan_id) s;

  if coalesce(v_capital_after, 0) < 0 then
    raise exception 'El monto supera el capital pendiente a la fecha del pago (RN-07)';
  end if;

  return v_payment_id;
end;
$$;

comment on function public.register_payment(uuid, numeric, date, uuid, text) is
  'Registra un pago activo de capital o interés (RN-47): capital sin superar lo pendiente; interés con cualquier monto si hay capital pendiente y excedente prepagado (RN-07 v4, RN-49 v2).';

revoke execute on function public.register_payment(uuid, numeric, date, uuid, text) from public, anon;
grant execute on function public.register_payment(uuid, numeric, date, uuid, text) to authenticated;

-- ==============================================================================
-- 9. RPC de devolución de interés prepagado (RN-53, RN-54)
-- ==============================================================================
create or replace function public.register_interest_refund(
  p_loan_id uuid,
  p_amount numeric,
  p_refund_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_loan record;
  v_capital_outstanding numeric(14,2);
  v_prepaid numeric(14,2);
  v_refund_id uuid;
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto de la devolución debe ser mayor a 0 (RN-53)';
  end if;

  if p_refund_date is null then
    raise exception 'La fecha de devolución es obligatoria';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'El motivo de la devolución es obligatorio (RN-53)';
  end if;

  select * into v_loan
  from public.loans
  where id = p_loan_id and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  if v_loan.status <> 'active' then
    raise exception 'Solo se pueden registrar devoluciones en préstamos activos (RN-08)';
  end if;

  if p_refund_date < v_loan.disbursement_date then
    raise exception 'La fecha de devolución no puede ser anterior a la fecha de desembolso (RN-53)';
  end if;

  if p_refund_date > public.today() then
    raise exception 'La fecha de devolución no puede ser futura (RN-53)';
  end if;

  -- Capital pendiente y prepagado vigente a la fecha de la devolución.
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, p_refund_date)
  ),
  totals as (
    select
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
        as generated,
      coalesce(sum(c.interest_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as interest_paid,
      coalesce(sum(c.capital_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as capital_paid
    from core c
  ),
  refunds as (
    select coalesce(sum(r.amount), 0)::numeric(14,2) as refunded
    from public.loan_refunds r
    where r.loan_id = p_loan_id
      and r.status = 'active'
      and r.refund_date <= p_refund_date
  )
  select
    (v_loan.amount - t.capital_paid)::numeric(14,2),
    greatest((t.interest_paid - rf.refunded) - t.generated, 0)::numeric(14,2)
  into v_capital_outstanding, v_prepaid
  from totals t
  cross join refunds rf;

  if v_capital_outstanding > 0 then
    raise exception 'Solo se puede devolver interés prepagado cuando no hay capital pendiente (RN-53)';
  end if;

  if p_amount > v_prepaid then
    raise exception 'El monto supera el interés prepagado vigente (RN-53)';
  end if;

  -- Una devolución retroactiva tampoco puede superar el prepagado vigente hoy
  -- (por ejemplo, cuando ya existen devoluciones posteriores).
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, public.today())
  ),
  totals as (
    select
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
        as generated,
      coalesce(sum(c.interest_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2)
        as interest_paid
    from core c
  ),
  refunds as (
    select coalesce(sum(r.amount), 0)::numeric(14,2) as refunded
    from public.loan_refunds r
    where r.loan_id = p_loan_id
      and r.status = 'active'
  )
  select greatest((t.interest_paid - rf.refunded) - t.generated, 0)::numeric(14,2)
  into v_prepaid
  from totals t
  cross join refunds rf;

  if p_amount > v_prepaid then
    raise exception 'El monto supera el interés prepagado vigente (RN-53)';
  end if;

  insert into public.loan_refunds (
    owner_id,
    loan_id,
    amount,
    refund_date,
    reason,
    status
  ) values (
    v_current_user_id,
    p_loan_id,
    p_amount,
    p_refund_date,
    btrim(p_reason),
    'active'
  )
  returning id into v_refund_id;

  return v_refund_id;
end;
$$;

comment on function public.register_interest_refund(uuid, numeric, date, text) is
  'Registra una devolución de interés prepagado con fecha, motivo y monto que no supera el prepagado vigente cuando el capital pendiente es cero (RN-53).';

revoke execute on function public.register_interest_refund(uuid, numeric, date, text) from public, anon;
grant execute on function public.register_interest_refund(uuid, numeric, date, text) to authenticated;

create or replace function public.void_interest_refund(
  p_refund_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_loan_id uuid;
  v_refund record;
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'El motivo de anulación es obligatorio (RN-54)';
  end if;

  select r.loan_id into v_loan_id
  from public.loan_refunds r
  where r.id = p_refund_id
    and r.owner_id = v_current_user_id;

  if not found then
    raise exception 'Devolución no encontrada o no autorizada';
  end if;

  -- Bloqueo del préstamo y de la devolución en el mismo orden que el alta.
  perform 1
  from public.loans l
  where l.id = v_loan_id
    and l.owner_id = v_current_user_id
  for update;

  select * into v_refund
  from public.loan_refunds r
  where r.id = p_refund_id
    and r.owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Devolución no encontrada o no autorizada';
  end if;

  if v_refund.status = 'voided' then
    raise exception 'La devolución ya se encuentra anulada (RN-54)';
  end if;

  update public.loan_refunds
  set status = 'voided',
      void_reason = btrim(p_reason),
      voided_at = now()
  where id = p_refund_id;

  return true;
end;
$$;

comment on function public.void_interest_refund(uuid, text) is
  'Anula una devolución de interés prepagado con motivo obligatorio; conserva el registro y recalcula el prepagado (RN-54).';

revoke execute on function public.void_interest_refund(uuid, text) from public, anon;
grant execute on function public.void_interest_refund(uuid, text) to authenticated;

-- ==============================================================================
-- 10. Periodos de interés iniciados (RN-30 v3, RN-32 v3, RN-36 v2)
--     El interés recuperado neto (pagos de interés menos devoluciones) se
--     reparte FIFO entre los periodos iniciados; el prepagado cubre el periodo
--     en curso o los siguientes en cuanto inician.
-- ==============================================================================
create view public.v_loan_interest_periods with (security_invoker = true) as
with core as (
  select * from public.fn_loan_interest_core(null, public.today())
),
periods as (
  select
    c.loan_id,
    c.period_index,
    min(c.period_start) as period_start,
    max(c.period_end) as period_end,
    (array_agg(c.base_capital order by c.segment_start))[1] as base_capital,
    sum(c.days)::integer as days,
    sum(c.interest)::numeric(14,2) as interest
  from core c
  where c.kind = 'segment'
  group by c.loan_id, c.period_index
),
loan_ids as (
  select distinct p.loan_id from periods p
),
interest_payments as (
  select
    c.loan_id,
    coalesce(sum(c.interest_portion), 0)::numeric(14,2) as total_paid
  from core c
  where c.kind = 'payment'
  group by c.loan_id
),
refunds as (
  select
    r.loan_id,
    coalesce(sum(r.amount), 0)::numeric(14,2) as total_refunded
  from public.loan_refunds r
  where r.status = 'active'
  group by r.loan_id
),
recovered as (
  select
    li.loan_id,
    (coalesce(ip.total_paid, 0) - coalesce(rf.total_refunded, 0))::numeric(14,2)
      as total_recovered
  from loan_ids li
  left join interest_payments ip on ip.loan_id = li.loan_id
  left join refunds rf on rf.loan_id = li.loan_id
),
calc as (
  select
    p.*,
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
  select
    c.*,
    greatest(
      least(coalesce(r.total_recovered, 0) - c.previous_interest, c.interest),
      0
    )::numeric(14,2) as interest_paid
  from calc c
  left join recovered r on r.loan_id = c.loan_id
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
    when p.interest - p.interest_paid <= 0 then 'paid'
    when p.period_end >= public.today() then 'pending'
    when p.interest_paid <= 0 then 'due'
    else 'partial'
  end as status
from paid p;

comment on view public.v_loan_interest_periods is
  'Periodos de interés iniciados derivados: capital base, días, interés, pagado FIFO (incluye prepagado), pendiente y estado; no proyecta periodos futuros (RN-30 v3, spec 015).';

revoke all on table public.v_loan_interest_periods from public, anon, authenticated;
grant select on table public.v_loan_interest_periods to authenticated;

-- ==============================================================================
-- 11. Saldos y estado financiero (RN-03 v2, RN-40 v3)
--     El saldo no resta el prepagado; el prepagado se muestra aparte.
-- ==============================================================================
create view public.v_loan_balances with (security_invoker = true) as
select
  l.*,
  coalesce(s.capital_outstanding, 0)::numeric(14,2) as capital_outstanding,
  coalesce(s.interest_accrued, 0)::numeric(14,2) as interest_accrued,
  coalesce(s.interest_paid, 0)::numeric(14,2) as interest_paid,
  coalesce(s.interest_refunded, 0)::numeric(14,2) as interest_refunded,
  (coalesce(s.interest_paid, 0) - coalesce(s.interest_refunded, 0))::numeric(14,2)
    as interest_recovered,
  coalesce(s.interest_outstanding, 0)::numeric(14,2) as interest_outstanding,
  coalesce(s.interest_prepaid, 0)::numeric(14,2) as interest_prepaid,
  (l.amount + coalesce(s.interest_accrued, 0))::numeric(14,2) as total_due,
  (
    coalesce(s.capital_paid, 0)
    + coalesce(s.interest_paid, 0)
    - coalesce(s.interest_refunded, 0)
  )::numeric(14,2) as paid_amount,
  (
    coalesce(s.capital_outstanding, 0)
    + coalesce(s.interest_outstanding, 0)
  )::numeric(14,2) as balance,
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
  'Saldos derivados: capital pendiente, interés generado, recuperado (incluye prepagado y neto de devoluciones), pendiente, prepagado, saldo, próximo cierre y atraso (RN-03 v2, RN-40 v3, spec 015).';

revoke all on table public.v_loan_balances from public, anon;
grant select on table public.v_loan_balances to authenticated;

-- ==============================================================================
-- 12. Listado de préstamos
-- ==============================================================================
create view public.v_loans_overview with (security_invoker = true) as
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
  'Listado de préstamos del propietario: saldos e interés desde v_loan_balances, persona, catálogos, próximo cierre y atraso (spec 015).';

revoke all on table public.v_loans_overview from public, anon, authenticated;
grant select on table public.v_loans_overview to authenticated;

-- ==============================================================================
-- 13. Alertas de vencimiento (RN-36 v2)
--     Un periodo abierto está pendiente, no vencido; la alerta muestra el
--     interés pendiente del próximo periodo iniciado que aún tenga saldo.
-- ==============================================================================
create view public.v_loan_alerts with (security_invoker = true) as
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
  coalesce(p.interest_outstanding, 0)::numeric(14,2) as period_interest
from public.v_loans_overview o
left join lateral (
  select ip.interest_outstanding
  from public.v_loan_interest_periods ip
  where ip.loan_id = o.id
    and ip.interest_outstanding > 0
  order by ip.period_index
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
  'Alertas por préstamo: vencido con días de atraso o por vencer dentro de 7 días, con el interés pendiente del próximo periodo iniciado (RN-36 v2, RN-37, spec 015).';

revoke all on table public.v_loan_alerts from public, anon, authenticated;
grant select on table public.v_loan_alerts to authenticated;

-- ==============================================================================
-- 14. Reportes de préstamos y resumen de cartera (RN-40 v3, RF-09, RF-10)
-- ==============================================================================
create view public.v_report_loans with (security_invoker = true) as
select
  o.id,
  o.owner_id,
  o.person_id,
  o.person_full_name,
  o.amount,
  o.interest_accrued,
  o.interest_paid,
  o.interest_refunded,
  o.interest_recovered,
  o.interest_outstanding,
  o.interest_prepaid,
  o.total_due,
  o.paid_amount,
  o.balance,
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
  'Reporte de préstamos no anulados: importes, interés generado, recuperado (incluye prepagado), prepagado, pendiente, próximo cierre y atraso (spec 015).';

revoke all on table public.v_report_loans from public, anon, authenticated;
grant select on table public.v_report_loans to authenticated;

create view public.v_report_currencies with (security_invoker = true) as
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
  loan_count integer,
  interest_prepaid numeric(14,2)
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
    count(*)::integer,
    coalesce(sum(r.interest_prepaid), 0)::numeric(14,2)
  from public.v_report_loans r
  where r.currency_code = p_currency_code
    and (p_from is null or r.disbursement_date >= p_from)
    and (p_to is null or r.disbursement_date <= p_to)
    and (p_person_id is null or r.person_id = p_person_id)
    and (p_status is null or p_status = 'all' or r.financial_status = p_status);
end;
$$;

comment on function public.get_report_summary(text, date, date, uuid, text) is
  'Resumen de cartera por moneda: interés recuperado (incluye prepagado y neto de devoluciones), interés prepagado separado y por cobrar no negativo; filtros opcionales (spec 015).';

revoke all on function public.get_report_summary(text, date, date, uuid, text) from public, anon;
grant execute on function public.get_report_summary(text, date, date, uuid, text) to authenticated;

-- ==============================================================================
-- 15. Historial unificado: incluye devoluciones y sus anulaciones (RF-08)
-- ==============================================================================
create view public.v_loan_movements with (security_invoker = true) as
select
  l.id as loan_id,
  l.owner_id,
  'disbursement' as movement_type,
  l.disbursement_date as movement_date,
  l.amount,
  coalesce(l.description, 'Desembolso') as notes,
  null::text as void_reason,
  l.created_at,
  l.id as movement_id,
  null::text as payment_status,
  null::uuid as payment_type_id,
  null::text as payment_type_name
from public.loans l

union all

select
  p.loan_id,
  p.owner_id,
  'payment' as movement_type,
  p.payment_date as movement_date,
  p.amount,
  p.notes,
  null::text as void_reason,
  p.created_at,
  p.id as movement_id,
  p.status as payment_status,
  p.payment_type_id,
  c.name as payment_type_name
from public.payments p
join public.catalogs c on c.id = p.payment_type_id

union all

select
  p.loan_id,
  p.owner_id,
  'payment_voided' as movement_type,
  coalesce((timezone('America/Lima', p.voided_at))::date, p.payment_date) as movement_date,
  p.amount,
  p.notes,
  p.void_reason,
  p.voided_at as created_at,
  p.id as movement_id,
  p.status as payment_status,
  p.payment_type_id,
  c.name as payment_type_name
from public.payments p
join public.catalogs c on c.id = p.payment_type_id
where p.status = 'voided'

union all

select
  r.loan_id,
  r.owner_id,
  'interest_refund' as movement_type,
  r.refund_date as movement_date,
  r.amount,
  r.reason as notes,
  null::text as void_reason,
  r.created_at,
  r.id as movement_id,
  r.status as payment_status,
  null::uuid as payment_type_id,
  null::text as payment_type_name
from public.loan_refunds r

union all

select
  r.loan_id,
  r.owner_id,
  'interest_refund_voided' as movement_type,
  coalesce((timezone('America/Lima', r.voided_at))::date, r.refund_date) as movement_date,
  r.amount,
  r.reason as notes,
  r.void_reason,
  r.voided_at as created_at,
  r.id as movement_id,
  r.status as payment_status,
  null::uuid as payment_type_id,
  null::text as payment_type_name
from public.loan_refunds r
where r.status = 'voided'

union all

select
  l.id as loan_id,
  l.owner_id,
  'loan_voided' as movement_type,
  coalesce((timezone('America/Lima', l.voided_at))::date, l.disbursement_date) as movement_date,
  l.amount,
  l.description as notes,
  l.void_reason,
  l.voided_at as created_at,
  l.id as movement_id,
  null::text as payment_status,
  null::uuid as payment_type_id,
  null::text as payment_type_name
from public.loans l
where l.status = 'voided';

comment on view public.v_loan_movements is
  'Historial unificado de desembolsos, pagos, anulaciones de pago, devoluciones de interés prepagado, anulaciones de devolución y anulaciones de préstamo. Las fechas de anulación usan America/Lima.';

comment on column public.v_loan_movements.payment_type_id is
  'Tipo de pago del movimiento; null en desembolso, devoluciones y anulaciones de préstamo.';

comment on column public.v_loan_movements.payment_type_name is
  'Nombre del tipo de pago (`Capital` o `Interés`); null cuando no aplica.';

revoke all on table public.v_loan_movements from public, anon;
grant select on table public.v_loan_movements to authenticated;

-- ==============================================================================
-- 16. Beneficiarios: reparto de interés recuperado y prepagado (RN-44, RN-55)
--     El prepagado se reparte según el capital aportado; las devoluciones
--     reducen el interés recuperado y recuperado neto repartido.
-- ==============================================================================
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
    o.interest_refunded as total_interest_refunded,
    o.interest_recovered as total_interest_recovered,
    o.interest_prepaid as total_interest_prepaid,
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
    o.interest_refunded as total_interest_refunded,
    o.interest_recovered as total_interest_recovered,
    o.interest_prepaid as total_interest_prepaid,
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
    round(c.total_interest_refunded * c.amount / c.loan_amount, 2) as interest_refunded_part,
    round(c.total_interest_recovered * c.amount / c.loan_amount, 2) as interest_recovered_part,
    round(c.total_interest_prepaid * c.amount / c.loan_amount, 2) as interest_prepaid_part,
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
    sum(r.interest_refunded_part) over (partition by r.loan_id) as sum_interest_refunded,
    sum(r.interest_recovered_part) over (partition by r.loan_id) as sum_interest_recovered,
    sum(r.interest_prepaid_part) over (partition by r.loan_id) as sum_interest_prepaid,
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
    then (s.total_interest_refunded - s.sum_interest_refunded + s.interest_refunded_part)
    else s.interest_refunded_part end::numeric(14,2) as interest_refunded,
  case when s.position = 1
    then (s.total_interest_recovered - s.sum_interest_recovered + s.interest_recovered_part)
    else s.interest_recovered_part end::numeric(14,2) as interest_recovered,
  case when s.position = 1
    then (s.total_interest_prepaid - s.sum_interest_prepaid + s.interest_prepaid_part)
    else s.interest_prepaid_part end::numeric(14,2) as interest_prepaid,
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
  'Aportantes de capital por préstamo con reparto proporcional del interés generado, recuperado (incluye prepagado y neto de devoluciones), prepagado y pendiente; sin reparto explícito muestra al prestamista al 100 % (RN-44, RN-45 v3, RN-55).';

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
  b.interest_refunded,
  b.interest_recovered,
  b.interest_prepaid,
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
  'Reporte por aportante de préstamos no anulados, incluido el prestamista implícito; los totales cuadran con el préstamo y la cartera (RN-45 v3, RN-55).';

revoke all on table public.v_report_beneficiaries from public, anon, authenticated;
grant select on table public.v_report_beneficiaries to authenticated;

-- ==============================================================================
-- 17. Anulaciones coherentes con las devoluciones (RN-14, RN-54)
--     - No se anula un pago de interés si deja devoluciones sin respaldo.
--     - No se anula un préstamo con devoluciones vigentes.
-- ==============================================================================
create or replace function public.void_payment(
  p_payment_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_payment record;
  v_loan_id uuid;
  v_type_code text;
  v_other_interest numeric(14,2);
  v_refunded numeric(14,2);
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or trim(p_reason) = '' then
    raise exception 'El motivo de anulación es obligatorio (RN-09)';
  end if;

  select p.loan_id into v_loan_id
  from public.payments p
  where p.id = p_payment_id
    and p.owner_id = v_current_user_id;

  if not found then
    raise exception 'Pago no encontrado o no autorizado';
  end if;

  -- Bloqueo del préstamo y del pago en el mismo orden que las devoluciones.
  perform 1
  from public.loans l
  where l.id = v_loan_id
    and l.owner_id = v_current_user_id
  for update;

  select * into v_payment
  from public.payments p
  where p.id = p_payment_id
    and p.owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Pago no encontrado o no autorizado';
  end if;

  if v_payment.status = 'voided' then
    raise exception 'El pago ya se encuentra anulado';
  end if;

  select c.code into v_type_code
  from public.catalogs c
  where c.id = v_payment.payment_type_id;

  if v_type_code = 'interest' then
    select coalesce(sum(p.amount), 0)::numeric(14,2)
    into v_other_interest
    from public.payments p
    where p.loan_id = v_payment.loan_id
      and p.status = 'active'
      and p.id <> v_payment.id
      and p.payment_type_id = v_payment.payment_type_id;

    select coalesce(sum(r.amount), 0)::numeric(14,2)
    into v_refunded
    from public.loan_refunds r
    where r.loan_id = v_payment.loan_id
      and r.status = 'active';

    if v_refunded > v_other_interest then
      raise exception 'No se puede anular el pago porque hay devoluciones de interés prepagado vigentes. Anula primero las devoluciones (RN-54)';
    end if;
  end if;

  update public.payments
  set status = 'voided',
      void_reason = trim(p_reason),
      voided_at = now()
  where id = p_payment_id;

  return true;
end;
$$;

comment on function public.void_payment(uuid, text) is
  'Anula un pago con motivo; si es de interés exige que las devoluciones vigentes sigan respaldadas (RN-09, RN-54).';

revoke execute on function public.void_payment(uuid, text) from public, anon;
grant execute on function public.void_payment(uuid, text) to authenticated;

create or replace function public.void_loan(
  p_loan_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_loan record;
  v_active_payments_count integer;
  v_active_refunds_count integer;
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or trim(p_reason) = '' then
    raise exception 'El motivo de anulación es obligatorio (RN-14)';
  end if;

  select * into v_loan
  from public.loans
  where id = p_loan_id and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  if v_loan.status = 'voided' then
    raise exception 'El préstamo ya se encuentra anulado';
  end if;

  select count(*) into v_active_payments_count
  from public.payments
  where loan_id = p_loan_id and status = 'active';

  if v_active_payments_count > 0 then
    raise exception 'Un préstamo solo se puede anular si no tiene pagos vigentes. Anule primero sus pagos (RN-14)';
  end if;

  select count(*) into v_active_refunds_count
  from public.loan_refunds
  where loan_id = p_loan_id and status = 'active';

  if v_active_refunds_count > 0 then
    raise exception 'Un préstamo solo se puede anular si no tiene devoluciones vigentes. Anule primero sus devoluciones (RN-14)';
  end if;

  update public.loans
  set status = 'voided',
      void_reason = trim(p_reason),
      voided_at = now(),
      updated_at = now()
  where id = p_loan_id;

  return true;
end;
$$;

comment on function public.void_loan(uuid, text) is
  'Anula un préstamo con motivo si no tiene pagos ni devoluciones vigentes (RN-14, RN-54).';

revoke execute on function public.void_loan(uuid, text) from public, anon;
grant execute on function public.void_loan(uuid, text) to authenticated;

-- ==============================================================================
-- 18. RN-15: la baja de personas usa el saldo derivado con la nueva semántica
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
    left join lateral public.fn_loan_interest_summary(l.id) s on true
    where l.owner_id = old.owner_id
      and l.person_id = old.id
      and l.status = 'active'
      and coalesce(s.capital_outstanding, 0) + coalesce(s.interest_outstanding, 0) > 0
  ) into v_has_open_loan;

  if v_has_open_loan then
    raise exception 'No se puede dar de baja una persona con préstamos activos con saldo pendiente (RN-15)';
  end if;

  return new;
end;
$$;

comment on function public.fn_people_enforce_rules() is
  'Reglas de alta, edición y baja lógica de personas (RN-15) con saldo derivado de capital más interés pendiente (spec 015).';

revoke execute on function public.fn_people_enforce_rules() from public, anon;

-- ==============================================================================
-- 19. Recarga del esquema expuesto por PostgREST
-- ==============================================================================
notify pgrst, 'reload schema';

commit;
