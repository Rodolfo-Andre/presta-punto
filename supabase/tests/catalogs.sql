-- ==============================================================================
-- Pruebas pgTAP de catálogos (spec 006)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/catalogs.sql
-- (o pegar el contenido en el SQL Editor).
--
-- El archivo se ejecuta dentro de begin ... rollback: no deja datos.
-- Los usuarios de prueba se crean en auth.users y se eliminan con el rollback.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(47);

-- ==============================================================================
-- Preparación: usuarios, catálogos del sistema e identificadores
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000011', 'catalogos-1@example.test'),
  ('00000000-0000-4000-8000-000000000012', 'catalogos-2@example.test')
on conflict (id) do nothing;

create temp table catalogs_test_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  free_payment uuid not null,
  single_payment uuid not null,
  dni uuid not null
) on commit drop;

insert into catalogs_test_ids
select
  '00000000-0000-4000-8000-000000000011',
  '00000000-0000-4000-8000-000000000012',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'single_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null);

create temp table catalogs_test (
  key text primary key,
  id uuid not null
) on commit drop;

-- Contexto del usuario 1.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from catalogs_test_ids))::text,
  true
);

-- ==============================================================================
-- CP-86: catálogos y tipos del sistema
-- ==============================================================================
select is(
  (select count(*) from public.catalogs where owner_id is null),
  8::bigint,
  'CP-86: existen los ocho catálogos del sistema'
);

select is(
  (select count(*) from public.catalog_types),
  5::bigint,
  'CP-86: catalog_types contiene los cinco tipos'
);

select is(
  (
    select count(*)
    from public.catalogs
    where type = 'interest_type'
      and owner_id is null
      and is_system
      and is_active
  ),
  2::bigint,
  'CP-86: el tipo de interés tiene porcentaje y monto fijo activos'
);

select is(
  (select is_active from public.catalogs where type = 'payment_modality' and code = 'single_payment' and owner_id is null),
  false,
  'CP-86: la modalidad Pago único queda desactivada (RN-23)'
);

select is(
  (select is_active from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  true,
  'CP-86: la modalidad Pago libre sigue activa'
);

select is(
  (select metadata ->> 'symbol' from public.catalogs where id = (select pen from catalogs_test_ids)),
  'S/',
  'CP-86: PEN conserva su símbolo'
);

select is(
  (select metadata from public.catalogs where id = (select dni from catalogs_test_ids)),
  '{"length": 8, "numeric": true}'::jsonb,
  'CP-86: DNI tiene longitud y numericidad en metadata'
);

-- ==============================================================================
-- CP-87: alta de catálogos propios de cada tipo
-- ==============================================================================
with ins as (
  insert into public.catalogs (type, code, name, sort_order, metadata)
  values ('currency', 'USD', 'Dólar estadounidense', 2, '{"symbol":"$"}'::jsonb)
  returning id
)
insert into catalogs_test (key, id) select 'usd', id from ins;

with ins as (
  insert into public.catalogs (type, code, name, sort_order, metadata)
  values ('payment_modality', 'weekly', 'Semanal', 3, '{}'::jsonb)
  returning id
)
insert into catalogs_test (key, id) select 'weekly', id from ins;

with ins as (
  insert into public.catalogs (type, code, name, sort_order, metadata)
  values ('document_type', 'CE', 'Carné de extranjería', 2, '{"length":9,"numeric":true}'::jsonb)
  returning id
)
insert into catalogs_test (key, id) select 'ce', id from ins;

select is(
  (select count(*) from public.catalogs
   where id in (select id from catalogs_test)
     and owner_id = (select u1 from catalogs_test_ids)
     and is_system = false),
  3::bigint,
  'CP-87: los tres catálogos propios quedan con owner_id y sin origen de sistema'
);

select is(
  (select metadata ->> 'length' from public.catalogs where id = (select id from catalogs_test where key = 'ce')),
  '9',
  'CP-87: el tipo de documento propio guarda su longitud'
);

-- ==============================================================================
-- CP-88: edición de nombre, orden, estado y metadatos
-- ==============================================================================
update public.catalogs
set name = 'Dólar americano',
    sort_order = 5,
    metadata = '{"symbol":"US$"}'::jsonb,
    updated_at = '2000-01-01'
where id = (select id from catalogs_test where key = 'usd');

select is(
  (select name from public.catalogs where id = (select id from catalogs_test where key = 'usd')),
  'Dólar americano',
  'CP-88: el nombre se actualiza'
);

select is(
  (select metadata ->> 'symbol' from public.catalogs where id = (select id from catalogs_test where key = 'usd')),
  'US$',
  'CP-88: los metadatos se actualizan'
);

select ok(
  (select updated_at > '2000-01-01'::timestamptz
   from public.catalogs where id = (select id from catalogs_test where key = 'usd')),
  'CP-88: updated_at lo fija el trigger'
);

select is(
  (select code from public.catalogs where id = (select id from catalogs_test where key = 'usd')),
  'USD',
  'CP-88: el código no cambia al editar'
);

-- ==============================================================================
-- CP-89: desactivar y reactivar un catálogo sin uso
-- ==============================================================================
update public.catalogs
set is_active = false
where id = (select id from catalogs_test where key = 'usd');

select is(
  (select is_active from public.catalogs where id = (select id from catalogs_test where key = 'usd')),
  false,
  'CP-89: el catálogo sin uso se desactiva'
);

update public.catalogs
set is_active = true
where id = (select id from catalogs_test where key = 'usd');

select is(
  (select is_active from public.catalogs where id = (select id from catalogs_test where key = 'usd')),
  true,
  'CP-89: el catálogo se puede reactivar'
);

-- ==============================================================================
-- CP-90: los catálogos del sistema son de solo lectura
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.catalogs set name = 'Otro nombre' where id = %L $sql$,
    (select pen from catalogs_test_ids)
  ),
  'P0001',
  'Los catálogos del sistema son de solo lectura (RN-24)',
  'CP-90: el trigger rechaza editar un catálogo del sistema'
);

select is(
  (select name from public.catalogs where id = (select pen from catalogs_test_ids)),
  'Sol peruano',
  'CP-90: el nombre del catálogo del sistema no cambia'
);

-- ==============================================================================
-- CP-91: código válido, único y sin colisión con el sistema
-- ==============================================================================
select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('currency', 'us', 'Minúsculas', '{"symbol":"$"}'::jsonb) $sql$,
  'P0001',
  'El código de la moneda debe ser ISO 4217 de 3 letras',
  'CP-91: una moneda que no es ISO 4217 se rechaza'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('payment_modality', 'free_payment', 'Duplicada', '{}'::jsonb) $sql$,
  'P0001',
  'Ya existe un catálogo con ese código para el tipo seleccionado',
  'CP-91: un código igual a uno del sistema se rechaza'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('payment_modality', 'FREE_PAYMENT', 'Duplicada', '{}'::jsonb) $sql$,
  'P0001',
  'Ya existe un catálogo con ese código para el tipo seleccionado',
  'CP-91: la colisión con el sistema no distingue mayúsculas'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('payment_modality', 'x', 'Corto', '{}'::jsonb) $sql$,
  'P0001',
  'El código debe tener entre 2 y 40 caracteres: letras, números o guion bajo',
  'CP-91: un código con formato inválido se rechaza'
);

-- ==============================================================================
-- CP-92: tipo, código, propietario y origen inmutables
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.catalogs set code = 'EUR' where id = %L $sql$,
    (select id from catalogs_test where key = 'usd')
  ),
  'P0001',
  'El tipo, el código, el propietario y el origen del catálogo no se pueden modificar',
  'CP-92: el código no se puede cambiar'
);

select throws_ok(
  format(
    $sql$ update public.catalogs set type = 'payment_modality' where id = %L $sql$,
    (select id from catalogs_test where key = 'usd')
  ),
  'P0001',
  'El tipo, el código, el propietario y el origen del catálogo no se pueden modificar',
  'CP-92: el tipo no se puede cambiar'
);

-- ==============================================================================
-- CP-98: metadatos obligatorios por tipo
-- ==============================================================================
select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('currency', 'EUR', 'Euro', '{}'::jsonb) $sql$,
  'P0001',
  'El símbolo de la moneda es obligatorio',
  'CP-98: una moneda sin símbolo se rechaza'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('document_type', 'PAS', 'Pasaporte', '{"numeric":false}'::jsonb) $sql$,
  'P0001',
  'La longitud del tipo de documento debe estar entre 1 y 30',
  'CP-98: un tipo de documento sin longitud se rechaza'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('document_type', 'PAS', 'Pasaporte', '{"length":31,"numeric":false}'::jsonb) $sql$,
  'P0001',
  'La longitud del tipo de documento debe estar entre 1 y 30',
  'CP-98: una longitud fuera de rango se rechaza'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('document_type', 'PAS', 'Pasaporte', '{"length":9,"numeric":"sí"}'::jsonb) $sql$,
  'P0001',
  'El campo numeric del tipo de documento es obligatorio y debe ser booleano',
  'CP-98: numeric debe ser booleano'
);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('payment_modality', 'monthly', 'Mensual', '[]'::jsonb) $sql$,
  'P0001',
  'Los metadatos del catálogo deben ser un objeto JSON',
  'CP-98: los metadatos deben ser un objeto JSON'
);

-- ==============================================================================
-- CP-99: validación de documentos según los metadatos del tipo
-- ==============================================================================
with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Pérez', (select dni from catalogs_test_ids), '12345678')
  returning id
)
insert into catalogs_test (key, id) select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Ruiz', (select id from catalogs_test where key = 'ce'), '123456789')
  returning id
)
insert into catalogs_test (key, id) select 'beto', id from ins;

select throws_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Documento', 'Corto', %L, '1234567') $sql$,
    (select dni from catalogs_test_ids)
  ),
  'P0001',
  'El documento debe tener 8 caracteres para el tipo seleccionado (RN-16)',
  'CP-99: DNI con longitud incorrecta se rechaza'
);

select throws_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Documento', 'Letras', %L, '1234567A') $sql$,
    (select dni from catalogs_test_ids)
  ),
  'P0001',
  'El documento debe contener solo números para el tipo seleccionado (RN-16)',
  'CP-99: DNI con letras se rechaza'
);

select throws_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Documento', 'Corto', %L, '12345678') $sql$,
    (select id from catalogs_test where key = 'ce')
  ),
  'P0001',
  'El documento debe tener 9 caracteres para el tipo seleccionado (RN-16)',
  'CP-99: el tipo propio exige su longitud'
);

select throws_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Documento', 'Letras', %L, '12345678A') $sql$,
    (select id from catalogs_test where key = 'ce')
  ),
  'P0001',
  'El documento debe contener solo números para el tipo seleccionado (RN-16)',
  'CP-99: el tipo propio numérico rechaza letras'
);

-- Tipo alfanumérico: la numericidad es configurable.
with ins as (
  insert into public.catalogs (type, code, name, sort_order, metadata)
  values ('document_type', 'PASSPORT', 'Pasaporte', 3, '{"length":9,"numeric":false}'::jsonb)
  returning id
)
insert into catalogs_test (key, id) select 'passport', id from ins;

select lives_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Carla', 'Soto', %L, 'AB1234567') $sql$,
    (select id from catalogs_test where key = 'passport')
  ),
  'CP-99: un tipo no numérico admite letras y números'
);

select throws_ok(
  $sql$ insert into public.people (first_name, last_name, document_number)
        values ('Sin', 'Tipo', '12345678') $sql$,
  'P0001',
  'El tipo de documento es obligatorio cuando se registra un número (RN-16)',
  'CP-99: un documento sin tipo se rechaza'
);

-- ==============================================================================
-- CP-97: catalog_types y crecimiento de tipos
-- ==============================================================================
insert into public.catalog_types (code, name, description, sort_order, is_active)
values
  ('test_inactive', 'Tipo inactivo', 'No admite altas.', 90, false),
  ('test_active', 'Tipo activo', 'Admite altas.', 91, true);

select throws_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('test_inactive', 'SAMPLE', 'Ejemplo', '{}'::jsonb) $sql$,
  'P0001',
  'El tipo de catálogo está inactivo y no admite altas',
  'CP-97: un tipo inactivo no admite altas'
);

select lives_ok(
  $sql$ insert into public.catalogs (type, code, name, metadata)
        values ('test_active', 'SAMPLE', 'Ejemplo', '{}'::jsonb) $sql$,
  'CP-97: un tipo nuevo activo admite altas con metadatos genéricos'
);

-- ==============================================================================
-- CP-96: bloqueo de desactivación en uso
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id
  )
  values (
    (select id from catalogs_test where key = 'ana'),
    100,
    (select id from catalogs_test where key = 'usd'),
    10,
    public.today(),
    public.today() + 30,
    (select free_payment from catalogs_test_ids)
  )
  returning id
)
insert into catalogs_test (key, id) select 'loan', id from ins;

select is(
  (select loans_count from public.get_catalog_usage((select id from catalogs_test where key = 'usd'))),
  1::bigint,
  'CP-96: get_catalog_usage cuenta el préstamo que usa la moneda'
);

-- Se consulta como el usuario autenticado para que la RLS aísle el conteo de
-- los datos de QA que pueda tener el proyecto de desarrollo.
set local role authenticated;

select is(
  (
    select loans_count
    from public.get_catalog_usage((
      select id from public.catalogs
      where type = 'interest_type' and code = 'percentage' and owner_id is null
    ))
  ),
  1::bigint,
  'CP-96: get_catalog_usage cuenta el préstamo por su tipo de interés (RN-24)'
);

reset role;

select throws_ok(
  format(
    $sql$ update public.catalogs set is_active = false where id = %L $sql$,
    (select id from catalogs_test where key = 'usd')
  ),
  'P0001',
  'No se puede desactivar: el catálogo está en uso por 1 préstamos y 0 personas',
  'CP-96: no se puede desactivar una moneda en uso'
);

select is(
  (select people_count from public.get_catalog_usage((select id from catalogs_test where key = 'ce'))),
  1::bigint,
  'CP-96: get_catalog_usage cuenta la persona que usa el tipo de documento'
);

select throws_ok(
  format(
    $sql$ update public.catalogs set is_active = false where id = %L $sql$,
    (select id from catalogs_test where key = 'ce')
  ),
  'P0001',
  'No se puede desactivar: el catálogo está en uso por 0 préstamos y 1 personas',
  'CP-96: no se puede desactivar un tipo de documento en uso'
);

-- ==============================================================================
-- CP-93 / CP-94: permisos y aislamiento por usuario
-- ==============================================================================
select set_config('test.u1_id', (select u1::text from catalogs_test_ids), true);
select set_config('test.u2_id', (select u2::text from catalogs_test_ids), true);
select set_config('test.usd_id', (select id::text from catalogs_test where key = 'usd'), true);
select set_config('test.ana_id', (select id::text from catalogs_test where key = 'ana'), true);

-- Catálogo del usuario 2.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u2_id'))::text,
  true
);

with ins as (
  insert into public.catalogs (type, code, name, metadata)
  values ('currency', 'XTS', 'Moneda del usuario 2', '{"symbol":"U2"}'::jsonb)
  returning id
)
insert into catalogs_test (key, id) select 'u2cur', id from ins;

select set_config(
  'test.u2cur_id',
  (select id::text from catalogs_test where key = 'u2cur'),
  true
);

-- Volvemos al usuario 1 para comprobar que no ve ni modifica lo ajeno.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u1_id'))::text,
  true
);

set local role authenticated;

select throws_ok(
  format('delete from public.catalogs where id = %L', current_setting('test.usd_id')),
  '42501',
  'permission denied for table catalogs',
  'CP-93: el rol authenticated no puede borrar catálogos'
);

select is(
  has_table_privilege('authenticated', 'public.catalogs', 'DELETE'),
  false,
  'CP-93: authenticated no tiene privilegio DELETE sobre catalogs'
);

select is(
  (select count(*) from public.catalogs where id = current_setting('test.u2cur_id')::uuid),
  0::bigint,
  'CP-94: el usuario 1 no ve el catálogo del usuario 2'
);

with u as (
  update public.catalogs set name = 'Cambiado'
  where id = current_setting('test.u2cur_id')::uuid
  returning 1
)
select is(
  (select count(*) from u),
  0::bigint,
  'CP-94: el usuario 1 no puede modificar el catálogo del usuario 2'
);

select throws_ok(
  format(
    $sql$ insert into public.catalog_types (code, name, sort_order, is_active)
          values ('test_by_user', 'Tipo del usuario', 92, true) $sql$
  ),
  '42501',
  'permission denied for table catalog_types',
  'CP-97: authenticated no puede crear tipos de catálogo'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u2_id'))::text,
  true
);

select is(
  (select count(*) from public.catalogs where id = current_setting('test.u2cur_id')::uuid),
  1::bigint,
  'CP-94: el usuario 2 sí ve su propio catálogo'
);

reset role;

-- `finish(true)` lanza una excepción si alguna aserción falla.
select * from finish(true);

-- Resumen final: también se ve al ejecutar con psql.
select
  _get('curr_test') as aserciones_ejecutadas,
  _get('plan') as aserciones_planificadas,
  _get('failed') as aserciones_fallidas,
  case
    when _get('failed') = 0 and _get('curr_test') = _get('plan') then 'OK'
    else 'REVISAR'
  end as resultado;

rollback;
