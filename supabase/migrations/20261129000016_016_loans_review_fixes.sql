-- ==============================================================================
-- Migración 016: correcciones de la revisión de la spec 003
-- Aplicar DESPUÉS de la 015. No reescribe datos y es idempotente.
--
-- Alcance:
--   1. RN-15 solo se aplica al alta. Editar un préstamo existente de una
--      persona dada de baja (por ejemplo, la descripción o la fecha límite de
--      un préstamo ya pagado) debe seguir permitido. El trigger revalidaba
--      `deleted_at` en cualquier UPDATE que tocara person_id, owner_id,
--      currency_id o payment_modality_id, aunque el valor no cambiara.
--   2. Los catálogos de moneda y modalidad deben estar activos al crear un
--      préstamo. En la edición se permite conservar un catálogo que se haya
--      desactivado después, para no bloquear préstamos históricos; si se
--      cambia, el nuevo catálogo también debe estar activo.
-- ==============================================================================

create or replace function public.fn_loans_validate_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person_owner uuid;
  v_person_deleted_at timestamptz;
  v_currency_unchanged boolean := false;
  v_modality_unchanged boolean := false;
begin
  -- `old` solo es accesible en UPDATE; se calcula una vez para no referenciarlo
  -- en INSERT.
  if tg_op = 'UPDATE' then
    v_currency_unchanged := new.currency_id is not distinct from old.currency_id;
    v_modality_unchanged := new.payment_modality_id is not distinct from old.payment_modality_id;
  end if;

  -- Si falta la persona, se deja que la restricción NOT NULL emita su error.
  if new.person_id is not null then
    -- QA-12: bloqueo compartido de la persona. La baja toma `for update` de la
    -- misma fila; ambas operaciones quedan serializadas.
    select p.owner_id, p.deleted_at
    into v_person_owner, v_person_deleted_at
    from public.people p
    where p.id = new.person_id
    for share;

    if not found or v_person_owner is distinct from new.owner_id then
      raise exception 'La persona del préstamo no pertenece al usuario o está dada de baja';
    end if;

    -- RN-15 solo impide crear préstamos nuevos para personas dadas de baja.
    -- La persona de un préstamo existente es inmutable (RN-20), así que la
    -- edición de los campos permitidos no debe revalidar su estado.
    if tg_op = 'INSERT' and v_person_deleted_at is not null then
      raise exception 'La persona está dada de baja y no puede recibir préstamos (RN-15)';
    end if;
  end if;

  if not exists (
    select 1
    from public.catalogs c
    where c.id = new.currency_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
      and (c.is_active or v_currency_unchanged)
  ) then
    raise exception 'La moneda no es un catálogo del sistema ni pertenece al usuario';
  end if;

  if not exists (
    select 1
    from public.catalogs c
    where c.id = new.payment_modality_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
      and (c.is_active or v_modality_unchanged)
  ) then
    raise exception 'La modalidad de pago no es un catálogo del sistema ni pertenece al usuario';
  end if;

  return new;
end;
$$;

comment on function public.fn_loans_validate_ownership() is
  'Valida que la persona y los catálogos activos del préstamo pertenezcan al usuario. Aplica RN-15 solo al alta y toma un bloqueo compartido de la persona para serializar el alta con su baja (QA-12).';

revoke execute on function public.fn_loans_validate_ownership() from public, anon;

notify pgrst, 'reload schema';
