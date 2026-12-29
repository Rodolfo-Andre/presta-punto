-- ==============================================================================
-- Migración 032: fecha de pago del periodo y corrección auditada (spec 019)
--
-- Aplicar DESPUÉS de la 031. No modifica las migraciones anteriores.
--
-- Alcance:
--   - `fn_loan_interest_period_payment_dates(p_loan_id)` calcula por FIFO el
--     último pago de interés vigente que aportó al monto pagado de cada
--     periodo, neto de devoluciones vigentes (RN-61).
--   - `v_loan_interest_periods` agrega `payment_id` y `payment_date` al final.
--   - Tabla de auditoría `payment_date_changes` con RLS de solo lectura.
--   - `fn_payments_prevent_edit` permite cambiar solo `payment_date` cuando la
--     RPC `update_payment_date` activa una marca local de transacción.
--   - RPC `update_payment_date`: excepción acotada a RN-09 v2 con validaciones
--     RN-11, RN-38, RN-07 v4, RN-54 y auditoría (RN-62).
--   - `v_loan_movements` expone la rama `payment_date_changed`.
--   - `notify pgrst, 'reload schema'`.
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. Fecha de pago por periodo (RN-61)
--    Los pagos de interés activos hasta hoy se ordenan por fecha, creación e
--    id; el monto recuperado (pagos menos devoluciones vigentes) cubre los
--    periodos en orden FIFO. Para cada periodo con interés pagado, el punto
--    final de su porción cae en el pago que lo completó o aportó por última vez.
-- ==============================================================================
create or replace function public.fn_loan_interest_period_payment_dates(p_loan_id uuid)
returns table (
  loan_id uuid,
  period_index integer,
  payment_id uuid,
  payment_date date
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
      p.loan_id,
      p.period_index,
      p.interest,
      p.interest_paid,
      coalesce(
        sum(p.interest) over (
          partition by p.loan_id
          order by p.period_index
          rows between unbounded preceding and 1 preceding
        ),
        0
      ) as previous_interest
    from public.fn_loan_interest_periods(p_loan_id) p
  ),
  interest_payments as (
    select
      c.loan_id,
      c.payment_id,
      c.payment_date,
      p.created_at,
      c.interest_portion
    from core c
    join public.payments p on p.id = c.payment_id
    where c.kind = 'payment'
      and c.interest_portion > 0
  ),
  payment_ranges as (
    select
      ip.loan_id,
      ip.payment_id,
      ip.payment_date,
      coalesce(
        sum(ip.interest_portion) over (
          partition by ip.loan_id
          order by ip.payment_date, ip.created_at, ip.payment_id
          rows between unbounded preceding and 1 preceding
        ),
        0
      ) as range_start,
      sum(ip.interest_portion) over (
        partition by ip.loan_id
        order by ip.payment_date, ip.created_at, ip.payment_id
        rows between unbounded preceding and current row
      ) as range_end
    from interest_payments ip
  )
  select
    p.loan_id,
    p.period_index,
    r.payment_id,
    r.payment_date
  from periods p
  left join payment_ranges r
    on r.loan_id = p.loan_id
   and p.interest_paid > 0
   and p.interest > 0
   and (p.previous_interest + p.interest_paid) > r.range_start
   and (p.previous_interest + p.interest_paid) <= r.range_end;
$$;

comment on function public.fn_loan_interest_period_payment_dates(uuid) is
  'Fecha de pago por periodo: último pago de interés vigente que aportó al monto pagado FIFO del periodo, neto de devoluciones vigentes; nulo si no hay pago o el interés es 0.00 (RN-61, spec 019).';

revoke execute on function public.fn_loan_interest_period_payment_dates(uuid) from public, anon;
grant execute on function public.fn_loan_interest_period_payment_dates(uuid) to authenticated;

-- ==============================================================================
-- 2. Vista de periodos con `payment_id` y `payment_date` al final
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
  p.status,
  d.payment_id,
  d.payment_date
from public.fn_loan_interest_periods(null::uuid) p
left join public.fn_loan_interest_period_payment_dates(null::uuid) d
  on d.loan_id = p.loan_id
 and d.period_index = p.period_index;

comment on view public.v_loan_interest_periods is
  'Periodos de interés iniciados derivados: capital base, días, interés, pagado FIFO (incluye prepagado), pendiente, estado y fecha de pago del último pago que aportó al periodo (RN-30 v3, RN-56, RN-61).';

revoke all on table public.v_loan_interest_periods from public, anon, authenticated;
grant select on table public.v_loan_interest_periods to authenticated;

-- ==============================================================================
-- 3. Auditoría de cambios de fecha de pago (RN-62)
-- ==============================================================================
create table if not exists public.payment_date_changes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  loan_id uuid not null references public.loans(id) on delete restrict,
  payment_id uuid not null references public.payments(id) on delete restrict,
  previous_date date not null,
  new_date date not null,
  reason text not null check (length(btrim(reason)) > 0),
  changed_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  changed_by_email text not null check (length(btrim(changed_by_email)) > 0),
  changed_at timestamptz not null default now(),

  constraint payment_date_changes_dates_check check (new_date <> previous_date)
);

comment on table public.payment_date_changes is
  'Auditoría de correcciones de fecha de pagos de interés (RN-62). Solo se inserta mediante update_payment_date y es de solo lectura para su propietario.';

create index if not exists idx_payment_date_changes_loan
  on public.payment_date_changes (loan_id, changed_at desc, id);
create index if not exists idx_payment_date_changes_owner
  on public.payment_date_changes (owner_id, loan_id);

alter table public.payment_date_changes enable row level security;

drop policy if exists "payment_date_changes_select_policy" on public.payment_date_changes;
create policy "payment_date_changes_select_policy"
  on public.payment_date_changes
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

revoke all on table public.payment_date_changes from public, anon, authenticated;
grant select on table public.payment_date_changes to authenticated;

-- ==============================================================================
-- 4. Trigger de protección de pagos (RN-09 v2)
--    Permite cambiar solo `payment_date` cuando la RPC autorizada activa la
--    marca local de transacción; el resto de campos y pagos anulados siguen
--    bloqueados.
-- ==============================================================================
create or replace function public.fn_payments_prevent_edit()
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
     new.payment_type_id is distinct from old.payment_type_id or
     new.payment_type_catalog_type is distinct from old.payment_type_catalog_type or
     new.notes is distinct from old.notes or
     new.created_at is distinct from old.created_at then
    raise exception 'No está permitido modificar los datos originales de un pago registrado';
  end if;

  if new.payment_date is distinct from old.payment_date
     and coalesce(current_setting('prestapunto.allow_payment_date_update', true), '') <> 'on' then
    raise exception 'No está permitido modificar la fecha de un pago fuera de la corrección autorizada (RN-09)';
  end if;

  if old.status = 'voided' then
    raise exception 'Un pago ya anulado no puede ser modificado';
  end if;

  return new;
end;
$$;

comment on function public.fn_payments_prevent_edit() is
  'Protege los datos originales de un pago y sus anulaciones; permite cambiar solo payment_date dentro de update_payment_date mediante la marca local de transacción (RN-09 v2).';

revoke execute on function public.fn_payments_prevent_edit() from public, anon, authenticated;

-- ==============================================================================
-- 5. RPC de corrección de fecha de pago de interés (RN-62)
-- ==============================================================================
create or replace function public.update_payment_date(
  p_payment_id uuid,
  p_new_date date,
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
  v_loan record;
  v_payment record;
  v_type_code text;
  v_previous_date date;
  v_email text;
  v_capital_outstanding numeric(14,2);
  v_interest_outstanding numeric(14,2);
  v_check_date date;
  v_paid numeric(14,2);
  v_generated numeric(14,2);
  v_refunded numeric(14,2);
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'El motivo del cambio de fecha es obligatorio (RN-09)';
  end if;

  if p_new_date is null then
    raise exception 'La fecha de pago es obligatoria';
  end if;

  select p.loan_id into v_loan_id
  from public.payments p
  where p.id = p_payment_id
    and p.owner_id = v_current_user_id;

  if not found then
    raise exception 'Pago no encontrado o no autorizado';
  end if;

  -- Bloqueo del préstamo y luego del pago, en el mismo orden que `void_payment`.
  select * into v_loan
  from public.loans l
  where l.id = v_loan_id
    and l.owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  select * into v_payment
  from public.payments p
  where p.id = p_payment_id
    and p.owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Pago no encontrado o no autorizado';
  end if;

  if v_payment.status <> 'active' then
    raise exception 'El pago está anulado y no se puede editar (RN-09)';
  end if;

  select c.code into v_type_code
  from public.catalogs c
  where c.id = v_payment.payment_type_id;

  if coalesce(v_type_code, '') <> 'interest' then
    raise exception 'Solo se puede corregir la fecha de un pago de interés (RN-09)';
  end if;

  if v_loan.deleted_at is not null then
    raise exception 'No se puede corregir la fecha en un préstamo eliminado (RN-09)';
  end if;

  if v_loan.status <> 'active' then
    raise exception 'No se puede corregir la fecha en un préstamo anulado (RN-09)';
  end if;

  if p_new_date < v_loan.disbursement_date then
    raise exception 'La fecha de pago no puede ser anterior a la fecha de desembolso (RN-11)';
  end if;

  if p_new_date > public.today() then
    raise exception 'La fecha de pago no puede ser futura (RN-38)';
  end if;

  if p_new_date = v_payment.payment_date then
    raise exception 'La nueva fecha debe ser diferente a la fecha actual';
  end if;

  v_previous_date := v_payment.payment_date;

  select coalesce(nullif(btrim(u.email), ''), v_current_user_id::text)
  into v_email
  from auth.users u
  where u.id = v_current_user_id;
  v_email := coalesce(v_email, v_current_user_id::text);

  perform set_config('prestapunto.allow_payment_date_update', 'on', true);
  update public.payments
  set payment_date = p_new_date
  where id = p_payment_id;
  perform set_config('prestapunto.allow_payment_date_update', 'off', true);

  -- RN-07 v4 a la nueva fecha, sin contar este pago.
  with core as (
    select * from public.fn_loan_interest_core(v_loan_id, p_new_date)
  ),
  totals as (
    select
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
        as generated,
      coalesce(
        sum(c.interest_portion) filter (
          where c.kind = 'payment' and c.payment_id <> p_payment_id
        ),
        0
      )::numeric(14,2) as interest_paid,
      coalesce(
        sum(c.capital_portion) filter (
          where c.kind = 'payment' and c.payment_id <> p_payment_id
        ),
        0
      )::numeric(14,2) as capital_paid
    from core c
  ),
  refunds as (
    select coalesce(sum(r.amount), 0)::numeric(14,2) as refunded
    from public.loan_refunds r
    where r.loan_id = v_loan_id
      and r.status = 'active'
      and r.refund_date <= p_new_date
  )
  select
    (v_loan.amount - t.capital_paid)::numeric(14,2),
    greatest(t.generated - (t.interest_paid - rf.refunded), 0)::numeric(14,2)
  into v_capital_outstanding, v_interest_outstanding
  from totals t
  cross join refunds rf;

  if v_capital_outstanding <= 0 and v_payment.amount > v_interest_outstanding then
    raise exception 'El monto del pago supera el interés pendiente a la nueva fecha (RN-07)';
  end if;

  -- RN-54: cada fecha de devolución vigente y hoy deben seguir respaldadas.
  for v_check_date in
    select distinct d.check_date
    from (
      select r.refund_date as check_date
      from public.loan_refunds r
      where r.loan_id = v_loan_id
        and r.status = 'active'
      union
      select public.today() as check_date
    ) d
    order by d.check_date
  loop
    with core as (
      select * from public.fn_loan_interest_core(v_loan_id, v_check_date)
    )
    select
      coalesce(sum(c.interest_portion) filter (where c.kind = 'payment'), 0)::numeric(14,2),
      coalesce(sum(c.interest) filter (where c.kind = 'segment'), 0)::numeric(14,2)
    into v_paid, v_generated
    from core c;

    select coalesce(sum(r.amount), 0)::numeric(14,2)
    into v_refunded
    from public.loan_refunds r
    where r.loan_id = v_loan_id
      and r.status = 'active'
      and r.refund_date <= v_check_date;

    if v_refunded > 0 and v_paid - v_generated - v_refunded < 0 then
      raise exception 'El cambio de fecha deja devoluciones de interés prepagado sin respaldo (RN-54)';
    end if;
  end loop;

  insert into public.payment_date_changes (
    owner_id,
    loan_id,
    payment_id,
    previous_date,
    new_date,
    reason,
    changed_by,
    changed_by_email,
    changed_at
  ) values (
    v_current_user_id,
    v_loan_id,
    p_payment_id,
    v_previous_date,
    p_new_date,
    btrim(p_reason),
    v_current_user_id,
    v_email,
    now()
  );

  return true;
end;
$$;

comment on function public.update_payment_date(uuid, date, text) is
  'Corrige solo payment_date de un pago de interés vigente de un préstamo activo o cancelado con motivo obligatorio; valida RN-11, RN-38, fecha distinta, RN-07 v4 y RN-54, y registra auditoría (RN-09 v2, RN-62).';

revoke execute on function public.update_payment_date(uuid, date, text) from public, anon;
grant execute on function public.update_payment_date(uuid, date, text) to authenticated;

-- ==============================================================================
-- 6. Historial unificado con la rama de cambio de fecha de pago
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
  null::text as payment_type_name,
  null::date as previous_payment_date,
  null::date as new_payment_date,
  null::text as changed_by_email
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
  c.name as payment_type_name,
  null::date as previous_payment_date,
  null::date as new_payment_date,
  null::text as changed_by_email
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
  c.name as payment_type_name,
  null::date as previous_payment_date,
  null::date as new_payment_date,
  null::text as changed_by_email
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
  null::text as payment_type_name,
  null::date as previous_payment_date,
  null::date as new_payment_date,
  null::text as changed_by_email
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
  null::text as payment_type_name,
  null::date as previous_payment_date,
  null::date as new_payment_date,
  null::text as changed_by_email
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
  null::text as payment_type_name,
  null::date as previous_payment_date,
  null::date as new_payment_date,
  null::text as changed_by_email
from public.loans l
where l.status = 'voided'

union all

select
  ch.loan_id,
  ch.owner_id,
  'payment_date_changed' as movement_type,
  (timezone('America/Lima', ch.changed_at))::date as movement_date,
  null::numeric(14,2) as amount,
  ch.reason as notes,
  null::text as void_reason,
  ch.changed_at as created_at,
  ch.id as movement_id,
  null::text as payment_status,
  p.payment_type_id,
  c.name as payment_type_name,
  ch.previous_date,
  ch.new_date,
  ch.changed_by_email
from public.payment_date_changes ch
join public.payments p on p.id = ch.payment_id
join public.catalogs c on c.id = p.payment_type_id;

comment on view public.v_loan_movements is
  'Historial unificado de desembolsos, pagos, anulaciones de pago, devoluciones de interés prepagado, anulaciones de devolución, anulaciones de préstamo y cambios de fecha de pago. `created_at` es el timestamp de la acción: el registro del movimiento o, en anulaciones y cambios de fecha, el momento de la acción. Las fechas de anulación usan America/Lima.';

comment on column public.v_loan_movements.previous_payment_date is
  'Fecha anterior del pago en un movimiento payment_date_changed; null en los demás movimientos.';
comment on column public.v_loan_movements.new_payment_date is
  'Fecha nueva del pago en un movimiento payment_date_changed; null en los demás movimientos.';
comment on column public.v_loan_movements.changed_by_email is
  'Correo del usuario que corrigió la fecha en un movimiento payment_date_changed; null en los demás movimientos.';

revoke all on table public.v_loan_movements from public, anon, authenticated;
grant select on table public.v_loan_movements to authenticated;

-- ==============================================================================
-- 7. Recarga del esquema expuesto por PostgREST
-- ==============================================================================
notify pgrst, 'reload schema';

commit;
