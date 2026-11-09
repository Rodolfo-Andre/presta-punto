-- Función utilitaria que devuelve la fecha actual en la zona horaria de negocio (America/Lima).
-- Se crea antes que las vistas porque v_loan_balances la referencia.
create or replace function public.today()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone 'America/Lima')::date;
$$;

comment on function public.today() is 'Devuelve la fecha actual en la zona horaria de negocio (America/Lima).';

grant execute on function public.today() to authenticated, anon;
