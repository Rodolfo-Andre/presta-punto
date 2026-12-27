-- ==============================================================================
-- Migración 028: pago rápido de interés y orden por acción (spec 016)
--
-- Aplicar DESPUÉS de la 027. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Extrae el cálculo por préstamo de `v_loan_interest_periods` a
--     `fn_loan_interest_periods(p_loan_id)` para reutilizarlo en la vista y en
--     la nueva RPC.
--   - Nueva RPC `register_period_interest_payment(p_loan_id, p_period_index)`:
--     bloquea el préstamo, valida que sea el primer periodo con interés
--     pendiente a hoy y registra el pago de tipo Interés reutilizando
--     `register_payment` (RN-56).
--   - `v_report_loans` agrega `created_at` al final para ordenar el reporte.
--   - Índices para el orden por fecha de creación en préstamos y personas.
--   - Comentario de `v_loan_movements`: `created_at` es el timestamp de la
--     acción (en anulaciones, el de la anulación).
--   - `notify pgrst, 'reload schema'`.
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. Periodos de interés por préstamo (RN-30 v3, RN-32 v3, RN-36 v2)
--    Misma lógica derivada que la vista: solo periodos iniciados, interés
--    reconocido, pagado FIFO (incluye prepagado neto de devoluciones),
--    pendiente y estado.
-- ==============================================================================
create or replace function public.fn_loan_interest_periods(p_loan_id uuid)
returns table (
  loan_id uuid,
  period_index integer,
  period_start date,
  period_end date,
  base_capital numeric,
  days integer,
  interest numeric(14,2),
  interest_paid numeric(14,2),
  interest_outstanding numeric(14,2),
  status text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with core as (
    select * from public.fn_loan_interest_core(p_loan_id, public.today())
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
$$;

comment on function public.fn_loan_interest_periods(uuid) is
  'Periodos de interés iniciados por préstamo: capital base, días, interés, pagado FIFO (incluye prepagado neto de devoluciones), pendiente y estado; lo comparten el cronograma y el pago rápido (RN-56).';

revoke execute on function public.fn_loan_interest_periods(uuid) from public, anon;
grant execute on function public.fn_loan_interest_periods(uuid) to authenticated;

-- ==============================================================================
-- 2. Vista de periodos sobre la función por préstamo
-- ==============================================================================
create or replace view public.v_loan_interest_periods with (security_invoker = true) as
select
  p.loan_id,
  p.period_index,
  p.period_start,
  p.period_end,
  p.base_capital,
  p.days,
  p.interest::numeric(14,2),
  p.interest_paid::numeric(14,2),
  p.interest_outstanding::numeric(14,2),
  p.status
from public.fn_loan_interest_periods(null::uuid) p;

comment on view public.v_loan_interest_periods is
  'Periodos de interés iniciados derivados: capital base, días, interés, pagado FIFO (incluye prepagado), pendiente y estado; no proyecta periodos futuros (RN-30 v3, RN-56).';

revoke all on table public.v_loan_interest_periods from public, anon, authenticated;
grant select on table public.v_loan_interest_periods to authenticated;

-- ==============================================================================
-- 3. Pago rápido de interés del primer periodo pendiente (RN-56)
--    - Bloquea el préstamo del propietario con `for update`.
--    - Recalcula los periodos a `today()` y exige que el periodo sea el
--      primero con `interest_outstanding > 0`.
--    - Registra un pago normal de tipo Interés por exactamente ese pendiente,
--      con fecha `today()` y nota «Pago de interés del periodo N».
-- ==============================================================================
create or replace function public.register_period_interest_payment(
  p_loan_id uuid,
  p_period_index integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_loan record;
  v_first_period record;
  v_target_period record;
  v_interest_type_id uuid;
  v_payment_id uuid;
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  select * into v_loan
  from public.loans
  where id = p_loan_id
    and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  if v_loan.status <> 'active' then
    raise exception 'Solo se pueden registrar pagos en préstamos activos (RN-08)';
  end if;

  if p_period_index is null then
    raise exception 'El periodo de interés es obligatorio';
  end if;

  select * into v_first_period
  from public.fn_loan_interest_periods(p_loan_id) p
  where p.interest_outstanding > 0
  order by p.period_index
  limit 1;

  if not found then
    raise exception 'El préstamo no tiene interés pendiente por pagar';
  end if;

  if v_first_period.period_index <> p_period_index then
    select * into v_target_period
    from public.fn_loan_interest_periods(p_loan_id) p
    where p.period_index = p_period_index;

    if not found then
      raise exception 'El periodo indicado no existe o no está iniciado';
    end if;

    if v_target_period.interest_outstanding <= 0 then
      raise exception 'El interés del periodo ya está pagado';
    end if;

    raise exception 'Primero debe pagarse el interés pendiente del periodo anterior (RN-56)';
  end if;

  select c.id into v_interest_type_id
  from public.catalogs c
  where c.type = 'payment_type'
    and c.code = 'interest'
    and c.owner_id is null
    and c.is_active;

  if not found then
    raise exception 'El tipo de pago de interés no está disponible';
  end if;

  v_payment_id := public.register_payment(
    p_loan_id,
    v_first_period.interest_outstanding,
    public.today(),
    v_interest_type_id,
    'Pago de interés del periodo ' || p_period_index::text
  );

  return v_payment_id;
end;
$$;

comment on function public.register_period_interest_payment(uuid, integer) is
  'Registra el pago del interés pendiente del primer periodo impago a hoy, con tipo Interés y fecha de hoy, reutilizando register_payment (RN-56).';

revoke execute on function public.register_period_interest_payment(uuid, integer) from public, anon;
grant execute on function public.register_period_interest_payment(uuid, integer) to authenticated;

-- ==============================================================================
-- 4. Reporte de préstamos con `created_at` al final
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
  o.currency_name,
  o.created_at
from public.v_loans_overview o
where o.financial_status <> 'voided';

comment on view public.v_report_loans is
  'Reporte de préstamos no anulados: importes, interés generado, recuperado (incluye prepagado), prepagado, pendiente, próximo cierre, atraso y fecha de creación para el orden por defecto (spec 015, spec 016).';

revoke all on table public.v_report_loans from public, anon, authenticated;
grant select on table public.v_report_loans to authenticated;

-- ==============================================================================
-- 5. Historial: documentar el timestamp de la acción
-- ==============================================================================
comment on view public.v_loan_movements is
  'Historial unificado de desembolsos, pagos, anulaciones de pago, devoluciones de interés prepagado, anulaciones de devolución y anulaciones de préstamo. `created_at` es el timestamp de la acción: el registro del movimiento o, en anulaciones, el momento de la anulación. Las fechas de anulación usan America/Lima.';

comment on column public.v_loan_movements.created_at is
  'Timestamp de la acción: registro del movimiento o, en anulaciones, el timestamp de la anulación.';

-- ==============================================================================
-- 6. Índices para el orden por fecha de creación
-- ==============================================================================
create index if not exists idx_loans_owner_created_at
  on public.loans (owner_id, created_at desc, id);

comment on index public.idx_loans_owner_created_at is
  'Listado de préstamos por propietario ordenado por creación descendente.';

create index if not exists idx_people_owner_created_at
  on public.people (owner_id, created_at desc, id);

comment on index public.idx_people_owner_created_at is
  'Listado de personas por propietario ordenado por creación descendente.';

-- ==============================================================================
-- 7. Recarga del esquema expuesto por PostgREST
-- ==============================================================================
notify pgrst, 'reload schema';

commit;
