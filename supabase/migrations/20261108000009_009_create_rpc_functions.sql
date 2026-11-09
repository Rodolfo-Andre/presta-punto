-- Funciones RPC con security definer, search_path fijo y validación de auth.uid()

-- 1. register_payment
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

  -- RN-11: La fecha de pago no puede ser anterior al desembolso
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

  -- Insertar el pago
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
    p_notes,
    'active'
  )
  returning id into v_payment_id;

  return v_payment_id;
end;
$$;

-- 2. void_payment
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
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or trim(p_reason) = '' then
    raise exception 'El motivo de anulación es obligatorio (RN-09)';
  end if;

  -- Bloquear fila del pago
  select * into v_payment
  from public.payments
  where id = p_payment_id and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Pago no encontrado o no autorizado';
  end if;

  if v_payment.status = 'voided' then
    raise exception 'El pago ya se encuentra anulado';
  end if;

  -- Actualizar campos de anulación (permitidos por trigger)
  update public.payments
  set status = 'voided',
      void_reason = trim(p_reason),
      voided_at = now()
  where id = p_payment_id;

  return true;
end;
$$;

-- 3. void_loan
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
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or trim(p_reason) = '' then
    raise exception 'El motivo de anulación es obligatorio (RN-14)';
  end if;

  -- Bloquear fila del préstamo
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

  -- RN-14: Un préstamo solo se puede anular si no tiene pagos vigentes
  select count(*) into v_active_payments_count
  from public.payments
  where loan_id = p_loan_id and status = 'active';

  if v_active_payments_count > 0 then
    raise exception 'Un préstamo solo se puede anular si no tiene pagos vigentes. Anule primero sus pagos (RN-14)';
  end if;

  -- Anular préstamo
  update public.loans
  set status = 'voided',
      void_reason = trim(p_reason),
      voided_at = now(),
      updated_at = now()
  where id = p_loan_id;

  return true;
end;
$$;

-- Conceder permisos de ejecución al rol authenticated
grant execute on function public.register_payment(uuid, numeric, date, text) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.void_loan(uuid, text) to authenticated;
