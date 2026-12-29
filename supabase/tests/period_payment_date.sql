-- ==============================================================================
-- Pruebas pgTAP de la fecha de pago por periodo (spec 019)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/period_payment_date.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-224.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(26);

insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000061', 'fecha-periodo-1@example.test'),
  ('00000000-0000-4000-8000-000000000062', 'fecha-periodo-2@example.test')
on conflict (id) do nothing;

create temp table ppd_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  percentage uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into ppd_ids
select
  '00000000-0000-4000-8000-000000000061',
  '00000000-0000-4000-8000-000000000062',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table ppd_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table ppd_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table ppd_payments (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config('request.jwt.claims', json_build_object('sub', (select u1 from ppd_ids))::text, true);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Periodos', (select dni from ppd_ids), '84848484')
  returning id
)
insert into ppd_people select 'ana', id from ins;

-- ==============================================================================
-- Escenario pagado con varios pagos: 2 periodos, pagos 60 y 40.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 40,
    (select free_payment from ppd_ids), 'Pagado con varios pagos'
  )
  returning id
)
insert into ppd_loans select 'paid_multi', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'paid_multi'),
    60,
    public.today() - 35,
    (select payment_interest from ppd_ids),
    'Primer pago parcial'
  ) as id
)
insert into ppd_payments select 'paid_multi_1', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'paid_multi'),
    40,
    public.today() - 30,
    (select payment_interest from ppd_ids),
    'Segundo pago que completa'
  ) as id
)
insert into ppd_payments select 'paid_multi_2', id from ins;

-- ==============================================================================
-- Escenario parcial con dos pagos: 30 y 20.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 40,
    (select free_payment from ppd_ids), 'Pago parcial'
  )
  returning id
)
insert into ppd_loans select 'partial', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'partial'),
    30,
    public.today() - 35,
    (select payment_interest from ppd_ids),
    'Primer parcial'
  ) as id
)
insert into ppd_payments select 'partial_1', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'partial'),
    20,
    public.today() - 20,
    (select payment_interest from ppd_ids),
    'Segundo parcial'
  ) as id
)
insert into ppd_payments select 'partial_2', id from ins;

-- ==============================================================================
-- Escenario prepagado: un pago de 250 cubre el periodo de 100 y deja prepagado.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 10,
    (select free_payment from ppd_ids), 'Prepagado'
  )
  returning id
)
insert into ppd_loans select 'prepaid', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'prepaid'),
    250,
    public.today() - 5,
    (select payment_interest from ppd_ids),
    'Pago con excedente prepagado'
  ) as id
)
insert into ppd_payments select 'prepaid_1', id from ins;

-- ==============================================================================
-- Escenario pago compartido: un pago de 250 cubre tres periodos.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 70,
    (select free_payment from ppd_ids), 'Pago compartido'
  )
  returning id
)
insert into ppd_loans select 'shared', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'shared'),
    250,
    public.today() - 30,
    (select payment_interest from ppd_ids),
    'Pago compartido entre periodos'
  ) as id
)
insert into ppd_payments select 'shared_1', id from ins;

-- ==============================================================================
-- Escenario interés 0.00 con pago de interés.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 0,
    public.today() - 10,
    (select free_payment from ppd_ids), 'Interés cero'
  )
  returning id
)
insert into ppd_loans select 'zero', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'zero'),
    10,
    public.today() - 5,
    (select payment_interest from ppd_ids),
    'Pago en préstamo sin interés'
  ) as id
)
insert into ppd_payments select 'zero_1', id from ins;

-- ==============================================================================
-- Escenario sin pagos.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 10,
    (select free_payment from ppd_ids), 'Sin pagos'
  )
  returning id
)
insert into ppd_loans select 'no_payments', id from ins;

-- ==============================================================================
-- Escenario de recálculo: 2 periodos, pagos 100 y 50; luego se anula el primero.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 40,
    (select free_payment from ppd_ids), 'Recálculo tras anulación'
  )
  returning id
)
insert into ppd_loans select 'recalc', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'recalc'),
    100,
    public.today() - 35,
    (select payment_interest from ppd_ids),
    'Pago que se anulará'
  ) as id
)
insert into ppd_payments select 'recalc_1', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'recalc'),
    50,
    public.today() - 20,
    (select payment_interest from ppd_ids),
    'Pago que permanece'
  ) as id
)
insert into ppd_payments select 'recalc_2', id from ins;

-- ==============================================================================
-- Escenario de desempate por created_at en la misma fecha.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 10,
    (select free_payment from ppd_ids), 'Desempate por creación'
  )
  returning id
)
insert into ppd_loans select 'ties_created', id from ins;

insert into public.payments (
  id, owner_id, loan_id, amount, payment_date, payment_type_id,
  payment_type_catalog_type, status, created_at
)
values
  (
    '00000000-0000-4000-8000-0000000000c1',
    (select u1 from ppd_ids),
    (select id from ppd_loans where key = 'ties_created'),
    60, public.today() - 5, (select payment_interest from ppd_ids),
    'payment_type', 'active', now() - interval '2 hours'
  ),
  (
    '00000000-0000-4000-8000-0000000000c2',
    (select u1 from ppd_ids),
    (select id from ppd_loans where key = 'ties_created'),
    40, public.today() - 5, (select payment_interest from ppd_ids),
    'payment_type', 'active', now() - interval '1 hour'
  );

insert into ppd_payments values
  ('ties_created_1', '00000000-0000-4000-8000-0000000000c1'),
  ('ties_created_2', '00000000-0000-4000-8000-0000000000c2');

-- ==============================================================================
-- Escenario de desempate por id con la misma fecha y created_at.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 10,
    (select free_payment from ppd_ids), 'Desempate por id'
  )
  returning id
)
insert into ppd_loans select 'ties_id', id from ins;

insert into public.payments (
  id, owner_id, loan_id, amount, payment_date, payment_type_id,
  payment_type_catalog_type, status, created_at
)
values
  (
    '00000000-0000-4000-8000-0000000000d1',
    (select u1 from ppd_ids),
    (select id from ppd_loans where key = 'ties_id'),
    30, public.today() - 5, (select payment_interest from ppd_ids),
    'payment_type', 'active', now() - interval '1 hour'
  ),
  (
    '00000000-0000-4000-8000-0000000000d2',
    (select u1 from ppd_ids),
    (select id from ppd_loans where key = 'ties_id'),
    70, public.today() - 5, (select payment_interest from ppd_ids),
    'payment_type', 'active', now() - interval '1 hour'
  );

insert into ppd_payments values
  ('ties_id_1', '00000000-0000-4000-8000-0000000000d1'),
  ('ties_id_2', '00000000-0000-4000-8000-0000000000d2');

-- ==============================================================================
-- Escenario con devolución vigente: capital pagado, dos pagos de interés y
-- devolución del excedente prepagado.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'ana'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 40,
    (select free_payment from ppd_ids), 'Recálculo tras devolución'
  )
  returning id
)
insert into ppd_loans select 'refund', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'refund'),
    60,
    public.today() - 37,
    (select payment_interest from ppd_ids),
    'Interés 1'
  ) as id
)
insert into ppd_payments select 'refund_int_1', id from ins;

with ins as (
  select public.register_payment(
    (select id from ppd_loans where key = 'refund'),
    50,
    public.today() - 26,
    (select payment_interest from ppd_ids),
    'Interés 2'
  ) as id
)
insert into ppd_payments select 'refund_int_2', id from ins;

select public.register_payment(
  (select id from ppd_loans where key = 'refund'),
  1000,
  public.today() - 10,
  (select payment_capital from ppd_ids),
  'Capital total'
);

-- ==============================================================================
-- Estructura y permisos (migración 032)
-- ==============================================================================
select has_function(
  'public',
  'fn_loan_interest_period_payment_dates',
  array['uuid'],
  'CP-224: existe fn_loan_interest_period_payment_dates'
);

select has_column(
  'public',
  'v_loan_interest_periods',
  'payment_id',
  'CP-224: v_loan_interest_periods expone payment_id'
);

select has_column(
  'public',
  'v_loan_interest_periods',
  'payment_date',
  'CP-224: v_loan_interest_periods expone payment_date'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.fn_loan_interest_period_payment_dates(uuid)',
    'execute'
  ),
  'CP-224: authenticated puede ejecutar la función de fechas'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.fn_loan_interest_period_payment_dates(uuid)',
    'execute'
  ),
  'CP-224: anon no puede ejecutar la función de fechas'
);

-- ==============================================================================
-- Pagado con varios pagos: el último que completa el periodo
-- ==============================================================================
select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'paid_multi')
      and period_index = 1
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'paid_multi_2'),
    (public.today() - 30)::text
  ),
  'CP-224: un periodo pagado con varios pagos muestra el último que lo completó'
);

select is(
  (
    select count(*)::text
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'paid_multi')
      and period_index = 2
      and payment_id is null
      and payment_date is null
  ),
  '1',
  'CP-224: un periodo sin pagos devuelve fecha y pago nulos'
);

select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'paid_multi')
      and period_index = 1
  ),
  (
    select concat_ws('|', d.payment_id::text, d.payment_date::text)
    from public.fn_loan_interest_period_payment_dates(
      (select id from ppd_loans where key = 'paid_multi')
    ) d
    where d.period_index = 1
  ),
  'CP-224: la vista y la función devuelven la misma fecha para el periodo'
);

-- ==============================================================================
-- Periodo parcial: último pago parcial recibido
-- ==============================================================================
select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text, status)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'partial')
      and period_index = 1
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'partial_2'),
    (public.today() - 20)::text,
    'partial'
  ),
  'CP-224: un periodo parcial muestra el último pago parcial recibido'
);

select ok(
  (
    select bool_and(payment_id is null and payment_date is null)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'partial')
      and period_index > 1
  ),
  'CP-224: los periodos posteriores sin pago quedan sin fecha'
);

-- ==============================================================================
-- Prepagado: pago que cubre el periodo
-- ==============================================================================
select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text, status)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'prepaid')
      and period_index = 1
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'prepaid_1'),
    (public.today() - 5)::text,
    'paid'
  ),
  'CP-224: un periodo cubierto por prepagado muestra el pago que lo cubre'
);

-- ==============================================================================
-- Pago compartido: repite fecha y pago en todos los periodos
-- ==============================================================================
select is(
  (
    select concat_ws(
      '|',
      count(*)::text,
      count(distinct payment_id)::text,
      min(payment_date)::text,
      max(payment_date)::text,
      bool_and(payment_id = (select id from ppd_payments where key = 'shared_1'))::text
    )
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'shared')
  ),
  concat_ws(
    '|',
    '3',
    '1',
    (public.today() - 30)::text,
    (public.today() - 30)::text,
    'true'
  ),
  'CP-224: un pago compartido repite fecha y pago en todos los periodos que cubre'
);

select is(
  (
    select status
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'shared')
      and period_index = 3
  ),
  'pending',
  'CP-224: el último periodo cubierto parcialmente por el pago compartido queda pendiente'
);

-- ==============================================================================
-- Interés 0.00 y sin pagos
-- ==============================================================================
select ok(
  (
    select bool_and(payment_id is null and payment_date is null)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'zero')
      and interest = 0.00
  ),
  'CP-224: un periodo con interés 0.00 devuelve fecha y pago nulos aunque haya pagos'
);

select ok(
  (
    select bool_and(payment_id is null and payment_date is null)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'no_payments')
  ),
  'CP-224: un préstamo sin pagos devuelve fecha y pago nulos'
);

-- ==============================================================================
-- Recálculo tras anular un pago
-- ==============================================================================
select is(
  (
    select concat_ws(
      '|',
      (select payment_id::text
       from public.v_loan_interest_periods
       where loan_id = (select id from ppd_loans where key = 'recalc')
         and period_index = 1),
      (select payment_id::text
       from public.v_loan_interest_periods
       where loan_id = (select id from ppd_loans where key = 'recalc')
         and period_index = 2),
      (select payment_date::text
       from public.v_loan_interest_periods
       where loan_id = (select id from ppd_loans where key = 'recalc')
         and period_index = 2)
    )
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'recalc_1'),
    (select id::text from ppd_payments where key = 'recalc_2'),
    (public.today() - 20)::text
  ),
  'CP-224: antes de anular, cada periodo muestra el pago que lo cubre'
);

select public.void_payment(
  (select id from ppd_payments where key = 'recalc_1'),
  'Pago anulado para probar el recálculo'
);

select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'recalc')
      and period_index = 1
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'recalc_2'),
    (public.today() - 20)::text
  ),
  'CP-224: al anular un pago, el periodo se recalcula con el pago vigente restante'
);

select ok(
  (
    select bool_and(payment_id is null and payment_date is null)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'recalc')
      and period_index = 2
  ),
  'CP-224: el segundo periodo queda sin fecha tras anular el primer pago'
);

-- ==============================================================================
-- Desempates por fecha
-- ==============================================================================
select is(
  (
    select payment_id
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'ties_created')
      and period_index = 1
  ),
  (select id from ppd_payments where key = 'ties_created_2'),
  'CP-224: a igual fecha gana el pago con created_at posterior'
);

select is(
  (
    select payment_id
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'ties_id')
      and period_index = 1
  ),
  (select id from ppd_payments where key = 'ties_id_2'),
  'CP-224: a igual fecha y created_at gana el pago con id posterior'
);

-- ==============================================================================
-- Recálculo con devolución de prepagado
-- ==============================================================================
select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'refund')
      and period_index = 1
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'refund_int_2'),
    (public.today() - 26)::text
  ),
  'CP-224: el periodo pagado con prepagado muestra el pago que aportó el último tramo'
);

select public.register_interest_refund(
  (select id from ppd_loans where key = 'refund'),
  10,
  public.today(),
  'Devolución del prepagado excedente'
);

select is(
  (
    select concat_ws('|', payment_id::text, payment_date::text)
    from public.v_loan_interest_periods
    where loan_id = (select id from ppd_loans where key = 'refund')
      and period_index = 1
  ),
  concat_ws(
    '|',
    (select id::text from ppd_payments where key = 'refund_int_2'),
    (public.today() - 26)::text
  ),
  'CP-224: tras una devolución vigente la fecha se recalcula con los pagos netos'
);

select is(
  (
    select concat_ws('|', count(*)::text, min(payment_date)::text)
    from public.fn_loan_interest_period_payment_dates(
      (select id from ppd_loans where key = 'refund')
    )
  ),
  concat_ws('|', '1', (public.today() - 26)::text),
  'CP-224: la función devuelve una fila por periodo iniciado tras la devolución'
);

-- ==============================================================================
-- RLS de la función y la vista
-- ==============================================================================
select set_config('test.ppd_loan_shared', (select id::text from ppd_loans where key = 'shared'), true);

-- Préstamo del usuario 2 para comprobar RLS.
select set_config('request.jwt.claims', json_build_object('sub', (select u2 from ppd_ids))::text, true);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Carla', 'Periodos', (select dni from ppd_ids), '85858585')
  returning id
)
insert into ppd_people select 'carla', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from ppd_people where key = 'carla'),
    1000, (select pen from ppd_ids), (select percentage from ppd_ids), 10,
    public.today() - 10,
    (select free_payment from ppd_ids), 'Préstamo de otro usuario'
  )
  returning id
)
insert into ppd_loans select 'otra', id from ins;

select set_config('test.ppd_loan_u2', (select id::text from ppd_loans where key = 'otra'), true);
select set_config('request.jwt.claims', json_build_object('sub', (select u1 from ppd_ids))::text, true);

set local role authenticated;

select is(
  (
    select count(*)::text
    from public.v_loan_interest_periods
    where loan_id = current_setting('test.ppd_loan_shared')::uuid
  ),
  '3',
  'CP-224: el propietario ve los periodos de su préstamo'
);

select is(
  (
    select count(*)::text
    from public.v_loan_interest_periods
    where loan_id = current_setting('test.ppd_loan_u2')::uuid
  ),
  '0',
  'CP-224: el propietario no ve periodos de préstamos ajenos'
);

select is(
  (
    select count(*)::text
    from public.fn_loan_interest_period_payment_dates(
      current_setting('test.ppd_loan_u2')::uuid
    )
  ),
  '0',
  'CP-224: la función respeta la RLS de los préstamos ajenos'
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
