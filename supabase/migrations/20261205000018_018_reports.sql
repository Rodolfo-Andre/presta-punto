-- ==============================================================================
-- Migración 018: vistas y resumen de reportes (spec 005)
--
-- Aplicar DESPUÉS de la 017. No modifica las migraciones 001-017.
--
-- Decisiones de la spec 005:
--   P-01: dashboard y reportes son dos pantallas y comparten filtros.
--   P-03: el selector de moneda muestra las monedas con datos.
--   P-08: los préstamos anulados no entran en tarjetas, gráficos ni reporte.
--
-- La autoridad de los cálculos sigue en la base de datos: las vistas parten de
-- v_loans_overview y la función agrega sobre ellas. El frontend no suma.
-- ==============================================================================

-- ==============================================================================
-- 1. Vista del reporte de préstamos
--    Parte de v_loans_overview y excluye los préstamos anulados. No expone el
--    documento de identidad y no recalcula importes ni estados.
-- ==============================================================================
create or replace view public.v_report_loans with (security_invoker = true) as
select
  o.id,
  o.owner_id,
  o.person_id,
  o.person_full_name,
  o.amount,
  o.interest_amount,
  o.total_due,
  o.paid_amount,
  o.balance,
  o.interest_recovered,
  o.disbursement_date,
  o.due_date,
  o.financial_status,
  o.currency_id,
  o.currency_code,
  o.currency_name
from public.v_loans_overview o
where o.financial_status <> 'voided';

comment on view public.v_report_loans is
  'Reporte de préstamos no anulados: importes y estado desde v_loans_overview, sin documento de identidad ni recálculos (spec 005).';

revoke all on table public.v_report_loans from public, anon, authenticated;
grant select on table public.v_report_loans to authenticated;

-- ==============================================================================
-- 2. Monedas con datos
--    Alimenta el selector del dashboard y de reportes. Solo considera
--    préstamos no anulados del usuario.
-- ==============================================================================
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

-- ==============================================================================
-- 3. Resumen de cartera
--    La moneda es obligatoria para no sumar monedas distintas (RN-06). Los
--    filtros de fecha, persona y estado son opcionales; 'all' o null no
--    limitan el estado. Los importes salen de v_report_loans.
-- ==============================================================================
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
    coalesce(sum(r.interest_amount), 0)::numeric(14,2),
    coalesce(sum(r.interest_recovered), 0)::numeric(14,2),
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
  'Resumen de cartera por moneda (obligatoria) y filtros opcionales de desembolso, persona y estado. Calculado en la base de datos (spec 005).';

revoke all on function public.get_report_summary(text, date, date, uuid, text) from public, anon;
grant execute on function public.get_report_summary(text, date, date, uuid, text) to authenticated;

-- Refresca el esquema expuesto por PostgREST para que las vistas y la función
-- estén disponibles sin reiniciar el proyecto.
notify pgrst, 'reload schema';
