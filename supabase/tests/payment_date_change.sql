-- ==============================================================================
-- Pruebas pgTAP de la corrección auditada de fecha de pago (spec 019)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/payment_date_change.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-225, CP-226 y CP-227.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(46);

insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000071', 'fecha-edit-1@example.test'),
  ('00000000-0000-4000-8000-000000000072', 'fecha-edit-2@example.test')
on conflict (id) do nothing;

create temp table pdc_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  percentage uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into pdc_ids
select
  '00000000-0000-4000-8000-000000000071',
  '00000000-0000-4000-8000-000000000072',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table pdc_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table pdc_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table pdc_payments (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config('request.jwt.claims', json_build_object('sub', (select u1 from pdc_ids))::text, true);

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Fechas', (select dni from pdc_ids), '86868686')
  returning id
)
insert into pdc_people select 'ana', id from ins;

-- ==============================================================================
-- edit_target: préstamo activo con un pago de interés que cubre el periodo 1.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    500, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 20, public.today() + 10,
    (select free_payment from pdc_ids), 'Préstamo para editar fecha'
  )
  returning id
)
insert into pdc_loans select 'edit_target', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'edit_target'),
    50,
    public.today() - 15,
    (select payment_interest from pdc_ids),
    'Interés original'
  ) as id
)
insert into pdc_payments select 'edit_pay', id from ins;

-- ==============================================================================
-- paid_loan: préstamo cancelado (capital pagado) con pago de interés.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    100, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from pdc_ids), 'Préstamo cancelado'
  )
  returning id
)
insert into pdc_loans select 'paid_loan', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'paid_loan'),
    10,
    public.today() - 5,
    (select payment_interest from pdc_ids),
    'Interés del préstamo cancelado'
  ) as id
)
insert into pdc_payments select 'paid_pay', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'paid_loan'),
    100,
    public.today() - 2,
    (select payment_capital from pdc_ids),
    'Capital total'
  ) as id
)
insert into pdc_payments select 'paid_cap', id from ins;

-- ==============================================================================
-- rn07_loan: interés adelantado con capital abierto y luego capital pagado.
-- Mover la fecha después del pago de capital supera el interés pendiente.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    100, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from pdc_ids), 'Préstamo para RN-07'
  )
  returning id
)
insert into pdc_loans select 'rn07_loan', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'rn07_loan'),
    15,
    public.today() - 5,
    (select payment_interest from pdc_ids),
    'Interés adelantado'
  ) as id
)
insert into pdc_payments select 'rn07_pay', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'rn07_loan'),
    100,
    public.today() - 3,
    (select payment_capital from pdc_ids),
    'Capital total'
  ) as id
)
insert into pdc_payments select 'rn07_cap', id from ins;

-- ==============================================================================
-- refund_loan: dos pagos de interés, capital pagado y devolución vigente.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    100, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 40, public.today() + 10,
    (select free_payment from pdc_ids), 'Préstamo con devolución'
  )
  returning id
)
insert into pdc_loans select 'refund_loan', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'refund_loan'),
    5,
    public.today() - 35,
    (select payment_interest from pdc_ids),
    'Primer pago de interés'
  ) as id
)
insert into pdc_payments select 'refund_a', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'refund_loan'),
    20,
    public.today() - 30,
    (select payment_interest from pdc_ids),
    'Segundo pago de interés'
  ) as id
)
insert into pdc_payments select 'refund_b', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'refund_loan'),
    100,
    public.today() - 10,
    (select payment_capital from pdc_ids),
    'Capital total'
  ) as id
)
insert into pdc_payments select 'refund_cap', id from ins;

select public.register_interest_refund(
  (select id from pdc_loans where key = 'refund_loan'),
  15,
  public.today() - 5,
  'Devolución del prepagado vigente'
);

-- ==============================================================================
-- void_loan: pago anulado.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    100, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from pdc_ids), 'Préstamo con pago anulado'
  )
  returning id
)
insert into pdc_loans select 'void_loan', id from ins;

with ins as (
  select public.register_payment(
    (select id from pdc_loans where key = 'void_loan'),
    5,
    public.today() - 5,
    (select payment_interest from pdc_ids),
    'Pago que se anulará'
  ) as id
)
insert into pdc_payments select 'voided_pay', id from ins;

select public.void_payment(
  (select id from pdc_payments where key = 'voided_pay'),
  'Pago duplicado'
);

-- ==============================================================================
-- voided_loan: préstamo anulado con un pago activo insertado como prueba
-- sintética (la RPC no permite llegar a este estado con pagos vigentes).
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    100, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from pdc_ids), 'Préstamo anulado'
  )
  returning id
)
insert into pdc_loans select 'voided_loan', id from ins;

select public.void_loan(
  (select id from pdc_loans where key = 'voided_loan'),
  'Préstamo anulado para prueba'
);

insert into public.payments (
  id, owner_id, loan_id, amount, payment_date, payment_type_id,
  payment_type_catalog_type, status, created_at
)
values (
  '00000000-0000-4000-8000-0000000000e1',
  (select u1 from pdc_ids),
  (select id from pdc_loans where key = 'voided_loan'),
  1, public.today() - 5, (select payment_interest from pdc_ids),
  'payment_type', 'active', now()
);

insert into pdc_payments values
  ('voided_loan_pay', '00000000-0000-4000-8000-0000000000e1');

-- ==============================================================================
-- deleted_loan: préstamo anulado y eliminado lógicamente con un pago activo
-- sintético para probar la validación de RN-62.
-- ==============================================================================
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, due_date, payment_modality_id, description
  )
  values (
    (select id from pdc_people where key = 'ana'),
    100, (select pen from pdc_ids), (select percentage from pdc_ids), 10,
    public.today() - 10, public.today() + 20,
    (select free_payment from pdc_ids), 'Préstamo eliminado'
  )
  returning id
)
insert into pdc_loans select 'deleted_loan', id from ins;

select public.void_loan(
  (select id from pdc_loans where key = 'deleted_loan'),
  'Préstamo anulado para eliminar'
);

select public.soft_delete_loan(
  (select id from pdc_loans where key = 'deleted_loan'),
  'Préstamo eliminado para prueba'
);

insert into public.payments (
  id, owner_id, loan_id, amount, payment_date, payment_type_id,
  payment_type_catalog_type, status, created_at
)
values (
  '00000000-0000-4000-8000-0000000000f1',
  (select u1 from pdc_ids),
  (select id from pdc_loans where key = 'deleted_loan'),
  1, public.today() - 5, (select payment_interest from pdc_ids),
  'payment_type', 'active', now()
);

insert into pdc_payments values
  ('deleted_loan_pay', '00000000-0000-4000-8000-0000000000f1');

-- Valores de sesión para usar bajo el rol authenticated.
select set_config('test.pdc_u1', (select u1::text from pdc_ids), true);
select set_config('test.pdc_u2', (select u2::text from pdc_ids), true);
select set_config('test.pdc_edit_target', (select id::text from pdc_loans where key = 'edit_target'), true);
select set_config('test.pdc_paid_loan', (select id::text from pdc_loans where key = 'paid_loan'), true);
select set_config('test.pdc_edit_pay', (select id::text from pdc_payments where key = 'edit_pay'), true);
select set_config('test.pdc_paid_pay', (select id::text from pdc_payments where key = 'paid_pay'), true);
select set_config('test.pdc_refund_a', (select id::text from pdc_payments where key = 'refund_a'), true);
select set_config('test.pdc_rn07_pay', (select id::text from pdc_payments where key = 'rn07_pay'), true);
select set_config('test.pdc_refund_cap', (select id::text from pdc_payments where key = 'refund_cap'), true);
select set_config('test.pdc_voided_pay', (select id::text from pdc_payments where key = 'voided_pay'), true);
select set_config('test.pdc_voided_loan_pay', (select id::text from pdc_payments where key = 'voided_loan_pay'), true);
select set_config('test.pdc_deleted_loan_pay', (select id::text from pdc_payments where key = 'deleted_loan_pay'), true);
select set_config('test.pdc_interest_type', (select payment_interest::text from pdc_ids), true);

set local role authenticated;

-- ==============================================================================
-- Contrato de la RPC
-- ==============================================================================
select has_function(
  'public',
  'update_payment_date',
  array['uuid', 'date', 'text'],
  'CP-225: existe update_payment_date(uuid, date, text)'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.update_payment_date(uuid,date,text)',
    'execute'
  ),
  'CP-227: authenticated puede ejecutar update_payment_date'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.update_payment_date(uuid,date,text)',
    'execute'
  ),
  'CP-227: anon no puede ejecutar update_payment_date'
);

-- ==============================================================================
-- CP-226: rechazos de validación y rollback sin cambios ni auditoría
-- ==============================================================================
select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 13, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    '   '
  ),
  'P0001',
  'El motivo del cambio de fecha es obligatorio (RN-09)',
  'CP-226: motivo vacío se rechaza'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, null, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    'Motivo válido'
  ),
  'P0001',
  'La fecha de pago es obligatoria',
  'CP-226: fecha nula se rechaza'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 15, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    'Motivo válido'
  ),
  'P0001',
  'La nueva fecha debe ser diferente a la fecha actual',
  'CP-226: fecha igual a la actual se rechaza'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 21, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    'Motivo válido'
  ),
  'P0001',
  'La fecha de pago no puede ser anterior a la fecha de desembolso (RN-11)',
  'CP-226: fecha anterior al desembolso se rechaza (RN-11)'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() + 1, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    'Motivo válido'
  ),
  'P0001',
  'La fecha de pago no puede ser futura (RN-38)',
  'CP-226: fecha futura se rechaza (RN-38)'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 2, %L)',
    current_setting('test.pdc_rn07_pay')::uuid,
    'Intento fuera de RN-07'
  ),
  'P0001',
  'El monto del pago supera el interés pendiente a la nueva fecha (RN-07)',
  'CP-226: la nueva fecha no puede invalidar el pago según RN-07 v4'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 1, %L)',
    current_setting('test.pdc_refund_a')::uuid,
    'Intento que deja devolución sin respaldo'
  ),
  'P0001',
  'El cambio de fecha deja devoluciones de interés prepagado sin respaldo (RN-54)',
  'CP-226: la nueva fecha no puede dejar devoluciones vigentes sin respaldo'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 12, %L)',
    current_setting('test.pdc_refund_cap')::uuid,
    'Intento sobre pago de capital'
  ),
  'P0001',
  'Solo se puede corregir la fecha de un pago de interés (RN-09)',
  'CP-226: un pago de capital no se puede editar'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 4, %L)',
    current_setting('test.pdc_voided_pay')::uuid,
    'Intento sobre pago anulado'
  ),
  'P0001',
  'El pago está anulado y no se puede editar (RN-09)',
  'CP-226: un pago anulado no se puede editar'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 4, %L)',
    current_setting('test.pdc_voided_loan_pay')::uuid,
    'Intento sobre préstamo anulado'
  ),
  'P0001',
  'No se puede corregir la fecha en un préstamo anulado (RN-09)',
  'CP-226: un préstamo anulado no admite corregir la fecha'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 4, %L)',
    current_setting('test.pdc_deleted_loan_pay')::uuid,
    'Intento sobre préstamo eliminado'
  ),
  'P0001',
  'No se puede corregir la fecha en un préstamo eliminado (RN-09)',
  'CP-226: un préstamo eliminado no admite corregir la fecha'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 13, %L)',
    '00000000-0000-4000-8000-0000000000ff'::uuid,
    'Pago inexistente'
  ),
  'P0001',
  'Pago no encontrado o no autorizado',
  'CP-226: un pago inexistente se rechaza'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.pdc_u2'))::text, true);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 13, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    'Intento de otro usuario'
  ),
  'P0001',
  'Pago no encontrado o no autorizado',
  'CP-227: otro usuario no puede corregir un pago ajeno'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.pdc_u1'))::text, true);

select is(
  (select count(*)::text from public.payment_date_changes),
  '0',
  'CP-226: los rechazos no dejan filas de auditoría'
);

select is(
  (
    select concat_ws(
      '|',
      (select payment_date from public.payments where id = current_setting('test.pdc_edit_pay')::uuid),
      (select payment_date from public.payments where id = current_setting('test.pdc_rn07_pay')::uuid),
      (select payment_date from public.payments where id = current_setting('test.pdc_refund_a')::uuid)
    )
  ),
  concat_ws('|', public.today() - 15, public.today() - 5, public.today() - 35),
  'CP-226: los rechazos conservan las fechas originales (rollback total)'
);

-- ==============================================================================
-- CP-225: corrección exitosa, auditoría e historial
-- ==============================================================================
select lives_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 12, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    '  Error de tipeo en la fecha  '
  ),
  'CP-225: se corrige la fecha de un pago de interés de un préstamo activo'
);

select is(
  (
    select concat_ws(
      '|',
      payment_date,
      amount,
      payment_type_id,
      notes,
      status,
      loan_id
    )
    from public.payments
    where id = current_setting('test.pdc_edit_pay')::uuid
  ),
  concat_ws(
    '|',
    public.today() - 12,
    '50.00',
    current_setting('test.pdc_interest_type'),
    'Interés original',
    'active',
    current_setting('test.pdc_edit_target')
  ),
  'CP-225: el pago cambia solo payment_date y conserva monto, tipo, notas, estado y préstamo'
);

select is(
  (
    select concat_ws(
      '|',
      previous_date,
      new_date,
      reason,
      changed_by,
      changed_by_email
    )
    from public.payment_date_changes
    where payment_id = current_setting('test.pdc_edit_pay')::uuid
  ),
  concat_ws(
    '|',
    public.today() - 15,
    public.today() - 12,
    'Error de tipeo en la fecha',
    current_setting('test.pdc_u1'),
    'fecha-edit-1@example.test'
  ),
  'CP-225: la auditoría registra fecha anterior, fecha nueva, motivo, usuario y correo'
);

select is(
  (
    select count(*)::text
    from public.payment_date_changes
    where payment_id = current_setting('test.pdc_edit_pay')::uuid
  ),
  '1',
  'CP-225: se inserta una sola fila de auditoría para el pago'
);

select ok(
  (
    select
      m.movement_type = 'payment_date_changed'
      and m.movement_date = (timezone('America/Lima', ch.changed_at))::date
      and m.amount is null
      and m.notes = ch.reason
      and m.previous_payment_date = ch.previous_date
      and m.new_payment_date = ch.new_date
      and m.changed_by_email = ch.changed_by_email
      and m.payment_type_name = (
        select c.name from public.catalogs c
        where c.id = current_setting('test.pdc_interest_type')::uuid
      )
      and m.created_at = ch.changed_at
      and m.movement_id = ch.id
      and m.owner_id = ch.owner_id
    from public.v_loan_movements m
    join public.payment_date_changes ch on ch.id = m.movement_id
    where m.movement_type = 'payment_date_changed'
      and m.loan_id = current_setting('test.pdc_edit_target')::uuid
  ),
  'CP-225: el historial agrega la fila de cambio con motivo, fechas, usuario y timestamp (America/Lima)'
);

select is(
  (
    select movement_date::text
    from public.v_loan_movements
    where movement_type = 'payment'
      and movement_id = current_setting('test.pdc_edit_pay')::uuid
  ),
  (public.today() - 12)::text,
  'CP-225: el movimiento de pago existente refleja la nueva fecha'
);

select is(
  (
    select concat_ws('|', payment_id, payment_date)
    from public.v_loan_interest_periods
    where loan_id = current_setting('test.pdc_edit_target')::uuid
      and period_index = 1
  ),
  concat_ws(
    '|',
    current_setting('test.pdc_edit_pay'),
    (public.today() - 12)::text
  ),
  'CP-225: el cronograma muestra la fecha de pago corregida'
);

-- Préstamo cancelado: se permite corregir si el pago sigue siendo válido antes
-- del pago de capital.
select lives_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 8, %L)',
    current_setting('test.pdc_paid_pay')::uuid,
    'Corrección en préstamo cancelado'
  ),
  'CP-225: se corrige la fecha en un préstamo cancelado (capital pagado)'
);

select is(
  (
    select concat_ws('|', previous_date, new_date, reason)
    from public.payment_date_changes
    where payment_id = current_setting('test.pdc_paid_pay')::uuid
  ),
  concat_ws('|', public.today() - 5, public.today() - 8, 'Corrección en préstamo cancelado'),
  'CP-225: la auditoría del préstamo cancelado archiva las fechas y el motivo'
);

select is(
  (
    select financial_status
    from public.v_loan_balances
    where id = current_setting('test.pdc_paid_loan')::uuid
  ),
  'paid',
  'CP-225: el préstamo cancelado conserva su estado financiero'
);

select is(
  (
    select count(*)::text
    from public.v_loan_movements
    where loan_id = current_setting('test.pdc_paid_loan')::uuid
      and movement_type = 'payment_date_changed'
  ),
  '1',
  'CP-225: el historial del préstamo cancelado muestra el cambio de fecha'
);

-- Con devolución vigente, un cambio que mantiene el respaldo se permite.
select lives_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 32, %L)',
    current_setting('test.pdc_refund_a')::uuid,
    'Ajuste dentro del respaldo'
  ),
  'CP-225: se permite un cambio de fecha que mantiene respaldadas las devoluciones'
);

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 1, %L)',
    current_setting('test.pdc_refund_a')::uuid,
    'Intento posterior al respaldo'
  ),
  'P0001',
  'El cambio de fecha deja devoluciones de interés prepagado sin respaldo (RN-54)',
  'CP-226: se rechaza mover el pago después de una devolución vigente'
);

select is(
  (
    select concat_ws(
      '|',
      (select payment_date from public.payments where id = current_setting('test.pdc_refund_a')::uuid),
      (select count(*) from public.payment_date_changes where payment_id = current_setting('test.pdc_refund_a')::uuid)
    )
  ),
  concat_ws('|', (public.today() - 32)::text, '1'),
  'CP-226: el rechazo por RN-54 conserva la fecha y no agrega auditoría'
);

-- Fechas de movimientos ajenas al cambio sin columnas de auditoría.
select ok(
  (
    select previous_payment_date is null
      and new_payment_date is null
      and changed_by_email is null
    from public.v_loan_movements
    where movement_type = 'payment'
      and movement_id = current_setting('test.pdc_edit_pay')::uuid
  ),
  'CP-225: los demás movimientos no exponen datos de auditoría de fecha'
);

-- ==============================================================================
-- CP-226: el trigger bloquea cambios de payment_date fuera de la RPC
-- ==============================================================================
reset role;

select throws_ok(
  format(
    'update public.payments set payment_date = public.today() - 13 where id = %L',
    current_setting('test.pdc_edit_pay')::uuid
  ),
  'P0001',
  'No está permitido modificar la fecha de un pago fuera de la corrección autorizada (RN-09)',
  'CP-226: el trigger bloquea payment_date fuera de update_payment_date'
);

select throws_ok(
  format(
    'update public.payments set notes = %L where id = %L',
    'Intento de edición',
    current_setting('test.pdc_edit_pay')::uuid
  ),
  'P0001',
  'No está permitido modificar los datos originales de un pago registrado',
  'CP-226: el trigger sigue bloqueando los demás campos del pago'
);

select is(
  (
    select payment_date::text
    from public.payments
    where id = current_setting('test.pdc_edit_pay')::uuid
  ),
  (public.today() - 12)::text,
  'CP-226: el bloqueo del trigger no altera la fecha'
);

-- ==============================================================================
-- CP-227: RLS y permisos de la auditoría
-- ==============================================================================
set local role authenticated;

select is(
  (select count(*)::text from public.payment_date_changes),
  '3',
  'CP-227: el propietario lee sus tres filas de auditoría'
);

select throws_ok(
  format(
    $sql$ insert into public.payment_date_changes (
            owner_id, loan_id, payment_id, previous_date, new_date, reason,
            changed_by, changed_by_email
          ) values (
            %L, %L, %L, public.today() - 15, public.today() - 12, 'Inserción directa',
            %L, 'fecha-edit-1@example.test'
          ) $sql$,
    current_setting('test.pdc_u1')::uuid,
    current_setting('test.pdc_edit_target')::uuid,
    current_setting('test.pdc_edit_pay')::uuid,
    current_setting('test.pdc_u1')::uuid
  ),
  '42501',
  'permission denied for table payment_date_changes',
  'CP-227: authenticated no puede insertar auditoría directamente'
);

select throws_ok(
  format(
    'update public.payment_date_changes set reason = %L where payment_id = %L',
    'Edición directa',
    current_setting('test.pdc_edit_pay')::uuid
  ),
  '42501',
  'permission denied for table payment_date_changes',
  'CP-227: authenticated no puede actualizar auditoría directamente'
);

select throws_ok(
  format(
    'delete from public.payment_date_changes where payment_id = %L',
    current_setting('test.pdc_edit_pay')::uuid
  ),
  '42501',
  'permission denied for table payment_date_changes',
  'CP-227: authenticated no puede borrar auditoría directamente'
);

select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.pdc_u2'))::text, true);

select is(
  (select count(*)::text from public.payment_date_changes),
  '0',
  'CP-227: otro usuario no ve la auditoría ajena'
);

select is(
  (select count(*)::text from public.v_loan_movements where movement_type = 'payment_date_changed'),
  '0',
  'CP-227: otro usuario no ve movimientos de auditoría en el historial ajeno'
);

reset role;

select ok(
  not has_table_privilege('anon', 'public.payment_date_changes', 'select'),
  'CP-227: anon no tiene acceso de lectura a payment_date_changes'
);

select ok(
  has_table_privilege('authenticated', 'public.payment_date_changes', 'select'),
  'CP-227: authenticated tiene solo lectura sobre payment_date_changes'
);

set local role anon;

select throws_ok(
  format(
    'select public.update_payment_date(%L, public.today() - 13, %L)',
    current_setting('test.pdc_edit_pay')::uuid,
    'Intento anónimo'
  ),
  '42501',
  'permission denied for function update_payment_date',
  'CP-227: anon no puede ejecutar update_payment_date'
);

reset role;

select is(
  (select count(*)::text from public.payment_date_changes),
  '3',
  'CP-227: los intentos directos no alteran la auditoría'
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
