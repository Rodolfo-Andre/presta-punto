-- Vista de movimientos históricos de préstamos con security_invoker = true

create or replace view public.v_loan_movements with (security_invoker = true) as
select
  l.id as loan_id,
  l.owner_id,
  'disbursement' as movement_type,
  l.disbursement_date as movement_date,
  l.amount,
  coalesce(l.description, 'Desembolso') as notes,
  null::text as void_reason,
  l.created_at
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
  p.created_at
from public.payments p
where p.status = 'active'

union all

select
  p.loan_id,
  p.owner_id,
  'payment_voided' as movement_type,
  coalesce(p.voided_at::date, p.payment_date) as movement_date,
  p.amount,
  p.notes,
  p.void_reason,
  p.voided_at as created_at
from public.payments p
where p.status = 'voided'

union all

select
  l.id as loan_id,
  l.owner_id,
  'loan_voided' as movement_type,
  coalesce(l.voided_at::date, l.disbursement_date) as movement_date,
  l.amount,
  l.description as notes,
  l.void_reason,
  l.voided_at as created_at
from public.loans l
where l.status = 'voided';

comment on view public.v_loan_movements is 'Historial cronológico unificado de desembolsos, pagos y anulaciones de cada préstamo.';

grant select on public.v_loan_movements to authenticated;
