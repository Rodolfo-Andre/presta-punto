-- ==============================================================================
-- Migración 015: reglas de negocio de préstamos (spec 003)
-- Aplicar DESPUÉS de la 014. No modifica las migraciones 001-014: reemplaza
-- funciones, triggers y la vista con `create or replace` / `drop ... if exists`.
--
-- Alcance:
--   RN-19: la fecha de desembolso no puede ser futura, ni en el alta ni al
--          editar un préstamo.
--   RN-20: la persona de un préstamo no se cambia después del alta.
--   RN-21: al editar la fecha límite, no puede quedar anterior a la fecha de un
--          pago vigente. Un pago posterior al vencimiento sigue siendo válido.
--   RN-15: no se crea un préstamo para una persona dada de baja.
--   QA-12: alta del préstamo y baja de la persona se serializan con bloqueos
--          de fila (`for share` en el alta, `for update` en la baja).
--   QA-12 / RN-13: la edición de un préstamo bloquea su fila antes de contar
--          pagos vigentes, para no competir con `register_payment`.
--   Vista `v_loans_overview` e índice del listado por defecto (PA-13).
--
-- Decisiones de bloqueo:
--   - El alta toma `for share` de la persona: entra en conflicto con el
--     `for update` de la baja, que modifica `deleted_at` (no clave). `for key
--     share` no sirve porque esa actualización solo toma `for no key update`.
--   - La baja toma `for update` dentro del trigger, antes de comprobar RN-15:
--     los triggers `before update` se ejecutan antes de que la actualización
--     bloquee la fila.
--   - La edición del préstamo toma `for update` de su fila antes de contar
--     pagos vigentes, igual que `register_payment`, de modo que la edición
--     concurrente ve el pago confirmado o espera.
--
-- Idempotente: puede volver a ejecutarse sin errores.
-- ==============================================================================

-- ==============================================================================
-- 1. Alta de préstamos (RN-19 y consistencia de la fila)
--    Fuerza propietario, estado activo, campos de anulación vacíos y fechas de
--    auditoría; normaliza la descripción. La validación de persona, moneda y
--    modalidad la realiza `fn_loans_validate_ownership` (sección 2).
-- ==============================================================================
create or replace function public.fn_loans_enforce_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- El propietario siempre es el usuario autenticado; se conserva el valor en
  -- escrituras privilegiadas (pruebas o mantenimiento) sin sesión.
  new.owner_id := coalesce((select auth.uid()), new.owner_id);

  -- Un préstamo nace activo y sin datos de anulación.
  new.status := 'active';
  new.void_reason := null;
  new.voided_at := null;
  new.created_at := now();
  new.updated_at := now();

  -- Descripción opcional: sin espacios sobrantes y vacía como NULL.
  new.description := nullif(btrim(new.description), '');

  -- RN-19: la fecha de desembolso no puede ser futura. Se valida aquí porque
  -- un CHECK no puede depender de la fecha actual.
  if new.disbursement_date is not null and new.disbursement_date > public.today() then
    raise exception 'La fecha de desembolso no puede ser futura (RN-19)';
  end if;

  return new;
end;
$$;

comment on function public.fn_loans_enforce_insert_rules() is
  'Trigger de alta de préstamos: fuerza propietario, estado activo y auditoría, normaliza la descripción y rechaza un desembolso futuro (RN-19).';

drop trigger if exists trg_loans_enforce_insert_rules on public.loans;

create trigger trg_loans_enforce_insert_rules
  before insert
  on public.loans
  for each row
  execute function public.fn_loans_enforce_insert_rules();

comment on trigger trg_loans_enforce_insert_rules on public.loans is
  'Consistencia del alta de préstamos y rechazo de fechas de desembolso futuras (RN-19).';

revoke execute on function public.fn_loans_enforce_insert_rules() from public, anon;

-- ==============================================================================
-- 2. Propiedad de persona y catálogos (RN-15 y QA-12)
--    - Bloquea la persona con `for share` antes de comprobar propiedad y baja.
--      Así el alta se serializa con la baja lógica de la persona.
--    - La comprobación de moneda y modalidad se conserva sin cambios.
-- ==============================================================================
create or replace function public.fn_loans_validate_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person_owner uuid;
  v_person_deleted_at timestamptz;
begin
  -- Si falta la persona, se deja que la restricción NOT NULL emita su error.
  if new.person_id is not null then
    -- QA-12: bloqueo compartido de la persona. La baja toma `for update` de la
    -- misma fila; ambas operaciones quedan serializadas.
    select p.owner_id, p.deleted_at
    into v_person_owner, v_person_deleted_at
    from public.people p
    where p.id = new.person_id
    for share;

    if not found or v_person_owner is distinct from new.owner_id then
      raise exception 'La persona del préstamo no pertenece al usuario o está dada de baja';
    end if;

    if v_person_deleted_at is not null then
      raise exception 'La persona está dada de baja y no puede recibir préstamos (RN-15)';
    end if;
  end if;

  if not exists (
    select 1
    from public.catalogs c
    where c.id = new.currency_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
  ) then
    raise exception 'La moneda no es un catálogo del sistema ni pertenece al usuario';
  end if;

  if not exists (
    select 1
    from public.catalogs c
    where c.id = new.payment_modality_id
      and (c.owner_id is null or c.owner_id = new.owner_id)
  ) then
    raise exception 'La modalidad de pago no es un catálogo del sistema ni pertenece al usuario';
  end if;

  return new;
end;
$$;

comment on function public.fn_loans_validate_ownership() is
  'Valida que la persona y los catálogos del préstamo pertenezcan al usuario y que la persona esté activa. Toma un bloqueo compartido de la persona para serializar el alta con su baja (RN-15, QA-12).';

drop trigger if exists trg_loans_validate_ownership on public.loans;

create trigger trg_loans_validate_ownership
  before insert or update of person_id, owner_id, currency_id, payment_modality_id
  on public.loans
  for each row
  execute function public.fn_loans_validate_ownership();

comment on trigger trg_loans_validate_ownership on public.loans is
  'Valida propiedad de la persona y de los catálogos del préstamo (RN-15, QA-12).';

revoke execute on function public.fn_loans_validate_ownership() from public, anon;

-- ==============================================================================
-- 3. Reglas de personas (copia de la migración 013 + bloqueo de la baja)
--    Misma lógica, mensajes y `search_path`. Solo se añade el bloqueo exclusivo
--    de la fila en la rama de baja, antes de comprobar RN-15 (QA-12).
-- ==============================================================================
create or replace function public.fn_people_enforce_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_open_loan boolean;
begin
  if tg_op = 'INSERT' then
    new.owner_id := coalesce((select auth.uid()), new.owner_id);

    new.first_name := btrim(new.first_name);
    new.last_name := btrim(new.last_name);
    new.document_number := nullif(btrim(new.document_number), '');
    new.phone := nullif(btrim(new.phone), '');
    new.email := nullif(btrim(new.email), '');
    new.address := nullif(btrim(new.address), '');
    new.notes := nullif(btrim(new.notes), '');

    new.is_active := true;
    new.deleted_at := null;
    new.deleted_reason := null;
    new.created_at := now();
    new.updated_at := now();

    return new;
  end if;

  -- PA-03: una persona dada de baja no se modifica ni se restaura.
  if old.deleted_at is not null then
    raise exception 'Una persona dada de baja no puede modificarse ni restaurarse (RN-15)';
  end if;

  -- El propietario nunca cambia.
  new.owner_id := old.owner_id;

  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  new.document_number := nullif(btrim(new.document_number), '');
  new.phone := nullif(btrim(new.phone), '');
  new.email := nullif(btrim(new.email), '');
  new.address := nullif(btrim(new.address), '');
  new.notes := nullif(btrim(new.notes), '');
  new.updated_at := now();

  -- Sigue activa: is_active debe seguir reflejando deleted_at = NULL.
  if new.deleted_at is null then
    if new.is_active is distinct from true then
      raise exception 'El estado de la persona debe ser activo mientras no tenga fecha de baja (RN-15)';
    end if;

    new.deleted_reason := null;
    return new;
  end if;

  -- Baja lógica: motivo obligatorio (RN-15 / PA-02).
  if new.deleted_reason is null or btrim(new.deleted_reason) = '' then
    raise exception 'El motivo de la baja es obligatorio (RN-15)';
  end if;

  new.deleted_reason := btrim(new.deleted_reason);
  new.deleted_at := now();
  new.is_active := false;

  -- QA-12: bloqueo exclusivo de la persona antes de comprobar RN-15. Si el
  -- alta del préstamo ya tomó `for share`, esta baja espera y luego ve el
  -- préstamo; si la baja llega primero, el alta espera y luego ve deleted_at.
  perform 1
  from public.people
  where id = old.id
  for update;

  -- RN-15: no se permite la baja si hay un préstamo activo con saldo > 0.
  select exists (
    select 1
    from public.loans l
    left join lateral (
      select coalesce(sum(p.amount), 0) as paid
      from public.payments p
      where p.loan_id = l.id
        and p.status = 'active'
    ) s on true
    where l.owner_id = old.owner_id
      and l.person_id = old.id
      and l.status = 'active'
      and (l.amount + l.interest_amount - s.paid) > 0
  ) into v_has_open_loan;

  if v_has_open_loan then
    raise exception 'No se puede dar de baja una persona con préstamos activos con saldo pendiente (RN-15)';
  end if;

  return new;
end;
$$;

comment on function public.fn_people_enforce_rules() is
  'Reglas de alta, edición y baja lógica de personas (RN-15) y normalización de textos. En la baja toma un bloqueo exclusivo de la fila antes de comprobar préstamos con saldo (QA-12).';

drop trigger if exists trg_people_enforce_rules on public.people;

create trigger trg_people_enforce_rules
  before insert or update on public.people
  for each row
  execute function public.fn_people_enforce_rules();

comment on trigger trg_people_enforce_rules on public.people is
  'Normaliza y valida las personas, mantiene is_active y controla la baja lógica con bloqueo de fila (RN-15, QA-12).';

revoke execute on function public.fn_people_enforce_rules() from public, anon;

-- ==============================================================================
-- 4. Edición de préstamos (RN-13, RN-14, RN-19, RN-20, RN-21 y QA-12/RN-13)
-- ==============================================================================
create or replace function public.fn_loans_enforce_update_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_payments integer;
begin
  -- QA-12: bloqueo de la fila del préstamo antes de contar pagos. Serializa la
  -- edición con `register_payment` (que también bloquea el préstamo).
  perform 1
  from public.loans
  where id = old.id
  for update;

  if old.status = 'voided' then
    raise exception 'Un préstamo anulado no puede modificarse (RN-14)';
  end if;

  -- RN-20: la persona es inmutable después del alta.
  if new.person_id is distinct from old.person_id then
    raise exception 'La persona de un préstamo no puede cambiarse; anule el préstamo y cree uno nuevo (RN-20)';
  end if;

  select count(*) into v_active_payments
  from public.payments
  where loan_id = old.id
    and status = 'active';

  if v_active_payments > 0 and (
    new.amount is distinct from old.amount or
    new.interest_rate is distinct from old.interest_rate or
    new.currency_id is distinct from old.currency_id or
    new.disbursement_date is distinct from old.disbursement_date
  ) then
    raise exception 'Con pagos vigentes no se pueden modificar monto, tasa, moneda ni fecha de desembolso (RN-13)';
  end if;

  -- RN-19: el desembolso tampoco puede quedar en el futuro al editar.
  if new.disbursement_date > public.today() then
    raise exception 'La fecha de desembolso no puede ser futura (RN-19)';
  end if;

  -- RN-21: al editar la fecha límite, no puede quedar antes de un pago
  -- vigente. Un pago posterior al vencimiento sigue siendo válido. La consulta
  -- devuelve falso si el préstamo no tiene pagos.
  if new.due_date is distinct from old.due_date and exists (
    select 1
    from public.payments p
    where p.loan_id = old.id
      and p.status = 'active'
      and p.payment_date > new.due_date
  ) then
    raise exception 'Al editar la fecha límite, no puede quedar anterior a la fecha de un pago vigente (RN-21)';
  end if;

  if new.status = 'voided' then
    if new.void_reason is null or btrim(new.void_reason) = '' then
      raise exception 'El motivo de anulación es obligatorio (RN-14)';
    end if;

    if new.voided_at is null then
      raise exception 'La fecha de anulación es obligatoria (RN-14)';
    end if;

    if v_active_payments > 0 then
      raise exception 'No se puede anular un préstamo con pagos vigentes; anule primero sus pagos (RN-14)';
    end if;
  end if;

  -- Descripción opcional: sin espacios sobrantes y vacía como NULL.
  new.description := nullif(btrim(new.description), '');

  -- CP-13: la fecha de auditoría la fija el servidor, no el cliente.
  new.updated_at := now();

  return new;
end;
$$;

comment on function public.fn_loans_enforce_update_rules() is
  'Reglas de edición de préstamos: bloquea la fila, impide cambiar la persona (RN-20), aplica RN-13, RN-14 y RN-19, normaliza la descripción, valida la fecha límite frente a pagos vigentes (RN-21) y fija updated_at.';

drop trigger if exists trg_loans_enforce_update_rules on public.loans;

create trigger trg_loans_enforce_update_rules
  before update
  on public.loans
  for each row
  execute function public.fn_loans_enforce_update_rules();

comment on trigger trg_loans_enforce_update_rules on public.loans is
  'Reglas de edición de préstamos con bloqueo de fila (RN-13, RN-14, RN-20, RN-21).';

revoke execute on function public.fn_loans_enforce_update_rules() from public, anon;

-- ==============================================================================
-- 5. Vista de listado (RF-03, RF-05, RNF-12)
--    Parte de `v_loan_balances`: no recalcula importes ni estados. Añade el
--    nombre completo de la persona, su documento (solo para búsqueda), los
--    códigos y nombres de moneda y modalidad, y el número y la fecha del
--    último pago vigente (para deshabilitar RN-13/RN-14 y validar RN-21 en la
--    interfaz sin que el cliente infiera estados). Los catálogos se unen con
--    LEFT JOIN para que un catálogo no visible por RLS no oculte el préstamo.
-- ==============================================================================
create or replace view public.v_loans_overview with (security_invoker = true) as
select
  b.*,
  p.last_name || ', ' || p.first_name as person_full_name,
  p.document_number,
  c.code as currency_code,
  c.name as currency_name,
  pm.code as payment_modality_code,
  pm.name as payment_modality_name,
  pay.active_payments_count,
  pay.latest_active_payment_date
from public.v_loan_balances b
join public.people p on p.id = b.person_id
left join public.catalogs c on c.id = b.currency_id
left join public.catalogs pm on pm.id = b.payment_modality_id
left join lateral (
  select
    count(*)::integer as active_payments_count,
    max(payment_date) as latest_active_payment_date
  from public.payments
  where loan_id = b.id
    and status = 'active'
) pay on true;

comment on view public.v_loans_overview is
  'Listado de préstamos del propietario: importes y estado financiero desde v_loan_balances, más persona, documento (solo búsqueda), catálogos de moneda y modalidad, y número y fecha del último pago vigente.';

revoke all on table public.v_loans_overview from public, anon, authenticated;
grant select on table public.v_loans_overview to authenticated;

-- ==============================================================================
-- 6. Índice del listado por defecto (PA-13)
-- ==============================================================================
create index if not exists idx_loans_owner_disbursement_date
  on public.loans (owner_id, disbursement_date desc, id);

comment on index public.idx_loans_owner_disbursement_date is
  'Listado de préstamos por propietario y fecha de desembolso descendente, con id como desempate estable (PA-13).';

notify pgrst, 'reload schema';
