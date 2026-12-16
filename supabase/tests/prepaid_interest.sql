-- ==============================================================================
-- Pruebas pgTAP de interés inicial y prepago de interés (spec 015)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/prepaid_interest.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-174 a CP-199.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(44);

-- ==============================================================================
-- Preparación: usuarios, catálogos, personas y tablas temporales
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000031', 'prepagado-1@example.test'),
  ('00000000-0000-4000-8000-000000000032', 'prepagado-2@example.test')
on conflict (id) do nothing;

create temp table prepaid_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  percentage uuid not null,
  fixed_amount uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into prepaid_ids
select
  '00000000-0000-4000-8000-000000000031',
  '00000000-0000-4000-8000-000000000032',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'fixed_amount' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table prepaid_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table prepaid_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table prepaid_payments (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table prepaid_refunds (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from prepaid_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Inicial', (select dni from prepaid_ids), '71717171')
  returning id
)
insert into prepaid_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Aportante', (select dni from prepaid_ids), '72727272')
  returning id
)
insert into prepaid_people select 'beto', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Dora', 'Aportante', (select dni from prepaid_ids), '73737373')
  returning id
)
insert into prepaid_people select 'dora', id from ins;

-- ==============================================================================
-- Estructura y permisos de loan_refunds
-- ==============================================================================
select has_table('public', 'loan_refunds', 'CP-174: existe la tabla de devoluciones');

select ok(
  has_table_privilege('authenticated', 'public.loan_refunds', 'select'),
  'CP-174: authenticated puede leer las devoluciones propias'
);

select ok(
  not has_table_privilege('anon', 'public.loan_refunds', 'select'),
  'CP-174: anon no puede leer las devoluciones'
);

-- ==============================================================================
-- CP-175: primer periodo pendiente desde el desembolso, sin estar vencido
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from prepaid_people where key = 'ana'),
    1000, (select pen from prepaid_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from prepaid_ids), 'Periodo abierto'
  )
  returning id
)
insert into prepaid_loans select 'open', id from ins;

select is(
  (select financial_status || '|' || overdue_days::text || '|'
          || interest_accrued::text || '|' || interest_outstanding::text
          || '|' || balance::text || '|' || interest_prepaid::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'open')),
  'current|0|100.00|100.00|1100.00|0.00',
  'CP-175: el interés inicial queda pendiente y el préstamo sigue vigente'
);

select is(
  (select count(*)::text || '|' || max(status) || '|' || max(interest_outstanding)::text
   from public.v_loan_interest_periods
   where loan_id = (select id from prepaid_loans where key = 'open')),
  '1|pending|100.00',
  'CP-175: el periodo abierto figura pendiente, no vencido'
);

select is(
  (select count(*)::bigint
   from public.v_loan_alerts
   where loan_id = (select id from prepaid_loans where key = 'open')),
  0::bigint,
  'CP-175: el periodo abierto no genera una alerta de vencimiento'
);

-- ==============================================================================
-- CP-176: prorrateo por pago parcial de capital antes del cierre
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from prepaid_people where key = 'ana'),
    1000, (select pen from prepaid_ids), 10,
    public.today() - 10,
    (select free_payment from prepaid_ids), 'Prorrateo parcial'
  )
  returning id
)
insert into prepaid_loans select 'prorate', id from ins;

select public.register_payment(
  (select id from prepaid_loans where key = 'prorate'),
  100,
  public.today(),
  (select payment_capital from prepaid_ids),
  'Pago parcial en el día 10'
);

select is(
  (select capital_outstanding::text || '|' || interest_accrued::text
          || '|' || interest_outstanding::text || '|' || balance::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'prorate')),
  '900.00|93.33|93.33|993.33',
  'CP-176: el interés del periodo es 93.33 (10 días sobre 1,000 y 20 sobre 900)'
);

select is(
  (select days::text || '|' || base_capital::text || '|' || interest::text
   from public.v_loan_interest_periods
   where loan_id = (select id from prepaid_loans where key = 'prorate')),
  '30|1000.00|93.33',
  'CP-176: el periodo conserva sus 30 días y cambia la base por tramos'
);

-- ==============================================================================
-- CP-177: el monto fijo también se prorratea al pagar todo el capital
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id,
    fixed_interest_amount, disbursement_date, payment_modality_id, description
  )
  values (
    (select id from prepaid_people where key = 'ana'),
    1000, (select pen from prepaid_ids), (select fixed_amount from prepaid_ids),
    60, public.today() - 10,
    (select free_payment from prepaid_ids), 'Monto fijo prorrateado'
  )
  returning id
)
insert into prepaid_loans select 'fixed', id from ins;

select public.register_payment(
  (select id from prepaid_loans where key = 'fixed'),
  1000,
  public.today(),
  (select payment_capital from prepaid_ids),
  'Pago total en el día 10'
);

select is(
  (select interest_accrued::text || '|' || capital_outstanding::text
          || '|' || interest_outstanding::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'fixed')),
  '20.00|0.00|20.00',
  'CP-177: el monto fijo de 60 se prorratea a 20.00 en 10 días'
);

-- ==============================================================================
-- CP-178 a CP-187: prepago, devolución y anulación
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from prepaid_people where key = 'ana'),
    1000, (select pen from prepaid_ids), 10,
    public.today() - 10,
    (select free_payment from prepaid_ids), 'Prepago y devolución'
  )
  returning id
)
insert into prepaid_loans select 'prepaid', id from ins;

with ins as (
  select public.register_payment(
    (select id from prepaid_loans where key = 'prepaid'),
    150,
    public.today(),
    (select payment_interest from prepaid_ids),
    'Interés adelantado'
  ) as id
)
insert into prepaid_payments select 'prepaid_interest', id from ins;

select is(
  (select capital_outstanding::text || '|' || interest_accrued::text
          || '|' || interest_paid::text || '|' || interest_recovered::text
          || '|' || interest_outstanding::text || '|' || interest_prepaid::text
          || '|' || balance::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'prepaid')),
  '1000.00|100.00|150.00|150.00|0.00|50.00|1000.00',
  'CP-178: con capital pendiente el excedente de interés queda prepagado'
);

select is(
  (select status || '|' || interest_paid::text || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from prepaid_loans where key = 'prepaid')),
  'paid|100.00|0.00',
  'CP-178: el prepagado cubre el periodo iniciado'
);

select is(
  (select string_agg(movement_type || ':' || amount::text || ':' || coalesce(payment_type_name, '-'), ',' order by movement_date, movement_id)
   from public.v_loan_movements
   where loan_id = (select id from prepaid_loans where key = 'prepaid')
     and movement_id = (select id from prepaid_payments where key = 'prepaid_interest')),
  'payment:150.00:Interés',
  'CP-178: el pago de interés no se divide en el historial'
);

select public.register_payment(
  (select id from prepaid_loans where key = 'prepaid'),
  1000,
  public.today(),
  (select payment_capital from prepaid_ids),
  'Pago total del capital'
);

select is(
  (select capital_outstanding::text || '|' || interest_accrued::text
          || '|' || interest_recovered::text || '|' || interest_outstanding::text
          || '|' || interest_prepaid::text || '|' || balance::text
          || '|' || paid_amount::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'prepaid')),
  '0.00|33.33|150.00|0.00|116.67|0.00|1150.00',
  'CP-179: al pagar todo el capital el exceso de interés queda prepagado'
);

select is(
  (select a.interest_portion::text || '|' || a.prepaid_portion::text
   from public.fn_loan_payment_allocations(
     (select id from prepaid_loans where key = 'prepaid')
   ) a
   where a.payment_id = (select id from prepaid_payments where key = 'prepaid_interest')),
  '33.33|116.67',
  'CP-179: la asignación separa interés reconocido y prepagado'
);

select throws_ok(
  format(
    'select public.register_payment(%L, 1, public.today(), %L, null)',
    (select id from prepaid_loans where key = 'prepaid'),
    (select payment_interest from prepaid_ids)
  ),
  'P0001',
  'El monto supera el interés pendiente a la fecha del pago (RN-07)',
  'CP-180: sin capital pendiente el interés no supera el pendiente'
);

select throws_ok(
  format(
    'select public.register_interest_refund(%L, 116.68, public.today(), %L)',
    (select id from prepaid_loans where key = 'prepaid'),
    'Devolución excesiva'
  ),
  'P0001',
  'El monto supera el interés prepagado vigente (RN-53)',
  'CP-181: la devolución no supera el prepagado vigente'
);

select lives_ok(
  format(
    'select public.register_interest_refund(%L, 116.67, public.today(), %L)',
    (select id from prepaid_loans where key = 'prepaid'),
    '  Devolución del excedente  '
  ),
  'CP-181: la devolución del prepagado se registra con motivo'
);

with ins as (
  select id
  from public.loan_refunds
  where loan_id = (select id from prepaid_loans where key = 'prepaid')
  order by created_at desc
  limit 1
)
insert into prepaid_refunds select 'prepaid', id from ins;

select is(
  (select status || '|' || amount::text || '|' || reason
   from public.loan_refunds
   where id = (select id from prepaid_refunds where key = 'prepaid')),
  'active|116.67|Devolución del excedente',
  'CP-181: la devolución conserva monto, estado y motivo recortado'
);

select is(
  (select capital_outstanding::text || '|' || interest_accrued::text
          || '|' || interest_refunded::text || '|' || interest_recovered::text
          || '|' || interest_outstanding::text || '|' || interest_prepaid::text
          || '|' || paid_amount::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'prepaid')),
  '0.00|33.33|116.67|33.33|0.00|0.00|1033.33',
  'CP-182: la devolución reduce el interés recuperado y el prepagado'
);

select throws_ok(
  format(
    'select public.void_payment(%L, %L)',
    (select id from prepaid_payments where key = 'prepaid_interest'),
    'Intento de anulación'
  ),
  'P0001',
  'No se puede anular el pago porque hay devoluciones de interés prepagado vigentes. Anula primero las devoluciones (RN-54)',
  'CP-183: no se anula el pago que respalda una devolución vigente'
);

select throws_ok(
  format(
    'select public.void_loan(%L, %L)',
    (select id from prepaid_loans where key = 'prepaid'),
    'Intento de anulación'
  ),
  'P0001',
  'Un préstamo solo se puede anular si no tiene pagos vigentes. Anule primero sus pagos (RN-14)',
  'CP-183: no se anula el préstamo con movimientos vigentes'
);

select throws_ok(
  format(
    'select public.void_interest_refund(%L, %L)',
    (select id from prepaid_refunds where key = 'prepaid'),
    '   '
  ),
  'P0001',
  'El motivo de anulación es obligatorio (RN-54)',
  'CP-184: la anulación de la devolución exige motivo'
);

select lives_ok(
  format(
    'select public.void_interest_refund(%L, %L)',
    (select id from prepaid_refunds where key = 'prepaid'),
    '  Devolución registrada por error  '
  ),
  'CP-184: la devolución se anula conservando el registro'
);

select is(
  (select status || '|' || void_reason || '|' || (voided_at is not null)::text
   from public.loan_refunds
   where id = (select id from prepaid_refunds where key = 'prepaid')),
  'voided|Devolución registrada por error|true',
  'CP-184: la devolución anulada guarda estado, motivo y fecha'
);

select is(
  (select interest_refunded::text || '|' || interest_recovered::text
          || '|' || interest_prepaid::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'prepaid')),
  '0.00|150.00|116.67',
  'CP-184: al anular la devolución vuelve el prepagado'
);

select throws_ok(
  format(
    'select public.void_interest_refund(%L, %L)',
    (select id from prepaid_refunds where key = 'prepaid'),
    'Segundo intento'
  ),
  'P0001',
  'La devolución ya se encuentra anulada (RN-54)',
  'CP-185: una devolución anulada no se vuelve a anular'
);

select is(
  (select count(*)::text || '|' || max(amount)::text
   from public.v_loan_movements
   where loan_id = (select id from prepaid_loans where key = 'prepaid')
     and movement_type = 'interest_refund_voided'),
  '1|116.67',
  'CP-185: la anulación aparece como movimiento propio en el historial'
);

select throws_ok(
  format(
    'select public.register_interest_refund(%L, 10, public.today(), %L)',
    (select id from prepaid_loans where key = 'open'),
    'Devolución sin capital cero'
  ),
  'P0001',
  'Solo se puede devolver interés prepagado cuando no hay capital pendiente (RN-53)',
  'CP-186: con capital pendiente no se permite devolver prepagado'
);

select throws_ok(
  format(
    'select public.register_interest_refund(%L, 10, public.today() + 1, %L)',
    (select id from prepaid_loans where key = 'prepaid'),
    'Fecha futura'
  ),
  'P0001',
  'La fecha de devolución no puede ser futura (RN-53)',
  'CP-186: la devolución rechaza una fecha futura'
);

-- ==============================================================================
-- CP-187 y CP-188: el prepagado se consume al iniciar el siguiente periodo
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from prepaid_people where key = 'ana'),
    1000, (select pen from prepaid_ids), 10,
    (public.today() - make_interval(months => 2))::date,
    (select free_payment from prepaid_ids), 'Consumo de prepagado'
  )
  returning id
)
insert into prepaid_loans select 'consume', id from ins;

select public.register_payment(
  (select id from prepaid_loans where key = 'consume'),
  100,
  (public.today() - make_interval(months => 2))::date,
  (select payment_interest from prepaid_ids),
  'Interés del primer periodo'
);

select public.register_payment(
  (select id from prepaid_loans where key = 'consume'),
  300,
  (public.today() - make_interval(months => 1))::date,
  (select payment_interest from prepaid_ids),
  'Interés del segundo periodo y adelanto'
);

select is(
  (select capital_outstanding::text || '|' || interest_accrued::text
          || '|' || interest_recovered::text || '|' || interest_outstanding::text
          || '|' || interest_prepaid::text || '|' || balance::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'consume')),
  '1000.00|300.00|400.00|0.00|100.00|1000.00',
  'CP-187: el prepagado cubre el siguiente periodo y conserva el excedente'
);

select is(
  (select count(*)::text || '|' || count(*) filter (where status = 'paid')::text
          || '|' || max(period_index)::text
   from public.v_loan_interest_periods
   where loan_id = (select id from prepaid_loans where key = 'consume')),
  '3|3|3',
  'CP-187: los tres periodos iniciados quedan pagados, sin proyectar el cuarto'
);

select is(
  (select status || '|' || interest_paid::text || '|' || interest_outstanding::text
   from public.v_loan_interest_periods
   where loan_id = (select id from prepaid_loans where key = 'consume')
     and period_index = 3),
  'paid|100.00|0.00',
  'CP-187: el tercer periodo se cubre automáticamente con el prepagado'
);

select is(
  (select coalesce(sum(prepaid_portion), 0)::text
   from public.fn_loan_payment_allocations(
     (select id from prepaid_loans where key = 'consume')
   )),
  '100.00',
  'CP-188: la asignación mantiene 100.00 como prepagado vigente'
);

-- ==============================================================================
-- CP-189 y CP-190: reportes y beneficiarios con prepagado y devoluciones
-- ==============================================================================
with ins as (
  select public.create_loan(
    (select id from prepaid_people where key = 'ana'),
    1000, (select pen from prepaid_ids),
    (select percentage from prepaid_ids), 10, null,
    public.today() - 10, null,
    (select free_payment from prepaid_ids), 'Prepago repartido',
    jsonb_build_array(
      jsonb_build_object('person_id', (select id from prepaid_people where key = 'beto'), 'amount', 600),
      jsonb_build_object('person_id', (select id from prepaid_people where key = 'dora'), 'amount', 400)
    )
  ) as id
)
insert into prepaid_loans select 'split', id from ins;

select public.register_payment(
  (select id from prepaid_loans where key = 'split'),
  150,
  public.today(),
  (select payment_interest from prepaid_ids),
  'Interés adelantado del reparto'
);

select public.register_payment(
  (select id from prepaid_loans where key = 'split'),
  1000,
  public.today(),
  (select payment_capital from prepaid_ids),
  'Pago total del reparto'
);

select is(
  (select interest_recovered::text || '|' || interest_prepaid::text
          || '|' || interest_outstanding::text
   from public.v_report_loans
   where id = (select id from prepaid_loans where key = 'split')),
  '150.00|116.67|0.00',
  'CP-189: el reporte muestra el prepagado por separado y sin negativos'
);

select is(
  (select sum(interest_recovered)::text || '|' || sum(interest_prepaid)::text
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from prepaid_loans where key = 'split')),
  '150.00|116.67',
  'CP-189: los beneficiarios reparten el interés recuperado y el prepagado'
);

select is(
  (select string_agg(person_full_name || ':' || interest_prepaid::text, ',' order by person_full_name)
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from prepaid_loans where key = 'split')),
  'Aportante, Beto:70.00,Aportante, Dora:46.67',
  'CP-189: el prepagado se reparte según el capital aportado (60/40)'
);

select public.register_interest_refund(
  (select id from prepaid_loans where key = 'split'),
  66.67,
  public.today(),
  'Devolución parcial del reparto'
);

select is(
  (select sum(interest_refunded)::text || '|' || sum(interest_recovered)::text
          || '|' || sum(interest_prepaid)::text
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from prepaid_loans where key = 'split')),
  '66.67|83.33|50.00',
  'CP-190: la devolución reduce el reparto de intereses de los beneficiarios'
);

-- ==============================================================================
-- CP-191: alerta por vencer con el interés del periodo iniciado
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from prepaid_people where key = 'ana'),
    100, (select pen from prepaid_ids), 10,
    public.today() - 25, public.today() + 10,
    (select free_payment from prepaid_ids), 'Por vencer'
  )
  returning id
)
insert into prepaid_loans select 'due_soon', id from ins;

select is(
  (select alert_type || '|' || period_interest::text
   from public.v_loan_alerts
   where loan_id = (select id from prepaid_loans where key = 'due_soon')),
  'due_soon|10.00',
  'CP-191: la alerta por vencer usa el interés del periodo iniciado'
);

select is(
  (select financial_status || '|' || overdue_days::text
   from public.v_loan_balances
   where id = (select id from prepaid_loans where key = 'due_soon')),
  'current|0',
  'CP-191: el préstamo por vencer no figura vencido'
);

-- ==============================================================================
-- CP-192: RLS y permisos de las devoluciones
-- ==============================================================================
select set_config('prepaid.u1', (select u1::text from prepaid_ids), true);
select set_config('prepaid.u2', (select u2::text from prepaid_ids), true);
select set_config('prepaid.loan', (select id::text from prepaid_loans where key = 'split'), true);
select set_config('prepaid.refund', (select id::text from public.loan_refunds where loan_id = (select id from prepaid_loans where key = 'split') order by created_at desc limit 1), true);

set local role authenticated;

select is(
  (select count(*)::bigint
   from public.loan_refunds
   where owner_id = current_setting('prepaid.u1')::uuid
     and status = 'active'),
  1::bigint,
  'CP-192: el usuario 1 ve su devolución'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('prepaid.u2'))::text,
  true
);

select is(
  (select count(*)::bigint from public.loan_refunds),
  0::bigint,
  'CP-192: el usuario 2 no ve devoluciones ajenas'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('prepaid.u1'))::text,
  true
);

select throws_ok(
  format(
    $sql$ insert into public.loan_refunds (owner_id, loan_id, amount, refund_date, reason, status)
          values (%L, %L, 10, public.today(), 'Intento directo', 'active') $sql$,
    current_setting('prepaid.u1')::uuid,
    current_setting('prepaid.loan')::uuid
  ),
  '42501',
  'permission denied for table loan_refunds',
  'CP-192: authenticated no puede insertar devoluciones directamente'
);

select throws_ok(
  format(
    $sql$ update public.loan_refunds set reason = 'Intento de edición' where id = %L $sql$,
    current_setting('prepaid.refund')::uuid
  ),
  '42501',
  'permission denied for table loan_refunds',
  'CP-192: authenticated no puede editar devoluciones directamente'
);

select throws_ok(
  format(
    $sql$ delete from public.loan_refunds where id = %L $sql$,
    current_setting('prepaid.refund')::uuid
  ),
  '42501',
  'permission denied for table loan_refunds',
  'CP-192: authenticated no puede borrar devoluciones directamente'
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
