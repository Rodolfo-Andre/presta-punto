-- Vista de saldos y estados financieros con security_invoker = true
-- Respeta la RLS del usuario que la consulta.

create or replace view public.v_loan_balances with (security_invoker = true) as
select
  l.*,
  (l.amount + l.interest_amount)::numeric(14,2)                                         as total_due,
  coalesce(s.paid_amount, 0)::numeric(14,2)                                            as paid_amount,
  (l.amount + l.interest_amount - coalesce(s.paid_amount, 0))::numeric(14,2)            as balance,
  least(coalesce(s.paid_amount, 0), l.interest_amount)::numeric(14,2)                  as interest_recovered,
  (coalesce(s.paid_amount, 0)
    - least(coalesce(s.paid_amount, 0), l.interest_amount))::numeric(14,2)             as principal_recovered,
  case
    when l.status = 'voided' then 'voided'
    when (l.amount + l.interest_amount - coalesce(s.paid_amount, 0)) = 0 then 'paid'
    when l.due_date < public.today() then 'overdue'
    else 'current'
  end                                                                                  as financial_status
from public.loans l
left join lateral (
  select coalesce(sum(amount), 0)::numeric(14,2) as paid_amount
  from public.payments
  where loan_id = l.id and status = 'active'
) s on true;

comment on view public.v_loan_balances is 'Vista que deriva en tiempo real saldos, importes recuperados y estado financiero (current, overdue, paid, voided).';

grant select on public.v_loan_balances to authenticated;
