-- ==============================================================================
-- Migración 019: catálogos genéricos (spec 006)
-- Aplicar DESPUÉS de la 018. No modifica las migraciones 001-018.
--
-- Alcance:
--   - Tabla `catalog_types` para que los tipos crezcan sin cambiar el esquema.
--   - `catalogs.type` pasa de CHECK fijo a FK contra `catalog_types(code)`.
--   - Metadatos por tipo (símbolo de moneda y longitud/numericidad de documento).
--   - `get_catalog_usage` y trigger de reglas de catálogos: sin borrado, sin
--     cambios de tipo/código/origen y sin desactivar un catálogo en uso (RN-24).
--   - La validación del documento de personas deja de ser un CHECK de 8 dígitos
--     y pasa a un trigger basado en los metadatos del tipo (RN-16).
--
-- Es idempotente: puede volver a ejecutarse. Termina con `notify pgrst`.
-- ==============================================================================

-- ==============================================================================
-- 1. Tipos de catálogo
-- ==============================================================================
create table if not exists public.catalog_types (
  code text primary key,
  name text not null check (btrim(name) <> ''),
  description text null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.catalog_types is
  'Tipos de catálogo extensibles. Se mantienen por migración/seed y la interfaz solo los lee (ADR 0010).';

insert into public.catalog_types (code, name, description, sort_order, is_active)
values
  ('currency', 'Moneda', 'Monedas disponibles para los préstamos.', 1, true),
  ('payment_modality', 'Modalidad de pago', 'Formas de pago informativas del préstamo.', 2, true),
  ('document_type', 'Tipo de documento', 'Tipos de documento de identidad de las personas.', 3, true)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  updated_at = now();

alter table public.catalog_types enable row level security;

drop policy if exists "catalog_types_select_policy" on public.catalog_types;

create policy "catalog_types_select_policy"
  on public.catalog_types
  for select
  to authenticated
  using (true);

-- Los tipos son estructurales: se mantienen por migración/seed, no por el cliente.
revoke all on table public.catalog_types from anon, authenticated;
grant select on table public.catalog_types to authenticated;

-- ==============================================================================
-- 2. `catalogs.type` contra `catalog_types`
-- ==============================================================================
alter table public.catalogs drop constraint if exists catalogs_type_check;
alter table public.catalogs drop constraint if exists catalogs_type_fk;

alter table public.catalogs
  add constraint catalogs_type_fk foreign key (type)
    references public.catalog_types (code)
    on update restrict
    on delete restrict;

comment on constraint catalogs_type_fk on public.catalogs is
  'El tipo del catálogo debe existir en catalog_types (ADR 0010).';

-- El alta de un catálogo propio completa el propietario desde la sesión.
alter table public.catalogs alter column owner_id set default auth.uid();

-- ==============================================================================
-- 3. Metadatos del DNI del sistema
-- ==============================================================================
update public.catalogs
set metadata = jsonb_build_object('length', 8, 'numeric', true),
    updated_at = now()
where type = 'document_type'
  and code = 'DNI'
  and is_system = true
  and owner_id is null;

-- ==============================================================================
-- 4. Uso de un catálogo (RN-24)
--    `security invoker` para que el conteo respete la RLS del usuario. Cuenta
--    todas las referencias, incluidas personas dadas de baja y préstamos
--    anulados: la referencia sigue existiendo y no se debe ocultar historial.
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
    where l.currency_id = p_catalog_id
       or l.payment_modality_id = p_catalog_id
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
  'Cuenta los préstamos y personas visibles que referencian un catálogo (RN-24).';

revoke execute on function public.get_catalog_usage(uuid) from public, anon;
grant execute on function public.get_catalog_usage(uuid) to authenticated;

-- ==============================================================================
-- 5. Validación de metadatos por tipo
--    Los tipos conocidos exigen sus claves; los tipos futuros solo exigen un
--    objeto JSON hasta que su desarrollo añada la validación específica.
-- ==============================================================================
create or replace function public.fn_catalog_validate_metadata(p_type text, p_metadata jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Los metadatos del catálogo deben ser un objeto JSON';
  end if;

  if p_type = 'currency' then
    if jsonb_typeof(p_metadata -> 'symbol') is distinct from 'string'
       or btrim(p_metadata ->> 'symbol') = '' then
      raise exception 'El símbolo de la moneda es obligatorio';
    end if;
  elsif p_type = 'document_type' then
    if not (p_metadata ? 'length')
       or (p_metadata ->> 'length') !~ '^[0-9]{1,2}$'
       or (p_metadata ->> 'length')::integer not between 1 and 30 then
      raise exception 'La longitud del tipo de documento debe estar entre 1 y 30';
    end if;

    if not (p_metadata ? 'numeric')
       or jsonb_typeof(p_metadata -> 'numeric') is distinct from 'boolean' then
      raise exception 'El campo numeric del tipo de documento es obligatorio y debe ser booleano';
    end if;
  end if;
end;
$$;

revoke execute on function public.fn_catalog_validate_metadata(text, jsonb)
  from public, anon, authenticated;

-- ==============================================================================
-- 6. Reglas de catálogos (RN-24)
--    - Normaliza textos y mayúsculas de moneda.
--    - Valida el tipo activo y los metadatos del tipo.
--    - Impide códigos repetidos sin distinguir mayúsculas.
--    - En edición: tipo, código, propietario y origen son inmutables.
--    - Los catálogos del sistema son de solo lectura para los usuarios.
--    - No se puede desactivar un catálogo en uso.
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
    where l.currency_id = old.id
       or l.payment_modality_id = old.id;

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

revoke execute on function public.fn_catalogs_enforce_rules()
  from public, anon, authenticated;

drop trigger if exists trg_catalogs_enforce_rules on public.catalogs;

create trigger trg_catalogs_enforce_rules
  before insert or update on public.catalogs
  for each row
  execute function public.fn_catalogs_enforce_rules();

comment on trigger trg_catalogs_enforce_rules on public.catalogs is
  'Normaliza y valida catálogos, impide cambiar tipo/código/origen y bloquea la desactivación en uso (RN-24).';

-- ==============================================================================
-- 7. Validación del documento de personas por metadatos (RN-16)
--    Reemplaza el CHECK people_document_format de 8 dígitos fijos.
-- ==============================================================================
do $$
declare
  v_invalid integer;
begin
  select count(*) into v_invalid
  from public.people p
  left join public.catalogs c on c.id = p.document_type_id
  where p.document_number is not null
    and (
      c.id is null
      or length(p.document_number) <> case
        when (c.metadata ->> 'length') ~ '^[0-9]{1,2}$'
          then (c.metadata ->> 'length')::integer
        else 8
      end
      or (
        case
          when jsonb_typeof(c.metadata -> 'numeric') = 'boolean'
            then (c.metadata ->> 'numeric')::boolean
          else true
        end
        and p.document_number !~ '^[0-9]+$'
      )
    );

  if v_invalid > 0 then
    raise exception
      'Existen % personas con documentos que no cumplen los metadatos de su tipo. Corríjalas antes de aplicar la migración 019.',
      v_invalid;
  end if;
end;
$$;

alter table public.people drop constraint if exists people_document_format;

create or replace function public.fn_people_validate_document_format()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_length integer;
  v_numeric boolean;
begin
  if new.document_number is null then
    return new;
  end if;

  if new.document_type_id is null then
    raise exception 'El tipo de documento es obligatorio cuando se registra un número (RN-16)';
  end if;

  select
    case
      when (c.metadata ->> 'length') ~ '^[0-9]{1,2}$'
        then (c.metadata ->> 'length')::integer
      else null
    end,
    case
      when jsonb_typeof(c.metadata -> 'numeric') = 'boolean'
        then (c.metadata ->> 'numeric')::boolean
      else null
    end
  into v_length, v_numeric
  from public.catalogs c
  where c.id = new.document_type_id
    and c.type = 'document_type';

  if not found then
    raise exception 'El tipo de documento seleccionado no es válido';
  end if;

  -- Compatibilidad con tipos antiguos sin metadatos: DNI de 8 dígitos.
  v_length := coalesce(v_length, 8);
  v_numeric := coalesce(v_numeric, true);

  if length(new.document_number) <> v_length then
    raise exception
      'El documento debe tener % caracteres para el tipo seleccionado (RN-16)',
      v_length;
  end if;

  if v_numeric and new.document_number !~ '^[0-9]+$' then
    raise exception 'El documento debe contener solo números para el tipo seleccionado (RN-16)';
  end if;

  return new;
end;
$$;

revoke execute on function public.fn_people_validate_document_format()
  from public, anon, authenticated;

drop trigger if exists trg_people_validate_document_format on public.people;

create trigger trg_people_validate_document_format
  before insert or update on public.people
  for each row
  execute function public.fn_people_validate_document_format();

comment on trigger trg_people_validate_document_format on public.people is
  'Valida el número de documento con metadata.length y metadata.numeric del tipo (RN-16).';

-- ==============================================================================
-- 8. Sin borrado físico de catálogos (RN-24)
-- ==============================================================================
drop policy if exists "catalogs_delete_policy" on public.catalogs;

revoke delete on table public.catalogs from authenticated, anon;

-- ==============================================================================
-- 9. Refrescar la API
-- ==============================================================================
notify pgrst, 'reload schema';
