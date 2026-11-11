-- ==============================================================================
-- Migración 013: reglas de negocio de personas (spec 002)
-- Aplicar DESPUÉS de la 012. No modifica las migraciones 001-012.
--
-- Alcance: RN-15 (baja lógica con motivo y bloqueo por saldo), RN-16
-- (documento opcional, único y DNI de 8 dígitos), RN-18 (formatos de email y
-- teléfono) y consistencia de `is_active` con `deleted_at` (PA-01).
--
-- Decisiones aplicadas:
--   PA-01: `is_active = (deleted_at is null)`. No existe pausa separada.
--   PA-02: la baja exige `deleted_reason` no vacío.
--   PA-03: no se permite restaurar una persona dada de baja.
--   PA-05: email y teléfono se validan también con CHECK en la base de datos.
--   PA-06: la baja es lógica; nunca se borra la fila.
--   PA-07: si hay `document_number`, `document_type_id` es obligatorio.
--
-- La migración no reescribe datos: solo añade una columna, restricciones,
-- triggers y un índice. Si el proyecto de desarrollo ya tuviera filas que
-- incumplen alguna restricción, la validación final se detiene para que se
-- corrijan a mano (no se muestran datos sensibles en el mensaje).
-- ==============================================================================

-- ==============================================================================
-- 1. Motivo de baja (RN-15)
-- ==============================================================================
alter table public.people
  add column if not exists deleted_reason text null;

comment on column public.people.deleted_reason is
  'Motivo obligatorio de la baja lógica (RN-15). Solo se conserva cuando deleted_at no es nulo.';

-- ==============================================================================
-- 2. Restricciones de integridad
--    Se añaden como NOT VALID y se validan al final para que un error se
--    reporte de forma clara sin mezclarse con la creación de los triggers.
-- ==============================================================================
alter table public.people
  add constraint people_active_consistency
    check (is_active = (deleted_at is null)) not valid;

alter table public.people
  add constraint people_deleted_reason_required
    check (
      deleted_at is null
      or (deleted_reason is not null and btrim(deleted_reason) <> '')
    ) not valid;

-- RN-16 / PA-07: documento opcional; si existe, exige tipo y DNI de 8 dígitos.
alter table public.people
  add constraint people_document_format
    check (
      document_number is null
      or (document_type_id is not null and document_number ~ '^[0-9]{8}$')
    ) not valid;

-- RN-18: email estándar de hasta 254 caracteres.
alter table public.people
  add constraint people_email_format
    check (
      email is null
      or (
        length(btrim(email)) <= 254
        and btrim(email) ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
      )
    ) not valid;

-- RN-18: teléfono de 6 a 20 caracteres con dígitos, +, espacios, guiones y paréntesis.
alter table public.people
  add constraint people_phone_format
    check (
      phone is null
      or (
        length(btrim(phone)) between 6 and 20
        and btrim(phone) ~ '^\+?[0-9][0-9 ()\-]{5,19}$'
      )
    ) not valid;

-- ==============================================================================
-- 3. Integridad de la fila y baja lógica (RN-15, PA-01, PA-03)
--    - Fuerza owner_id = auth.uid() en el alta (coalesce conserva el valor en
--      escrituras privilegiadas, como las pruebas o tareas de mantenimiento).
--    - Normaliza textos vacíos a NULL y recorta espacios.
--    - Mantiene is_active como reflejo de deleted_at.
--    - Una persona dada de baja es inmutable.
--    - La baja exige motivo y no se permite con préstamos activos con saldo.
-- ==============================================================================
create or replace function public.fn_people_enforce_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_open_loan boolean;
begin
  if tg_op = 'INSERT' then
    new.owner_id := coalesce((select auth.uid()), new.owner_id);

    new.first_name := btrim(new.first_name);
    new.last_name := btrim(new.last_name);
    new.document_number := nullif(btrim(new.document_number), '');
    new.phone := nullif(btrim(new.phone), '');
    new.email := nullif(btrim(new.email), '');
    new.address := nullif(btrim(new.address), '');
    new.notes := nullif(btrim(new.notes), '');

    new.is_active := true;
    new.deleted_at := null;
    new.deleted_reason := null;
    new.created_at := now();
    new.updated_at := now();

    return new;
  end if;

  -- PA-03: una persona dada de baja no se modifica ni se restaura.
  if old.deleted_at is not null then
    raise exception 'Una persona dada de baja no puede modificarse ni restaurarse (RN-15)';
  end if;

  -- El propietario nunca cambia.
  new.owner_id := old.owner_id;

  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  new.document_number := nullif(btrim(new.document_number), '');
  new.phone := nullif(btrim(new.phone), '');
  new.email := nullif(btrim(new.email), '');
  new.address := nullif(btrim(new.address), '');
  new.notes := nullif(btrim(new.notes), '');
  new.updated_at := now();

  -- Sigue activa: is_active debe seguir reflejando deleted_at = NULL.
  if new.deleted_at is null then
    if new.is_active is distinct from true then
      raise exception 'El estado de la persona debe ser activo mientras no tenga fecha de baja (RN-15)';
    end if;

    new.deleted_reason := null;
    return new;
  end if;

  -- Baja lógica: motivo obligatorio (RN-15 / PA-02).
  if new.deleted_reason is null or btrim(new.deleted_reason) = '' then
    raise exception 'El motivo de la baja es obligatorio (RN-15)';
  end if;

  new.deleted_reason := btrim(new.deleted_reason);
  new.deleted_at := now();
  new.is_active := false;

  -- RN-15: no se permite la baja si hay un préstamo activo con saldo > 0.
  select exists (
    select 1
    from public.loans l
    left join lateral (
      select coalesce(sum(p.amount), 0) as paid
      from public.payments p
      where p.loan_id = l.id
        and p.status = 'active'
    ) s on true
    where l.owner_id = old.owner_id
      and l.person_id = old.id
      and l.status = 'active'
      and (l.amount + l.interest_amount - s.paid) > 0
  ) into v_has_open_loan;

  if v_has_open_loan then
    raise exception 'No se puede dar de baja una persona con préstamos activos con saldo pendiente (RN-15)';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_people_enforce_rules on public.people;

create trigger trg_people_enforce_rules
  before insert or update on public.people
  for each row
  execute function public.fn_people_enforce_rules();

revoke execute on function public.fn_people_enforce_rules() from public, anon;

-- ==============================================================================
-- 4. Índice de listado
-- ==============================================================================
create index if not exists people_list_idx
  on public.people (owner_id, last_name, first_name)
  where deleted_at is null;

comment on index public.people_list_idx is
  'Listado de personas activas por propietario, ordenado por apellidos y nombre.';

-- ==============================================================================
-- 5. Validación final de las restricciones
-- ==============================================================================
alter table public.people validate constraint people_active_consistency;
alter table public.people validate constraint people_deleted_reason_required;
alter table public.people validate constraint people_document_format;
alter table public.people validate constraint people_email_format;
alter table public.people validate constraint people_phone_format;

-- ==============================================================================
-- 6. Permisos
--    Sin cambios respecto a la 012: `authenticated` conserva SELECT, INSERT y
--    UPDATE; no hay DELETE. No se añade ninguna política DELETE.
-- ==============================================================================
notify pgrst, 'reload schema';
