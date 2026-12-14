-- ==============================================================================
-- Pruebas pgTAP de personas (spec 002)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/people.sql
-- (o pegar el contenido en el SQL Editor).
--
-- El archivo se ejecuta dentro de begin ... rollback: no deja datos.
-- Los usuarios de prueba se crean en auth.users y se eliminan con el rollback.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(34);

-- ==============================================================================
-- Preparación: usuarios, catálogos e identificadores
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000001', 'personas-1@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'personas-2@example.test')
on conflict (id) do nothing;

create temp table people_test_ids (
  u1 uuid not null,
  u2 uuid not null,
  dni uuid not null,
  pen uuid not null,
  modality uuid not null
) on commit drop;

insert into people_test_ids
select
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null);

create temp table people_test (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table loans_test (
  key text primary key,
  id uuid not null
) on commit drop;

-- Contexto del usuario 1.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from people_test_ids))::text,
  true
);

-- ==============================================================================
-- CP-01: alta con nombre y apellidos
-- ==============================================================================
with ins as (
  insert into public.people (
    first_name, last_name, document_type_id, document_number, phone, email
  )
  values (
    'Ana', 'Pérez', (select dni from people_test_ids), '12345678',
    '+51 999 888 777', 'ana@example.test'
  )
  returning id
)
insert into people_test (key, id)
select 'ana', id from ins;

select ok(
  exists (select 1 from public.people where id = (select id from people_test where key = 'ana')),
  'CP-01: el alta crea la fila de la persona'
);

select is(
  (select owner_id from public.people where id = (select id from people_test where key = 'ana')),
  (select u1 from people_test_ids),
  'CP-01: owner_id se fuerza al usuario autenticado'
);

select ok(
  (select deleted_at is null and is_active from public.people where id = (select id from people_test where key = 'ana')),
  'CP-01: una persona nueva queda activa y sin fecha de baja'
);

-- ==============================================================================
-- CP-03: alta sin documento; varias personas sin documento conviven
-- ==============================================================================
select lives_ok(
  $sql$ insert into public.people (first_name, last_name, email)
        values ('Luis', 'Gómez', 'luis@example.test') $sql$,
  'CP-03: se puede registrar una persona sin documento'
);

select lives_ok(
  $sql$ insert into public.people (first_name, last_name, email)
        values ('Marta', 'Ruiz', 'marta@example.test') $sql$,
  'CP-03: una segunda persona sin documento también se registra'
);

insert into people_test (key, id)
select 'luis', id from public.people
where owner_id = (select u1 from people_test_ids) and email = 'luis@example.test';

insert into people_test (key, id)
select 'marta', id from public.people
where owner_id = (select u1 from people_test_ids) and email = 'marta@example.test';

select is(
  (select count(*) from public.people
   where owner_id = (select u1 from people_test_ids) and document_number is null),
  2::bigint,
  'CP-03: conviven varias personas sin documento'
);

-- ==============================================================================
-- CP-04: documento duplicado con el mismo tipo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Otra', 'Ana', %L, %L) $sql$,
    (select dni from people_test_ids),
    '12345678'
  ),
  '23505',
  null::text,
  'CP-04: el documento duplicado se rechaza por el índice único'
);

-- ==============================================================================
-- CP-05: número de documento sin tipo (PA-07)
-- ==============================================================================
select throws_ok(
  $sql$ insert into public.people (first_name, last_name, document_number)
        values ('Sin', 'Tipo', '11112222') $sql$,
  'P0001',
  'El tipo de documento es obligatorio cuando se registra un número (RN-16)',
  'CP-05: un documento sin tipo se rechaza por el trigger de metadatos'
);

-- ==============================================================================
-- CP-07: edición de datos de contacto y updated_at
-- ==============================================================================
update public.people
set email = 'ana.nueva@example.test',
    updated_at = '2000-01-01'
where id = (select id from people_test where key = 'ana');

select is(
  (select email from public.people where id = (select id from people_test where key = 'ana')),
  'ana.nueva@example.test',
  'CP-07: la edición de contacto se persiste'
);

select ok(
  (select updated_at > '2000-01-01'::timestamptz from public.people where id = (select id from people_test where key = 'ana')),
  'CP-07: updated_at lo fija el trigger y no el cliente'
);

-- ==============================================================================
-- Normalización: espacios recortados y campos vacíos a NULL
-- ==============================================================================
select lives_ok(
  $sql$ insert into public.people (first_name, last_name, email, phone, address, notes)
        values ('  Juan  ', '  Soto  ', '', '   ', '', '') $sql$,
  'Normalización: el alta con textos vacíos no falla'
);

insert into people_test (key, id)
select 'juan', id from public.people
where owner_id = (select u1 from people_test_ids) and last_name = 'Soto';

select is(
  (select first_name from public.people where id = (select id from people_test where key = 'juan')),
  'Juan',
  'Normalización: los nombres se recortan'
);

select is(
  (select email from public.people where id = (select id from people_test where key = 'juan')),
  null::text,
  'Normalización: los textos vacíos se guardan como NULL'
);

-- ==============================================================================
-- El propietario no se puede falsear en el alta
-- ==============================================================================
with ins as (
  insert into public.people (owner_id, first_name, last_name, document_type_id, document_number)
  values (
    (select u2 from people_test_ids), 'Propietario', 'Forzado',
    (select dni from people_test_ids), '99887766'
  )
  returning id
)
insert into people_test (key, id)
select 'forzado', id from ins;

select is(
  (select owner_id from public.people where id = (select id from people_test where key = 'forzado')),
  (select u1 from people_test_ids),
  'Seguridad: el trigger fuerza owner_id al usuario autenticado'
);

-- ==============================================================================
-- Personas de apoyo para las pruebas de baja
-- ==============================================================================
with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Carlos', 'Díaz', (select dni from people_test_ids), '22334455')
  returning id
)
insert into people_test (key, id) select 'carlos', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Elena', 'Torres', (select dni from people_test_ids), '33445566')
  returning id
)
insert into people_test (key, id) select 'elena', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Fabio', 'Ramos', (select dni from people_test_ids), '44556677')
  returning id
)
insert into people_test (key, id) select 'fabio', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Hugo', 'Vega', (select dni from people_test_ids), '55667788')
  returning id
)
insert into people_test (key, id) select 'hugo', id from ins;

-- Préstamo activo con saldo pendiente para Carlos.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from people_test where key = 'carlos'),
    100, (select pen from people_test_ids), 10,
    public.today(), public.today() + 30,
    (select modality from people_test_ids), 'Préstamo con saldo'
  )
  returning id
)
insert into loans_test (key, id) select 'carlos', id from ins;

-- Préstamo activo totalmente pagado para Elena.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from people_test where key = 'elena'),
    100, (select pen from people_test_ids), 0,
    public.today(), public.today() + 30,
    (select modality from people_test_ids), 'Préstamo saldado'
  )
  returning id
)
insert into loans_test (key, id) select 'elena', id from ins;

insert into public.payments (owner_id, loan_id, amount, payment_date, status, payment_type_id)
values (
  (select u1 from people_test_ids),
  (select id from loans_test where key = 'elena'),
  100,
  public.today(),
  'active',
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null)
);

-- Préstamo anulado para Fabio.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from people_test where key = 'fabio'),
    100, (select pen from people_test_ids), 10,
    public.today(), public.today() + 30,
    (select modality from people_test_ids), 'Préstamo anulado'
  )
  returning id
)
insert into loans_test (key, id) select 'fabio', id from ins;

update public.loans
set status = 'voided',
    void_reason = 'Prueba de anulación',
    voided_at = now()
where id = (select id from loans_test where key = 'fabio');

-- ==============================================================================
-- CP-08: baja sin préstamos y con motivo
-- ==============================================================================
select lives_ok(
  format(
    $sql$ update public.people
          set deleted_at = now(), deleted_reason = %L
          where id = %L $sql$,
    'Solicitud del prestatario',
    (select id from people_test where key = 'luis')
  ),
  'CP-08: la baja con motivo y sin préstamos se permite'
);

select ok(
  (select deleted_at is not null and is_active = false
   from public.people where id = (select id from people_test where key = 'luis')),
  'CP-08: la baja fija deleted_at y deja is_active en false'
);

select is(
  (select deleted_reason from public.people where id = (select id from people_test where key = 'luis')),
  'Solicitud del prestatario',
  'CP-08: el motivo de la baja se conserva'
);

-- ==============================================================================
-- CP-09: baja bloqueada por préstamo activo con saldo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.people
          set deleted_at = now(), deleted_reason = %L
          where id = %L $sql$,
    'Intento con saldo',
    (select id from people_test where key = 'carlos')
  ),
  'P0001',
  'No se puede dar de baja una persona con préstamos activos con saldo pendiente (RN-15)',
  'CP-09: RN-15 bloquea la baja con saldo pendiente'
);

-- ==============================================================================
-- CP-10: baja con préstamo activo saldado
-- ==============================================================================
select lives_ok(
  format(
    $sql$ update public.people
          set deleted_at = now(), deleted_reason = %L
          where id = %L $sql$,
    'Préstamo saldado',
    (select id from people_test where key = 'elena')
  ),
  'CP-10: la baja se permite cuando el préstamo activo tiene saldo cero'
);

-- ==============================================================================
-- CP-11: baja con préstamo anulado
-- ==============================================================================
select lives_ok(
  format(
    $sql$ update public.people
          set deleted_at = now(), deleted_reason = %L
          where id = %L $sql$,
    'Préstamo anulado',
    (select id from people_test where key = 'fabio')
  ),
  'CP-11: la baja se permite cuando el préstamo está anulado'
);

-- ==============================================================================
-- CP-12 / CP-13: persona dada de baja inmutable
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.people set deleted_at = null where id = %L $sql$,
    (select id from people_test where key = 'luis')
  ),
  'P0001',
  'Una persona dada de baja no puede modificarse ni restaurarse (RN-15)',
  'CP-12: no se puede restaurar una persona dada de baja (PA-03)'
);

select throws_ok(
  format(
    $sql$ update public.people set phone = '+51 900 000 000' where id = %L $sql$,
    (select id from people_test where key = 'luis')
  ),
  'P0001',
  'Una persona dada de baja no puede modificarse ni restaurarse (RN-15)',
  'CP-13: no se puede editar una persona dada de baja'
);

-- ==============================================================================
-- CP-24: baja sin motivo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.people set deleted_at = now() where id = %L $sql$,
    (select id from people_test where key = 'marta')
  ),
  'P0001',
  'El motivo de la baja es obligatorio (RN-15)',
  'CP-24: la baja sin motivo se rechaza'
);

-- ==============================================================================
-- CP-25: is_active contradice deleted_at
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.people set is_active = false where id = %L $sql$,
    (select id from people_test where key = 'marta')
  ),
  'P0001',
  'El estado de la persona debe ser activo mientras no tenga fecha de baja (RN-15)',
  'CP-25: un is_active incoherente se rechaza'
);

-- ==============================================================================
-- CP-21 / CP-22 / CP-23: formatos inválidos
-- ==============================================================================
select throws_ok(
  $sql$ insert into public.people (first_name, last_name, email)
        values ('Email', 'Inválido', 'correo-invalido') $sql$,
  '23514',
  null::text,
  'CP-21: un email inválido se rechaza por people_email_format'
);

select throws_ok(
  $sql$ insert into public.people (first_name, last_name, phone)
        values ('Teléfono', 'Inválido', 'abc') $sql$,
  '23514',
  null::text,
  'CP-22: un teléfono inválido se rechaza por people_phone_format'
);

select throws_ok(
  $sql$ insert into public.people (first_name, last_name, phone)
        values ('Teléfono', 'Corto', '+1 2345') $sql$,
  '23514',
  null::text,
  'CP-22: un teléfono con menos de 6 dígitos se rechaza por people_phone_format'
);

select throws_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Documento', 'Inválido', %L, '1234567') $sql$,
    (select dni from people_test_ids)
  ),
  'P0001',
  'El documento debe tener 8 caracteres para el tipo seleccionado (RN-16)',
  'CP-23: un documento que no tiene 8 dígitos se rechaza por el trigger de metadatos'
);

-- ==============================================================================
-- CP-06: reutilizar el documento tras la baja
-- ==============================================================================
select lives_ok(
  format(
    $sql$ update public.people
          set deleted_at = now(), deleted_reason = %L
          where id = %L $sql$,
    'Baja para liberar documento',
    (select id from people_test where key = 'hugo')
  ),
  'CP-06: se da de baja a la persona que tenía el documento'
);

select lives_ok(
  format(
    $sql$ insert into public.people (first_name, last_name, document_type_id, document_number)
          values ('Nuevo', 'Dueño', %L, %L) $sql$,
    (select dni from people_test_ids),
    '55667788'
  ),
  'CP-06: el documento se puede reutilizar tras la baja'
);

-- ==============================================================================
-- CP-02: nombre vacío
-- ==============================================================================
select throws_ok(
  $sql$ insert into public.people (first_name, last_name)
        values ('   ', 'Sin nombre') $sql$,
  '23514',
  null::text,
  'CP-02: el nombre vacío se rechaza en la base de datos'
);

-- ==============================================================================
-- CP-14 / CP-15: permisos y aislamiento por usuario
-- ==============================================================================
-- Persona del usuario 2 (el trigger toma auth.uid()).
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from people_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Otro', 'Usuario', (select dni from people_test_ids), '66778899')
  returning id
)
insert into people_test (key, id) select 'otro', id from ins;

-- Los ids se guardan en GUC de la transacción porque las tablas temporales no
-- son accesibles para `authenticated`. Así el archivo funciona con `psql` y en
-- el SQL Editor (sin `\gset`).
select set_config('test.u1_id', (select u1::text from people_test_ids), true);
select set_config('test.u2_id', (select u2::text from people_test_ids), true);
select set_config(
  'test.otro_id',
  (select id::text from people_test where key = 'otro'),
  true
);
select set_config('test.ana_id', (select id::text from people_test where key = 'ana'), true);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u1_id'))::text,
  true
);

set local role authenticated;

select throws_ok(
  format('delete from public.people where id = %L', current_setting('test.ana_id')),
  '42501',
  'permission denied for table people',
  'CP-14: el rol authenticated no puede borrar personas'
);

select is(
  (select count(*) from public.people where id = current_setting('test.otro_id')::uuid),
  0::bigint,
  'CP-15: el usuario 1 no ve la persona del usuario 2'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u2_id'))::text,
  true
);

select is(
  (select count(*) from public.people where id = current_setting('test.otro_id')::uuid),
  1::bigint,
  'CP-15: el usuario 2 sí ve su propia persona'
);

reset role;

-- `finish(true)` lanza una excepción si alguna aserción falla, de modo que el
-- SQL Editor muestre el error de inmediato.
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
