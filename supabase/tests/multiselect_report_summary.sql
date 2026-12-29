-- ==============================================================================
-- Pruebas pgTAP de get_report_summary con filtros múltiples (spec 019)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/multiselect_report_summary.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-223.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(24);

insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000051', 'filtros-1@example.test'),
  ('00000000-0000-4000-8000-000000000052', 'filtros-2@example.test')
on conflict (id) do nothing;

create temp table ms_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into ms_ids
select
  '00000000-0000-4000-8000-000000000051',
  '00000000-0000-4000-8000-000000000052',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table ms_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table ms_loans (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config('request.jwt.claims', json_build_object('sub', (select u1 from ms_ids))::text, true);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Filtros', (select dni from ms_ids), '81818181')
  returning id
)
insert into ms_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Filtros', (select dni from ms_ids), '82828282')
  returning id
)
insert into ms_people select 'beto', id from ins;

-- ana_current: vigente, 1000 + 100 = 1100
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from ms_people where key = 'ana'),
    1000, (select pen from ms_ids), 10,
    public.today() - 10, public.today() + 30,
    (select free_payment from ms_ids), 'Vigente de Ana'
  )
  returning id
)
insert into ms_loans select 'ana_current', id from ins;

-- ana_paid: cancelado, 200 + 20; pagos de 20 y 200 = 220
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from ms_people where key = 'ana'),
    200, (select pen from ms_ids), 10,
    public.today() - 5, public.today() + 30,
    (select free_payment from ms_ids), 'Cancelado de Ana'
  )
  returning id
)
insert into ms_loans select 'ana_paid', id from ins;

-- beto_overdue: vencido, 500 + 100 = 600
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from ms_people where key = 'beto'),
    500, (select pen from ms_ids), 10,
    public.today() - 40, public.today() - 5,
    (select free_payment from ms_ids), 'Vencido de Beto'
  )
  returning id
)
insert into ms_loans select 'beto_overdue', id from ins;

-- beto_current: vigente, 300 + 30 = 330
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from ms_people where key = 'beto'),
    300, (select pen from ms_ids), 10,
    public.today() - 2, public.today() + 30,
    (select free_payment from ms_ids), 'Vigente de Beto'
  )
  returning id
)
insert into ms_loans select 'beto_current', id from ins;

select public.register_payment(
  (select id from ms_loans where key = 'ana_paid'),
  20,
  public.today(),
  (select payment_interest from ms_ids),
  'Interés del préstamo cancelado'
);

select public.register_payment(
  (select id from ms_loans where key = 'ana_paid'),
  200,
  public.today(),
  (select payment_capital from ms_ids),
  'Capital del préstamo cancelado'
);

-- Usuario 2: préstamo que no debe aparecer en el resumen del usuario 1.
select set_config('request.jwt.claims', json_build_object('sub', (select u2 from ms_ids))::text, true);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Carla', 'Otro', (select dni from ms_ids), '83838383')
  returning id
)
insert into ms_people select 'carla', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from ms_people where key = 'carla'),
    9999, (select pen from ms_ids), 10,
    public.today() - 1, public.today() + 30,
    (select free_payment from ms_ids), 'Préstamo de otro usuario'
  )
  returning id
)
insert into ms_loans select 'otra', id from ins;

-- ==============================================================================
-- Contrato de la función
-- ==============================================================================
select ok(
  to_regprocedure('public.get_report_summary(text,date,date,uuid,text)') is null,
  'CP-223: la firma anterior con filtros únicos ya no existe'
);

select has_function(
  'public',
  'get_report_summary',
  array['text', 'date', 'date', 'uuid[]', 'text[]'],
  'CP-223: existe get_report_summary con arreglos de personas y estados'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.get_report_summary(text,date,date,uuid[],text[])',
    'execute'
  ),
  'CP-223: authenticated puede ejecutar get_report_summary'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.get_report_summary(text,date,date,uuid[],text[])',
    'execute'
  ),
  'CP-223: anon no puede ejecutar get_report_summary'
);

-- ==============================================================================
-- Datos del usuario 1 (RLS activa)
-- ==============================================================================
select set_config('request.jwt.claims', json_build_object('sub', (select u1 from ms_ids))::text, true);
select set_config('test.ms_ana_id', (select id::text from ms_people where key = 'ana'), true);
select set_config('test.ms_beto_id', (select id::text from ms_people where key = 'beto'), true);

set local role authenticated;

select is(
  (
    select concat_ws(
      '|',
      total_lent, total_recovered, interest_generated, interest_recovered,
      interest_pending, pending_balance, current_count, overdue_count,
      paid_count, loan_count, interest_prepaid
    )
    from public.get_report_summary('PEN')
  ),
  '2000.00|220.00|233.33|20.00|230.00|2030.00|2|1|1|4|16.67',
  'CP-223: sin filtros devuelve importes y conteos del usuario y excluye otros usuarios'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary('PEN', null, null, array[]::uuid[], array[]::text[])
  ),
  '4',
  'CP-223: arreglos vacíos equivalen a todos'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary('PEN', null, null, null, null)
  ),
  '4',
  'CP-223: arreglos nulos equivalen a todos'
);

-- ==============================================================================
-- Personas con OR dentro del filtro
-- ==============================================================================
select is(
  (
    select concat_ws('|', loan_count, total_lent, total_recovered, pending_balance)
    from public.get_report_summary(
      'PEN', null, null,
      array[current_setting('test.ms_ana_id')::uuid], null
    )
  ),
  '2|1200.00|220.00|1100.00',
  'CP-223: el filtro por una persona suma solo sus préstamos'
);

select is(
  (
    select concat_ws('|', loan_count, total_lent, interest_generated, pending_balance)
    from public.get_report_summary(
      'PEN', null, null,
      array[current_setting('test.ms_beto_id')::uuid], null
    )
  ),
  '2|800.00|130.00|930.00',
  'CP-223: el filtro por la otra persona suma solo sus préstamos'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary(
      'PEN', null, null,
      array[
        current_setting('test.ms_ana_id')::uuid,
        current_setting('test.ms_beto_id')::uuid
      ],
      null
    )
  ),
  '4',
  'CP-223: varias personas se combinan con OR y suman sus préstamos'
);

-- ==============================================================================
-- Estados con OR dentro del filtro
-- ==============================================================================
select is(
  (
    select concat_ws('|', loan_count, total_lent, current_count, pending_balance)
    from public.get_report_summary('PEN', null, null, null, array['current'])
  ),
  '2|1300.00|2|1430.00',
  'CP-223: el estado vigente filtra sus dos préstamos'
);

select is(
  (
    select concat_ws('|', loan_count, total_lent, overdue_count, paid_count, total_recovered, pending_balance)
    from public.get_report_summary('PEN', null, null, null, array['overdue', 'paid'])
  ),
  '2|700.00|1|1|220.00|600.00',
  'CP-223: varios estados se combinan con OR'
);

select is(
  (
    select concat_ws('|', loan_count, total_lent, interest_generated)
    from public.get_report_summary('PEN', null, null, null, array['current', 'overdue'])
  ),
  '3|1800.00|230.00',
  'CP-223: vigente y vencido excluyen los cancelados'
);

-- ==============================================================================
-- AND entre filtros
-- ==============================================================================
select is(
  (
    select concat_ws('|', loan_count, total_lent, total_recovered, pending_balance)
    from public.get_report_summary(
      'PEN', null, null,
      array[current_setting('test.ms_ana_id')::uuid],
      array['paid']
    )
  ),
  '1|200.00|220.00|0.00',
  'CP-223: persona y estado se combinan con AND'
);

select is(
  (
    select concat_ws('|', loan_count, total_lent)
    from public.get_report_summary(
      'PEN', null, null,
      array[
        current_setting('test.ms_ana_id')::uuid,
        current_setting('test.ms_beto_id')::uuid
      ],
      array['current']
    )
  ),
  '2|1300.00',
  'CP-223: varias personas con estado vigente mantienen OR dentro de cada filtro'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary(
      'PEN', null, null,
      array[current_setting('test.ms_beto_id')::uuid],
      array['current', 'paid']
    )
  ),
  '1',
  'CP-223: persona vencida no entra si los estados no la incluyen'
);

-- ==============================================================================
-- Combinación con el rango de fechas
-- ==============================================================================
select is(
  (
    select concat_ws('|', loan_count, total_lent)
    from public.get_report_summary(
      'PEN', public.today() - 10, null,
      array[current_setting('test.ms_beto_id')::uuid],
      array['overdue']
    )
  ),
  '0|0.00',
  'CP-223: fechas y persona se combinan con AND'
);

-- ==============================================================================
-- Validación de estados inválidos
-- ==============================================================================
select is(
  (
    select loan_count::text
    from public.get_report_summary('PEN', null, null, null, array['paid', null::text])
  ),
  '1',
  'CP-223: un elemento nulo en estados no invalida el filtro'
);

select throws_ok(
  $sql$ select * from public.get_report_summary('PEN', null, null, null, array['current', 'voided']) $sql$,
  'P0001',
  'Estado financiero no válido: voided',
  'CP-223: un estado no permitido produce error de negocio'
);

select throws_ok(
  $sql$ select * from public.get_report_summary('PEN', null, null, null, array['all']) $sql$,
  'P0001',
  'Estado financiero no válido: all',
  'CP-223: la opción antigua «all» ya no es válida'
);

-- ==============================================================================
-- Compatibilidad con el contrato anterior
-- ==============================================================================
select throws_ok(
  $sql$ select * from public.get_report_summary(null) $sql$,
  'P0001',
  'La moneda es obligatoria para calcular el resumen (RN-06)',
  'CP-223: la moneda sigue siendo obligatoria'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary('PEN', public.today() - 10, null)
  ),
  '3',
  'CP-223: el rango de fechas conserva su comportamiento'
);

select is(
  (
    select total_lent::text
    from public.get_report_summary('PEN', null, null, array[current_setting('test.ms_ana_id')::uuid], array['current'])
  ),
  '1000.00',
  'CP-223: la combinación de persona y estado conserva los importes'
);

select is(
  (
    select (
      total_recovered + pending_balance - total_lent - interest_generated - interest_prepaid
    )::text
    from public.get_report_summary('PEN')
  ),
  '0.00',
  'CP-223: recuperado más pendiente sigue cuadrando con prestado más interés generado y prepagado'
);

reset role;

select * from finish(true);

select
  _get('curr_test') as aserciones_ejecutadas,
  _get('plan') as aserciones_planificadas,
  _get('failed') as aserciones_fallidas,
  case
    when _get('failed') = 0 and _get('curr_test') = _get('plan') then 'OK'
    else 'REVISAR'
  end as resultado;

rollback;
