-- Limpieza de datos de negocio para el proyecto de DESARROLLO.
--
-- Deja solo:
--   * public.catalog_types (tipos del sistema)
--   * public.catalogs con is_system = true (monedas, tipos de documento y
--     modalidades de pago del sistema)
--   * las cuentas de auth.users, para no perder el acceso a la aplicación
--
-- Borra:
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

-- Orden de claves foráneas: pagos -> beneficiarios -> préstamos -> personas ->
-- catálogos propios. Los pagos se borran antes que los beneficiarios porque
-- RN-43 bloquea el cambio de reparto mientras existan pagos vigentes.
delete from public.payments;
delete from public.loan_beneficiaries;
delete from public.loans;
delete from public.people;
delete from public.catalogs where not is_system;

-- Comprobación final: si queda algo, se revierte toda la limpieza.
do $$
declare
  business_rows integer;
  custom_catalogs integer;
begin
  select
    (select count(*) from public.loan_beneficiaries)
    + (select count(*) from public.payments)
    + (select count(*) from public.loans)
    + (select count(*) from public.people)
  into business_rows;

  select count(*) into custom_catalogs from public.catalogs where not is_system;

  if business_rows > 0 or custom_catalogs > 0 then
    raise exception
      'Limpieza incompleta: % filas de negocio y % catálogos propios siguen presentes.',
      business_rows,
      custom_catalogs;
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
