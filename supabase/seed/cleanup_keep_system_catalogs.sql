-- Limpieza de datos de negocio para el proyecto de DESARROLLO.
--
-- Deja solo:
--   * public.catalog_types (tipos del sistema)
--   * public.catalogs con is_system = true (monedas, tipos de documento y
--     modalidades de pago del sistema)
--   * las cuentas de auth.users, para no perder el acceso a la aplicación
--
-- Borra:
--   * public.payment_date_changes (si la migración 032 ya está aplicada)
--   * public.loan_refunds (si la migración 027 ya está aplicada)
--   * public.loan_beneficiaries
--   * public.payments
--   * public.loans
--   * public.people
--   * public.catalogs propios (is_system = false)
--
-- NO es una migración: no se aplica con `supabase db push`.
-- Se ejecuta a mano en el SQL Editor del proyecto de DESARROLLO, como `postgres`.
-- Es destructivo e irreversible: nunca ejecutarlo en producción.

begin;

-- Verificación previa: sin catálogos del sistema no hay nada que conservar.
do $$
begin
  if not exists (select 1 from public.catalogs where is_system) then
    raise exception
      'No hay catálogos del sistema. Aplica las migraciones antes de ejecutar la limpieza.';
  end if;
end
$$;

-- Orden de claves foráneas: devoluciones -> pagos -> beneficiarios -> préstamos
-- -> personas -> catálogos propios. Los pagos se borran antes que los
-- beneficiarios porque RN-43 bloquea el cambio de reparto mientras existan
-- pagos vigentes.
do $$
begin
  -- `payment_date_changes` solo existe desde la migración 032.
  if to_regclass('public.payment_date_changes') is not null then
    execute 'delete from public.payment_date_changes';
  end if;
  -- `loan_refunds` solo existe desde la migración 027.
  if to_regclass('public.loan_refunds') is not null then
    execute 'delete from public.loan_refunds';
  end if;
end
$$;
delete from public.payments;
delete from public.loan_beneficiaries;
delete from public.loans;
delete from public.people;
delete from public.catalogs where not is_system;

-- Comprobación final: si queda algo, se revierte toda la limpieza.
do $$
declare
  business_rows integer;
  refund_rows integer := 0;
  date_change_rows integer := 0;
  custom_catalogs integer;
begin
  if to_regclass('public.payment_date_changes') is not null then
    execute 'select count(*) from public.payment_date_changes' into date_change_rows;
  end if;
  if to_regclass('public.loan_refunds') is not null then
    execute 'select count(*) from public.loan_refunds' into refund_rows;
  end if;

  select
    (select count(*) from public.loan_beneficiaries)
    + (select count(*) from public.payments)
    + (select count(*) from public.loans)
    + (select count(*) from public.people)
  into business_rows;

  select count(*) into custom_catalogs from public.catalogs where not is_system;

  if business_rows + refund_rows + date_change_rows > 0 or custom_catalogs > 0 then
    raise exception
      'Limpieza incompleta: % filas de negocio (% devoluciones, % cambios de fecha) y % catálogos propios siguen presentes.',
      business_rows + refund_rows + date_change_rows,
      refund_rows,
      date_change_rows,
      custom_catalogs;
  end if;

  if to_regclass('public.payment_date_changes') is not null then
    raise notice 'payment_date_changes limpias: % filas restantes', date_change_rows;
  end if;
  if to_regclass('public.loan_refunds') is not null then
    raise notice 'loan_refunds limpias: % filas restantes', refund_rows;
  end if;
end
$$;

-- Resumen para la persona que ejecuta el script.
select
  (select count(*) from public.loan_beneficiaries) as loan_beneficiaries,
  (select count(*) from public.payments) as payments,
  (select count(*) from public.loans) as loans,
  (select count(*) from public.people) as people,
  (select count(*) from public.catalogs where not is_system) as custom_catalogs,
  (select count(*) from public.catalogs where is_system) as system_catalogs;

commit;
