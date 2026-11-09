-- Índices según docs/DATA_MODEL.md sección 9 y optimización de claves foráneas.

-- Índice en people(owner_id)
create index if not exists idx_people_owner_id
  on public.people (owner_id);

-- Índice en loans(owner_id, person_id)
create index if not exists idx_loans_owner_person
  on public.loans (owner_id, person_id);

-- Índice condicional en loans(owner_id, due_date) donde status = 'active'
create index if not exists idx_loans_owner_due_date_active
  on public.loans (owner_id, due_date)
  where status = 'active';

-- Índice condicional en payments(loan_id) donde status = 'active'
create index if not exists idx_payments_loan_id_active
  on public.payments (loan_id)
  where status = 'active';

-- Índice en catalogs(type, is_active, sort_order)
create index if not exists idx_catalogs_type_active_sort
  on public.catalogs (type, is_active, sort_order);

-- Índices de claves foráneas
create index if not exists idx_loans_person_id
  on public.loans (person_id);

create index if not exists idx_payments_owner_id
  on public.payments (owner_id);
