-- Tabla catalogs: almacena monedas, modalidades de pago y tipos de documento.
-- Soporta catálogos del sistema (owner_id is null, is_system = true) y personalizados.

create table if not exists public.catalogs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  type text not null check (type in ('currency', 'payment_modality', 'document_type')),
  code text not null,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_system boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint catalogs_type_code_owner_unique unique nulls not distinct (type, code, owner_id),
  constraint catalogs_id_type_unique unique (id, type),
  constraint catalogs_system_owner_check check (
    (is_system = true and owner_id is null) or
    (is_system = false and owner_id is not null)
  )
);

comment on table public.catalogs is 'Catálogos del sistema y personalizados del usuario (monedas, modalidades de pago, tipos de documento).';

-- Habilitar Row Level Security (RLS)
alter table public.catalogs enable row level security;

-- Política de lectura: catálogos del sistema o propios del usuario autenticado
create policy "catalogs_select_policy"
  on public.catalogs
  for select
  to authenticated, anon
  using (owner_id is null or owner_id = (select auth.uid()));

-- Política de inserción: solo registros propios y no de sistema
create policy "catalogs_insert_policy"
  on public.catalogs
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()) and is_system = false);

-- Política de actualización: solo registros propios y no de sistema
create policy "catalogs_update_policy"
  on public.catalogs
  for update
  to authenticated
  using (owner_id = (select auth.uid()) and is_system = false)
  with check (owner_id = (select auth.uid()) and is_system = false);

-- Política de eliminación: solo registros propios y no de sistema
create policy "catalogs_delete_policy"
  on public.catalogs
  for delete
  to authenticated
  using (owner_id = (select auth.uid()) and is_system = false);
