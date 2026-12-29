-- ==============================================================================
-- Limpieza de datos de prueba (solo proyecto de desarrollo)
--
-- Elimina pagos y préstamos para dejar la base sin datos de negocio antes de
-- aplicar las migraciones 020 (spec 008) y posteriores.
--
-- ADVERTENCIA
--   - No es una migración: no se aplica en producción.
--   - Borra TODOS los pagos y préstamos, de todos los usuarios del proyecto.
--   - Personas y catálogos se conservan.
--   - Los préstamos y pagos reales no se borran: se anulan (RN-09, RN-14).
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed/reset_test_loans.sql
-- ==============================================================================

begin;

do $$
declare
  v_loans bigint;
  v_payments bigint;
begin
  select count(*) into v_loans from public.loans;
  select count(*) into v_payments from public.payments;

  raise notice 'Antes: % préstamos y % pagos.', v_loans, v_payments;
end;
$$;

-- Los pagos referencian préstamos con ON DELETE RESTRICT y la auditoría de
-- cambios de fecha referencia pagos con ON DELETE RESTRICT.
do $$
begin
  if to_regclass('public.payment_date_changes') is not null then
    execute 'delete from public.payment_date_changes';
  end if;
end
$$;
delete from public.payments;
delete from public.loan_beneficiaries;
delete from public.loans;

do $$
declare
  v_loans bigint;
  v_payments bigint;
begin
  select count(*) into v_loans from public.loans;
  select count(*) into v_payments from public.payments;

  raise notice 'Después: % préstamos y % pagos.', v_loans, v_payments;
end;
$$;

commit;
