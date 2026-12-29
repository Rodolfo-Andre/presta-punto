-- ==============================================================================
-- Migración 031: resumen de reportes con filtros múltiples (spec 019)
--
-- Aplicar DESPUÉS de la 030. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Reemplaza `get_report_summary(text, date, date, uuid, text)` por
--     `get_report_summary(text, date, date, uuid[], text[])`.
--   - Arreglos vacíos o nulos equivalen a todos.
--   - Valida que cada estado no nulo pertenezca a `current`, `overdue` o
--     `paid` (RF-17, RN-59).
--   - Conserva retornos, cálculos, permisos y `security invoker`.
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. Reemplazo de la función de resumen (firma con arreglos)
-- ==============================================================================
drop function if exists public.get_report_summary(text, date, date, uuid, text);

create function public.get_report_summary(
  p_currency_code text,
  p_from date default null,
  p_to date default null,
  p_person_ids uuid[] default null,
  p_statuses text[] default null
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
declare
  v_invalid_status text;
begin
  if p_currency_code is null or btrim(p_currency_code) = '' then
    raise exception 'La moneda es obligatoria para calcular el resumen (RN-06)';
  end if;

  select s.status
  into v_invalid_status
  from unnest(coalesce(p_statuses, '{}'::text[])) as s(status)
  where s.status is not null
    and s.status not in ('current', 'overdue', 'paid')
  limit 1;

  if v_invalid_status is not null then
    raise exception 'Estado financiero no válido: %', v_invalid_status;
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
    and (
      p_person_ids is null
      or cardinality(p_person_ids) = 0
      or r.person_id = any(p_person_ids)
    )
    and (
      p_statuses is null
      or cardinality(p_statuses) = 0
      or r.financial_status = any(p_statuses)
    );
end;
$$;

comment on function public.get_report_summary(text, date, date, uuid[], text[]) is
  'Resumen de cartera por moneda con filtros múltiples de personas y estados (OR dentro de cada arreglo, AND entre filtros; arreglo vacío o nulo = todos), interés recuperado con prepagado y neto de devoluciones (spec 015, spec 019).';

revoke all on function public.get_report_summary(text, date, date, uuid[], text[]) from public, anon;
grant execute on function public.get_report_summary(text, date, date, uuid[], text[]) to authenticated;

-- ==============================================================================
-- 2. Recarga del esquema expuesto por PostgREST
-- ==============================================================================
notify pgrst, 'reload schema';

commit;
