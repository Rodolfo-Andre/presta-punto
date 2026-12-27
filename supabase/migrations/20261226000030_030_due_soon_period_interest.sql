-- ==============================================================================
-- Migración 030: alertas de vencimiento solo con interés del periodo pendiente
-- (spec 018)
--
-- Aplicar DESPUÉS de la 029. No modifica las migraciones anteriores.
--
-- Alcance:
--   - `v_loan_alerts` exige interés pendiente del periodo mayor que 0.00 para
--     las alertas `due_soon` y `overdue` (RN-37 v2).
--   - Conserva columnas, permisos, `security_invoker` y comentario.
--   - No cambia tablas, saldos, `financial_status`, RLS ni otras vistas.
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
  and coalesce(p.interest_outstanding, 0) > 0
  and (
    o.overdue_days > 0
    or (
      o.next_due_date is not null
      and o.next_due_date - public.today() <= 7
    )
  );

comment on view public.v_loan_alerts is
  'Alertas por préstamo: vencido con días de atraso o por vencer dentro de 7 días, siempre con interés pendiente del próximo periodo iniciado (RN-36 v2, RN-37 v2, specs 015 y 018).';

revoke all on table public.v_loan_alerts from public, anon, authenticated;
grant select on table public.v_loan_alerts to authenticated;

notify pgrst, 'reload schema';
