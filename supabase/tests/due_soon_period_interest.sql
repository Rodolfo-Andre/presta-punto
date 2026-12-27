-- ==============================================================================
-- Pruebas pgTAP de alertas de vencimiento con interés pendiente (spec 018)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/due_soon_period_interest.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-220 a CP-222.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(13);

-- ==============================================================================
-- Preparación: usuario, catálogos, persona y tablas temporales
-- ==============================================================================
insert into auth.users (id, email)
values ('00000000-0000-4000-8000-000000000051', 'alertas-1@example.test')
on conflict (id) do nothing;

create temp table alert_test_ids (
  u1 uuid not null,
  pen uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into alert_test_ids
select
  '00000000-0000-4000-8000-000000000051',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table alert_test_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table alert_test_loans (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from alert_test_ids))::text,
  true
);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Alertas', (select dni from alert_test_ids), '76767676')
  returning id
)
insert into alert_test_people select 'ana', id from ins;

-- ==============================================================================
-- Préstamos de prueba. El desembolso se calcula para que el próximo cierre
-- quede dentro de los próximos 7 días sin depender de la fecha de ejecución.
-- ==============================================================================
-- CP-220: interés pagado, capital pendiente y próximo cierre dentro de 7 días.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from alert_test_people where key = 'ana'),
    500, (select pen from alert_test_ids), 10,
    ((public.today() + 5) - interval '1 month')::date,
    (select free_payment from alert_test_ids), 'Por vencer con interés pagado'
  )
  returning id
)
insert into alert_test_loans select 'paid_soon', id from ins;

-- CP-221: interés pendiente y próximo cierre dentro de 7 días.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from alert_test_people where key = 'ana'),
    800, (select pen from alert_test_ids), 10,
    ((public.today() + 5) - interval '1 month')::date,
    (select free_payment from alert_test_ids), 'Por vencer con interés pendiente'
  )
  returning id
)
insert into alert_test_loans select 'pending_soon', id from ins;

-- CP-222: vencido con interés pendiente.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from alert_test_people where key = 'ana'),
    1000, (select pen from alert_test_ids), 10,
    public.today() - 40,
    (select free_payment from alert_test_ids), 'Vencido con interés pendiente'
  )
  returning id
)
insert into alert_test_loans select 'overdue_open', id from ins;

-- CP-222: vencido por fecha límite, con todo el interés pagado.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from alert_test_people where key = 'ana'),
    600, (select pen from alert_test_ids), 10,
    public.today() - 40, public.today() - 5,
    (select free_payment from alert_test_ids), 'Vencido sin interés pendiente'
  )
  returning id
)
insert into alert_test_loans select 'overdue_paid', id from ins;

-- CP-222: tasa 0 % con próximo cierre dentro de 7 días.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from alert_test_people where key = 'ana'),
    700, (select pen from alert_test_ids), 0,
    ((public.today() + 5) - interval '1 month')::date,
    (select free_payment from alert_test_ids), 'Tasa cero por vencer'
  )
  returning id
)
insert into alert_test_loans select 'zero_soon', id from ins;

-- CP-222: tasa 0 % vencida por fecha límite.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from alert_test_people where key = 'ana'),
    400, (select pen from alert_test_ids), 0,
    public.today() - 40, public.today() - 5,
    (select free_payment from alert_test_ids), 'Tasa cero vencida'
  )
  returning id
)
insert into alert_test_loans select 'zero_overdue', id from ins;

-- ==============================================================================
-- CP-220: interés pagado y capital pendiente sin alerta; al anular vuelve
-- ==============================================================================
select is(
  (select alert_type || '|' || period_interest::text || '|'
          || (days between 1 and 7)::text
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'paid_soon')),
  'due_soon|50.00|true',
  'CP-220: con interés pendiente y cierre próximo se mantiene la alerta por vencer'
);

select public.register_payment(
  (select id from alert_test_loans where key = 'paid_soon'),
  (
    select s.interest_outstanding
    from public.fn_loan_interest_summary(
      (select id from alert_test_loans where key = 'paid_soon')
    ) s
  ),
  public.today(),
  (select payment_interest from alert_test_ids),
  'Pago total de interés'
);

select is(
  (select count(*)::bigint
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'paid_soon')),
  0::bigint,
  'CP-220: con el interés del periodo pagado no se genera alerta por vencer'
);

select is(
  (select financial_status || '|' || balance::text || '|' || interest_outstanding::text
   from public.v_loans_overview
   where id = (select id from alert_test_loans where key = 'paid_soon')),
  'current|500.00|0.00',
  'CP-220: el préstamo sigue vigente con capital pendiente y sin interés pendiente'
);

select public.void_payment(
  (
    select id
    from public.payments
    where loan_id = (select id from alert_test_loans where key = 'paid_soon')
      and status = 'active'
    limit 1
  ),
  'Prueba de anulación'
);

select is(
  (select alert_type || '|' || period_interest::text
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'paid_soon')),
  'due_soon|50.00',
  'CP-220: al anular el pago vuelve la alerta por vencer con su interés'
);

-- ==============================================================================
-- CP-221: interés pendiente y próximo cierre dentro de 7 días
-- ==============================================================================
select is(
  (select alert_type || '|' || period_interest::text
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'pending_soon')),
  'due_soon|80.00',
  'CP-221: la alerta por vencer muestra el interés pendiente del periodo'
);

select is(
  (select days between 1 and 7
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'pending_soon')),
  true,
  'CP-221: la alerta por vencer conserva los días hasta el próximo cierre'
);

-- ==============================================================================
-- CP-222: vencidos y tasa 0 % sin interés pendiente
-- ==============================================================================
select is(
  (select alert_type || '|' || period_interest::text || '|' || (days > 0)::text
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'overdue_open')),
  'overdue|100.00|true',
  'CP-222: el préstamo vencido con interés pendiente mantiene su alerta'
);

select public.register_payment(
  (select id from alert_test_loans where key = 'overdue_paid'),
  (
    select s.interest_outstanding
    from public.fn_loan_interest_summary(
      (select id from alert_test_loans where key = 'overdue_paid')
    ) s
  ),
  public.today(),
  (select payment_interest from alert_test_ids),
  'Pago total de interés'
);

select is(
  (select financial_status || '|' || balance::text || '|' || interest_outstanding::text
          || '|' || (overdue_days > 0)::text
   from public.v_loans_overview
   where id = (select id from alert_test_loans where key = 'overdue_paid')),
  'overdue|600.00|0.00|true',
  'CP-222: el vencido sin interés pendiente conserva estado financiero y saldo de capital'
);

select is(
  (select count(*)::bigint
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'overdue_paid')),
  0::bigint,
  'CP-222: un préstamo vencido sin interés pendiente no genera alerta'
);

select is(
  (select balance::text || '|' || interest_outstanding::text || '|'
          || (days_to_due between 1 and 7)::text
   from public.v_loans_overview
   where id = (select id from alert_test_loans where key = 'zero_soon')),
  '700.00|0.00|true',
  'CP-222: el préstamo con tasa 0 % tiene saldo de capital y cierre próximo'
);

select is(
  (select count(*)::bigint
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'zero_soon')),
  0::bigint,
  'CP-222: la tasa 0 % con cierre próximo no genera alerta por vencer'
);

select is(
  (select financial_status || '|' || (overdue_days > 0)::text || '|' || interest_outstanding::text
   from public.v_loans_overview
   where id = (select id from alert_test_loans where key = 'zero_overdue')),
  'overdue|true|0.00',
  'CP-222: el préstamo con tasa 0 % vencido conserva su estado sin interés pendiente'
);

select is(
  (select count(*)::bigint
   from public.v_loan_alerts
   where loan_id = (select id from alert_test_loans where key = 'zero_overdue')),
  0::bigint,
  'CP-222: la tasa 0 % vencida tampoco genera alerta'
);

select * from finish();
rollback;
