-- ==============================================================================
-- Migración 025: tipo de pago (spec 012)
--
-- Aplicar DESPUÉS de la 024. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Catálogo de sistema `payment_type` con `capital` e `interest` (RN-47).
--   - `payments.payment_type_id` obligatorio con FK compuesta a `catalogs`.
--   - Motor de devengo con asignación estricta por tipo (RN-04 v3, RN-48).
--     Un pago de interés no reduce capital y uno de capital no paga interés.
--   - `register_payment` v4: valida el componente del tipo elegido y rechaza
--     el exceso y las combinaciones retroactivas sin cobertura (RN-07 v3,
--     RN-49).
--   - `v_loan_movements` expone el tipo de cada pago.
--
-- Los pagos existentes son datos de prueba. Si hay pagos, la migración se
-- detiene: hay que limpiar el entorno con `seed/cleanup_keep_system_catalogs.sql`.
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. Catálogo de tipo de pago
-- ==============================================================================
insert into public.catalog_types (code, name, description, sort_order, is_active)
values (
  'payment_type',
  'Tipo de pago',
  'Componente al que se aplica el pago: capital o interés',
  5,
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
  ('payment_type', 'capital', 'Capital', 1, true, true, '{}'::jsonb, null),
  ('payment_type', 'interest', 'Interés', 2, true, true, '{}'::jsonb, null)
on conflict (type, code, owner_id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_system = excluded.is_system,
  metadata = excluded.metadata,
  updated_at = now();

-- ==============================================================================
-- 2. Columna obligatoria en `payments`
--    Sin pagos históricos no hay backfill posible ni necesario.
-- ==============================================================================
do $$
begin
  if exists (select 1 from public.payments) then
    raise exception
      'Hay pagos registrados. Ejecuta seed/cleanup_keep_system_catalogs.sql antes de aplicar la migración 025 (spec 012, RN-47)';
  end if;
end
$$;

alter table public.payments
  add column if not exists payment_type_catalog_type text not null default 'payment_type',
  add column if not exists payment_type_id uuid not null;

alter table public.payments
  drop constraint if exists payments_payment_type_catalog_type_check;

alter table public.payments
  add constraint payments_payment_type_catalog_type_check
  check (payment_type_catalog_type = 'payment_type');

alter table public.payments
  drop constraint if exists fk_payments_payment_type;

alter table public.payments
  add constraint fk_payments_payment_type
  foreign key (payment_type_id, payment_type_catalog_type)
  references public.catalogs (id, type)
  on update restrict
  on delete restrict;

comment on column public.payments.payment_type_id is
  'Tipo de pago: catálogo de sistema `payment_type` (`capital` o `interest`); obligatorio (RN-47).';
comment on column public.payments.payment_type_catalog_type is
  'Columna auxiliar que restringe la FK al tipo de catálogo `payment_type`.';

-- ==============================================================================
-- 3. Motor de devengo con asignación estricta por tipo
--    Igual que la versión 022 salvo que cada pago se aplica solo al componente
--    de su tipo. El tipo se lee con un join al catálogo.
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
    -- corte (hoy o la fecha consultada). Cada pago trae el código de su tipo.
    for v_event in
      select
        e.is_payment,
        e.payment_id,
        e.payment_date,
        e.amount,
        e.payment_type_code
      from (
        select
          true as is_payment,
          p.id as payment_id,
          p.payment_date,
          p.amount,
          c.code as payment_type_code,
          p.created_at,
          p.id
        from public.payments p
        join public.catalogs c on c.id = p.payment_type_id
        where p.loan_id = v_loan.id
          and p.status = 'active'
          and p.payment_date <= v_limit
        union all
        select
          false,
          null::uuid,
          v_limit,
          null::numeric,
          null::text,
          null::timestamptz,
          null::uuid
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

        -- Asignación estricta: el pago cubre solo el componente de su tipo.
        if v_event.payment_type_code = 'interest' then
          v_interest_portion := v_event.amount;
          v_capital_portion := 0;
        elsif v_event.payment_type_code = 'capital' then
          v_interest_portion := 0;
          v_capital_portion := v_event.amount;
        else
          raise exception 'El pago no tiene un tipo válido (RN-47)';
        end if;

        v_paid_interest := v_paid_interest + v_interest_portion;
        v_capital := v_capital - v_capital_portion;

        -- Un pago de capital al inicio del periodo fija la base sin
        -- considerarlo un cambio a mitad de periodo.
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
  'Motor de devengo mensual: tramos de interés y asignación de cada pago según su tipo, capital o interés (RN-04 v3, RN-38, RN-47, RN-48).';

revoke execute on function public.fn_loan_interest_core(uuid, date) from public, anon;
grant execute on function public.fn_loan_interest_core(uuid, date) to authenticated;

-- ==============================================================================
-- 4. `register_payment` v4
-- ==============================================================================
drop function if exists public.register_payment(uuid, numeric, date, text);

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
  v_interest_pending numeric(14,2);
  v_capital_outstanding numeric(14,2);
  v_capital_after numeric(14,2);
  v_interest_after numeric(14,2);
  v_uncovered numeric(14,2);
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

  -- Tipo obligatorio y del catálogo de sistema (RN-47).
  select c.code into v_type_code
  from public.catalogs c
  where c.id = p_payment_type_id
    and c.type = 'payment_type'
    and c.is_active;

  if not found then
    raise exception 'Selecciona un tipo de pago válido (RN-47)';
  end if;

  -- Componentes pendientes a la fecha del pago (RN-07 v3).
  select
    coalesce(sum(case when c.kind = 'segment' then c.interest end), 0)
      - coalesce(sum(case when c.kind = 'payment' then c.interest_portion end), 0)
  into v_interest_pending
  from public.fn_loan_interest_core(p_loan_id, p_payment_date) c;

  select
    v_loan.amount
      - coalesce(sum(case when c.kind = 'payment' then c.capital_portion end), 0)
  into v_capital_outstanding
  from public.fn_loan_interest_core(p_loan_id, p_payment_date) c;

  if v_type_code = 'interest' then
    if p_amount > greatest(v_interest_pending, 0) then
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

  -- Verificación posterior: el pago no puede dejar saldos negativos ni
  -- intereses pagados por encima de lo devengado (RN-49).
  select s.capital_outstanding, s.interest_outstanding
  into v_capital_after, v_interest_after
  from public.fn_loan_interest_summary(p_loan_id) s;

  if v_capital_after < 0 then
    raise exception 'El monto supera el capital pendiente a la fecha del pago (RN-07)';
  end if;

  with payments as (
    select
      c.payment_date,
      c.interest_portion,
      sum(c.interest_portion) over (
        order by c.payment_date, c.payment_id
      ) as cumulative_interest
    from public.fn_loan_interest_core(p_loan_id, public.today()) c
    where c.kind = 'payment'
  )
  select max(
    p.cumulative_interest - coalesce((
      select sum(s.interest)
      from public.fn_loan_interest_core(p_loan_id, p.payment_date) s
      where s.kind = 'segment'
    ), 0)
  )
  into v_uncovered
  from payments p;

  if coalesce(v_uncovered, 0) > 0 then
    raise exception 'El pago deja sin cobertura el interés de un pago posterior (RN-49)';
  end if;

  if v_interest_after < 0 then
    raise exception 'El monto supera el interés pendiente a la fecha del pago (RN-07)';
  end if;

  return v_payment_id;
end;
$$;

comment on function public.register_payment(uuid, numeric, date, uuid, text) is
  'Registra un pago activo de capital o interés (RN-47): valida el tipo, el componente pendiente a la fecha y que ningún pago previo quede sin cobertura (RN-07 v3, RN-49).';

revoke execute on function public.register_payment(uuid, numeric, date, uuid, text) from public, anon;
grant execute on function public.register_payment(uuid, numeric, date, uuid, text) to authenticated;

-- ==============================================================================
-- 5. Historial con tipo de pago
-- ==============================================================================
create or replace view public.v_loan_movements with (security_invoker = true) as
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
  'Historial unificado de desembolsos, pagos, anulaciones de pago y anulaciones de préstamos. Los pagos exponen su tipo (RN-47); desembolso y anulación de préstamo lo dejan en null. Las fechas de anulación usan America/Lima.';

comment on column public.v_loan_movements.payment_type_id is
  'Tipo de pago del movimiento; null en desembolso y anulación de préstamo.';

comment on column public.v_loan_movements.payment_type_name is
  'Nombre del tipo de pago (`Capital` o `Interés`); null cuando no aplica.';

revoke all on table public.v_loan_movements from anon;
grant select on table public.v_loan_movements to authenticated;

notify pgrst, 'reload schema';

commit;
