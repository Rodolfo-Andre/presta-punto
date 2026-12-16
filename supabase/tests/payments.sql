-- ==============================================================================
-- Pruebas pgTAP de pagos (spec 004)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/payments.sql
-- (o pegar el contenido completo en el SQL Editor; no usa metacomandos de psql).
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Los usuarios, personas, préstamos y pagos de prueba son sintéticos.
--
-- Cobertura: CP-44 a CP-61, CP-69 a CP-72.
-- CP-62 (dos pagos concurrentes) requiere dos sesiones; ver supabase/README.md.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(74);

-- ==============================================================================
-- Preparación: usuarios sintéticos, catálogos y tablas temporales
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000011', 'pagos-1@example.test'),
  ('00000000-0000-4000-8000-000000000012', 'pagos-2@example.test')
on conflict (id) do nothing;

create temp table payments_test_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  free_payment uuid not null,
  single_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into payments_test_ids
select
  '00000000-0000-4000-8000-000000000011',
  '00000000-0000-4000-8000-000000000012',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'single_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table payments_test_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table payments_test_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table payments_test_payments (
  key text primary key,
  id uuid not null
) on commit drop;

-- ==============================================================================
-- Usuario 2: persona, préstamo y pago para CP-55 y CP-59
-- ==============================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from payments_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Olga', 'Otro', (select dni from payments_test_ids), '12121212')
  returning id
)
insert into payments_test_people select 'otro', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'otro'),
    100, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 5,
    (select free_payment from payments_test_ids), 'Préstamo de otro usuario'
  )
  returning id
)
insert into payments_test_loans select 'other', id from ins;

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'other'),
    10,
    public.today(),
    (select payment_capital from payments_test_ids),
    'Pago de otro usuario'
  ) as id
)
insert into payments_test_payments select 'other', id from ins;

-- ==============================================================================
-- Usuario 1: personas y préstamos de prueba
-- ==============================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from payments_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Pérez', (select dni from payments_test_ids), '10101010')
  returning id
)
insert into payments_test_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Quispe', (select dni from payments_test_ids), '20202020')
  returning id
)
insert into payments_test_people select 'beto', id from ins;

-- CP-44 y CP-53: pago parcial válido; queda vigente para la validación de motivo.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    1000, (select pen from payments_test_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from payments_test_ids), 'Pago parcial'
  )
  returning id
)
insert into payments_test_loans select 'partial', id from ins;

-- CP-45 y CP-51: pago igual al saldo y posterior intento sobre un préstamo pagado.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    500, (select pen from payments_test_ids), 10,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Pago total'
  )
  returning id
)
insert into payments_test_loans select 'full', id from ins;

-- CP-46: pago mayor al saldo.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    300, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Pago mayor al saldo'
  )
  returning id
)
insert into payments_test_loans select 'over', id from ins;

-- CP-47: monto 0 o negativo.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    300, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Monto inválido'
  )
  returning id
)
insert into payments_test_loans select 'invalid', id from ins;

-- CP-48: fecha anterior al desembolso.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    300, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Fecha anterior'
  )
  returning id
)
insert into payments_test_loans select 'date', id from ins;

-- CP-49: fecha futura permitida (PA-01).
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    300, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Pago futuro'
  )
  returning id
)
insert into payments_test_loans select 'future', id from ins;

-- CP-50: pago en un préstamo anulado.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    300, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Préstamo a anular'
  )
  returning id
)
insert into payments_test_loans select 'voidloan', id from ins;

select public.void_loan(
  (select id from payments_test_loans where key = 'voidloan'),
  'Préstamo duplicado'
);

-- CP-52, CP-54 y CP-56: pago vigente que se anula con motivo.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    500, (select pen from payments_test_ids), 10,
    public.today() - 10, public.today() + 10,
    (select free_payment from payments_test_ids), 'Pago a anular'
  )
  returning id
)
insert into payments_test_loans select 'voidpay', id from ins;

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'voidpay'),
    200,
    public.today() - 5,
    (select payment_capital from payments_test_ids),
    'Pago a anular'
  ) as id
)
insert into payments_test_payments select 'voidpay', id from ins;

-- CP-57: dos préstamos cancelados por un pago total; uno vigente y otro vencido.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'beto'),
    400, (select pen from payments_test_ids), 0,
    public.today() - 10, public.today() + 5,
    (select free_payment from payments_test_ids), 'Reapertura vigente'
  )
  returning id
)
insert into payments_test_loans select 'reopencurrent', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'beto'),
    400, (select pen from payments_test_ids), 0,
    public.today() - 20, public.today() - 5,
    (select free_payment from payments_test_ids), 'Reapertura vencida'
  )
  returning id
)
insert into payments_test_loans select 'reopenoverdue', id from ins;

-- CP-60, CP-61 y CP-69: historial completo con pagos vigentes y anulados.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    500, (select pen from payments_test_ids), 10,
    public.today() - 20, public.today() + 10,
    (select free_payment from payments_test_ids), 'Historial completo'
  )
  returning id
)
insert into payments_test_loans select 'history', id from ins;

-- CP-70: préstamo con un pago vigente que impide su anulación.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'beto'),
    100, (select pen from payments_test_ids), 0,
    public.today() - 5, public.today() + 10,
    (select free_payment from payments_test_ids), 'Préstamo con pago vigente'
  )
  returning id
)
insert into payments_test_loans select 'blockloan', id from ins;

-- ==============================================================================
-- CP-44: pago parcial válido
-- ==============================================================================
with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'partial'),
    100,
    public.today() - 1,
    (select payment_capital from payments_test_ids),
    'Pago parcial'
  ) as id
)
insert into payments_test_payments select 'partial', id from ins;

select is(
  (select status || '|' || amount::text || '|' || payment_date::text || '|' || notes
   from public.payments
   where id = (select id from payments_test_payments where key = 'partial')),
  'active|100.00|' || (public.today() - 1)::text || '|Pago parcial',
  'CP-44: el pago parcial queda vigente con sus datos originales'
);

select is(
  (select total_due::text || '|' || paid_amount::text || '|' || balance::text || '|' || financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'partial')),
  '1093.00|100.00|993.00|current',
  'CP-44: el saldo se recalcula con el interés del periodo prorrateado por el pago de capital'
);

-- ==============================================================================
-- CP-45: pago igual al saldo
-- ==============================================================================
-- CP-45: dos pagos (interés y capital) cancelan el préstamo.
select public.register_payment(
  (select id from payments_test_loans where key = 'full'),
  (
    select s.interest_outstanding
    from public.fn_loan_interest_summary(
      (select id from payments_test_loans where key = 'full')
    ) s
  ),
  public.today(),
  (select payment_interest from payments_test_ids),
  'Pago de interés'
);

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'full'),
    (
      select s.capital_outstanding
      from public.fn_loan_interest_summary(
        (select id from payments_test_loans where key = 'full')
      ) s
    ),
    public.today(),
    (select payment_capital from payments_test_ids),
    'Pago de capital'
  ) as id
)
insert into payments_test_payments select 'full', id from ins;

select is(
  (select paid_amount::text || '|' || balance::text || '|' || financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'full')),
  '550.00|0.00|paid',
  'CP-45: el pago total deja el capital en cero y el exceso de interés prepagado'
);

-- ==============================================================================
-- CP-46: pago mayor al saldo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 301, public.today(), %L, null) $sql$,
    (select id from payments_test_loans where key = 'over'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'El monto supera el capital pendiente a la fecha del pago (RN-07)',
  'CP-46: un pago mayor al saldo del componente se rechaza'
);

select is(
  (select balance::text
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'over')),
  '300.00',
  'CP-46: el saldo no cambia tras el rechazo'
);

-- ==============================================================================
-- CP-47: monto 0 o negativo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 0, public.today(), %L, null) $sql$,
    (select id from payments_test_loans where key = 'invalid'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'El monto del pago debe ser mayor a 0 (RN-07)',
  'CP-47: la RPC rechaza un monto 0'
);

select throws_ok(
  format(
    $sql$ select public.register_payment(%L, -10, public.today(), %L, null) $sql$,
    (select id from payments_test_loans where key = 'invalid'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'El monto del pago debe ser mayor a 0 (RN-07)',
  'CP-47: la RPC rechaza un monto negativo'
);

select throws_ok(
  format(
    $sql$ insert into public.payments (owner_id, loan_id, amount, payment_date, status, payment_type_id)
          values (%L, %L, 0, public.today(), 'active', %L) $sql$,
    (select u1 from payments_test_ids),
    (select id from payments_test_loans where key = 'invalid'),
    (select payment_capital from payments_test_ids)
  ),
  '23514',
  null::text,
  'CP-47: el CHECK de la tabla rechaza un monto 0'
);

select throws_ok(
  format(
    $sql$ insert into public.payments (owner_id, loan_id, amount, payment_date, status, payment_type_id)
          values (%L, %L, -10, public.today(), 'active', %L) $sql$,
    (select u1 from payments_test_ids),
    (select id from payments_test_loans where key = 'invalid'),
    (select payment_capital from payments_test_ids)
  ),
  '23514',
  null::text,
  'CP-47: el CHECK de la tabla rechaza un monto negativo'
);

-- ==============================================================================
-- CP-48: fecha anterior al desembolso
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 10, public.today() - 6, %L, null) $sql$,
    (select id from payments_test_loans where key = 'date'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'La fecha de pago no puede ser anterior a la fecha de desembolso (RN-11)',
  'CP-48: una fecha anterior al desembolso se rechaza (RN-11)'
);

-- ==============================================================================
-- CP-49: fecha futura rechazada (RN-38)
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 50, public.today() + 3, %L, %L) $sql$,
    (select id from payments_test_loans where key = 'future'),
    (select payment_capital from payments_test_ids),
    'Pago futuro'
  ),
  'P0001',
  'La fecha de pago no puede ser futura (RN-38)',
  'CP-49: un pago con fecha futura se rechaza'
);

select is(
  (select count(*)::bigint
   from public.payments
   where loan_id = (select id from payments_test_loans where key = 'future')
     and notes = 'Pago futuro'),
  0::bigint,
  'CP-49: el pago futuro rechazado no queda registrado'
);

-- ==============================================================================
-- CP-71: pago que solo cubre el interés del periodo
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    1000, (select pen from payments_test_ids), 10,
    public.today() - 10,
    (select free_payment from payments_test_ids), 'Solo interés'
  )
  returning id
)
insert into payments_test_loans select 'interest_only', id from ins;

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'interest_only'),
    100,
    public.today(),
    (select payment_interest from payments_test_ids),
    'Solo interés'
  ) as id
)
insert into payments_test_payments select 'interest_only', id from ins;

select is(
  (select a.interest_portion::text || '|' || a.capital_portion::text
   from public.fn_loan_payment_allocations(
     (select id from payments_test_loans where key = 'interest_only')
   ) a),
  '100.00|0.00',
  'CP-71: el pago de interés no amortiza capital'
);

select is(
  (select s.capital_outstanding::text || '|' || s.interest_outstanding::text
   from public.fn_loan_interest_summary(
     (select id from payments_test_loans where key = 'interest_only')
   ) s),
  '1000.00|0.00',
  'CP-71: tras pagar el interés el capital sigue intacto'
);

-- ==============================================================================
-- CP-72: pago que amortiza capital después de cubrir el interés
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    1000, (select pen from payments_test_ids), 10,
    public.today() - 10,
    (select free_payment from payments_test_ids), 'Amortiza capital'
  )
  returning id
)
insert into payments_test_loans select 'amortize', id from ins;

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'amortize'),
    200,
    public.today(),
    (select payment_capital from payments_test_ids),
    'Amortiza capital'
  ) as id
)
insert into payments_test_payments select 'amortize', id from ins;

select is(
  (select a.interest_portion::text || '|' || a.capital_portion::text
   from public.fn_loan_payment_allocations(
     (select id from payments_test_loans where key = 'amortize')
   ) a),
  '0.00|200.00',
  'CP-72: el pago de capital no paga interés'
);

select is(
  (select s.capital_outstanding::text || '|' || s.interest_outstanding::text
   from public.fn_loan_interest_summary(
     (select id from payments_test_loans where key = 'amortize')
   ) s),
  '800.00|86.66',
  'CP-72: el capital pendiente baja y el interés del periodo se prorratea por días'
);

-- ==============================================================================
-- CP-159 a CP-168: tipo de pago (spec 012)
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    1000, (select pen from payments_test_ids), 10,
    public.today() - 30,
    (select free_payment from payments_test_ids), 'Tipo de pago'
  )
  returning id
)
insert into payments_test_loans select 'typed', id from ins;

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    1000, (select pen from payments_test_ids), 10,
    public.today() - 30,
    (select free_payment from payments_test_ids), 'Retroactivo tipado'
  )
  returning id
)
insert into payments_test_loans select 'typed_back', id from ins;

-- CP-162: préstamo específico para el prepago de interés con capital pendiente.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from payments_test_people where key = 'ana'),
    1000, (select pen from payments_test_ids), 10,
    public.today() - 10,
    (select free_payment from payments_test_ids), 'Prepago tipado'
  )
  returning id
)
insert into payments_test_loans select 'typed_prepay', id from ins;

select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 10, public.today(), null, null) $sql$,
    (select id from payments_test_loans where key = 'typed')
  ),
  'P0001',
  'Selecciona un tipo de pago válido (RN-47)',
  'CP-159: un pago sin tipo se rechaza'
);

select lives_ok(
  format(
    'select public.register_payment(%L, 40, public.today(), %L, %L)',
    (select id from payments_test_loans where key = 'typed'),
    (select payment_interest from payments_test_ids),
    'Interés tipado'
  ),
  'CP-160: el pago de interés se registra'
);

select is(
  (select s.capital_outstanding::text || '|' || s.interest_outstanding::text
   from public.fn_loan_interest_summary(
     (select id from payments_test_loans where key = 'typed')
   ) s),
  '1000.00|160.00',
  'CP-160: el interés baja y el capital no cambia'
);

select lives_ok(
  format(
    'select public.register_payment(%L, 100, public.today(), %L, %L)',
    (select id from payments_test_loans where key = 'typed'),
    (select payment_capital from payments_test_ids),
    'Capital tipado'
  ),
  'CP-161: el pago de capital se registra'
);

select is(
  (select s.capital_outstanding::text || '|' || s.interest_outstanding::text
   from public.fn_loan_interest_summary(
     (select id from payments_test_loans where key = 'typed')
   ) s),
  '900.00|150.00',
  'CP-161: el capital baja y el interés del periodo se recalcula por días'
);

select lives_ok(
  format(
    'select public.register_payment(%L, 150, public.today(), %L, null)',
    (select id from payments_test_loans where key = 'typed_prepay'),
    (select payment_interest from payments_test_ids)
  ),
  'CP-162: con capital pendiente un pago de interés mayor al pendiente se acepta'
);

select is(
  (select s.interest_outstanding::text || '|' || s.interest_prepaid::text
   from public.fn_loan_interest_summary(
     (select id from payments_test_loans where key = 'typed_prepay')
   ) s),
  '0.00|50.00',
  'CP-162: el excedente del pago de interés queda como interés prepagado'
);

select throws_ok(
  format(
    'select public.register_payment(%L, 901, public.today(), %L, null)',
    (select id from payments_test_loans where key = 'typed'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'El monto supera el capital pendiente a la fecha del pago (RN-07)',
  'CP-163: un pago de capital que supera el pendiente se rechaza'
);

select throws_ok(
  format(
    'select public.register_payment(%L, 10, public.today(), %L, null)',
    (select id from payments_test_loans where key = 'typed'),
    (select pen from payments_test_ids)
  ),
  'P0001',
  'Selecciona un tipo de pago válido (RN-47)',
  'CP-164: un catálogo que no es de tipo de pago se rechaza'
);

select lives_ok(
  format(
    $sql$ select public.void_payment(
      (select id from public.payments
       where loan_id = %L and notes = 'Interés tipado' and status = 'active'),
      'Anulación tipada'
    ) $sql$,
    (select id from payments_test_loans where key = 'typed')
  ),
  'CP-165: anular un pago conserva el historial'
);

select is(
  (select s.capital_outstanding::text || '|' || s.interest_outstanding::text
   from public.fn_loan_interest_summary(
     (select id from payments_test_loans where key = 'typed')
   ) s),
  '900.00|190.00',
  'CP-165: la anulación restaura el interés pendiente del periodo'
);

select public.register_payment(
  (select id from payments_test_loans where key = 'typed_back'),
  100,
  public.today(),
  (select payment_interest from payments_test_ids),
  'Interés completo'
);

select lives_ok(
  format(
    'select public.register_payment(%L, 1, public.today() - 10, %L, null)',
    (select id from payments_test_loans where key = 'typed_back'),
    (select payment_interest from payments_test_ids)
  ),
  'CP-166: un pago retroactivo de interés se acepta y el exceso se mantiene como prepagado'
);

select is(
  (select string_agg(coalesce(payment_type_name, '-'), ',' order by amount desc)
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'typed')
     and movement_type = 'payment'),
  'Capital,Interés',
  'CP-167: el historial expone el tipo de cada pago'
);

select is(
  (select count(*)::bigint
   from public.catalogs
   where type = 'payment_type' and is_system and owner_id is null),
  2::bigint,
  'CP-168: el catálogo de tipo de pago es de sistema y tiene dos valores'
);

-- ==============================================================================
-- CP-50: pago en un préstamo anulado
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 10, public.today(), %L, null) $sql$,
    (select id from payments_test_loans where key = 'voidloan'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'Solo se pueden registrar pagos en préstamos activos (RN-08)',
  'CP-50: no se registra un pago en un préstamo anulado'
);

-- ==============================================================================
-- CP-51: pago en un préstamo cancelado
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.register_payment(%L, 10, public.today(), %L, null) $sql$,
    (select id from payments_test_loans where key = 'full'),
    (select payment_capital from payments_test_ids)
  ),
  'P0001',
  'El monto supera el capital pendiente a la fecha del pago (RN-07)',
  'CP-51: no se registra un pago en un préstamo cancelado'
);

-- ==============================================================================
-- CP-52: anulación con motivo
-- ==============================================================================
select lives_ok(
  format(
    $sql$ select public.void_payment(%L, %L) $sql$,
    (select id from payments_test_payments where key = 'voidpay'),
    '  Pago duplicado  '
  ),
  'CP-52: la anulación con motivo se permite'
);

select is(
  (select status || '|' || void_reason || '|' || (voided_at is not null)::text
          || '|' || amount::text || '|' || payment_date::text || '|' || notes
   from public.payments
   where id = (select id from payments_test_payments where key = 'voidpay')),
  'voided|Pago duplicado|true|200.00|' || (public.today() - 5)::text || '|Pago a anular',
  'CP-52: el pago conserva sus datos originales y guarda el motivo recortado'
);

select is(
  (select paid_amount::text || '|' || balance::text || '|' || financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'voidpay')),
  '0.00|550.00|current',
  'CP-52: el saldo vuelve a incluir el pago anulado'
);

-- ==============================================================================
-- CP-53: anulación sin motivo
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.void_payment(%L, %L) $sql$,
    (select id from payments_test_payments where key = 'partial'),
    '   '
  ),
  'P0001',
  'El motivo de anulación es obligatorio (RN-09)',
  'CP-53: la anulación con motivo vacío se rechaza'
);

select throws_ok(
  format(
    $sql$ select public.void_payment(%L, null) $sql$,
    (select id from payments_test_payments where key = 'partial')
  ),
  'P0001',
  'El motivo de anulación es obligatorio (RN-09)',
  'CP-53: la anulación sin motivo se rechaza'
);

-- ==============================================================================
-- CP-54: anulación repetida
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.void_payment(%L, %L) $sql$,
    (select id from payments_test_payments where key = 'voidpay'),
    'Segundo intento'
  ),
  'P0001',
  'El pago ya se encuentra anulado',
  'CP-54: un pago ya anulado no se vuelve a anular'
);

-- ==============================================================================
-- CP-55: anulación de un pago de otro usuario
-- ==============================================================================
select throws_ok(
  format(
    $sql$ select public.void_payment(%L, %L) $sql$,
    (select id from payments_test_payments where key = 'other'),
    'Intento sobre otro usuario'
  ),
  'P0001',
  'Pago no encontrado o no autorizado',
  'CP-55: no se puede anular un pago de otro usuario'
);

-- ==============================================================================
-- CP-56: saldo y estado tras anular
-- ==============================================================================
select is(
  (select active_payments_count::text || '|' || coalesce(latest_active_payment_date::text, '')
   from public.v_loans_overview
   where id = (select id from payments_test_loans where key = 'voidpay')),
  '0|',
  'CP-56: la vista del préstamo ya no cuenta el pago anulado'
);

-- ==============================================================================
-- CP-57: reapertura de un préstamo cancelado
-- ==============================================================================
with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'reopencurrent'),
    400,
    public.today(),
    (select payment_capital from payments_test_ids),
    'Pago total'
  ) as id
)
insert into payments_test_payments select 'reopencurrent', id from ins;

select is(
  (select financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'reopencurrent')),
  'paid',
  'CP-57: el préstamo queda cancelado antes de anular el pago'
);

select lives_ok(
  format(
    $sql$ select public.void_payment(%L, %L) $sql$,
    (select id from payments_test_payments where key = 'reopencurrent'),
    'Pago registrado por error'
  ),
  'CP-57: se anula el pago que había cancelado el préstamo'
);

select is(
  (select balance::text || '|' || financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'reopencurrent')),
  '400.00|current',
  'CP-57: el préstamo cancelado vuelve a vigente'
);

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'reopenoverdue'),
    400,
    public.today(),
    (select payment_capital from payments_test_ids),
    'Pago total'
  ) as id
)
insert into payments_test_payments select 'reopenoverdue', id from ins;

select is(
  (select financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'reopenoverdue')),
  'paid',
  'CP-57: el préstamo vencido queda cancelado antes de anular el pago'
);

select lives_ok(
  format(
    $sql$ select public.void_payment(%L, %L) $sql$,
    (select id from payments_test_payments where key = 'reopenoverdue'),
    'Pago registrado por error'
  ),
  'CP-57: se anula el pago que había cancelado el préstamo vencido'
);

select is(
  (select balance::text || '|' || financial_status
   from public.v_loan_balances
   where id = (select id from payments_test_loans where key = 'reopenoverdue')),
  '400.00|overdue',
  'CP-57: el préstamo cancelado vuelve a vencido según su fecha límite'
);

-- ==============================================================================
-- CP-60, CP-61 y CP-69: historial completo
-- ==============================================================================
with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'history'),
    100,
    public.today() - 10,
    (select payment_capital from payments_test_ids),
    'Cuota uno'
  ) as id
)
insert into payments_test_payments select 'hist_a', id from ins;

with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'history'),
    50,
    public.today() - 5,
    (select payment_capital from payments_test_ids),
    '   '
  ) as id
)
insert into payments_test_payments select 'hist_b', id from ins;

select public.void_payment(
  (select id from payments_test_payments where key = 'hist_b'),
  '  Monto incorrecto  '
);

select is(
  (select count(*)::bigint
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')),
  4::bigint,
  'CP-60: el historial incluye desembolso, pagos y anulación de pago'
);

select is(
  (select string_agg(movement_type || ':' || total, ',' order by movement_type)
   from (
     select movement_type, count(*)::text as total
     from public.v_loan_movements
     where loan_id = (select id from payments_test_loans where key = 'history')
     group by movement_type
   ) t),
  'disbursement:1,payment:2,payment_voided:1',
  'CP-60: el historial distingue los cuatro tipos de movimiento'
);

select is(
  (select string_agg(coalesce(payment_status, 'null') || ':' || total, ',' order by coalesce(payment_status, 'null'))
   from (
     select payment_status, count(*)::text as total
     from public.v_loan_movements
     where loan_id = (select id from payments_test_loans where key = 'history')
     group by payment_status
   ) t),
  'active:1,null:1,voided:2',
  'CP-60: el estado del pago se expone sin mezclarse con el estado financiero'
);

select public.void_payment(
  (select id from payments_test_payments where key = 'hist_a'),
  'Pago duplicado'
);

select public.void_loan(
  (select id from payments_test_loans where key = 'history'),
  'Préstamo cancelado'
);

select is(
  (select count(*)::bigint
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')),
  6::bigint,
  'CP-60: el historial incluye también la anulación del préstamo'
);

select is(
  (select amount::text || '|' || void_reason || '|' || coalesce(payment_status, 'null')
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')
     and movement_type = 'loan_voided'),
  '500.00|Préstamo cancelado|null',
  'CP-60: la anulación del préstamo conserva su monto y motivo'
);

select is(
  (select count(*)::bigint
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')
     and (
       (movement_type in ('payment', 'payment_voided')
        and movement_id in (
          (select id from payments_test_payments where key = 'hist_a'),
          (select id from payments_test_payments where key = 'hist_b')
        ))
       or
       (movement_type in ('disbursement', 'loan_voided')
        and movement_id = (select id from payments_test_loans where key = 'history'))
     )),
  6::bigint,
  'CP-60: cada movimiento expone el id del pago o del préstamo que lo origina'
);

select is(
  (select movement_date::text || '|' || payment_status || '|' || amount::text
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')
     and movement_type = 'payment'
     and movement_id = (select id from payments_test_payments where key = 'hist_b')),
  (public.today() - 5)::text || '|voided|50.00',
  'CP-61: el pago anulado conserva su fecha original'
);

select is(
  (select movement_date::text || '|' || void_reason || '|' || amount::text
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')
     and movement_type = 'payment_voided'
     and movement_id = (select id from payments_test_payments where key = 'hist_b')),
  public.today()::text || '|Monto incorrecto|50.00',
  'CP-61: la anulación muestra su fecha, su motivo y el monto del pago'
);

select is(
  (select count(*)::bigint
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')
     and movement_id = (select id from payments_test_payments where key = 'hist_b')),
  2::bigint,
  'CP-61: un pago anulado se representa con el pago original y su anulación'
);

select ok(
  (select notes is null
   from public.payments
   where id = (select id from payments_test_payments where key = 'hist_b')),
  'CP-69: las notas vacías se guardan como null'
);

select is(
  (select notes
   from public.payments
   where id = (select id from payments_test_payments where key = 'hist_a')),
  'Cuota uno',
  'CP-69: las notas con contenido se conservan'
);

select ok(
  (select notes is null
   from public.v_loan_movements
   where loan_id = (select id from payments_test_loans where key = 'history')
     and movement_type = 'payment'
     and movement_id = (select id from payments_test_payments where key = 'hist_b')),
  'CP-69: el historial expone las notas vacías como null'
);

-- ==============================================================================
-- CP-70: anulación de préstamo con pagos vigentes
-- ==============================================================================
with ins as (
  select public.register_payment(
    (select id from payments_test_loans where key = 'blockloan'),
    10,
    public.today(),
    (select payment_capital from payments_test_ids),
    'Pago vigente'
  ) as id
)
insert into payments_test_payments select 'block', id from ins;

select throws_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from payments_test_loans where key = 'blockloan'),
    'Intento de anulación'
  ),
  'P0001',
  'Un préstamo solo se puede anular si no tiene pagos vigentes. Anule primero sus pagos (RN-14)',
  'CP-70: la anulación con pagos vigentes se rechaza (RN-14)'
);

select public.void_payment(
  (select id from payments_test_payments where key = 'block'),
  'Pago mal registrado'
);

select lives_ok(
  format(
    $sql$ select public.void_loan(%L, %L) $sql$,
    (select id from payments_test_loans where key = 'blockloan'),
    'Sin pagos vigentes'
  ),
  'CP-70: la anulación se permite después de anular los pagos'
);

select is(
  (select l.status || '|' || p.status
   from public.loans l
   join public.payments p on p.loan_id = l.id
   where l.id = (select id from payments_test_loans where key = 'blockloan')),
  'voided|voided',
  'CP-70: el préstamo y su pago quedan anulados sin borrar filas'
);

-- ==============================================================================
-- Estructura de la migración 017
-- ==============================================================================
select has_column(
  'public', 'v_loan_movements', 'movement_id',
  'Migración 017: v_loan_movements expone movement_id'
);

select has_column(
  'public', 'v_loan_movements', 'payment_status',
  'Migración 017: v_loan_movements expone payment_status'
);

select has_column(
  'public', 'payments', 'payment_type_id',
  'Migración 025: payments expone payment_type_id'
);

select has_column(
  'public', 'v_loan_movements', 'payment_type_name',
  'Migración 025: v_loan_movements expone payment_type_name'
);

select ok(
  to_regclass('public.idx_payments_loan_history') is not null,
  'Migración 017: existe el índice del historial de pagos'
);

-- ==============================================================================
-- CP-58: escritura directa en payments
-- CP-59: aislamiento por usuario
-- ==============================================================================
select set_config('test.u1_id', (select u1::text from payments_test_ids), true);
select set_config('test.u2_id', (select u2::text from payments_test_ids), true);
select set_config('test.partial_loan_id', (select id::text from payments_test_loans where key = 'partial'), true);
select set_config('test.partial_payment_id', (select id::text from payments_test_payments where key = 'partial'), true);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from payments_test_ids))::text,
  true
);

set local role authenticated;

select throws_ok(
  $sql$ insert into public.payments (owner_id, loan_id, amount, payment_date, status)
        values (current_setting('test.u1_id')::uuid, current_setting('test.partial_loan_id')::uuid, 10, public.today(), 'active') $sql$,
  '42501',
  'permission denied for table payments',
  'CP-58: el rol authenticated no puede insertar pagos directamente'
);

select throws_ok(
  $sql$ update public.payments set notes = 'Intento de edición'
        where id = current_setting('test.partial_payment_id')::uuid $sql$,
  '42501',
  'permission denied for table payments',
  'CP-58: el rol authenticated no puede actualizar pagos directamente'
);

select throws_ok(
  $sql$ delete from public.payments
        where id = current_setting('test.partial_payment_id')::uuid $sql$,
  '42501',
  'permission denied for table payments',
  'CP-58: el rol authenticated no puede borrar pagos directamente'
);

select is(
  (select count(*)::bigint
   from public.v_loan_movements
   where owner_id is distinct from current_setting('test.u1_id')::uuid),
  0::bigint,
  'CP-59: el usuario 1 no ve movimientos de otros usuarios'
);

select ok(
  (select count(*) from public.v_loan_movements) > 0,
  'CP-59: el usuario 1 ve sus propios movimientos'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.u2_id'))::text,
  true
);

select is(
  (select count(*)::bigint
   from public.v_loan_movements
   where owner_id = current_setting('test.u1_id')::uuid),
  0::bigint,
  'CP-59: el usuario 2 no ve movimientos del usuario 1'
);

select is(
  (select count(*)::bigint from public.v_loan_movements),
  2::bigint,
  'CP-59: el usuario 2 solo ve su desembolso y su pago'
);

select is(
  (select count(*)::bigint
   from public.payments
   where owner_id = current_setting('test.u1_id')::uuid),
  0::bigint,
  'CP-59: el usuario 2 no ve pagos del usuario 1'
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
