-- ==============================================================================
-- Pruebas pgTAP de beneficiarios del préstamo (specs 010 y 011)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/beneficiaries.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(47);

-- ==============================================================================
-- Preparación
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000011', 'beneficiarios-1@example.test'),
  ('00000000-0000-4000-8000-000000000012', 'beneficiarios-2@example.test')
on conflict (id) do nothing;

create temp table beneficiaries_test_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  percentage uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into beneficiaries_test_ids
select
  '00000000-0000-4000-8000-000000000011',
  '00000000-0000-4000-8000-000000000012',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table beneficiaries_test_people (
  key text primary key,
  id uuid not null
) on commit drop;

-- Contexto del usuario 1.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from beneficiaries_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Deudora', (select dni from beneficiaries_test_ids), '70707070')
  returning id
)
insert into beneficiaries_test_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Beneficiario', (select dni from beneficiaries_test_ids), '80808080')
  returning id
)
insert into beneficiaries_test_people select 'beto', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Dora', 'Beneficiaria', (select dni from beneficiaries_test_ids), '71717171')
  returning id
)
insert into beneficiaries_test_people select 'dora', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Eva', 'Beneficiaria', (select dni from beneficiaries_test_ids), '72727272')
  returning id
)
insert into beneficiaries_test_people select 'eva', id from ins;

-- Persona del usuario 2, para comprobar RN-42.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from beneficiaries_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Carla', 'Ajena', (select dni from beneficiaries_test_ids), '90909090')
  returning id
)
insert into beneficiaries_test_people select 'carla', id from ins;

-- Vuelve el contexto al usuario 1.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from beneficiaries_test_ids))::text,
  true
);

create temp table beneficiaries_test (
  key text primary key,
  id uuid not null
) on commit drop;

-- ==============================================================================
-- Alta con dos beneficiarios (RN-41, RN-42, RN-46)
-- El deudor es Ana; los beneficiarios son Beto y Dora.
-- ==============================================================================
select lives_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Préstamo repartido',
        '[{"person_id":"%s","amount":1200},{"person_id":"%s","amount":800}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora')
  ),
  'CP-140: create_loan registra el préstamo y sus dos beneficiarios'
);

with ins as (
  select id
  from public.loans
  where description = 'Préstamo repartido'
  order by created_at desc
  limit 1
)
insert into beneficiaries_test select 'split', id from ins;

select is(
  (select count(*)::bigint from public.loan_beneficiaries where loan_id = (select id from beneficiaries_test where key = 'split')),
  2::bigint,
  'CP-140: el préstamo queda con dos beneficiarios'
);

select is(
  (select sum(amount) from public.loan_beneficiaries where loan_id = (select id from beneficiaries_test where key = 'split')),
  2000.00::numeric,
  'CP-140: la suma de los beneficiarios es el capital'
);

select is(
  (select share from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'split')
     and person_id = (select id from beneficiaries_test_people where key = 'beto')),
  60.00::numeric,
  'CP-140: el porcentaje de Beto es 60 %'
);

-- ==============================================================================
-- Validaciones del reparto (RN-41, RN-42)
-- ==============================================================================
select throws_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 5, null, %L::uuid, null,
        '[{"person_id":"%s","amount":1000},{"person_id":"%s","amount":900}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora')
  ),
  'P0001',
  'La suma de los beneficiarios debe ser igual al capital del préstamo (RN-41)',
  'CP-141: la base rechaza un reparto que no suma el capital'
);

-- Sin beneficiarios: el capital lo aporta el prestamista (RN-41 v3).
select lives_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 500.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 2, null, %L::uuid, 'Sin reparto', '[]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids)
  ),
  'CP-142: create_loan acepta un préstamo sin beneficiarios'
);

with ins as (
  select id
  from public.loans
  where description = 'Sin reparto'
  order by created_at desc
  limit 1
)
insert into beneficiaries_test select 'implicit', id from ins;

select is(
  (select count(*)::bigint from public.loan_beneficiaries where loan_id = (select id from beneficiaries_test where key = 'implicit')),
  0::bigint,
  'CP-142: no se guardan beneficiarios explícitos'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'implicit')
     and is_implicit),
  1::bigint,
  'CP-142: la vista devuelve una fila implícita'
);

select is(
  (select person_id
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'implicit')
     and is_implicit),
  null::uuid,
  'CP-142: la fila implícita no es una persona registrada'
);

select is(
  (select person_full_name
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'implicit')
     and is_implicit),
  'Prestamista',
  'CP-142: la fila implícita es el prestamista'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'implicit')
     and person_id = (select id from beneficiaries_test_people where key = 'ana')),
  0::bigint,
  'CP-142: el deudor no aparece como beneficiario'
);

select is(
  (select share
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'implicit')
     and is_implicit),
  100.00::numeric,
  'CP-142: la fila implícita tiene el 100 %'
);

select is(
  (select amount
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'implicit')
     and is_implicit),
  500.00::numeric,
  'CP-142: la fila implícita usa el capital total'
);

select throws_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 500.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 5, null, %L::uuid, null,
        '[{"person_id":"%s","amount":250},{"person_id":"%s","amount":250}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'beto')
  ),
  'P0001',
  'No se puede repetir una persona como beneficiario (RN-42)',
  'CP-143: la base rechaza la misma persona dos veces'
);

select throws_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 500.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 5, null, %L::uuid, null,
        '[{"person_id":"%s","amount":500}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'carla')
  ),
  'P0001',
  'La persona beneficiaria no pertenece al usuario (RN-42)',
  'CP-144: la base rechaza una persona de otro usuario'
);

select throws_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 500.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 5, null, %L::uuid, null,
        '[{"person_id":"%s","amount":500}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'ana')
  ),
  'P0001',
  'El deudor no puede ser beneficiario de su propio préstamo (RN-42)',
  'CP-145: la base rechaza al deudor como beneficiario en el alta'
);

-- ==============================================================================
-- Edición sin pagos (RN-41 v2, RN-42 v2, RN-43)
-- ==============================================================================
select lives_ok(
  format(
    $sql$
      select public.update_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Préstamo repartido', '[]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test where key = 'split'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids)
  ),
  'CP-146: update_loan permite quitar todos los beneficiarios'
);

select is(
  (select count(*)::bigint from public.loan_beneficiaries where loan_id = (select id from beneficiaries_test where key = 'split')),
  0::bigint,
  'CP-146: el reparto explícito queda vacío'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'split')
     and is_implicit),
  1::bigint,
  'CP-146: el préstamo pasa a beneficiario implícito'
);

select lives_ok(
  format(
    $sql$
      select public.update_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Préstamo repartido',
        '[{"person_id":"%s","amount":1000},{"person_id":"%s","amount":1000}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test where key = 'split'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora')
  ),
  'CP-147: update_loan cambia el reparto mientras no hay pagos'
);

select is(
  (select count(*)::bigint
   from public.loan_beneficiaries
   where loan_id = (select id from beneficiaries_test where key = 'split')
     and amount = 1000.00),
  2::bigint,
  'CP-147: el reparto editado queda con dos partes iguales'
);

select throws_ok(
  format(
    $sql$
      select public.update_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Préstamo repartido',
        '[{"person_id":"%s","amount":1000},{"person_id":"%s","amount":1000}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test where key = 'split'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'ana'),
    (select id from beneficiaries_test_people where key = 'beto')
  ),
  'P0001',
  'El deudor no puede ser beneficiario de su propio préstamo (RN-42)',
  'CP-148: la base rechaza al deudor como beneficiario al editar'
);

-- ==============================================================================
-- Reparto de intereses, pagos y residuo (RN-44, RN-45)
-- ==============================================================================
select lives_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Reparto con pago',
        '[{"person_id":"%s","amount":1000},{"person_id":"%s","amount":1000}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora')
  ),
  'CP-149: alta del préstamo con dos beneficiarios iguales'
);

with ins as (
  select id
  from public.loans
  where description = 'Reparto con pago'
  order by created_at desc
  limit 1
)
insert into beneficiaries_test select 'paid_split', id from ins;

select lives_ok(
  format(
    'select public.register_payment(%L::uuid, 200.00, public.today(), %L::uuid, null)',
    (select id from beneficiaries_test where key = 'paid_split'),
    (select payment_interest from beneficiaries_test_ids)
  ),
  'CP-150: registra un pago de interés de 200.00'
);

select lives_ok(
  format(
    'select public.register_payment(%L::uuid, 100.00, public.today(), %L::uuid, null)',
    (select id from beneficiaries_test where key = 'paid_split'),
    (select payment_capital from beneficiaries_test_ids)
  ),
  'CP-150: registra un pago de capital de 100.00'
);

select is(
  (select interest_accrued
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'paid_split')
     and person_id = (select id from beneficiaries_test_people where key = 'beto')),
  195.00::numeric,
  'CP-151: cada beneficiario acumula el interés de los periodos iniciados'
);

select is(
  (select interest_paid
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'paid_split')
     and person_id = (select id from beneficiaries_test_people where key = 'beto')),
  100.00::numeric,
  'CP-151: el pago cubre primero el interés de cada parte'
);

select is(
  (select capital_outstanding
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'paid_split')
     and person_id = (select id from beneficiaries_test_people where key = 'beto')),
  950.00::numeric,
  'CP-151: el excedente reduce el capital de cada parte'
);

select is(
  (select sum(balance)
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'paid_split')),
  (select balance from public.v_loans_overview where id = (select id from beneficiaries_test where key = 'paid_split')),
  'CP-151: la suma de saldos por beneficiario cuadra con el préstamo'
);

-- Con un pago vigente el reparto es inmutable (RN-43).
select throws_ok(
  format(
    $sql$
      select public.update_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Reparto con pago',
        '[{"person_id":"%s","amount":600},{"person_id":"%s","amount":1400}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test where key = 'paid_split'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora')
  ),
  'P0001',
  'Con pagos vigentes no se pueden modificar los beneficiarios (RN-43)',
  'CP-152: con un pago vigente no se cambia el reparto'
);

select lives_ok(
  format(
    $sql$
      select public.update_loan(
        %L::uuid, 2000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Reparto con pago',
        '[{"person_id":"%s","amount":1000},{"person_id":"%s","amount":1000}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test where key = 'paid_split'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora')
  ),
  'CP-152: con un pago vigente se acepta el mismo reparto'
);

-- Residuo de redondeo al mayor monto (RN-44).
select lives_ok(
  format(
    $sql$
      select public.create_loan(
        %L::uuid, 1000.00, %L::uuid, %L::uuid, 10, null,
        public.today() - 30, null, %L::uuid, 'Residuo',
        '[{"person_id":"%s","amount":333.34},{"person_id":"%s","amount":333.33},{"person_id":"%s","amount":333.33}]'::jsonb
      )
    $sql$,
    (select id from beneficiaries_test_people where key = 'ana'),
    (select pen from beneficiaries_test_ids),
    (select percentage from beneficiaries_test_ids),
    (select free_payment from beneficiaries_test_ids),
    (select id from beneficiaries_test_people where key = 'beto'),
    (select id from beneficiaries_test_people where key = 'dora'),
    (select id from beneficiaries_test_people where key = 'eva')
  ),
  'CP-153: alta con tres beneficiarios y residuo'
);

with ins as (
  select id
  from public.loans
  where description = 'Residuo'
  order by created_at desc
  limit 1
)
insert into beneficiaries_test select 'residue', id from ins;

select is(
  (select interest_accrued
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'residue')
     and person_id = (select id from beneficiaries_test_people where key = 'beto')),
  66.66::numeric,
  'CP-153: el ajuste de redondeo mantiene exacta la suma por beneficiario'
);

select is(
  (select sum(interest_accrued)
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from beneficiaries_test where key = 'residue')),
  200.00::numeric,
  'CP-153: la suma de intereses por beneficiario es exacta'
);

-- ==============================================================================
-- Reporte por beneficiario (RN-45)
-- ==============================================================================
select lives_ok(
  format(
    'select public.void_loan(%L::uuid, ''Anulación de prueba'')',
    (select id from beneficiaries_test where key = 'residue')
  ),
  'CP-154: anula el préstamo de prueba'
);

select is(
  (select count(*)::bigint
   from public.v_report_beneficiaries
   where loan_id = (select id from beneficiaries_test where key = 'residue')),
  0::bigint,
  'CP-154: el reporte por beneficiario excluye préstamos anulados'
);

select is(
  (select sum(balance)
   from public.v_report_beneficiaries
   where loan_id = (select id from beneficiaries_test where key = 'paid_split')),
  (select balance from public.v_loans_overview where id = (select id from beneficiaries_test where key = 'paid_split')),
  'CP-155: el reporte cuadra con el saldo del préstamo'
);

-- ==============================================================================
-- Escrituras directas (RN-46)
-- ==============================================================================
select set_config(
  'benef.test.beto',
  (select id::text from beneficiaries_test_people where key = 'beto'),
  true
);
select set_config(
  'benef.test.loan',
  (select id::text from beneficiaries_test where key = 'split'),
  true
);

set local role authenticated;

select throws_ok(
  format(
    $sql$
      insert into public.loans (
        person_id, amount, currency_id, interest_type_id, interest_rate,
        disbursement_date, payment_modality_id
      ) values (
        current_setting('benef.test.beto')::uuid, 100.00,
        %L::uuid, %L::uuid, 10, public.today(), %L::uuid
      )
    $sql$,
    (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
    (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
    (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null)
  ),
  '42501',
  'permission denied for table loans',
  'CP-156: authenticated no puede insertar préstamos directamente'
);

select throws_ok(
  $sql$
    insert into public.loan_beneficiaries (loan_id, person_id, amount)
    values (
      current_setting('benef.test.loan')::uuid,
      current_setting('benef.test.beto')::uuid,
      10.00
    )
  $sql$,
  '42501',
  'permission denied for table loan_beneficiaries',
  'CP-156: authenticated no puede escribir beneficiarios directamente'
);

reset role;

-- ==============================================================================
-- Fila implícita única y filtro por aportante (RN-45 v3)
-- ==============================================================================
select is(
  (select count(*)::bigint
   from (
     select loan_id
     from public.v_loan_beneficiary_balances
     where is_implicit
     group by loan_id
     having count(*) > 1
   ) duplicated),
  0::bigint,
  'CP-157: ningún préstamo tiene más de una fila implícita'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances b
   where b.is_implicit),
  (select count(*)::bigint
   from public.loans l
   where not exists (
     select 1 from public.loan_beneficiaries x where x.loan_id = l.id
   )),
  'CP-157: hay una fila implícita por préstamo sin reparto'
);

select is(
  (select count(*)::bigint
   from public.v_report_beneficiaries
   where person_id = (select id from beneficiaries_test_people where key = 'ana')
     and is_implicit),
  0::bigint,
  'CP-158: el filtro por deudor no incluye la fila implícita'
);

select is(
  (select count(*)::bigint
   from public.v_report_beneficiaries
   where person_id = (select id from beneficiaries_test_people where key = 'ana')
     and loan_id = (select id from beneficiaries_test where key = 'implicit')),
  0::bigint,
  'CP-169: el deudor no figura en el reporte de su préstamo sin reparto'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances
   where person_id is null
     and person_full_name = 'Prestamista'
     and is_implicit),
  (select count(*)::bigint
   from public.loans l
   where not exists (
     select 1 from public.loan_beneficiaries x where x.loan_id = l.id
   )),
  'CP-170: toda fila implícita es del prestamista'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances b
   join public.loans l on l.id = b.loan_id
   where b.is_implicit
     and b.person_id = l.person_id),
  0::bigint,
  'CP-171: ningún préstamo tiene al deudor como fila implícita'
);

select is(
  (select count(*)::bigint
   from public.v_report_beneficiaries
   where is_implicit),
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances b
   join public.v_loans_overview o on o.id = b.loan_id
   where b.is_implicit
     and o.financial_status <> 'voided'),
  'CP-172: el reporte expone las filas implícitas de préstamos vigentes'
);

select is(
  (select sum(balance)
   from public.v_report_beneficiaries
   where loan_id = (select id from beneficiaries_test where key = 'implicit')),
  (select balance
   from public.v_loans_overview
   where id = (select id from beneficiaries_test where key = 'implicit')),
  'CP-173: la fila del prestamista cuadra con el préstamo'
);

select * from finish();

rollback;
