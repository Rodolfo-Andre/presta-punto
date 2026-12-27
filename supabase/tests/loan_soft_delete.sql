-- ==============================================================================
-- Pruebas pgTAP de eliminación lógica de préstamos anulados (spec 017)
--
-- Ejecutar en el proyecto de DESARROLLO con psql:
--   psql "$SUPABASE_DB_URL" -f supabase/tests/loan_soft_delete.sql
--
-- Todo ocurre dentro de begin ... rollback: no deja datos.
-- Cobertura: CP-210 a CP-219.
-- ==============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(41);

-- ==============================================================================
-- Preparación: usuarios, catálogos, personas y tablas temporales
-- ==============================================================================
insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000051', 'eliminar-1@example.test'),
  ('00000000-0000-4000-8000-000000000052', 'eliminar-2@example.test')
on conflict (id) do nothing;

create temp table soft_ids (
  u1 uuid not null,
  u2 uuid not null,
  pen uuid not null,
  percentage uuid not null,
  free_payment uuid not null,
  dni uuid not null,
  payment_capital uuid not null,
  payment_interest uuid not null
) on commit drop;

insert into soft_ids
select
  '00000000-0000-4000-8000-000000000051',
  '00000000-0000-4000-8000-000000000052',
  (select id from public.catalogs where type = 'currency' and code = 'PEN' and owner_id is null),
  (select id from public.catalogs where type = 'interest_type' and code = 'percentage' and owner_id is null),
  (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment' and owner_id is null),
  (select id from public.catalogs where type = 'document_type' and code = 'DNI' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital' and owner_id is null),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest' and owner_id is null);

create temp table soft_people (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table soft_catalogs (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table soft_loans (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table soft_payments (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table soft_refunds (
  key text primary key,
  id uuid not null
) on commit drop;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from soft_ids))::text,
  true
);

select set_config('soft.u1', (select u1::text from soft_ids), true);
select set_config('soft.u2', (select u2::text from soft_ids), true);

-- Moneda propia del usuario 1, usada solo por el préstamo a eliminar.
with ins as (
  insert into public.catalogs (type, code, name, sort_order, metadata)
  values ('currency', 'XSA', 'Moneda de eliminación', 10, '{"symbol":"XSA"}'::jsonb)
  returning id
)
insert into soft_catalogs select 'custom_currency', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Ana', 'Activa', (select dni from soft_ids), '75757575')
  returning id
)
insert into soft_people select 'ana', id from ins;

with ins as (
  insert into public.people (first_name, last_name, document_type_id, document_number)
  values ('Beto', 'Eliminable', (select dni from soft_ids), '76767676')
  returning id
)
insert into soft_people select 'beto', id from ins;

-- Préstamo activo: no se puede eliminar (CP-210).
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from soft_people where key = 'ana'),
    500, (select pen from soft_ids), (select percentage from soft_ids), 10,
    public.today() - 10,
    (select free_payment from soft_ids), 'Préstamo activo'
  )
  returning id
)
insert into soft_loans select 'active', id from ins;

-- Préstamo anulado con pagos, devoluciones y beneficiarios conservados.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from soft_people where key = 'beto'),
    1000, (select id from soft_catalogs where key = 'custom_currency'),
    (select percentage from soft_ids), 10,
    public.today() - 10,
    (select free_payment from soft_ids), 'Préstamo anulado a eliminar'
  )
  returning id
)
insert into soft_loans select 'target', id from ins;

with ins as (
  insert into public.payments (
    owner_id, loan_id, amount, payment_date, payment_type_id,
    notes, status, void_reason, voided_at
  )
  values (
    (select u1 from soft_ids),
    (select id from soft_loans where key = 'target'),
    100,
    public.today() - 5,
    (select payment_interest from soft_ids),
    'Pago anulado conservado',
    'voided',
    'Anulado para prueba',
    now()
  )
  returning id
)
insert into soft_payments select 'target_payment', id from ins;

with ins as (
  insert into public.loan_refunds (
    owner_id, loan_id, amount, refund_date, reason,
    status, void_reason, voided_at
  )
  values (
    (select u1 from soft_ids),
    (select id from soft_loans where key = 'target'),
    10,
    public.today() - 3,
    'Devolución conservada',
    'voided',
    'Anulada para prueba',
    now()
  )
  returning id
)
insert into soft_refunds select 'target_refund', id from ins;

insert into public.loan_beneficiaries (owner_id, loan_id, person_id, amount)
values (
  (select u1 from soft_ids),
  (select id from soft_loans where key = 'target'),
  (select id from soft_people where key = 'ana'),
  1000
);

select public.void_loan(
  (select id from soft_loans where key = 'target'),
  'Préstamo anulado para eliminar'
);

-- Segundo préstamo anulado para intentos ajenos y de trigger.
with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description
  )
  values (
    (select id from soft_people where key = 'ana'),
    200, (select pen from soft_ids), (select percentage from soft_ids), 10,
    public.today() - 5,
    (select free_payment from soft_ids), 'Otro préstamo anulado'
  )
  returning id
)
insert into soft_loans select 'other', id from ins;

select public.void_loan(
  (select id from soft_loans where key = 'other'),
  'Anulado para pruebas de permisos'
);

select set_config(
  'soft.active_loan',
  (select id::text from soft_loans where key = 'active'),
  true
);
select set_config(
  'soft.target_loan',
  (select id::text from soft_loans where key = 'target'),
  true
);
select set_config(
  'soft.other_loan',
  (select id::text from soft_loans where key = 'other'),
  true
);

-- ==============================================================================
-- CP-210: rechazo en préstamo activo
-- ==============================================================================
select throws_ok(
  format(
    'select public.soft_delete_loan(%L, %L)',
    (select id from soft_loans where key = 'active'),
    'Intento sobre activo'
  ),
  'P0001',
  'Solo se puede eliminar un préstamo anulado (RN-57)',
  'CP-210: no se elimina un préstamo activo'
);

select is(
  (select (deleted_at is null and deleted_reason is null)::text
   from public.loans
   where id = (select id from soft_loans where key = 'active')),
  'true',
  'CP-210: el préstamo activo queda sin campos de eliminación'
);

-- ==============================================================================
-- CP-211: motivo vacío o solo con espacios
-- ==============================================================================
select throws_ok(
  format(
    'select public.soft_delete_loan(%L, %L)',
    (select id from soft_loans where key = 'target'),
    '   '
  ),
  'P0001',
  'El motivo de eliminación es obligatorio (RN-57)',
  'CP-211: el motivo vacío se rechaza'
);

select is(
  (select (deleted_at is null)::text
   from public.loans
   where id = (select id from soft_loans where key = 'target')),
  'true',
  'CP-211: el rechazo no marca fecha de eliminación'
);

-- ==============================================================================
-- Línea base previa a la eliminación (CP-214 y CP-215)
-- ==============================================================================
select is(
  (select count(*)::bigint
   from public.v_loans_overview
   where id = (select id from soft_loans where key = 'target')),
  1::bigint,
  'CP-214: el préstamo anulado figura en el listado antes de eliminarse'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from soft_loans where key = 'target')),
  1::bigint,
  'CP-214: el préstamo anulado aparece en beneficiarios antes de eliminarse'
);

select is(
  (select loans_count
   from public.get_catalog_usage((select id from soft_catalogs where key = 'custom_currency'))),
  1::bigint,
  'CP-215: la moneda cuenta el préstamo antes de eliminarse'
);

select throws_ok(
  format(
    'update public.catalogs set is_active = false where id = %L',
    (select id from soft_catalogs where key = 'custom_currency')
  ),
  'P0001',
  'No se puede desactivar: el catálogo está en uso por 1 préstamos y 0 personas',
  'CP-215: un préstamo visible impide desactivar su moneda'
);

-- ==============================================================================
-- CP-212: éxito en préstamo anulado
-- ==============================================================================
select is(
  public.soft_delete_loan(
    (select id from soft_loans where key = 'target'),
    '  Registro duplicado  '
  ),
  true,
  'CP-212: la eliminación lógica del préstamo anulado devuelve true'
);

select is(
  (select deleted_reason || '|' || (deleted_at is not null)::text
          || '|' || (updated_at >= created_at)::text
   from public.loans
   where id = (select id from soft_loans where key = 'target')),
  'Registro duplicado|true|true',
  'CP-212: fija deleted_at y el motivo recortado'
);

select is(
  (select status || '|' || void_reason || '|' || (voided_at is not null)::text
   from public.loans
   where id = (select id from soft_loans where key = 'target')),
  'voided|Préstamo anulado para eliminar|true',
  'CP-212: conserva el estado anulado y sus datos de anulación'
);

-- ==============================================================================
-- CP-213: fila y datos históricos conservados
-- ==============================================================================
select is(
  (select count(*)::bigint
   from public.loans
   where id = (select id from soft_loans where key = 'target')),
  1::bigint,
  'CP-213: la fila de loans permanece en la base de datos'
);

select is(
  (select count(*)::bigint || '|' || max(status) || '|' || max(void_reason)
   from public.payments
   where loan_id = (select id from soft_loans where key = 'target')),
  '1|voided|Anulado para prueba',
  'CP-213: los pagos anulados se conservan intactos'
);

select is(
  (select count(*)::bigint || '|' || max(status) || '|' || max(void_reason)
          || '|' || max(amount)::text
   from public.loan_refunds
   where loan_id = (select id from soft_loans where key = 'target')),
  '1|voided|Anulada para prueba|10.00',
  'CP-213: las devoluciones anuladas se conservan intactas'
);

select is(
  (select count(*)::bigint || '|' || max(amount)::text
   from public.loan_beneficiaries
   where loan_id = (select id from soft_loans where key = 'target')),
  '1|1000.00',
  'CP-213: los beneficiarios se conservan intactos'
);

-- ==============================================================================
-- CP-214: exclusión de vistas, reportes, alertas y beneficiarios
-- ==============================================================================
select is(
  (select count(*)::bigint
   from public.v_loans_overview
   where id = (select id from soft_loans where key = 'target')),
  0::bigint,
  'CP-214: el préstamo eliminado no aparece en v_loans_overview'
);

select is(
  (select count(*)::bigint
   from public.v_report_loans
   where id = (select id from soft_loans where key = 'target')),
  0::bigint,
  'CP-214: el préstamo eliminado no aparece en v_report_loans'
);

select is(
  (select count(*)::bigint
   from public.v_loan_alerts
   where loan_id = (select id from soft_loans where key = 'target')),
  0::bigint,
  'CP-214: el préstamo eliminado no aparece en alertas'
);

select is(
  (select count(*)::bigint
   from public.v_loan_beneficiary_balances
   where loan_id = (select id from soft_loans where key = 'target')),
  0::bigint,
  'CP-214: el préstamo eliminado no aparece en beneficiarios del detalle'
);

select is(
  (select count(*)::bigint
   from public.v_report_beneficiaries
   where loan_id = (select id from soft_loans where key = 'target')),
  0::bigint,
  'CP-214: el préstamo eliminado no aparece en reportes de beneficiarios'
);

select is(
  (select count(*)::bigint
   from public.v_report_currencies
   where currency_id = (select id from soft_catalogs where key = 'custom_currency')),
  0::bigint,
  'CP-214: la moneda del préstamo eliminado no aparece en reportes'
);

-- ==============================================================================
-- CP-215: uso de catálogos y desactivación
-- ==============================================================================
select is(
  (select loans_count
   from public.get_catalog_usage((select id from soft_catalogs where key = 'custom_currency'))),
  0::bigint,
  'CP-215: get_catalog_usage no cuenta el préstamo eliminado'
);

select lives_ok(
  format(
    'update public.catalogs set is_active = false where id = %L',
    (select id from soft_catalogs where key = 'custom_currency')
  ),
  'CP-215: la moneda sin préstamos visibles se puede desactivar'
);

select is(
  (select is_active::text
   from public.catalogs
   where id = (select id from soft_catalogs where key = 'custom_currency')),
  'false',
  'CP-215: la moneda queda desactivada tras eliminar el único préstamo'
);

-- ==============================================================================
-- CP-216: segundo intento de eliminación
-- ==============================================================================
select throws_ok(
  format(
    'select public.soft_delete_loan(%L, %L)',
    (select id from soft_loans where key = 'target'),
    'Segundo intento'
  ),
  'P0001',
  'El préstamo ya se encuentra eliminado',
  'CP-216: no se elimina dos veces el mismo préstamo'
);

select is(
  (select deleted_reason
   from public.loans
   where id = (select id from soft_loans where key = 'target')),
  'Registro duplicado',
  'CP-216: el segundo intento no modifica el motivo'
);

-- ==============================================================================
-- CP-217: usuario ajeno y sesión anónima
-- ==============================================================================
select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from soft_ids))::text,
  true
);

set local role authenticated;

select throws_ok(
  format(
    'select public.soft_delete_loan(%L, %L)',
    current_setting('soft.other_loan')::uuid,
    'Intento de otro usuario'
  ),
  'P0001',
  'Préstamo no encontrado o no autorizado',
  'CP-217: un usuario ajeno no puede eliminar el préstamo'
);

reset role;

set local role anon;

select throws_ok(
  format(
    'select public.soft_delete_loan(%L, %L)',
    current_setting('soft.other_loan')::uuid,
    'Intento anónimo'
  ),
  '42501',
  'permission denied for function soft_delete_loan',
  'CP-217: una sesión anónima no puede ejecutar la RPC'
);

reset role;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u1 from soft_ids))::text,
  true
);

select is(
  (select (deleted_at is null and deleted_reason is null)::text
   from public.loans
   where id = (select id from soft_loans where key = 'other')),
  'true',
  'CP-217: los intentos rechazados no modifican el préstamo'
);

-- ==============================================================================
-- CP-218: triggers de edición, restauración y alta
-- ==============================================================================
select throws_ok(
  format(
    'update public.loans set deleted_at = null, deleted_reason = null where id = %L',
    (select id from soft_loans where key = 'target')
  ),
  'P0001',
  'Un préstamo eliminado no puede modificarse ni restaurarse (RN-57)',
  'CP-218: no se restaura un préstamo eliminado'
);

select throws_ok(
  format(
    'update public.loans set description = %L where id = %L',
    'Intento de edición',
    (select id from soft_loans where key = 'target')
  ),
  'P0001',
  'Un préstamo eliminado no puede modificarse ni restaurarse (RN-57)',
  'CP-218: no se modifica un préstamo eliminado'
);

select throws_ok(
  format(
    'update public.loans set deleted_at = now(), deleted_reason = %L where id = %L',
    'Intento sobre activo',
    (select id from soft_loans where key = 'active')
  ),
  'P0001',
  'Solo se puede eliminar un préstamo anulado (RN-57)',
  'CP-218: el trigger impide eliminar un préstamo activo'
);

select throws_ok(
  format(
    'update public.loans set amount = 300, deleted_at = now(), deleted_reason = %L where id = %L',
    'Intento con cambio',
    (select id from soft_loans where key = 'other')
  ),
  'P0001',
  'Un préstamo solo puede eliminarse sin modificar sus demás datos (RN-57)',
  'CP-218: la transición a eliminado no permite cambiar otros campos'
);

with ins as (
  insert into public.loans (
    person_id, amount, currency_id, interest_type_id, interest_rate,
    disbursement_date, payment_modality_id, description,
    deleted_at, deleted_reason
  )
  values (
    (select id from soft_people where key = 'ana'),
    100, (select pen from soft_ids), (select percentage from soft_ids), 10,
    public.today(),
    (select free_payment from soft_ids), 'Alta con campos de eliminación',
    now(), 'Intento en alta'
  )
  returning id
)
insert into soft_loans select 'inserted', id from ins;

select is(
  (select (deleted_at is null and deleted_reason is null)::text
   from public.loans
   where id = (select id from soft_loans where key = 'inserted')),
  'true',
  'CP-218: el alta fuerza los campos de eliminación a nulo'
);

-- ==============================================================================
-- CP-219: baja de persona con préstamo eliminado, RLS y permisos
-- ==============================================================================
update public.people
set deleted_at = now(),
    deleted_reason = 'Baja tras eliminar préstamo'
where id = (select id from soft_people where key = 'beto');

select is(
  (select is_active::text || '|' || deleted_reason
   from public.people
   where id = (select id from soft_people where key = 'beto')),
  'false|Baja tras eliminar préstamo',
  'CP-219: el préstamo eliminado no impide dar de baja a la persona'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select u2 from soft_ids))::text,
  true
);

set local role authenticated;

select is(
  (select count(*)::bigint
   from public.loans
   where owner_id = current_setting('soft.u1')::uuid),
  0::bigint,
  'CP-219: RLS impide que el usuario 2 vea los préstamos del usuario 1'
);

select is(
  (select count(*)::bigint
   from public.v_loans_overview
   where owner_id = current_setting('soft.u1')::uuid),
  0::bigint,
  'CP-219: RLS impide que el usuario 2 vea el listado del usuario 1'
);

reset role;

select ok(
  not has_function_privilege(
    'anon',
    'public.soft_delete_loan(uuid, text)',
    'execute'
  ),
  'CP-219: anon no puede ejecutar soft_delete_loan'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.soft_delete_loan(uuid, text)',
    'execute'
  ),
  'CP-219: authenticated puede ejecutar soft_delete_loan'
);

select ok(
  not has_table_privilege('authenticated', 'public.loans', 'delete'),
  'CP-219: authenticated no tiene permiso DELETE sobre loans'
);

select is(
  (select count(*)::bigint
   from public.loans
   where id = (select id from soft_loans where key = 'target')),
  1::bigint,
  'CP-219: la fila del préstamo eliminado sigue existiendo para auditoría'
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
