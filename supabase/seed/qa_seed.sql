-- Seed de datos QA para la automatización de CP-31 a CP-38 (specs 003 y 008).
--
-- NO es una migración: no se aplica con `supabase db push`.
-- Se ejecuta a mano en el SQL Editor del proyecto de DESARROLLO, como `postgres`.
-- Es destructivo: borra los pagos, préstamos, personas y catálogos propios del
-- único usuario y los recrea. Nunca ejecutarlo en producción.
--
-- Deja 3 personas activas y 16 préstamos con estados Vigente, Vencido, Cancelado
-- y Anulado, tasa 0, montos con miles y decimales, descripciones vacías, dos
-- préstamos con la misma fecha de desembolso (desempate por id), un pago
-- anulado con su motivo, interés inicial pendiente, prepago de interés y una
-- devolución de prepagado, con fechas relativas a `public.today()` para que el
-- dataset no caduque. Desde la spec 016 el orden por defecto es `created_at`
-- descendente: las fechas de creación se escalonan de forma determinista para
-- que el orden visible sea estable (Vega, Ramos, Torres en personas; orden por
-- desembolso con desempate por id en préstamos). Todos usan interés porcentual;
-- el tipo lo deduce el trigger de la migración 021 a partir de la tasa
-- informada (RN-25).
--
-- Desde la spec 011 los beneficiarios son opcionales y el deudor no puede ser
-- beneficiario. Desde la spec 014 el beneficiario aporta el capital: solo el
-- préstamo 003 tiene aportantes explícitos, entre dos personas distintas del
-- deudor; el resto usa la fila implícita del prestamista.
-- Desde la spec 019 limpia también la auditoría `payment_date_changes` para
-- poder recrear los pagos (clave foránea con ON DELETE RESTRICT).
--
-- Prefijo «QA» en nombres y descripciones para distinguir los datos de prueba.

begin;

-- 1. Propietario: el único usuario del proyecto de desarrollo.
select set_config(
  'qa.owner_id',
  (select id::text from auth.users order by created_at limit 1),
  true
);

do $$
begin
  if nullif(current_setting('qa.owner_id', true), '') is null then
    raise exception 'No hay usuarios en auth.users. Crea la cuenta del prestamista antes de sembrar.';
  end if;
end
$$;

-- 2. Limpieza (solo desarrollo), en orden de claves foráneas.
delete from public.payment_date_changes where owner_id = current_setting('qa.owner_id')::uuid;
delete from public.loan_refunds where owner_id = current_setting('qa.owner_id')::uuid;
delete from public.payments where owner_id = current_setting('qa.owner_id')::uuid;
delete from public.loan_beneficiaries where owner_id = current_setting('qa.owner_id')::uuid;
delete from public.loans where owner_id = current_setting('qa.owner_id')::uuid;
delete from public.people where owner_id = current_setting('qa.owner_id')::uuid;
-- Catálogos propios creados por la suite de catálogos; los del sistema se conservan.
delete from public.catalogs where owner_id = current_setting('qa.owner_id')::uuid;

-- 3. Sesión simulada del prestamista para respetar RLS y auth.uid(). Las
-- escrituras se hacen como `postgres` porque `authenticated` ya no tiene
-- INSERT/UPDATE directo sobre `loans` (RN-46); los triggers fijan el dueño.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('qa.owner_id'), 'role', 'authenticated')::text,
  true
);

-- 4. Personas.
insert into public.people (
  id, first_name, last_name, document_type_id, document_number, phone, notes
)
values
  (
    '11111111-1111-4111-8111-000000000001',
    'QA Ana',
    'Torres',
    (select id from public.catalogs where type = 'document_type' and code = 'DNI'),
    '99990001',
    '987654321',
    'QA · Persona de pruebas'
  ),
  (
    '11111111-1111-4111-8111-000000000002',
    'QA Luis',
    'Ramos',
    (select id from public.catalogs where type = 'document_type' and code = 'DNI'),
    '99990002',
    '912345678',
    'QA · Persona de pruebas'
  ),
  (
    '11111111-1111-4111-8111-000000000003',
    'QA Rosa',
    'Vega',
    (select id from public.catalogs where type = 'document_type' and code = 'DNI'),
    '99990003',
    '923456789',
    'QA · Persona de pruebas'
  );

-- 4b. Orden por creación de personas (spec 016): Vega > Ramos > Torres.
update public.people
set created_at = case id
  when '11111111-1111-4111-8111-000000000003' then now() - interval '1 day'
  when '11111111-1111-4111-8111-000000000002' then now() - interval '2 days'
  when '11111111-1111-4111-8111-000000000001' then now() - interval '3 days'
end
where owner_id = current_setting('qa.owner_id')::uuid
  and id in (
    '11111111-1111-4111-8111-000000000001',
    '11111111-1111-4111-8111-000000000002',
    '11111111-1111-4111-8111-000000000003'
  );

-- 5. Préstamos.
insert into public.loans (
  id, person_id, amount, currency_id, interest_rate,
  disbursement_date, due_date, payment_modality_id, description
)
values
  -- Vigentes
  ('22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001', 1000.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 30, public.today() + 30,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Capital de trabajo'),
  ('22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000001', 1500.50,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 0.00,
   public.today() - 10, public.today() + 20,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   null),
  ('22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000002', 1234.56,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 12.50,
   public.today() - 5, public.today() + 25,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Compra de equipo'),
  ('22222222-2222-4222-8222-000000000011', '11111111-1111-4111-8111-000000000001', 300.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 3, public.today() + 27,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   null),
  ('22222222-2222-4222-8222-000000000012', '11111111-1111-4111-8111-000000000002', 450.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 3, public.today() + 28,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   null),
  ('22222222-2222-4222-8222-000000000013', '11111111-1111-4111-8111-000000000001', 600.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 1, public.today() + 29,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Reciente'),
  ('22222222-2222-4222-8222-000000000014', '11111111-1111-4111-8111-000000000001', 1000.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 5, public.today() + 25,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Interés inicial y pago parcial'),
  ('22222222-2222-4222-8222-000000000015', '11111111-1111-4111-8111-000000000002', 1000.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 30, public.today() + 30,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Prepago de interés'),

  -- Vencidos
  ('22222222-2222-4222-8222-000000000004', '11111111-1111-4111-8111-000000000002', 10000.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 8.00,
   public.today() - 60, public.today() - 10,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Saldo vencido'),
  ('22222222-2222-4222-8222-000000000005', '11111111-1111-4111-8111-000000000001', 2000.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 15.00,
   public.today() - 90, public.today() - 30,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   null),
  ('22222222-2222-4222-8222-000000000006', '11111111-1111-4111-8111-000000000002', 500.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 5.00,
   public.today() - 40, public.today() - 1,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Cuota corta'),

  -- Cancelados (se pagan en la sección 6)
  ('22222222-2222-4222-8222-000000000007', '11111111-1111-4111-8111-000000000001', 800.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 20.00,
   public.today() - 100, public.today() - 70,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Pagado'),
  ('22222222-2222-4222-8222-000000000008', '11111111-1111-4111-8111-000000000002', 900.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 0.00,
   public.today() - 120, public.today() - 90,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Pagado sin interés'),
  ('22222222-2222-4222-8222-000000000016', '11111111-1111-4111-8111-000000000003', 1000.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 10, public.today() + 20,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Devolución de prepagado'),

  -- Anulados (se anulan en la sección 7)
  ('22222222-2222-4222-8222-000000000009', '11111111-1111-4111-8111-000000000001', 750.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 50, public.today() + 10,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Anulado'),
  ('22222222-2222-4222-8222-000000000010', '11111111-1111-4111-8111-000000000002', 1100.00,
   (select id from public.catalogs where type = 'currency' and code = 'PEN'), 10.00,
   public.today() - 20, public.today() + 40,
   (select id from public.catalogs where type = 'payment_modality' and code = 'free_payment'),
   'QA · Anulado');

-- 5b. Orden por creación de préstamos (spec 016): una marca por fecha de
--     desembolso, de la más reciente a la más antigua. Los empates conservan
--     el desempate por id ascendente del listado.
update public.loans l
set created_at = now() - r.rank * interval '1 minute'
from (
  select
    id,
    dense_rank() over (order by disbursement_date desc) as rank
  from public.loans
  where owner_id = current_setting('qa.owner_id')::uuid
) r
where l.id = r.id;

-- 6. Beneficiarios (specs 011 y 014). El aporte es opcional y el deudor no
--    puede ser beneficiario. El préstamo 003 (deudor Luis) reparte el capital
--    entre Ana y Rosa como aportantes para probar el reporte; el resto queda
--    con la fila implícita del prestamista.
insert into public.loan_beneficiaries (loan_id, person_id, amount)
values
  (
    '22222222-2222-4222-8222-000000000003',
    '11111111-1111-4111-8111-000000000001',
    617.28
  ),
  (
    '22222222-2222-4222-8222-000000000003',
    '11111111-1111-4111-8111-000000000003',
    617.28
  );

-- 7. Pagos que dejan dos préstamos cancelados (spec 012). Un pago solo cubre
--    un componente: primero se paga el interés pendiente y luego el capital.
select public.register_payment(
  '22222222-2222-4222-8222-000000000007',
  (
    select s.interest_outstanding
    from public.fn_loan_interest_summary('22222222-2222-4222-8222-000000000007') s
  ),
  public.today(),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest'),
  'QA · Pago de interés'
);
select public.register_payment(
  '22222222-2222-4222-8222-000000000007',
  (
    select s.capital_outstanding
    from public.fn_loan_interest_summary('22222222-2222-4222-8222-000000000007') s
  ),
  public.today(),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital'),
  'QA · Pago de capital'
);
select public.register_payment(
  '22222222-2222-4222-8222-000000000008',
  900.00,
  public.today() - 10,
  (select id from public.catalogs where type = 'payment_type' and code = 'capital'),
  'QA · Pago total'
);

-- 7b. Escenarios de la spec 015: interés inicial con pago parcial, prepago de
--     interés y devolución del prepagado después de cancelar el capital.
select public.register_payment(
  '22222222-2222-4222-8222-000000000014',
  200.00,
  public.today() - 2,
  (select id from public.catalogs where type = 'payment_type' and code = 'capital'),
  'QA · Pago parcial de capital'
);
select public.register_payment(
  '22222222-2222-4222-8222-000000000015',
  100.00,
  public.today() - 30,
  (select id from public.catalogs where type = 'payment_type' and code = 'interest'),
  'QA · Interés del primer periodo'
);
select public.register_payment(
  '22222222-2222-4222-8222-000000000015',
  200.00,
  public.today(),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest'),
  'QA · Interés del segundo periodo y prepago'
);
select public.register_payment(
  '22222222-2222-4222-8222-000000000016',
  100.00,
  public.today(),
  (select id from public.catalogs where type = 'payment_type' and code = 'interest'),
  'QA · Interés del periodo'
);
select public.register_payment(
  '22222222-2222-4222-8222-000000000016',
  1000.00,
  public.today(),
  (select id from public.catalogs where type = 'payment_type' and code = 'capital'),
  'QA · Pago total del capital'
);
select public.register_interest_refund(
  '22222222-2222-4222-8222-000000000016',
  66.67,
  public.today(),
  'QA · Devolución del interés prepagado'
);

-- 8. Pago anulado: deja el pago original y su anulación en el historial del préstamo 001.
select public.register_payment(
  '22222222-2222-4222-8222-000000000001',
  100.00,
  public.today() - 2,
  (select id from public.catalogs where type = 'payment_type' and code = 'capital'),
  'QA · Pago anulado'
);
select public.void_payment(
  (
    select id
    from public.payments
    where loan_id = '22222222-2222-4222-8222-000000000001'
      and notes = 'QA · Pago anulado'
      and status = 'active'
    limit 1
  ),
  'QA · Pago registrado por error'
);

-- 9. Anulación de dos préstamos sin pagos.
select public.void_loan('22222222-2222-4222-8222-000000000009', 'QA · Anulación de prueba');
select public.void_loan('22222222-2222-4222-8222-000000000010', 'QA · Anulación de prueba');

-- 10. Comprobación: totales por estado (debe devolver 8/3/3/2 y 16 en total).
set local role authenticated;

select
  count(*) as loans_total,
  count(*) filter (where financial_status = 'current') as current,
  count(*) filter (where financial_status = 'overdue') as overdue,
  count(*) filter (where financial_status = 'paid') as paid,
  count(*) filter (where financial_status = 'voided') as voided
from public.v_loans_overview;

commit;
