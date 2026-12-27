-- ==============================================================================
-- Pruebas pgTAP de pago rápido de interés y orden por acción (spec 016)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/quick_interest.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-200 a CP-209.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(34);

-- ==============================================================================
-- Preparación: usuarios, catálogos, personas y tablas temporales
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000041', 'pago-rapido-1@example.test'),
  ('00000000-0000-4000-8000-000000000042', 'pago-rapido-2@example.test')
on conflict (id) do nothing;

create temp table quick_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  percentage uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into quick_ids
select
  '00000000-0000-4000-8000-000000000041',
  '00000000-0000-4000-8000-000000000042',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table quick_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table quick_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table quick_payments (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table quick_refunds (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from quick_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Pago Rápido', (select dni from quick_ids), '74747474')
  returning id
)
insert into quick_people select 'ana', id from ins;

-- ==============================================================================
-- Preparación de préstamos por escenario
-- ==============================================================================
-- CP-200/CP-203/CP-205: primer periodo vencido y segundo periodo en curso.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from quick_people where key = 'ana'),
    1000, (select pen from quick_ids), (select percentage from quick_ids), 10,
    (public.today() - make_interval(months => 1, days => 5))::date,
    (select free_payment from quick_ids), 'Periodo vencido'
  )
  returning id
)
insert into quick_loans select 'due', id from ins;

-- CP-201: primer periodo con pago parcial de interés.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from quick_people where key = 'ana'),
    1000, (select pen from quick_ids), (select percentage from quick_ids), 10,
    (public.today() - make_interval(months => 1, days => 5))::date,
    (select free_payment from quick_ids), 'Periodo parcial'
  )
  returning id
)
insert into quick_loans select 'partial', id from ins;

-- CP-202: primer periodo en curso (pendiente).
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from quick_people where key = 'ana'),
    1000, (select pen from quick_ids), (select percentage from quick_ids), 10,
    public.today() - 10,
    (select free_payment from quick_ids), 'Periodo en curso'
  )
  returning id
)
insert into quick_loans select 'pending', id from ins;

-- CP-206: préstamo anulado.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from quick_people where key = 'ana'),
    500, (select pen from quick_ids), (select percentage from quick_ids), 10,
    public.today() - 10,
    (select free_payment from quick_ids), 'Préstamo anulado'
  )
  returning id
)
insert into quick_loans select 'voided', id from ins;

select public.void_loan(
  (select id from quick_loans where key = 'voided'),
  'Anulado para prueba'
);

-- CP-204/CP-207: préstamo con dos periodos impagos para intentos rechazados.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from quick_people where key = 'ana'),
    1000, (select pen from quick_ids), (select percentage from quick_ids), 10,
    (public.today() - make_interval(months => 1, days => 5))::date,
    (select free_payment from quick_ids), 'Intentos rechazados'
  )
  returning id
)
insert into quick_loans select 'foreign', id from ins;

-- CP-208: préstamo para movimientos con timestamps de acción propios.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from quick_people where key = 'ana'),
    1000, (select pen from quick_ids), (select percentage from quick_ids), 10,
    public.today() - 30,
    (select free_payment from quick_ids), 'Movimientos con acción'
  )
  returning id
)
insert into quick_loans select 'moves', id from ins;

-- ==============================================================================
-- CP-200: pago rápido del primer periodo vencido
-- ==============================================================================
with ins as (
  select public.register_period_interest_payment(
    (select id from quick_loans where key = 'due'),
    1
  ) as id
)
insert into quick_payments select 'due_1', id from ins;

select is(
  (select amount::text || '|' || movement_date::text || '|' || notes || '|'
          || (payment_type_id = (select payment_interest from quick_ids))::text
   from public.v_loan_movements
   where movement_type = 'payment'
     and movement_id = (select id from quick_payments where key = 'due_1')),
  '100.00|' || public.today()::text || '|Pago de interés del periodo 1|true',
  'CP-200: registra el pago de Interés por el pendiente del periodo 1, con fecha de hoy y nota'
);

select is(
  (select status || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from quick_loans where key = 'due')
     and period_index = 1),
  'paid|0.00',
  'CP-200: el primer periodo vencido queda pagado sin interés pendiente'
);

-- ==============================================================================
-- CP-201: pago rápido de periodo vencido con pago parcial
-- ==============================================================================
with ins as (
  select public.register_payment(
    (select id from quick_loans where key = 'partial'),
    40,
    public.today(),
    (select payment_interest from quick_ids),
    'Pago parcial de interés'
  ) as id
)
insert into quick_payments select 'partial_40', id from ins;

select is(
  (select status || '|' || interest_paid::text || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from quick_loans where key = 'partial')
     and period_index = 1),
  'partial|40.00|60.00',
  'CP-201: el periodo parcial conserva 60.00 de interés pendiente'
);

with ins as (
  select public.register_period_interest_payment(
    (select id from quick_loans where key = 'partial'),
    1
  ) as id
)
insert into quick_payments select 'partial_60', id from ins;

select is(
  (select amount::text || '|' || movement_date::text || '|' || notes
   from public.v_loan_movements
   where movement_type = 'payment'
     and movement_id = (select id from quick_payments where key = 'partial_60')),
  '60.00|' || public.today()::text || '|Pago de interés del periodo 1',
  'CP-201: el pago rápido paga exactamente el faltante del periodo parcial'
);

select is(
  (select status || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from quick_loans where key = 'partial')
     and period_index = 1),
  'paid|0.00',
  'CP-201: tras el pago rápido el periodo parcial queda pagado'
);

-- ==============================================================================
-- CP-202: pago rápido del periodo en curso (pending)
-- ==============================================================================
select is(
  (select status || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from quick_loans where key = 'pending')
     and period_index = 1),
  'pending|100.00',
  'CP-202: el primer periodo en curso figura pendiente'
);

with ins as (
  select public.register_period_interest_payment(
    (select id from quick_loans where key = 'pending'),
    1
  ) as id
)
insert into quick_payments select 'pending_100', id from ins;

select is(
  (select amount::text || '|' || movement_date::text || '|' || notes
   from public.v_loan_movements
   where movement_type = 'payment'
     and movement_id = (select id from quick_payments where key = 'pending_100')),
  '100.00|' || public.today()::text || '|Pago de interés del periodo 1',
  'CP-202: el periodo en curso se paga por su interés pendiente'
);

select is(
  (select status || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from quick_loans where key = 'pending')
     and period_index = 1),
  'paid|0.00',
  'CP-202: el periodo en curso queda pagado'
);

-- ==============================================================================
-- CP-203: siguiente periodo pendiente
-- ==============================================================================
with ins as (
  select public.register_period_interest_payment(
    (select id from quick_loans where key = 'due'),
    2
  ) as id
)
insert into quick_payments select 'due_2', id from ins;

select is(
  (select amount::text || '|' || notes
   from public.v_loan_movements
   where movement_type = 'payment'
     and movement_id = (select id from quick_payments where key = 'due_2')),
  '100.00|Pago de interés del periodo 2',
  'CP-203: el pago rápido pasa al siguiente periodo pendiente'
);

select is(
  (select string_agg(status, ',' order by period_index)
   from public.v_loan_interest_periods
   where loan_id = (select id from quick_loans where key = 'due')),
  'paid,paid',
  'CP-203: los dos periodos iniciados quedan pagados'
);

select throws_ok(
  format(
    'select public.register_period_interest_payment(%L, 2)',
    (select id from quick_loans where key = 'due')
  ),
  'P0001',
  'El préstamo no tiene interés pendiente por pagar',
  'CP-203: sin periodos pendientes la RPC rechaza el pago rápido'
);

-- ==============================================================================
-- CP-204: rechazo de un periodo que no es el primero con pendiente
-- ==============================================================================
select throws_ok(
  format(
    'select public.register_period_interest_payment(%L, 2)',
    (select id from quick_loans where key = 'foreign')
  ),
  'P0001',
  'Primero debe pagarse el interés pendiente del periodo anterior (RN-56)',
  'CP-204: no permite pagar un periodo posterior si el anterior sigue impago'
);

select is(
  (select count(*)::bigint
   from public.payments
   where loan_id = (select id from quick_loans where key = 'foreign')),
  0::bigint,
  'CP-204: el rechazo no inserta pagos'
);

-- ==============================================================================
-- CP-205: rechazo de un periodo ya pagado
-- ==============================================================================
select throws_ok(
  format(
    'select public.register_period_interest_payment(%L, 1)',
    (select id from quick_loans where key = 'partial')
  ),
  'P0001',
  'El interés del periodo ya está pagado',
  'CP-205: no permite volver a pagar un periodo ya pagado'
);

select is(
  (select count(*)::bigint
   from public.payments
   where loan_id = (select id from quick_loans where key = 'partial')),
  2::bigint,
  'CP-205: el rechazo conserva los dos pagos registrados'
);

-- ==============================================================================
-- CP-206: rechazo sobre un préstamo anulado
-- ==============================================================================
select throws_ok(
  format(
    'select public.register_period_interest_payment(%L, 1)',
    (select id from quick_loans where key = 'voided')
  ),
  'P0001',
  'Solo se pueden registrar pagos en préstamos activos (RN-08)',
  'CP-206: no permite pago rápido en un préstamo anulado'
);

select is(
  (select count(*)::bigint
   from public.payments
   where loan_id = (select id from quick_loans where key = 'voided')),
  0::bigint,
  'CP-206: el rechazo del préstamo anulado no inserta pagos'
);

-- ==============================================================================
-- CP-207: usuario ajeno y sesión anónima
-- ==============================================================================
select set_config(
  'quick.foreign_loan',
  (select id::text from quick_loans where key = 'foreign'),
  true
);
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from quick_ids))::text,
  true
);

set local role authenticated;

select throws_ok(
  format(
    'select public.register_period_interest_payment(%L, 1)',
    current_setting('quick.foreign_loan')::uuid
  ),
  'P0001',
  'Préstamo no encontrado o no autorizado',
  'CP-207: un usuario ajeno no puede registrar el pago rápido'
);

reset role;

set local role anon;

select throws_ok(
  format(
    'select public.register_period_interest_payment(%L, 1)',
    current_setting('quick.foreign_loan')::uuid
  ),
  '42501',
  'permission denied for function register_period_interest_payment',
  'CP-207: una sesión anónima no puede ejecutar la RPC'
);

reset role;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from quick_ids))::text,
  true
);

select lives_ok(
  format(
    'select public.register_period_interest_payment(%L, 1)',
    (select id from quick_loans where key = 'foreign')
  ),
  'CP-207: el propietario sí puede registrar el pago rápido del periodo pendiente'
);

select is(
  (select count(*)::bigint
   from public.payments
   where loan_id = (select id from quick_loans where key = 'foreign')),
  1::bigint,
  'CP-207: solo el propietario registró un pago; los intentos ajenos no insertaron'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.register_period_interest_payment(uuid, integer)',
    'execute'
  ),
  'CP-207: el rol anónimo no tiene permiso de ejecución sobre la RPC'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.register_period_interest_payment(uuid, integer)',
    'execute'
  ),
  'CP-207: authenticated tiene permiso de ejecución sobre la RPC'
);

-- ==============================================================================
-- CP-208: semántica de `created_at` en `v_loan_movements`
-- ==============================================================================
with ins as (
  insert into public.payments (
    owner_id, loan_id, amount, payment_date, payment_type_id, notes, status, created_at
  )
  values (
    (select u1 from quick_ids),
    (select id from quick_loans where key = 'moves'),
    150,
    public.today() - 30,
    (select payment_interest from quick_ids),
    'Pago con fecha retroactiva',
    'active',
    '2026-01-01 10:00:00-05'::timestamptz
  )
  returning id
)
insert into quick_payments select 'moves_pay', id from ins;

with ins as (
  insert into public.loan_refunds (
    owner_id, loan_id, amount, refund_date, reason, status, created_at
  )
  values (
    (select u1 from quick_ids),
    (select id from quick_loans where key = 'moves'),
    10,
    public.today() - 5,
    'Devolución con acción propia',
    'active',
    '2026-01-02 11:00:00-05'::timestamptz
  )
  returning id
)
insert into quick_refunds select 'moves_refund', id from ins;

select ok(
  (
    select m.movement_date = (public.today() - 30)
      and m.created_at = '2026-01-01 10:00:00-05'::timestamptz
    from public.v_loan_movements m
    where m.movement_type = 'payment'
      and m.movement_id = (select id from quick_payments where key = 'moves_pay')
  ),
  'CP-208: el pago muestra su fecha de hecho y conserva su timestamp de registro'
);

select ok(
  (
    select m.movement_date = (public.today() - 5)
      and m.created_at = '2026-01-02 11:00:00-05'::timestamptz
    from public.v_loan_movements m
    where m.movement_type = 'interest_refund'
      and m.movement_id = (select id from quick_refunds where key = 'moves_refund')
  ),
  'CP-208: la devolución muestra su fecha y su timestamp de registro'
);

select lives_ok(
  format(
    'select public.void_interest_refund(%L, %L)',
    (select id from quick_refunds where key = 'moves_refund'),
    'Anulación de devolución de prueba'
  ),
  'CP-208: se anula la devolución para probar el movimiento de anulación'
);

select ok(
  (
    select m.created_at = r.voided_at
      and m.movement_date = (timezone('America/Lima', r.voided_at))::date
    from public.v_loan_movements m
    join public.loan_refunds r on r.id = m.movement_id
    where m.movement_type = 'interest_refund_voided'
      and m.movement_id = (select id from quick_refunds where key = 'moves_refund')
  ),
  'CP-208: la anulación de devolución usa el timestamp y la fecha de la anulación'
);

select lives_ok(
  format(
    'select public.void_payment(%L, %L)',
    (select id from quick_payments where key = 'moves_pay'),
    'Anulación de pago de prueba'
  ),
  'CP-208: se anula el pago para probar el movimiento de anulación'
);

select ok(
  (
    select m.created_at = p.voided_at
      and m.movement_date = (timezone('America/Lima', p.voided_at))::date
      and m.created_at <> p.created_at
    from public.v_loan_movements m
    join public.payments p on p.id = m.movement_id
    where m.movement_type = 'payment_voided'
      and m.movement_id = (select id from quick_payments where key = 'moves_pay')
  ),
  'CP-208: la anulación de pago usa el timestamp de la anulación, no el del pago'
);

select lives_ok(
  format(
    'select public.void_loan(%L, %L)',
    (select id from quick_loans where key = 'moves'),
    'Anulación de préstamo de prueba'
  ),
  'CP-208: se anula el préstamo para probar el movimiento de anulación'
);

select ok(
  (
    select m.created_at = l.voided_at
      and m.movement_date = (timezone('America/Lima', l.voided_at))::date
    from public.v_loan_movements m
    join public.loans l on l.id = m.movement_id
    where m.movement_type = 'loan_voided'
      and m.movement_id = (select id from quick_loans where key = 'moves')
  ),
  'CP-208: la anulación de préstamo usa el timestamp de la anulación'
);

select ok(
  (
    select m.created_at = l.created_at
    from public.v_loan_movements m
    join public.loans l on l.id = m.loan_id
    where m.movement_type = 'disbursement'
      and m.loan_id = (select id from quick_loans where key = 'moves')
  ),
  'CP-208: el desembolso conserva su timestamp de registro'
);

-- ==============================================================================
-- CP-209: `created_at` en `v_report_loans`
-- ==============================================================================
select has_column(
  'public',
  'v_report_loans',
  'created_at',
  'CP-209: v_report_loans expone created_at'
);

select ok(
  (
    select r.created_at = l.created_at
    from public.v_report_loans r
    join public.loans l on l.id = r.id
    where r.id = (select id from quick_loans where key = 'due')
  ),
  'CP-209: created_at del reporte coincide con la fecha de creación del préstamo'
);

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
