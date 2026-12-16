-- ==============================================================================
-- Pruebas pgTAP de préstamos (spec 003)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/loans.sql
-- (o pegar el contenido completo en el SQL Editor; no usa metacomandos de psql).
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Los usuarios, personas, préstamos y pagos de prueba son sintéticos.
--
-- Cobertura: CP-01 a CP-28, CP-37 a CP-39, CP-41 a CP-43, CP-110 a CP-124.
-- Las pruebas de concurrencia CP-29 y CP-30 requieren dos sesiones; ver
-- supabase/README.md.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(76);

-- ==============================================================================
-- Preparación: usuarios sintéticos y catálogos
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000001', 'prestamos-1@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'prestamos-2@example.test')
on conflict (id) do nothing;

create temp table loans_test_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  free_payment uuid not null,
  single_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into loans_test_ids
select
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'single_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

-- Catálogos propios del usuario 2, para comprobar que no se pueden usar.
insert into public.catalogs (owner_id, type, code, name, sort_order, is_active, is_system, metadata)
values
  ((select u2 from loans_test_ids), 'currency', 'USD', 'Dólar de prueba', 10, true, false, '{"symbol":"US$"}'::jsonb),
  ((select u2 from loans_test_ids), 'payment_modality', 'mod_otro', 'Modalidad de otro usuario', 10, true, false, '{}'::jsonb);

create temp table loans_test (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table loans_test_people (
  key text primary key,
  id uuid not null
) on commit drop;

-- Contexto del usuario 1.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from loans_test_ids))::text,
  true
);

-- ==============================================================================
-- Personas de prueba del usuario 1
-- ==============================================================================
with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Pérez', (select dni from loans_test_ids), '10101010')
  returning id
)
insert into loans_test_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Quispe', (select dni from loans_test_ids), '20202020')
  returning id
)
insert into loans_test_people select 'beto', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Carla', 'Rojas', (select dni from loans_test_ids), '30303030')
  returning id
)
insert into loans_test_people select 'carla', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Dario', 'Salas', (select dni from loans_test_ids), '40404040')
  returning id
)
insert into loans_test_people select 'dario', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Elena', 'Tello', (select dni from loans_test_ids), '50505050')
  returning id
)
insert into loans_test_people select 'elena', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Fabio', 'Uribe', (select dni from loans_test_ids), '60606060')
  returning id
)
insert into loans_test_people select 'fabio', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Gina', 'Valle', (select dni from loans_test_ids), '70707070')
  returning id
)
insert into loans_test_people select 'gina', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Hugo', 'Wong', (select dni from loans_test_ids), '80808080')
  returning id
)
insert into loans_test_people select 'hugo', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ines', 'Zeta', (select dni from loans_test_ids), '90909090')
  returning id
)
insert into loans_test_people select 'ines', id from ins;

-- Persona dada de baja antes de intentar crearle un préstamo (CP-08).
update public.people
set deleted_at = now(), deleted_reason = 'Baja para pruebas'
where id = (select id from loans_test_people where key = 'ines');

-- Persona del usuario 2 (CP-07 y CP-27).
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from loans_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Olga', 'Otro', (select dni from loans_test_ids), '12121212')
  returning id
)
insert into loans_test_people select 'otro', id from ins;

-- Préstamo del usuario 2 (CP-25 y CP-27).
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'otro'),
    999, (select pen from loans_test_ids), 10,
    public.today(), public.today() + 30,
    (select free_payment from loans_test_ids), 'Préstamo de otro usuario'
  )
  returning id
)
insert into loans_test select 'other', id from ins;

-- De vuelta al usuario 1.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from loans_test_ids))::text,
  true
);

-- ==============================================================================
-- CP-01: alta válida con normalización de la descripción
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'ana'),
    1000, (select pen from loans_test_ids), 10,
    public.today() - 5, public.today() + 25,
    (select free_payment from loans_test_ids), '  Préstamo de prueba  '
  )
  returning id
)
insert into loans_test select 'ana1', id from ins;

select ok(
  exists (select 1 from public.loans where id = (select id from loans_test where key = 'ana1')),
  'CP-01: el alta crea la fila del préstamo'
);

select is(
  (select owner_id from public.loans where id = (select id from loans_test where key = 'ana1')),
  (select u1 from loans_test_ids),
  'CP-01: owner_id se fuerza al usuario autenticado'
);

select ok(
  (select status = 'active' and void_reason is null and voided_at is null
   from public.loans where id = (select id from loans_test where key = 'ana1')),
  'CP-01: un préstamo nuevo queda activo y sin datos de anulación'
);

select is(
  (
    select s.interest_accrued
    from public.fn_loan_interest_summary((select id from loans_test where key = 'ana1')) s
  ),
  100.00::numeric(14,2),
  'CP-01: el interés del primer periodo se reconoce completo desde el desembolso'
);

select is(
  (select description from public.loans where id = (select id from loans_test where key = 'ana1')),
  'Préstamo de prueba',
  'CP-01: la descripción se recorta y los espacios sobrantes no se guardan'
);

-- ==============================================================================
-- CP-02: alta con tasa 0 (interés 0 y total igual al monto)
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'beto'),
    500, (select pen from loans_test_ids), 0,
    public.today(), public.today() + 15,
    (select free_payment from loans_test_ids), 'Tasa cero'
  )
  returning id
)
insert into loans_test select 'zero', id from ins;

select is(
  (
    select s.interest_accrued
    from public.fn_loan_interest_summary((select id from loans_test where key = 'zero')) s
  ),
  0.00::numeric(14,2),
  'CP-02: la tasa 0 produce interés 0.00'
);

select is(
  (select total_due from public.v_loan_balances where id = (select id from loans_test where key = 'zero')),
  500.00::numeric(14,2),
  'CP-02: con tasa 0 el total a pagar es igual al monto'
);

-- ==============================================================================
-- CP-03: monto 0 o negativo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 0, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23514',
  null::text,
  'CP-03: un monto 0 se rechaza por el CHECK de monto'
);

select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, -10, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23514',
  null::text,
  'CP-03: un monto negativo se rechaza por el CHECK de monto'
);

-- ==============================================================================
-- CP-04: tasa fuera de 0 a 100
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, -1, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23514',
  null::text,
  'CP-04: una tasa negativa se rechaza por el CHECK de tasa'
);

select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 101, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23514',
  null::text,
  'CP-04: una tasa mayor que 100 se rechaza por el CHECK de tasa'
);

-- ==============================================================================
-- CP-05: tasa con 2 decimales (redondeo de RN-01)
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'ana'),
    1000, (select pen from loans_test_ids), 10.25,
    public.today() - 30, public.today() + 30,
    (select free_payment from loans_test_ids), 'Precisión de tasa'
  )
  returning id
)
insert into loans_test select 'prec', id from ins;

select is(
  (
    select s.interest_accrued
    from public.fn_loan_interest_summary((select id from loans_test where key = 'prec')) s
  ),
  205.00::numeric(14,2),
  'CP-05: el interés se redondea a 2 decimales en cada periodo iniciado'
);

-- ==============================================================================
-- CP-06: alta sin persona
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23502',
  null::text,
  'CP-06: un préstamo sin persona se rechaza por NOT NULL'
);

-- ==============================================================================
-- CP-07: persona de otro usuario
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'otro'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'La persona del préstamo no pertenece al usuario o está dada de baja',
  'CP-07: la persona de otro usuario se rechaza en el trigger de propiedad'
);

-- ==============================================================================
-- CP-08: persona dada de baja
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ines'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'La persona está dada de baja y no puede recibir préstamos (RN-15)',
  'CP-08: no se puede crear un préstamo para una persona dada de baja'
);

-- ==============================================================================
-- CP-09: moneda o modalidad de otro tipo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select free_payment from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23503',
  null::text,
  'CP-09: una modalidad usada como moneda se rechaza por la clave foránea compuesta'
);

select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select pen from loans_test_ids)
  ),
  '23503',
  null::text,
  'CP-09: una moneda usada como modalidad se rechaza por la clave foránea compuesta'
);

-- ==============================================================================
-- CP-10: moneda o modalidad de otro usuario
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select id from public.catalogs where type = 'currency' and code = 'USD' and owner_id = (select u2 from loans_test_ids)),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'La moneda no es un catálogo del sistema ni pertenece al usuario',
  'CP-10: una moneda de otro usuario se rechaza en el trigger de propiedad'
);

select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select id from public.catalogs where type = 'payment_modality' and code = 'mod_otro' and owner_id = (select u2 from loans_test_ids))
  ),
  'P0001',
  'La modalidad de pago no es un catálogo del sistema ni pertenece al usuario',
  'CP-10: una modalidad de otro usuario se rechaza en el trigger de propiedad'
);

-- ==============================================================================
-- CP-11: fecha límite anterior al desembolso
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today() - 5, public.today() - 6, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '23514',
  null::text,
  'CP-11: la fecha límite anterior al desembolso se rechaza por loans_due_date_check'
);

-- ==============================================================================
-- CP-12: precisión de las columnas
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 1000000000000, %L, 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '22003',
  null::text,
  'CP-12: un monto fuera de numeric(14,2) se rechaza sin desbordar'
);

select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 1000, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  '22003',
  null::text,
  'CP-12: una tasa fuera de numeric(5,2) se rechaza sin desbordar'
);

-- ==============================================================================
-- CP-13: edición de descripción sin pagos
-- ==============================================================================
update public.loans
set description = '  Actualizada  ',
    updated_at = '2000-01-01'
where id = (select id from loans_test where key = 'ana1');

select is(
  (select description from public.loans where id = (select id from loans_test where key = 'ana1')),
  'Actualizada',
  'CP-13: la edición de la descripción se recorta y se persiste'
);

select ok(
  (select updated_at > '2000-01-01'::timestamptz
   from public.loans where id = (select id from loans_test where key = 'ana1')),
  'CP-13: updated_at lo fija el servidor y no el cliente'
);

-- ==============================================================================
-- CP-14 a CP-19: edición con un pago vigente
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'carla'),
    1000, (select pen from loans_test_ids), 10,
    public.today() - 10, public.today() + 30,
    (select free_payment from loans_test_ids), 'Préstamo con pago'
  )
  returning id
)
insert into loans_test select 'rules', id from ins;

select public.register_payment(
  (select id from loans_test where key = 'rules'),
  100,
  public.today() - 1,
  (select payment_capital from loans_test_ids),
  'Pago parcial para pruebas'
);

select throws_ok(
  format(
    $sql$ update public.loans set amount = 1200 where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'P0001',
  'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)',
  'CP-14: no se puede editar el monto con un pago vigente'
);

select throws_ok(
  format(
    $sql$ update public.loans set interest_rate = 12 where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'P0001',
  'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)',
  'CP-15: no se puede editar la tasa con un pago vigente'
);

select throws_ok(
  format(
    $sql$ update public.loans set currency_id = %L where id = %L $sql$,
    (select id from public.catalogs where type = 'currency' and code = 'USD' and owner_id = (select u2 from loans_test_ids)),
    (select id from loans_test where key = 'rules')
  ),
  'P0001',
  'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)',
  'CP-16: no se puede editar la moneda con un pago vigente'
);

select throws_ok(
  format(
    $sql$ update public.loans set disbursement_date = public.today() - 9 where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'P0001',
  'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)',
  'CP-17: no se puede editar la fecha de desembolso con un pago vigente'
);

select lives_ok(
  format(
    $sql$ update public.loans set due_date = public.today() + 60 where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'CP-18: la fecha límite se puede ampliar con un pago vigente'
);

select throws_ok(
  format(
    $sql$ update public.loans set due_date = public.today() - 5 where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'P0001',
  'Al editar la fecha límite, no puede quedar anterior a la fecha de un pago vigente (RN-21)',
  'CP-19: la fecha límite anterior a un pago vigente se rechaza'
);

-- ==============================================================================
-- CP-20: un préstamo anulado es inmutable
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'fabio'),
    150, (select pen from loans_test_ids), 10,
    public.today(), public.today() + 20,
    (select free_payment from loans_test_ids), 'Préstamo para anular'
  )
  returning id
)
insert into loans_test select 'voided', id from ins;

select public.void_loan(
  (select id from loans_test where key = 'voided'),
  'Registro duplicado'
);

select throws_ok(
  format(
    $sql$ update public.loans set description = 'Intento' where id = %L $sql$,
    (select id from loans_test where key = 'voided')
  ),
  'P0001',
  'Un préstamo anulado no puede modificarse (RN-14)',
  'CP-20: un préstamo anulado no se puede editar'
);

-- ==============================================================================
-- CP-21: anulación con motivo y sin pagos vigentes
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'gina'),
    250, (select pen from loans_test_ids), 0,
    public.today(), public.today() + 15,
    (select free_payment from loans_test_ids), 'Préstamo a anular'
  )
  returning id
)
insert into loans_test select 'reason', id from ins;

select lives_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from loans_test where key = 'reason'),
    'Registrado por error'
  ),
  'CP-21: la anulación con motivo y sin pagos vigentes se permite'
);

select ok(
  (select status = 'voided' and voided_at is not null
   from public.loans where id = (select id from loans_test where key = 'reason')),
  'CP-21: el préstamo queda anulado y conserva su fila'
);

select is(
  (select void_reason from public.loans where id = (select id from loans_test where key = 'reason')),
  'Registrado por error',
  'CP-21: el motivo de anulación se guarda'
);

-- ==============================================================================
-- CP-22: anulación sin motivo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from loans_test where key = 'zero'),
    '   '
  ),
  'P0001',
  'El motivo de anulación es obligatorio (RN-14)',
  'CP-22: la anulación sin motivo se rechaza'
);

-- ==============================================================================
-- CP-23: anulación con pagos vigentes
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'hugo'),
    400, (select pen from loans_test_ids), 10,
    public.today(), public.today() + 20,
    (select free_payment from loans_test_ids), 'Préstamo con pago para anular'
  )
  returning id
)
insert into loans_test select 'voidpay', id from ins;

select public.register_payment(
  (select id from loans_test where key = 'voidpay'),
  40,
  public.today(),
  (select payment_capital from loans_test_ids),
  'Pago parcial para pruebas de anulación'
);

select throws_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from loans_test where key = 'voidpay'),
    'Intento de anulación'
  ),
  'P0001',
  'Un préstamo solo se puede anular si no tiene pagos vigentes. Anule primero sus pagos (RN-14)',
  'CP-23: la anulación con pagos vigentes se rechaza'
);

select is(
  (select active_payments_count || '|' || coalesce(latest_active_payment_date::text, '')
   from public.v_loans_overview
   where id = (select id from loans_test where key = 'voidpay')),
  '1|' || public.today()::text,
  'Vista: expone el número y la fecha del último pago vigente (RN-13/RN-14/RN-21)'
);

-- ==============================================================================
-- CP-24: anulación de un préstamo ya anulado
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from loans_test where key = 'reason'),
    'Segundo intento'
  ),
  'P0001',
  'El préstamo ya se encuentra anulado',
  'CP-24: un préstamo ya anulado no se vuelve a anular'
);

-- ==============================================================================
-- CP-25: anulación de un préstamo de otro usuario
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from loans_test where key = 'other'),
    'Intento sobre otro usuario'
  ),
  'P0001',
  'Préstamo no encontrado o no autorizado',
  'CP-25: no se puede anular un préstamo de otro usuario'
);

-- ==============================================================================
-- CP-26: estados financieros de v_loan_balances
-- ==============================================================================
-- Préstamo vencido: desembolso antiguo y fecha límite pasada.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'dario'),
    300, (select pen from loans_test_ids), 10,
    public.today() - 40, public.today() - 10,
    (select free_payment from loans_test_ids), 'Préstamo vencido'
  )
  returning id
)
insert into loans_test select 'overdue', id from ins;

-- Préstamo totalmente pagado.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'elena'),
    200, (select pen from loans_test_ids), 10,
    public.today() - 20, public.today() + 10,
    (select free_payment from loans_test_ids), 'Préstamo pagado'
  )
  returning id
)
insert into loans_test select 'paid', id from ins;

select public.register_payment(
  (select id from loans_test where key = 'paid'),
  (
    select s.interest_outstanding
    from public.fn_loan_interest_summary((select id from loans_test where key = 'paid')) s
  ),
  public.today(),
  (select payment_interest from loans_test_ids),
  'Pago de interés'
);

select public.register_payment(
  (select id from loans_test where key = 'paid'),
  (
    select s.capital_outstanding
    from public.fn_loan_interest_summary((select id from loans_test where key = 'paid')) s
  ),
  public.today(),
  (select payment_capital from loans_test_ids),
  'Pago de capital'
);

select is(
  (select financial_status from public.v_loan_balances where id = (select id from loans_test where key = 'ana1')),
  'current',
  'CP-26: un préstamo con saldo y vencimiento futuro está current'
);

select is(
  (select financial_status from public.v_loan_balances where id = (select id from loans_test where key = 'overdue')),
  'overdue',
  'CP-26: un préstamo con saldo y fecha límite pasada está overdue'
);

select is(
  (select financial_status from public.v_loan_balances where id = (select id from loans_test where key = 'paid')),
  'paid',
  'CP-26: un préstamo con saldo cero está paid'
);

select is(
  (select financial_status from public.v_loan_balances where id = (select id from loans_test where key = 'reason')),
  'voided',
  'CP-26: un préstamo anulado está voided'
);

-- ==============================================================================
-- CP-42: edición de un préstamo pagado de una persona dada de baja (RN-15)
-- ==============================================================================
select lives_ok(
  format(
    $sql$ update public.people
          set deleted_at = now(), deleted_reason = %L
          where id = %L $sql$,
    'Baja tras el pago',
    (select id from loans_test_people where key = 'elena')
  ),
  'CP-42: se puede dar de baja a una persona con un préstamo pagado'
);

select lives_ok(
  format(
    $sql$ update public.loans
          set description = %L,
              due_date = public.today() + 15,
              payment_modality_id = %L
          where id = %L $sql$,
    'Editado tras la baja',
    (select free_payment from loans_test_ids),
    (select id from loans_test where key = 'paid')
  ),
  'CP-42: se puede editar un préstamo pagado de una persona dada de baja'
);

select is(
  (select description from public.loans where id = (select id from loans_test where key = 'paid')),
  'Editado tras la baja',
  'CP-42: la edición se persiste sin revalidar RN-15'
);

-- ==============================================================================
-- CP-43: catálogo inactivo en el alta
-- ==============================================================================
insert into public.catalogs (owner_id, type, code, name, sort_order, is_active, is_system, metadata)
values (
  (select u1 from loans_test_ids),
  'currency',
  'XSU',
  'Dólar inactivo',
  10,
  false,
  false,
  '{"symbol":"X$"}'::jsonb
);

select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, (select id from public.catalogs where code = 'XSU' and owner_id = %L), 10, public.today(), public.today() + 10, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select u1 from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'La moneda no es un catálogo del sistema ni pertenece al usuario',
  'CP-43: no se puede crear un préstamo con una moneda inactiva'
);

-- ==============================================================================
-- CP-37: fecha de desembolso futura
-- ==============================================================================
select throws_ok(
  format(
    $sql$ insert into public.loans (person_id, amount, currency_id, interest_rate, disbursement_date, due_date, payment_modality_id)
          values (%L, 100, %L, 10, public.today() + 1, public.today() + 40, %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'La fecha de desembolso no puede ser futura (RN-19)',
  'CP-37: un desembolso futuro se rechaza en la base de datos'
);

select throws_ok(
  format(
    $sql$ update public.loans set disbursement_date = public.today() + 1 where id = %L $sql$,
    (select id from loans_test where key = 'ana1')
  ),
  'P0001',
  'La fecha de desembolso no puede ser futura (RN-19)',
  'CP-37: una edición del desembolso a una fecha futura se rechaza (RN-19)'
);

-- ==============================================================================
-- CP-38: cambio de person_id en un préstamo existente
-- ==============================================================================
select throws_ok(
  format(
    $sql$ update public.loans set person_id = %L where id = %L $sql$,
    (select id from loans_test_people where key = 'beto'),
    (select id from loans_test where key = 'ana1')
  ),
  'P0001',
  'La persona de un préstamo no puede cambiarse; anule el préstamo y cree uno nuevo (RN-20)',
  'CP-38: la persona de un préstamo existente es inmutable'
);

-- ==============================================================================
-- CP-39: dos préstamos activos para la misma persona
-- ==============================================================================
select is(
  (select count(*)::bigint
   from public.loans
   where person_id = (select id from loans_test_people where key = 'ana')
     and status = 'active'),
  2::bigint,
  'CP-39: una persona puede tener dos préstamos activos (RN-22)'
);

-- ==============================================================================
-- CP-41: moneda del sistema y datos de la vista de listado
-- ==============================================================================
select is(
  (select count(*)::bigint
   from public.catalogs
   where type = 'currency' and code = 'PEN' and owner_id is null and is_system),
  1::bigint,
  'CP-41: PEN existe como catálogo del sistema y es de solo lectura'
);

select is(
  (select person_full_name from public.v_loans_overview where id = (select id from loans_test where key = 'ana1')),
  'Pérez, Ana',
  'Vista: person_full_name usa el formato de Personas'
);

select is(
  (select currency_code || '|' || currency_name || '|' || payment_modality_code || '|' || payment_modality_name
   from public.v_loans_overview where id = (select id from loans_test where key = 'ana1')),
  'PEN|Sol peruano|free_payment|Pago libre',
  'Vista: expone códigos y nombres de moneda y modalidad'
);

select is(
  (select count(*)::bigint
   from public.v_loans_overview o
   join public.people p on p.id = o.person_id
   where o.id = (select id from loans_test where key = 'ana1')
     and o.document_number ilike '%' || right(p.document_number, 4) || '%'),
  1::bigint,
  'Vista: el documento permite la búsqueda por coincidencia'
);

select is(
  (select count(*)::bigint
   from public.v_loans_overview o
   join public.v_loan_balances b on b.id = o.id
   where (o.total_due, o.paid_amount, o.balance, o.interest_recovered, o.principal_recovered, o.financial_status)
         is distinct from
         (b.total_due, b.paid_amount, b.balance, b.interest_recovered, b.principal_recovered, b.financial_status)),
  0::bigint,
  'Vista: no duplica cálculos; los importes y el estado vienen de v_loan_balances'
);

-- ==============================================================================
-- CP-27 / CP-28: permisos y aislamiento por usuario con el rol authenticated
-- ==============================================================================
select set_config('test.u1_id', (select u1::text from loans_test_ids), true);
select set_config('test.u2_id', (select u2::text from loans_test_ids), true);
select set_config('test.ana_loan_id', (select id::text from loans_test where key = 'ana1'), true);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from loans_test_ids))::text,
  true
);

set local role authenticated;

select throws_ok(
  format('delete from public.loans where id = %L', current_setting('test.ana_loan_id')),
  '42501',
  'permission denied for table loans',
  'CP-28: el rol authenticated no puede borrar préstamos'
);

select is(
  (select count(*)::bigint
   from public.v_loans_overview
   where owner_id is distinct from current_setting('test.u1_id')::uuid),
  0::bigint,
  'CP-27: el usuario 1 no ve préstamos de otros usuarios'
);

select ok(
  (select count(*) from public.v_loans_overview) > 0,
  'CP-27: el usuario 1 ve sus propios préstamos'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u2_id'))::text,
  true
);

select is(
  (select count(*)::bigint
   from public.v_loans_overview
   where owner_id = current_setting('test.u1_id')::uuid),
  0::bigint,
  'CP-27: el usuario 2 no ve préstamos del usuario 1'
);

select is(
  (select count(*)::bigint from public.v_loans_overview),
  1::bigint,
  'CP-27: el usuario 2 solo ve su propio préstamo'
);

-- ==============================================================================
-- CP-110 a CP-119: términos del préstamo (spec 008)
-- ==============================================================================
-- Las tablas temporales de la suite son del rol propietario; se vuelve a él
-- para preparar los datos de estas pruebas.
reset role;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from loans_test_ids))::text,
  true
);

-- CP-110 y CP-111: monto fijo sin vencimiento.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id,
    interest_rate, fixed_interest_amount,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'gina'),
    1000, (select pen from loans_test_ids),
    (select id from public.catalogs where type = 'interest_type' and code = 'fixed_amount' and owner_id is null),
    null, 60,
    public.today() - 30, null,
    (select free_payment from loans_test_ids), 'Interés fijo'
  )
  returning id
)
insert into loans_test select 'fixed', id from ins;

select is(
  (
    select s.interest_accrued
    from public.fn_loan_interest_summary((select id from loans_test where key = 'fixed')) s
  ),
  120.00::numeric(14,2),
  'CP-110: el monto fijo rinde el valor ingresado en cada periodo iniciado'
);

select is(
  (select total_due from public.v_loan_balances where id = (select id from loans_test where key = 'fixed')),
  1120.00::numeric(14,2),
  'CP-111: el total a pagar suma el monto fijo de los periodos iniciados'
);

-- CP-112: sin tipo informado se deduce del valor.
select is(
  (select interest_type_code from public.v_loans_overview where id = (select id from loans_test where key = 'fixed')),
  'fixed_amount',
  'CP-112: el tipo de interés se deduce del monto fijo'
);

-- CP-113 y CP-114: tipo y valor incoherentes.
select throws_ok(
  format(
    $sql$ insert into public.loans (
            person_id, amount, currency_id, interest_type_id, interest_rate,
            disbursement_date, payment_modality_id
          )
          values (
            %L, 100, %L,
            (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
            null, public.today(), %L
          ) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'La tasa de interés es obligatoria para el tipo Porcentaje (RN-25)',
  'CP-113: el tipo porcentaje exige tasa'
);

select throws_ok(
  format(
    $sql$ insert into public.loans (
            person_id, amount, currency_id, interest_type_id, interest_rate,
            fixed_interest_amount, disbursement_date, payment_modality_id
          )
          values (
            %L, 100, %L,
            (select id from public.catalogs where type = 'interest_type' and code = 'fixed_amount' and owner_id is null),
            10, 60, public.today(), %L
          ) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select free_payment from loans_test_ids)
  ),
  'P0001',
  'Un préstamo con tipo Monto fijo no puede tener tasa porcentual (RN-25)',
  'CP-114: el tipo monto fijo no admite tasa porcentual'
);

-- CP-115 y CP-116: sin vencimiento no es Vencido.
select is(
  (select due_date from public.loans where id = (select id from loans_test where key = 'fixed')),
  null::date,
  'CP-115: la fecha de vencimiento es opcional'
);

select is(
  (select financial_status from public.v_loan_balances where id = (select id from loans_test where key = 'fixed')),
  'current',
  'CP-116: un préstamo sin vencimiento queda Vigente'
);

-- CP-117: RN-21 no aplica al quitar el vencimiento con pagos vigentes.
select lives_ok(
  format(
    $sql$ update public.loans set due_date = null where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'CP-117: se puede quitar la fecha límite aunque haya pagos vigentes'
);

-- CP-118: la modalidad desactivada no se puede usar en un alta.
select throws_ok(
  format(
    $sql$ insert into public.loans (
            person_id, amount, currency_id, interest_rate,
            disbursement_date, payment_modality_id
          )
          values (%L, 100, %L, 10, public.today(), %L) $sql$,
    (select id from loans_test_people where key = 'ana'),
    (select pen from loans_test_ids),
    (select single_payment from loans_test_ids)
  ),
  'P0001',
  'La modalidad de pago no es un catálogo del sistema ni pertenece al usuario',
  'CP-118: la modalidad Pago único desactivada se rechaza en el alta'
);

-- CP-119: RN-13 también bloquea el cambio de tipo de interés con pagos.
select throws_ok(
  format(
    $sql$ update public.loans
          set interest_type_id = (select id from public.catalogs where type = 'interest_type' and code = 'fixed_amount' and owner_id is null),
              interest_rate = null,
              fixed_interest_amount = 60
          where id = %L $sql$,
    (select id from loans_test where key = 'rules')
  ),
  'P0001',
  'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso (RN-13)',
  'CP-119: no se puede cambiar el tipo de interés con un pago vigente'
);

-- ==============================================================================
-- CP-120 a CP-124: devengo mensual de interés (spec 009)
-- ==============================================================================
-- CP-120: prorrata de 10 días sobre 1,000 al 10 % mensual.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'hugo'),
    1000, (select pen from loans_test_ids), 10,
    public.today() - 10,
    (select free_payment from loans_test_ids), 'Prorrata'
  )
  returning id
)
insert into loans_test select 'prorate', id from ins;

select public.register_payment(
  (select id from loans_test where key = 'prorate'),
  1000,
  public.today(),
  (select payment_capital from loans_test_ids),
  'Pago total en el día 10'
);

select is(
  (
    select coalesce(sum(c.interest), 0)
    from public.fn_loan_interest_core(
      (select id from loans_test where key = 'prorate'),
      public.today()
    ) c
    where c.kind = 'segment'
  ),
  33.33::numeric(14,2),
  'CP-120: al pagar todo el capital el día 10, el periodo rinde 33.33'
);

-- CP-121: un mes de 31 días rinde la tasa mensual completa.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'fabio'),
    1000, (select pen from loans_test_ids), 10,
    date '2026-01-01',
    (select free_payment from loans_test_ids), 'Mes de 31 días'
  )
  returning id
)
insert into loans_test select 'month31', id from ins;

select is(
  (
    select coalesce(sum(c.interest), 0)
    from public.fn_loan_interest_core(
      (select id from loans_test where key = 'month31'),
      date '2026-01-31'
    ) c
    where c.kind = 'segment'
  ),
  100.00::numeric(14,2),
  'CP-121: enero completo rinde 100.00 sin importar los 31 días'
);

-- CP-122: febrero se ajusta al último día del mes.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'carla'),
    1000, (select pen from loans_test_ids), 10,
    date '2026-01-31',
    (select free_payment from loans_test_ids), 'Febrero'
  )
  returning id
)
insert into loans_test select 'february', id from ins;

select is(
  (
    select coalesce(sum(c.interest), 0)
    from public.fn_loan_interest_core(
      (select id from loans_test where key = 'february'),
      date '2026-02-27'
    ) c
    where c.kind = 'segment'
  ),
  100.00::numeric(14,2),
  'CP-122: del 31/01 al 28/02 rinde 100.00'
);

-- CP-123: un pago el día del desembolso no genera interés.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'dario'),
    1000, (select pen from loans_test_ids), 10,
    public.today() - 10,
    (select free_payment from loans_test_ids), 'Pago el día del desembolso'
  )
  returning id
)
insert into loans_test select 'same_day', id from ins;

select public.register_payment(
  (select id from loans_test where key = 'same_day'),
  1000,
  public.today() - 10,
  (select payment_capital from loans_test_ids),
  'Pago el mismo día'
);

select is(
  (
    select a.interest_portion
    from public.fn_loan_payment_allocations(
      (select id from loans_test where key = 'same_day')
    ) a
  ),
  0.00::numeric(14,2),
  'CP-123: el pago el día del desembolso se aplica solo al capital'
);

-- CP-124: un pago el día del cierre cubre el interés completo del periodo.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from loans_test_people where key = 'gina'),
    1000, (select pen from loans_test_ids), 10,
    public.today() - 30,
    (select free_payment from loans_test_ids), 'Pago el día del cierre'
  )
  returning id
)
insert into loans_test select 'close_day', id from ins;

select public.register_payment(
  (select id from loans_test where key = 'close_day'),
  100,
  public.today(),
  (select payment_interest from loans_test_ids),
  'Pago de solo interés'
);

select is(
  (
    select a.interest_portion
    from public.fn_loan_payment_allocations(
      (select id from loans_test where key = 'close_day')
    ) a
  ),
  100.00::numeric(14,2),
  'CP-124: el pago el día del cierre cubre el interés del mes'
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
