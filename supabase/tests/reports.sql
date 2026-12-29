-- ==============================================================================
-- Pruebas pgTAP de reportes y dashboard (spec 005)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/reports.sql
-- (o pegar el contenido completo en el SQL Editor; no usa metacomandos de psql).
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Los usuarios, personas, préstamos y pagos de prueba son sintéticos.
--
-- Cobertura: CP-71 a CP-77, CP-80, CP-84 y CP-120 a CP-122, más la estructura y los permisos
-- de la migración 018.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(60);

-- ==============================================================================
-- Preparación: usuarios sintéticos y catálogos
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000021', 'reportes-1@example.test'),
  ('00000000-0000-4000-8000-000000000022', 'reportes-2@example.test')
on conflict (id) do nothing;

create temp table reports_test_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into reports_test_ids
select
  '00000000-0000-4000-8000-000000000021',
  '00000000-0000-4000-8000-000000000022',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table reports_test_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table reports_test_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table reports_test_payments (
  key text primary key,
  id uuid not null
) on commit drop;

-- ==============================================================================
-- Usuario 2: una persona y un préstamo para CP-84
-- ==============================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from reports_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Carla', 'Otro', (select dni from reports_test_ids), '31313131')
  returning id
)
insert into reports_test_people select 'otra', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'otra'),
    100, (select pen from reports_test_ids), 10,
    public.today() - 5, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo de otro usuario'
  )
  returning id
)
insert into reports_test_loans select 'otra', id from ins;

-- ==============================================================================
-- Usuario 1: dos personas, siete préstamos y sus pagos
--
-- PEN:
--   current: 1000 + 100, pago de 400  → vigente
--   overdue:  500 +  50, sin pagos    → vencido
--   paid:     200 +  20, pago de 220  → cancelado
--   voided:   300 +  30, anulado      → excluido
--   voidpay:  150 +  15, 100 vigente + 50 anulado → vigente
--   jan:      700 +  70, sin pagos    → vigente
--   dec:       50 +   5, sin pagos    → vigente
-- USD:
--   usd:      100 +  10, sin pagos    → vigente (para RN-06)
-- ==============================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from reports_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Pérez', (select dni from reports_test_ids), '10101010')
  returning id
)
insert into reports_test_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Quispe', (select dni from reports_test_ids), '20202020')
  returning id
)
insert into reports_test_people select 'beto', id from ins;

insert into public.catalogs (owner_id, type, code, name, sort_order, is_active, is_system, metadata)
values (
  (select u1 from reports_test_ids),
  'currency', 'USD', 'Dólar de prueba', 10, true, false, '{"symbol":"US$"}'::jsonb
);

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'ana'),
    1000, (select pen from reports_test_ids), 10,
    public.today() - 30, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo vigente'
  )
  returning id
)
insert into reports_test_loans select 'current', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'ana'),
    500, (select pen from reports_test_ids), 10,
    public.today() - 200, public.today() - 30,
    (select free_payment from reports_test_ids), 'Préstamo vencido'
  )
  returning id
)
insert into reports_test_loans select 'overdue', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'ana'),
    200, (select pen from reports_test_ids), 10,
    public.today() - 5, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo cancelado'
  )
  returning id
)
insert into reports_test_loans select 'paid', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'ana'),
    300, (select pen from reports_test_ids), 10,
    public.today() - 3, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo anulado'
  )
  returning id
)
insert into reports_test_loans select 'voided', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'beto'),
    150, (select pen from reports_test_ids), 10,
    public.today() - 1, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo con pago anulado'
  )
  returning id
)
insert into reports_test_loans select 'voidpay', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'beto'),
    700, (select pen from reports_test_ids), 10,
    public.today() - 60, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo de hace dos meses'
  )
  returning id
)
insert into reports_test_loans select 'jan', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'beto'),
    50, (select pen from reports_test_ids), 10,
    public.today() - 400, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo antiguo'
  )
  returning id
)
insert into reports_test_loans select 'dec', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from reports_test_people where key = 'beto'),
    100, (select id from public.catalogs where code = 'USD' and owner_id = (select u1 from reports_test_ids)), 10,
    public.today() - 2, public.today() + 30,
    (select free_payment from reports_test_ids), 'Préstamo en otra moneda'
  )
  returning id
)
insert into reports_test_loans select 'usd', id from ins;

-- Pagos vigentes.
with ins as (
  select public.register_payment(
    (select id from reports_test_loans where key = 'current'),
    400,
    public.today() - 10,
    (select payment_capital from reports_test_ids),
    'Pago parcial'
  ) as id
)
insert into reports_test_payments select 'current', id from ins;

select public.register_payment(
  (select id from reports_test_loans where key = 'paid'),
  (
    select coalesce(sum(c.interest), 0)
    from public.fn_loan_interest_core(
      (select id from reports_test_loans where key = 'paid'),
      public.today() - 4
    ) c
    where c.kind = 'segment'
  ),
  public.today() - 4,
  (select payment_interest from reports_test_ids),
  'Pago de interés'
);

with ins as (
  select public.register_payment(
    (select id from reports_test_loans where key = 'paid'),
    (
      select s.capital_outstanding
      from public.fn_loan_interest_summary(
        (select id from reports_test_loans where key = 'paid')
      ) s
    ),
    public.today() - 4,
    (select payment_capital from reports_test_ids),
    'Pago de capital'
  ) as id
)
insert into reports_test_payments select 'paid', id from ins;

with ins as (
  select public.register_payment(
    (select id from reports_test_loans where key = 'voidpay'),
    100,
    public.today() - 1,
    (select payment_capital from reports_test_ids),
    'Pago vigente'
  ) as id
)
insert into reports_test_payments select 'voidpay_active', id from ins;

with ins as (
  select public.register_payment(
    (select id from reports_test_loans where key = 'voidpay'),
    50,
    public.today(),
    (select payment_capital from reports_test_ids),
    'Pago anulado'
  ) as id
)
insert into reports_test_payments select 'voidpay_voided', id from ins;

select public.void_payment(
  (select id from reports_test_payments where key = 'voidpay_voided'),
  'Pago registrado por error'
);

-- Préstamo anulado.
select public.void_loan(
  (select id from reports_test_loans where key = 'voided'),
  'Préstamo de prueba anulado'
);

select set_config('test.reports_u1_id', (select u1::text from reports_test_ids), true);
select set_config('test.reports_u2_id', (select u2::text from reports_test_ids), true);
select set_config('test.reports_ana_id', (select id::text from reports_test_people where key = 'ana'), true);
select set_config('test.reports_beto_id', (select id::text from reports_test_people where key = 'beto'), true);
select set_config('test.reports_voidpay_loan_id', (select id::text from reports_test_loans where key = 'voidpay'), true);
select set_config('test.reports_current_loan_id', (select id::text from reports_test_loans where key = 'current'), true);
select set_config('test.reports_overdue_loan_id', (select id::text from reports_test_loans where key = 'overdue'), true);

-- ==============================================================================
-- Estructura de la migración 018
-- ==============================================================================
select has_view(
  'public', 'v_report_loans',
  'Migración 018: existe v_report_loans'
);

select has_view(
  'public', 'v_report_currencies',
  'Migración 018: existe v_report_currencies'
);

select has_function(
  'public', 'get_report_summary', array['text', 'date', 'date', 'uuid[]', 'text[]'],
  'Migración 031: existe get_report_summary con arreglos'
);

select hasnt_column(
  'public', 'v_report_loans', 'document_number',
  'Migración 018: el reporte no expone el documento de identidad'
);

select ok(
  has_table_privilege('authenticated', 'public.v_report_loans', 'select'),
  'Migración 018: authenticated puede leer v_report_loans'
);

select ok(
  not has_table_privilege('anon', 'public.v_report_loans', 'select'),
  'Migración 018: anon no puede leer v_report_loans'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.get_report_summary(text,date,date,uuid[],text[])',
    'execute'
  ),
  'Migración 031: authenticated puede ejecutar get_report_summary'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.get_report_summary(text,date,date,uuid[],text[])',
    'execute'
  ),
  'Migración 031: anon no puede ejecutar get_report_summary'
);

-- ==============================================================================
-- CP-71: tarjetas del dashboard (PEN, sin filtros)
--
-- A partir de aquí las aserciones se ejecutan como `authenticated` para que la
-- RLS limite las vistas al usuario sintético; el proyecto de desarrollo puede
-- tener datos reales de QA que, como `postgres`, también se verían.
-- ==============================================================================
set local role authenticated;

select is(
  (select total_lent::text from public.get_report_summary('PEN')),
  '2600.00',
  'CP-71: total prestado excluye el préstamo anulado'
);

select is(
  (select total_recovered::text from public.get_report_summary('PEN')),
  '720.00',
  'CP-71: total recuperado excluye el pago anulado'
);

select is(
  (select interest_generated::text from public.get_report_summary('PEN')),
  '712.34',
  'CP-71: intereses generados de los periodos iniciados'
);

select is(
  (select interest_recovered::text from public.get_report_summary('PEN')),
  '20.00',
  'CP-71: intereses recuperados incluyen el prepagado'
);

select is(
  (select pending_balance::text from public.get_report_summary('PEN')),
  '2611.67',
  'CP-71: saldo pendiente'
);

select is(
  (select interest_prepaid::text from public.get_report_summary('PEN')),
  '19.33',
  'CP-71: el interés prepagado se informa por separado'
);

select is(
  (select current_count::text from public.get_report_summary('PEN')),
  '2',
  'CP-71: conteo de préstamos vigentes'
);

select is(
  (select overdue_count::text from public.get_report_summary('PEN')),
  '3',
  'CP-71: conteo de préstamos vencidos'
);

select is(
  (select paid_count::text from public.get_report_summary('PEN')),
  '1',
  'CP-71: conteo de préstamos cancelados'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN')),
  '6',
  'CP-71: conteo total sin préstamos anulados'
);

-- ==============================================================================
-- CP-73: recuperado frente a pendiente
-- ==============================================================================
select is(
  (
    select (total_recovered + pending_balance)::text
    from public.get_report_summary('PEN')
  ),
  '3331.67',
  'CP-73: recuperado más pendiente coincide con el total a pagar'
);

-- ==============================================================================
-- CP-72: préstamos por estado
-- ==============================================================================
select is(
  (select loan_count::text from public.get_report_summary('PEN', null, null, null, array['current'])),
  '2',
  'CP-72: el estado vigente incluye dos préstamos'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN', null, null, null, array['overdue'])),
  '3',
  'CP-72: el estado vencido incluye tres préstamos'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN', null, null, null, array['paid'])),
  '1',
  'CP-72: el estado cancelado incluye un préstamo'
);

-- ==============================================================================
-- CP-74: filtro por rango de fechas de desembolso
-- ==============================================================================
select is(
  (select total_lent::text from public.get_report_summary('PEN', public.today() - 10, null)),
  '350.00',
  'CP-74: el rango de fechas incluye solo los desembolsos recientes'
);

select is(
  (select total_recovered::text from public.get_report_summary('PEN', public.today() - 10, null)),
  '320.00',
  'CP-74: el total recuperado respeta el rango de fechas'
);

select is(
  (select pending_balance::text from public.get_report_summary('PEN', public.today() - 10, null)),
  '55.00',
  'CP-74: el saldo pendiente respeta el rango de fechas'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN', public.today() - 10, null)),
  '2',
  'CP-74: el rango de fechas devuelve dos préstamos'
);

-- ==============================================================================
-- CP-75: filtro por persona
-- ==============================================================================
select is(
  (
    select total_lent::text
    from public.get_report_summary(
      'PEN', null, null, array[current_setting('test.reports_ana_id')::uuid]
    )
  ),
  '1700.00',
  'CP-75: el filtro por persona suma solo sus préstamos'
);

select is(
  (
    select total_recovered::text
    from public.get_report_summary(
      'PEN', null, null, array[current_setting('test.reports_ana_id')::uuid]
    )
  ),
  '620.00',
  'CP-75: el total recuperado por persona'
);

select is(
  (
    select pending_balance::text
    from public.get_report_summary(
      'PEN', null, null, array[current_setting('test.reports_ana_id')::uuid]
    )
  ),
  '1596.67',
  'CP-75: el saldo pendiente por persona'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary(
      'PEN', null, null, array[current_setting('test.reports_ana_id')::uuid]
    )
  ),
  '3',
  'CP-75: la persona tiene tres préstamos no anulados'
);

-- ==============================================================================
-- CP-76: filtro por estado financiero
-- ==============================================================================
select is(
  (select total_lent::text from public.get_report_summary('PEN', null, null, null, array['current'])),
  '1150.00',
  'CP-76: total prestado de los préstamos vigentes'
);

select is(
  (select pending_balance::text from public.get_report_summary('PEN', null, null, null, array['current'])),
  '801.67',
  'CP-76: saldo pendiente de los préstamos vigentes'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN', null, null, null, array['current'])),
  '2',
  'CP-76: dos préstamos vigentes'
);

select is(
  (select total_lent::text from public.get_report_summary('PEN', null, null, null, array['overdue'])),
  '1250.00',
  'CP-76: total prestado de los préstamos vencidos'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN', null, null, null, array['overdue'])),
  '3',
  'CP-76: tres préstamos vencidos'
);

select is(
  (select total_recovered::text from public.get_report_summary('PEN', null, null, null, array['paid'])),
  '220.00',
  'CP-76: total recuperado de los préstamos cancelados'
);

select is(
  (select loan_count::text from public.get_report_summary('PEN', null, null, null, array['paid'])),
  '1',
  'CP-76: un préstamo cancelado'
);

-- ==============================================================================
-- CP-77: filtros combinados
-- ==============================================================================
select is(
  (
    select total_lent::text
    from public.get_report_summary(
      'PEN', public.today() - 60, null,
      array[current_setting('test.reports_beto_id')::uuid], array['current']
    )
  ),
  '150.00',
  'CP-77: persona, fecha y estado se combinan sin duplicados'
);

select is(
  (
    select total_recovered::text
    from public.get_report_summary(
      'PEN', public.today() - 60, null,
      array[current_setting('test.reports_beto_id')::uuid], array['current']
    )
  ),
  '100.00',
  'CP-77: el total recuperado de la combinación'
);

select is(
  (
    select pending_balance::text
    from public.get_report_summary(
      'PEN', public.today() - 60, null,
      array[current_setting('test.reports_beto_id')::uuid], array['current']
    )
  ),
  '55.00',
  'CP-77: el saldo pendiente de la combinación'
);

select is(
  (
    select loan_count::text
    from public.get_report_summary(
      'PEN', public.today() - 60, null,
      array[current_setting('test.reports_beto_id')::uuid], array['current']
    )
  ),
  '1',
  'CP-77: la combinación devuelve un préstamo'
);

-- ==============================================================================
-- CP-80: exclusión de anulados
-- ==============================================================================
select is(
  (select count(*)::text from public.v_report_loans),
  '7',
  'CP-80: la vista excluye el préstamo anulado e incluye el de otra moneda'
);

select is(
  (
    select count(*)::text
    from public.v_report_loans
    where financial_status = 'voided'
  ),
  '0',
  'CP-80: la vista no contiene préstamos anulados'
);

select is(
  (
    select paid_amount::text
    from public.v_report_loans
    where id = current_setting('test.reports_voidpay_loan_id')::uuid
  ),
  '100.00',
  'CP-80: el pago anulado no suma al pagado del préstamo'
);

-- ==============================================================================
-- CP-120: interés por cobrar
-- ==============================================================================
select is(
  (
    select (interest_generated - interest_recovered)::text
    from public.get_report_summary('PEN')
  ),
  '692.34',
  'CP-120: el interés por cobrar es la diferencia entre generado y recuperado'
);

select ok(
  (select interest_pending >= 0 from public.get_report_summary('PEN')),
  'CP-120: el interés por cobrar nunca es negativo'
);

-- ==============================================================================
-- CP-121 y CP-122: alertas por vencimiento
-- ==============================================================================
select is(
  (
    select count(*) filter (where alert_type = 'overdue')::text
           || '|'
           || count(*) filter (where alert_type = 'due_soon')::text
    from public.v_loan_alerts
  ),
  '3|0',
  'CP-121: las alertas separan vencidos y por vencer sin marcar periodos abiertos'
);

select is(
  (
    select a.alert_type || '|' || a.period_interest::text
    from public.v_loan_alerts a
    where a.loan_id = current_setting('test.reports_overdue_loan_id')::uuid
  ),
  'overdue|50.00',
  'CP-122: la alerta vencida muestra el interés del primer periodo pendiente'
);

-- ==============================================================================
-- Moneda: selector y RN-06
-- ==============================================================================
select is(
  (select count(*)::text from public.v_report_currencies),
  '2',
  'P-03: el selector muestra las monedas con datos'
);

select is(
  (select total_lent::text from public.get_report_summary('USD')),
  '100.00',
  'RN-06: el resumen de la otra moneda no se mezcla con PEN'
);

select is(
  (select loan_count::text from public.get_report_summary('USD')),
  '1',
  'RN-06: la otra moneda tiene un solo préstamo'
);

-- ==============================================================================
-- CP-84: aislamiento por usuario
-- ==============================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.reports_u1_id'))::text,
  true
);

select is(
  (select count(*)::text from public.v_report_loans),
  '7',
  'CP-84: el usuario 1 ve sus siete préstamos no anulados'
);

select is(
  (select count(*)::text from public.v_report_loans where owner_id is distinct from current_setting('test.reports_u1_id')::uuid),
  '0',
  'CP-84: el usuario 1 no ve préstamos de otros usuarios'
);

select is(
  (select total_lent::text from public.get_report_summary('PEN')),
  '2600.00',
  'CP-84: el resumen del usuario 1 solo suma sus datos'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.reports_u2_id'))::text,
  true
);

select is(
  (select count(*)::text from public.v_report_loans),
  '1',
  'CP-84: el usuario 2 solo ve su préstamo'
);

select is(
  (select total_lent::text from public.get_report_summary('PEN')),
  '100.00',
  'CP-84: el resumen del usuario 2 solo suma sus datos'
);

-- CP-120: un préstamo sin vencimiento aparece en el reporte y sigue vigente.
-- El alta se hace como `postgres` porque la tabla temporal no es accesible para
-- `authenticated`; `auth.uid()` sigue tomando las claims del usuario 2.
reset role;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id
  )
  values (
    (select id from reports_test_people where key = 'otra'),
    200, (select pen from reports_test_ids), 10,
    public.today(), null,
    (select free_payment from reports_test_ids)
  )
  returning id
)
insert into reports_test_loans select 'sin_vencimiento', id from ins;

select set_config(
  'test.reports_sin_vencimiento',
  (select id::text from reports_test_loans where key = 'sin_vencimiento'),
  true
);

set local role authenticated;

select is(
  (select due_date from public.v_report_loans
   where id = current_setting('test.reports_sin_vencimiento')::uuid),
  null::date,
  'CP-120: el reporte admite préstamos sin vencimiento'
);

select is(
  (select financial_status from public.v_report_loans
   where id = current_setting('test.reports_sin_vencimiento')::uuid),
  'current',
  'CP-120: sin vencimiento el préstamo sigue vigente (RN-26)'
);

reset role;

-- ==============================================================================
-- Validaciones del contrato de la RPC
-- ==============================================================================
select throws_ok(
  $sql$ select * from public.get_report_summary(null) $sql$,
  'P0001',
  'La moneda es obligatoria para calcular el resumen (RN-06)',
  'RN-06: el resumen exige una moneda'
);

select throws_ok(
  $sql$ select * from public.get_report_summary('PEN', null, null, null, array['voided']) $sql$,
  'P0001',
  'Estado financiero no válido: voided',
  'El resumen rechaza estados fuera del contrato'
);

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
