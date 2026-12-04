-- ==============================================================================
-- Migración 017: reglas y vistas de pagos (spec 004)
--
-- Aplicar DESPUÉS de la 016. No modifica las migraciones 001-016.
--
-- Decisiones de la spec 004:
--   PA-01: se permiten fechas de pago futuras. RN-11 sigue siendo la única
--          restricción de fecha (no anterior al desembolso).
--   PA-02: un pago anulado se representa con dos movimientos: el pago original
--          con su fecha y estado, y la anulación con su fecha y motivo.
--   PA-04: anular un pago puede reabrir un préstamo cancelado; el saldo y el
--          estado se derivan en v_loan_balances.
-- ==============================================================================

-- ==============================================================================
-- 1. Historial de movimientos con identificador y estado del pago
--    - movement_id: id del pago o del préstamo, según el movimiento.
--    - payment_status: 'active' o 'voided' para movimientos de pago; null para
--      desembolso y anulación del préstamo.
--    - Un pago anulado conserva su fila original (payment) y añade una fila
--      payment_voided con la fecha y el motivo de la anulación.
--
-- Las columnas nuevas se añaden al final para que CREATE OR REPLACE VIEW sea
-- compatible con la definición existente.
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
  null::text as payment_status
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
  p.status as payment_status
from public.payments p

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
  p.status as payment_status
from public.payments p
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
  null::text as payment_status
from public.loans l
where l.status = 'voided';

comment on view public.v_loan_movements is
  'Historial unificado de desembolsos, pagos, anulaciones de pago y anulaciones de préstamos. Un pago anulado conserva su movimiento original y añade uno de anulación. Las fechas de anulación usan America/Lima.';

comment on column public.v_loan_movements.movement_id is
  'Id del pago o del préstamo que origina el movimiento.';

comment on column public.v_loan_movements.payment_status is
  'Estado del pago: active o voided. Null en desembolso y anulación del préstamo.';

revoke all on table public.v_loan_movements from anon;
grant select on table public.v_loan_movements to authenticated;

-- ==============================================================================
-- 2. Índice del historial completo
--    El índice idx_payments_loan_id_active solo cubre pagos vigentes; el
--    historial lee también los anulados y ordena por fecha y creación.
-- ==============================================================================
create index if not exists idx_payments_loan_history
  on public.payments (loan_id, payment_date, created_at);

comment on index public.idx_payments_loan_history is
  'Historial de pagos por préstamo, incluidos los anulados (spec 004).';

-- ==============================================================================
-- 3. register_payment: normalizar notas vacías
--    No se añade cota superior de fecha: PA-01 permite fechas futuras.
--    Se conserva el bloqueo del préstamo y el resto de validaciones.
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
  v_paid numeric(14,2);
  v_balance numeric(14,2);
  v_payment_id uuid;
begin
  -- Obtener y validar usuario autenticado
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  -- Validaciones básicas de entrada
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto del pago debe ser mayor a 0 (RN-07)';
  end if;

  if p_payment_date is null then
    raise exception 'La fecha de pago es obligatoria';
  end if;

  -- Bloquear la fila del préstamo para evitar pagos concurrentes que excedan el saldo (RN-10)
  select * into v_loan
  from public.loans
  where id = p_loan_id and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  -- RN-08: Solo se registran pagos en préstamos activos
  if v_loan.status <> 'active' then
    raise exception 'Solo se pueden registrar pagos en préstamos activos (RN-08)';
  end if;

  -- RN-11: La fecha de pago no puede ser anterior al desembolso.
  -- PA-01 de la spec 004 permite fechas futuras; no hay cota superior.
  if p_payment_date < v_loan.disbursement_date then
    raise exception 'La fecha de pago no puede ser anterior a la fecha de desembolso (RN-11)';
  end if;

  -- Calcular pagos previos vigentes y saldo actual
  select coalesce(sum(amount), 0)::numeric(14,2) into v_paid
  from public.payments
  where loan_id = p_loan_id and status = 'active';

  v_balance := (v_loan.amount + v_loan.interest_amount) - v_paid;

  if v_balance <= 0 then
    raise exception 'El préstamo ya no tiene saldo pendiente (RN-08)';
  end if;

  -- RN-07: El pago no puede superar el saldo pendiente
  if p_amount > v_balance then
    raise exception 'El monto del pago no puede superar el saldo pendiente (RN-07)';
  end if;

  -- Insertar el pago, normalizando las notas vacías a null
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

  return v_payment_id;
end;
$$;

-- Los permisos se conservan con create or replace, pero se reafirman para
-- mantener el mismo criterio de privilegios mínimos que la migración 011.
revoke execute on function public.register_payment(uuid, numeric, date, text) from public, anon;
grant execute on function public.register_payment(uuid, numeric, date, text) to authenticated;

-- Refresca el esquema expuesto por PostgREST para que las columnas nuevas de la
-- vista estén disponibles sin reiniciar el proyecto.
notify pgrst, 'reload schema';
