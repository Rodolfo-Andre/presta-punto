-- Tabla loans: préstamos otorgados por el prestamista.

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  person_id uuid not null references public.people(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency_id uuid not null,
  currency_catalog_type text not null default 'currency' check (currency_catalog_type = 'currency'),
  interest_rate numeric(5,2) not null check (interest_rate between 0 and 100),
  interest_type text not null default 'fixed' check (interest_type = 'fixed'),
  interest_amount numeric(14,2) generated always as (round(amount * interest_rate / 100.0, 2)) stored,
  disbursement_date date not null,
  due_date date not null,
  payment_modality_id uuid not null,
  payment_modality_catalog_type text not null default 'payment_modality' check (payment_modality_catalog_type = 'payment_modality'),
  description text null,
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text null,
  voided_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Regla de negocio RN-12: fecha límite no anterior a la de desembolso
  constraint loans_due_date_check check (due_date >= disbursement_date),

  -- Validación de consistencia de anulación
  constraint loans_void_check check (
    (status = 'voided' and void_reason is not null and voided_at is not null) or
    (status = 'active' and void_reason is null and voided_at is null)
  ),

  -- Claves foráneas compuestas para validar tipo de catálogo
  constraint fk_loans_currency foreign key (currency_id, currency_catalog_type)
    references public.catalogs(id, type) on delete restrict,

  constraint fk_loans_payment_modality foreign key (payment_modality_id, payment_modality_catalog_type)
    references public.catalogs(id, type) on delete restrict
);

comment on table public.loans is 'Préstamos otorgados a personas por el prestamista.';

-- Habilitar Row Level Security (RLS)
alter table public.loans enable row level security;

-- Políticas RLS por owner_id
create policy "loans_select_policy"
  on public.loans
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "loans_insert_policy"
  on public.loans
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "loans_update_policy"
  on public.loans
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "loans_delete_policy"
  on public.loans
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));
