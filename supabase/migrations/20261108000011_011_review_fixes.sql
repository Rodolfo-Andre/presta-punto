-- ==============================================================================
-- Migración 011: correcciones del veredicto del reviewer (spec 001)
-- Aplicar DESPUÉS de la 010. No modifica las migraciones 001-010.
--
-- Alcance: B-02, B-03, I-01, I-02, I-03, I-04 y M-06.
--
-- Decisiones documentadas:
--   D1 (B-03, catálogos y anon): se revoca todo privilegio de `anon` sobre las
--      tablas, vistas y funciones del esquema public. La aplicación exige sesión
--      para todas sus pantallas (login obligatorio) y ningún flujo público lee
--      catálogos; la política `catalogs_select_policy` queda solo para
--      `authenticated`. Si en el futuro una pantalla pública necesita catálogos,
--      se concederá con una migración nueva y explícita.
--      Consecuencia: una consulta con la clave anónima ya no devuelve 0 filas,
--      devuelve error de permisos; CP-11 de la spec 001 debe reflejarlo.
--   D2 (I-02, RN-13): el trigger de `loans` es una red de seguridad para
--      escrituras directas. La edición de `description`, `due_date` y del resto
--      de columnas permitidas por RN-13 sigue funcionando, incluso con pagos
--      vigentes; solo se bloquean `amount`, `interest_rate`, `currency_id` y
--      `disbursement_date`.
--   D3 (I-04, RN-16): el índice único se recrea con `NULLS NOT DISTINCT` para
--      que dos personas sin tipo de documento no puedan repetir el número.
--      Antes se comprueban duplicados y, si existieran, la migración se detiene
--      con un mensaje sin datos sensibles para resolverlos a mano.
-- ==============================================================================

-- ==============================================================================
-- 1. B-02 / I-03: eliminar el borrado físico de préstamos y personas
--    Los préstamos se anulan con void_loan y las personas con baja lógica
--    (deleted_at). No se crean políticas DELETE.
-- ==============================================================================
drop policy if exists loans_delete_policy on public.loans;
drop policy if exists people_delete_policy on public.people;

revoke delete on table public.loans, public.people from authenticated, anon;

-- ==============================================================================
-- 2. B-03: privilegios excesivos
-- ==============================================================================
-- TRUNCATE, REFERENCES y TRIGGER no pasan por RLS y no los necesita el cliente.
revoke truncate, references, trigger
  on table public.catalogs, public.people, public.loans, public.payments
  from authenticated, anon;

-- `anon` no necesita ningún privilegio: no hay pantallas ni datos públicos (D1).
revoke all on table public.people, public.loans, public.payments from anon;
revoke all on table public.catalogs from anon;

-- El catálogo del sistema solo se lee con sesión iniciada.
drop policy if exists catalogs_select_policy on public.catalogs;

create policy "catalogs_select_policy"
  on public.catalogs
  for select
  to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));

-- Permisos mínimos de `authenticated` (RLS sigue filtrando por owner_id).
-- `payments` solo se escribe mediante las funciones RPC.
grant select, insert, update on table public.people to authenticated;
grant select, insert, update on table public.loans to authenticated;
grant select on table public.payments to authenticated;
grant select, insert, update, delete on table public.catalogs to authenticated;

-- Vistas: sin acceso anónimo.
revoke all on table public.v_loan_balances, public.v_loan_movements from anon;
grant select on table public.v_loan_balances, public.v_loan_movements to authenticated;

-- Funciones: `PUBLIC` trae EXECUTE por defecto (M-07). Se retira a PUBLIC y anon
-- y se vuelve a conceder solo a `authenticated` donde corresponde.
revoke execute on function public.register_payment(uuid, numeric, date, text) from public, anon;
revoke execute on function public.void_payment(uuid, text) from public, anon;
revoke execute on function public.void_loan(uuid, text) from public, anon;
revoke execute on function public.today() from public, anon;
revoke execute on function public.fn_payments_prevent_edit() from public, anon;

grant execute on function public.register_payment(uuid, numeric, date, text) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.void_loan(uuid, text) to authenticated;
grant execute on function public.today() to authenticated;

-- ==============================================================================
-- 3. I-04: único de documento con NULLS NOT DISTINCT (RN-16)
-- ==============================================================================
-- Comprobación previa de duplicados. No se muestran documentos en el mensaje
-- (dato sensible) ni se borran filas automáticamente.
do $$
declare
  v_duplicate_groups integer;
begin
  select count(*) into v_duplicate_groups
  from (
    select 1
    from public.people
    where document_number is not null
      and deleted_at is null
    group by owner_id, document_type_id, document_number
    having count(*) > 1
  ) duplicates;

  if v_duplicate_groups > 0 then
    raise exception
      'Existen % combinaciones duplicadas de documento por usuario y tipo. Resuélvalas antes de aplicar la migración 011.',
      v_duplicate_groups;
  end if;
end;
$$;

drop index if exists public.people_owner_doc_unique_idx;

create unique index people_owner_doc_unique_idx
  on public.people (owner_id, document_type_id, document_number)
  nulls not distinct
  where document_number is not null and deleted_at is null;

comment on index public.people_owner_doc_unique_idx is
  'Documento único por usuario y tipo entre las personas no eliminadas (RN-16). NULLS NOT DISTINCT evita duplicados cuando el tipo es nulo.';

-- ==============================================================================
-- 4. I-01: validación de propiedad en las claves foráneas
--    Las FK no aplican RLS; estos triggers impiden referenciar personas o
--    catálogos de otro usuario. Los triggers solo se disparan al insertar o al
--    tocar las columnas implicadas, por lo que no interfieren con
--    register_payment/void_loan (que actualizan status, importes de anulación y
--    updated_at, pero no estas columnas).
-- ==============================================================================

-- 4.1 loans: person_id del mismo owner y no dado de baja; catálogos del sistema
--     (owner_id is null) o del mismo owner.
create or replace function public.fn_loans_validate_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.people p
    where p.id = new.person_id
      and p.owner_id = new.owner_id
      and p.deleted_at is null
  ) then
    raise exception 'La persona del préstamo no pertenece al usuario o está dada de baja';
  end if;

  if not exists (
    select 1
    from public.catalogs c
    where c.id = new.currency_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
  ) then
    raise exception 'La moneda no es un catálogo del sistema ni pertenece al usuario';
  end if;

  if not exists (
    select 1
    from public.catalogs c
    where c.id = new.payment_modality_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
  ) then
    raise exception 'La modalidad de pago no es un catálogo del sistema ni pertenece al usuario';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_loans_validate_ownership on public.loans;

create trigger trg_loans_validate_ownership
  before insert or update of person_id, owner_id, currency_id, payment_modality_id
  on public.loans
  for each row
  execute function public.fn_loans_validate_ownership();

-- 4.2 people: document_type_id del sistema o del mismo owner.
--     El tipo de catálogo ya lo valida la FK compuesta.
create or replace function public.fn_people_validate_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.document_type_id is not null and not exists (
    select 1
    from public.catalogs c
    where c.id = new.document_type_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
  ) then
    raise exception 'El tipo de documento no es un catálogo del sistema ni pertenece al usuario';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_people_validate_ownership on public.people;

create trigger trg_people_validate_ownership
  before insert or update of document_type_id, owner_id
  on public.people
  for each row
  execute function public.fn_people_validate_ownership();

-- Los triggers no necesitan EXECUTE para el cliente.
revoke execute on function public.fn_loans_validate_ownership() from public, anon;
revoke execute on function public.fn_people_validate_ownership() from public, anon;

-- ==============================================================================
-- 5. I-02: red de seguridad para escrituras directas en loans (RN-13 / RN-14)
--    - Un préstamo anulado no se modifica (tampoco vuelve a 'active').
--    - Con pagos vigentes se bloquean amount, interest_rate, currency_id y
--      disbursement_date (RN-13). description, due_date, notas y el resto de
--      columnas siguen editables (D2).
--    - Pasar a 'voided' exige motivo, fecha de anulación y cero pagos vigentes
--      (RN-14). El flujo normal sigue siendo void_loan.
-- ==============================================================================
create or replace function public.fn_loans_enforce_update_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_payments integer;
begin
  if old.status = 'voided' then
    raise exception 'Un préstamo anulado no puede modificarse (RN-14)';
  end if;

  select count(*) into v_active_payments
  from public.payments
  where loan_id = old.id
    and status = 'active';

  if v_active_payments > 0 and (
    new.amount is distinct from old.amount or
    new.interest_rate is distinct from old.interest_rate or
    new.currency_id is distinct from old.currency_id or
    new.disbursement_date is distinct from old.disbursement_date
  ) then
    raise exception 'Con pagos vigentes no se pueden modificar monto, tasa, moneda ni fecha de desembolso (RN-13)';
  end if;

  if new.status = 'voided' then
    if new.void_reason is null or btrim(new.void_reason) = '' then
      raise exception 'El motivo de anulación es obligatorio (RN-14)';
    end if;

    if new.voided_at is null then
      raise exception 'La fecha de anulación es obligatoria (RN-14)';
    end if;

    if v_active_payments > 0 then
      raise exception 'No se puede anular un préstamo con pagos vigentes; anule primero sus pagos (RN-14)';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_loans_enforce_update_rules on public.loans;

create trigger trg_loans_enforce_update_rules
  before update on public.loans
  for each row
  execute function public.fn_loans_enforce_update_rules();

revoke execute on function public.fn_loans_enforce_update_rules() from public, anon;

-- ==============================================================================
-- 6. M-06: fechas de anulación en v_loan_movements en America/Lima (RN-17)
--    Evita que voided_at::date (UTC) desplace un día el movimiento.
-- ==============================================================================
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
  coalesce((timezone('America/Lima', p.voided_at))::date, p.payment_date) as movement_date,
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
  coalesce((timezone('America/Lima', l.voided_at))::date, l.disbursement_date) as movement_date,
  l.amount,
  l.description as notes,
  l.void_reason,
  l.voided_at as created_at
from public.loans l
where l.status = 'voided';

comment on view public.v_loan_movements is 'Historial cronológico unificado de desembolsos, pagos y anulaciones de cada préstamo. Las fechas de anulación usan la zona horaria de negocio America/Lima.';

revoke all on table public.v_loan_movements from anon;
grant select on table public.v_loan_movements to authenticated;
