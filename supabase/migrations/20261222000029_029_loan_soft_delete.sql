-- ==============================================================================
-- Migración 029: eliminación lógica de préstamos anulados (spec 017)
--
-- Aplicar DESPUÉS de la 028. No modifica las migraciones anteriores.
--
-- Alcance:
--   - Columnas `deleted_at` y `deleted_reason` en `loans` con restricciones de
--     consistencia y de estado anulado (RN-57).
--   - Alta de préstamos: fuerza campos de eliminación a NULL.
--   - Edición: un préstamo eliminado es inmutable y no se restaura; solo se
--     permite la transición desde `voided` sin cambiar el resto de campos.
--   - RPC `soft_delete_loan(p_loan_id, p_reason)`: motivo obligatorio, bloqueo
--     de fila, propietario, préstamo anulado y no eliminado.
--   - `v_loans_overview` excluye eliminados; las vistas dependientes heredan.
--   - `get_catalog_usage` excluye eliminados del conteo de préstamos.
--   - Índice de listado parcial `where deleted_at is null`.
--   - `notify pgrst, 'reload schema'`.
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. Columnas de eliminación lógica (RN-57)
-- ==============================================================================
alter table public.loans
  add column if not exists deleted_at timestamptz null,
  add column if not exists deleted_reason text null;

comment on column public.loans.deleted_at is
  'Timestamp de la baja lógica de un préstamo anulado (RN-57). NULL mientras esté visible.';
comment on column public.loans.deleted_reason is
  'Motivo obligatorio de la eliminación lógica (RN-57). Solo existe cuando deleted_at no es nulo.';

-- ==============================================================================
-- 2. Restricciones de integridad
--    Se añaden como NOT VALID y se validan al final para reportar un error
--    claro si la base tuviera filas inconsistentes.
-- ==============================================================================
alter table public.loans
  add constraint loans_deleted_reason_check
    check (
      (deleted_at is null and deleted_reason is null)
      or (
        deleted_at is not null
        and deleted_reason is not null
        and btrim(deleted_reason) <> ''
      )
    ) not valid;

alter table public.loans
  add constraint loans_deleted_status_check
    check (deleted_at is null or status = 'voided') not valid;

-- ==============================================================================
-- 3. Alta de préstamos: sin campos de eliminación
-- ==============================================================================
create or replace function public.fn_loans_enforce_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- El propietario siempre es el usuario autenticado; se conserva el valor en
  -- escrituras privilegiadas (pruebas o mantenimiento) sin sesión.
  new.owner_id := coalesce((select auth.uid()), new.owner_id);

  -- Un préstamo nace activo, sin anulación ni eliminación lógica.
  new.status := 'active';
  new.void_reason := null;
  new.voided_at := null;
  new.deleted_at := null;
  new.deleted_reason := null;
  new.created_at := now();
  new.updated_at := now();

  -- Descripción opcional: sin espacios sobrantes y vacía como NULL.
  new.description := nullif(btrim(new.description), '');

  -- RN-19: la fecha de desembolso no puede ser futura. Se valida aquí porque
  -- un CHECK no puede depender de la fecha actual.
  if new.disbursement_date is not null and new.disbursement_date > public.today() then
    raise exception 'La fecha de desembolso no puede ser futura (RN-19)';
  end if;

  return new;
end;
$$;

comment on function public.fn_loans_enforce_insert_rules() is
  'Trigger de alta de préstamos: fuerza propietario, estado activo, ausencia de anulación y eliminación lógica, normaliza la descripción y rechaza un desembolso futuro (RN-19, RN-57).';

-- ==============================================================================
-- 4. Edición de préstamos: transición única a eliminado (RN-13, RN-14, RN-57)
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
  perform 1
  from public.loans
  where id = old.id
  for update;

  -- Un préstamo eliminado es inmutable: no se modifica ni se restaura.
  if old.deleted_at is not null then
    raise exception 'Un préstamo eliminado no puede modificarse ni restaurarse (RN-57)';
  end if;

  -- Transición a eliminado: solo desde anulado, con motivo y sin cambiar
  -- ningún otro dato. La RPC `soft_delete_loan` sigue este camino.
  if new.deleted_at is not null then
    if old.status <> 'voided' or new.status <> 'voided' then
      raise exception 'Solo se puede eliminar un préstamo anulado (RN-57)';
    end if;

    if new.deleted_reason is null or btrim(new.deleted_reason) = '' then
      raise exception 'El motivo de eliminación es obligatorio (RN-57)';
    end if;

    if (
      new.id,
      new.owner_id,
      new.person_id,
      new.amount,
      new.currency_id,
      new.currency_catalog_type,
      new.interest_type_id,
      new.interest_type_catalog_type,
      new.interest_rate,
      new.fixed_interest_amount,
      new.disbursement_date,
      new.due_date,
      new.payment_modality_id,
      new.payment_modality_catalog_type,
      new.description,
      new.status,
      new.void_reason,
      new.voided_at,
      new.created_at
    ) is distinct from (
      old.id,
      old.owner_id,
      old.person_id,
      old.amount,
      old.currency_id,
      old.currency_catalog_type,
      old.interest_type_id,
      old.interest_type_catalog_type,
      old.interest_rate,
      old.fixed_interest_amount,
      old.disbursement_date,
      old.due_date,
      old.payment_modality_id,
      old.payment_modality_catalog_type,
      old.description,
      old.status,
      old.void_reason,
      old.voided_at,
      old.created_at
    ) then
      raise exception 'Un préstamo solo puede eliminarse sin modificar sus demás datos (RN-57)';
    end if;

    new.deleted_reason := btrim(new.deleted_reason);
    new.updated_at := now();
    return new;
  end if;

  -- Un motivo de eliminación sin fecha de baja no es válido.
  if new.deleted_reason is not null then
    raise exception 'Solo se puede registrar un motivo de eliminación al eliminar un préstamo (RN-57)';
  end if;

  if old.status = 'voided' then
    raise exception 'Un préstamo anulado no puede modificarse (RN-14)';
  end if;

  -- RN-20: la persona es inmutable después del alta.
  if new.person_id is distinct from old.person_id then
    raise exception 'La persona de un préstamo no puede cambiarse; anule el préstamo y cree uno nuevo (RN-20)';
  end if;

  select count(*) into v_active_payments
  from public.payments
  where loan_id = old.id
    and status = 'active';

  if v_active_payments > 0 and (
    new.amount is distinct from old.amount or
    new.interest_type_id is distinct from old.interest_type_id or
    new.interest_rate is distinct from old.interest_rate or
    new.fixed_interest_amount is distinct from old.fixed_interest_amount or
    new.currency_id is distinct from old.currency_id or
    new.disbursement_date is distinct from old.disbursement_date
  ) then
    raise exception 'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)';
  end if;

  -- RN-19: el desembolso tampoco puede quedar en el futuro al editar.
  if new.disbursement_date > public.today() then
    raise exception 'La fecha de desembolso no puede ser futura (RN-19)';
  end if;

  -- RN-21: al editar la fecha límite, no puede quedar antes de un pago
  -- vigente. Sin fecha límite la regla no aplica (RN-12 v2).
  if new.due_date is distinct from old.due_date
     and new.due_date is not null
     and exists (
       select 1
       from public.payments p
       where p.loan_id = old.id
         and p.status = 'active'
         and p.payment_date > new.due_date
     ) then
    raise exception 'Al editar la fecha límite, no puede quedar anterior a la fecha de un pago vigente (RN-21)';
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

  new.description := nullif(btrim(new.description), '');
  new.updated_at := now();

  return new;
end;
$$;

comment on function public.fn_loans_enforce_update_rules() is
  'Reglas de edición de préstamos: bloquea la fila, hace inmutable el préstamo eliminado, permite solo la eliminación lógica desde anulado con motivo y conserva RN-13, RN-14, RN-19, RN-20 y RN-21.';

-- ==============================================================================
-- 5. RPC de eliminación lógica (RN-57)
-- ==============================================================================
create or replace function public.soft_delete_loan(
  p_loan_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid;
  v_loan record;
begin
  v_current_user_id := (select auth.uid());
  if v_current_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'El motivo de eliminación es obligatorio (RN-57)';
  end if;

  select * into v_loan
  from public.loans
  where id = p_loan_id
    and owner_id = v_current_user_id
  for update;

  if not found then
    raise exception 'Préstamo no encontrado o no autorizado';
  end if;

  if v_loan.deleted_at is not null then
    raise exception 'El préstamo ya se encuentra eliminado';
  end if;

  if v_loan.status <> 'voided' then
    raise exception 'Solo se puede eliminar un préstamo anulado (RN-57)';
  end if;

  update public.loans
  set deleted_at = now(),
      deleted_reason = btrim(p_reason),
      updated_at = now()
  where id = p_loan_id;

  return true;
end;
$$;

comment on function public.soft_delete_loan(uuid, text) is
  'Elimina lógicamente un préstamo anulado con motivo obligatorio; conserva el registro, sus pagos, devoluciones y beneficiarios (RN-57).';

revoke execute on function public.soft_delete_loan(uuid, text) from public, anon;
grant execute on function public.soft_delete_loan(uuid, text) to authenticated;

-- ==============================================================================
-- 6. Listado y vistas dependientes: excluir préstamos eliminados
-- ==============================================================================
create or replace view public.v_loans_overview with (security_invoker = true) as
select
  b.*,
  p.last_name || ', ' || p.first_name as person_full_name,
  p.document_number,
  c.code as currency_code,
  c.name as currency_name,
  pm.code as payment_modality_code,
  pm.name as payment_modality_name,
  it.code as interest_type_code,
  it.name as interest_type_name,
  pay.active_payments_count,
  pay.latest_active_payment_date
from public.v_loan_balances b
join public.loans l on l.id = b.id
join public.people p on p.id = b.person_id
left join public.catalogs c on c.id = b.currency_id
left join public.catalogs pm on pm.id = b.payment_modality_id
left join public.catalogs it on it.id = b.interest_type_id
left join lateral (
  select
    count(*)::integer as active_payments_count,
    max(payment_date) as latest_active_payment_date
  from public.payments
  where loan_id = b.id
    and status = 'active'
) pay on true
where l.deleted_at is null;

comment on view public.v_loans_overview is
  'Listado de préstamos visibles del propietario: saldos e interés desde v_loan_balances, persona, catálogos, próximo cierre y atraso; excluye préstamos eliminados (spec 015, RN-57).';

revoke all on table public.v_loans_overview from public, anon, authenticated;
grant select on table public.v_loans_overview to authenticated;

-- ==============================================================================
-- 7. Desactivación de catálogos: no contar préstamos eliminados (RN-24, RN-57)
-- ==============================================================================
create or replace function public.fn_catalogs_enforce_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type_active boolean;
  v_loans_count bigint;
  v_people_count bigint;
begin
  if tg_op = 'INSERT' then
    new.code := btrim(new.code);
    new.name := btrim(new.name);

    -- En altas de usuario el propietario y el origen los decide la base de datos.
    if (select auth.uid()) is not null then
      new.owner_id := (select auth.uid());
      new.is_system := false;
    end if;

    if new.name = '' then
      raise exception 'El nombre del catálogo es obligatorio';
    end if;

    if new.type = 'currency' then
      new.code := upper(new.code);
      if new.code !~ '^[A-Z]{3}$' then
        raise exception 'El código de la moneda debe ser ISO 4217 de 3 letras';
      end if;
    elsif new.code !~ '^[A-Za-z0-9_]{2,40}$' then
      raise exception 'El código debe tener entre 2 y 40 caracteres: letras, números o guion bajo';
    end if;

    select ct.is_active into v_type_active
    from public.catalog_types ct
    where ct.code = new.type;

    if not found then
      raise exception 'El tipo de catálogo no existe';
    end if;

    if not v_type_active then
      raise exception 'El tipo de catálogo está inactivo y no admite altas';
    end if;

    new.metadata := coalesce(new.metadata, '{}'::jsonb);
    perform public.fn_catalog_validate_metadata(new.type, new.metadata);

    -- Colisión sin distinguir mayúsculas contra el sistema y los propios.
    -- Los seeds del sistema no pasan por esta rama (is_system = true).
    if not new.is_system and exists (
      select 1
      from public.catalogs c
      where c.type = new.type
        and lower(c.code) = lower(new.code)
        and (c.owner_id is null or c.owner_id = new.owner_id)
    ) then
      raise exception 'Ya existe un catálogo con ese código para el tipo seleccionado';
    end if;

    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  -- UPDATE
  if old.is_system and (select auth.uid()) is not null then
    raise exception 'Los catálogos del sistema son de solo lectura (RN-24)';
  end if;

  if new.type is distinct from old.type
     or new.code is distinct from old.code
     or new.owner_id is distinct from old.owner_id
     or new.is_system is distinct from old.is_system then
    raise exception 'El tipo, el código, el propietario y el origen del catálogo no se pueden modificar';
  end if;

  new.name := btrim(new.name);
  if new.name = '' then
    raise exception 'El nombre del catálogo es obligatorio';
  end if;

  new.metadata := coalesce(new.metadata, '{}'::jsonb);
  perform public.fn_catalog_validate_metadata(new.type, new.metadata);

  if old.is_active and not new.is_active then
    select count(*) into v_loans_count
    from public.loans l
    where l.deleted_at is null
      and (
        l.currency_id = old.id
        or l.payment_modality_id = old.id
      );

    select count(*) into v_people_count
    from public.people p
    where p.document_type_id = old.id;

    if v_loans_count + v_people_count > 0 then
      raise exception
        'No se puede desactivar: el catálogo está en uso por % préstamos y % personas',
        v_loans_count, v_people_count;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

comment on function public.fn_catalogs_enforce_rules() is
  'Reglas de catálogos: inmutabilidad de tipo, código, propietario y origen; al desactivar, cuenta solo préstamos visibles (no eliminados) y personas que referencian el catálogo (RN-24, RN-57).';

-- ==============================================================================
-- 8. Uso de catálogos: no contar préstamos eliminados (RN-24, RN-57)
-- ==============================================================================
create or replace function public.get_catalog_usage(p_catalog_id uuid)
returns table (loans_count bigint, people_count bigint, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with loan_refs as (
    select count(*)::bigint as loans_count
    from public.loans l
    where l.deleted_at is null
      and (
        l.currency_id = p_catalog_id
        or l.payment_modality_id = p_catalog_id
        or l.interest_type_id = p_catalog_id
      )
  ),
  people_refs as (
    select count(*)::bigint as people_count
    from public.people p
    where p.document_type_id = p_catalog_id
  )
  select
    loan_refs.loans_count,
    people_refs.people_count,
    loan_refs.loans_count + people_refs.people_count
  from loan_refs, people_refs;
$$;

comment on function public.get_catalog_usage(uuid) is
  'Cuenta los préstamos visibles (no eliminados) y las personas que referencian un catálogo de moneda, modalidad, tipo de interés o documento (RN-24, RN-57).';

revoke execute on function public.get_catalog_usage(uuid) from public, anon;
grant execute on function public.get_catalog_usage(uuid) to authenticated;

-- ==============================================================================
-- 9. Índice de listado parcial: solo préstamos visibles
-- ==============================================================================
drop index if exists public.idx_loans_owner_created_at;

create index idx_loans_owner_created_at
  on public.loans (owner_id, created_at desc, id)
  where deleted_at is null;

comment on index public.idx_loans_owner_created_at is
  'Listado de préstamos visibles por propietario ordenado por creación descendente.';

-- ==============================================================================
-- 10. Validación final de las restricciones
-- ==============================================================================
alter table public.loans validate constraint loans_deleted_reason_check;
alter table public.loans validate constraint loans_deleted_status_check;

-- ==============================================================================
-- 11. Recarga del esquema expuesto por PostgREST
-- ==============================================================================
notify pgrst, 'reload schema';

commit;
