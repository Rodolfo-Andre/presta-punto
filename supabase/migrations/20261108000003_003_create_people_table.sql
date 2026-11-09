-- Tabla people: prestatarios registrados por el prestamista.

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  first_name text not null check (trim(first_name) <> ''),
  last_name text not null check (trim(last_name) <> ''),
  document_type_id uuid null,
  document_type_catalog_type text not null default 'document_type' check (document_type_catalog_type = 'document_type'),
  document_number text null,
  phone text null,
  email text null,
  address text null,
  notes text null,
  is_active boolean not null default true,
  deleted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Validación de catálogo con clave foránea compuesta
  constraint fk_people_document_type foreign key (document_type_id, document_type_catalog_type)
    references public.catalogs(id, type) on delete restrict
);

comment on table public.people is 'Personas (prestatarios) asociadas al prestamista autenticado.';

-- Único parcial: documento único por usuario y tipo mientras no esté eliminado (RN-16)
create unique index if not exists people_owner_doc_unique_idx
  on public.people (owner_id, document_type_id, document_number)
  where document_number is not null and deleted_at is null;

-- Habilitar Row Level Security (RLS)
alter table public.people enable row level security;

-- Políticas RLS por owner_id
create policy "people_select_policy"
  on public.people
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "people_insert_policy"
  on public.people
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "people_update_policy"
  on public.people
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "people_delete_policy"
  on public.people
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));
