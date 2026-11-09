-- ==============================================================================
-- Migración 012: privilegios mínimos tras la 011
--
-- Contexto: Supabase aplica `ALTER DEFAULT PRIVILEGES` y concede ALL a `anon` y
-- `authenticated` en cada objeto nuevo del esquema public. La 011 revocó lo
-- peligroso en las tablas, pero las vistas conservaron ALL para `authenticated`
-- y las tablas aún tenían MAINTAIN (VACUUM/ANALYZE). Esta migración deja los
-- privilegios exactos que necesita la aplicación.
-- ==============================================================================

revoke all on table public.catalogs, public.people, public.loans, public.payments
  from authenticated;

-- Catálogos: lectura y gestión por el propio usuario (RLS filtra por owner_id).
grant select, insert, update, delete on table public.catalogs to authenticated;
-- Personas y préstamos: sin borrado físico; se usa baja lógica o anulación.
grant select, insert, update on table public.people to authenticated;
grant select, insert, update on table public.loans to authenticated;
-- Pagos: solo lectura directa; la escritura pasa por las funciones RPC.
grant select on table public.payments to authenticated;

-- Vistas: solo lectura.
revoke all on table public.v_loan_balances, public.v_loan_movements from authenticated;
grant select on table public.v_loan_balances, public.v_loan_movements to authenticated;

-- `anon` no tiene acceso a datos en este proyecto. Se refuerza por si una
-- migración futura recreara alguno de estos objetos.
revoke all on table public.catalogs, public.people, public.loans, public.payments,
  public.v_loan_balances, public.v_loan_movements
  from anon;
