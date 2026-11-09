-- Tabla payments: pagos aplicados a préstamos.
-- Solo se modifican campos de anulación mediante trigger; no hay inserción directa por clientes.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  loan_id uuid not null references public.loans(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  payment_date date not null,
  notes text null,
  status text not null default 'active' check (status in ('active', 'voided')),
  void_reason text null,
  voided_at timestamptz null,
  created_at timestamptz not null default now(),

  -- Consistencia de anulación
  constraint payments_void_check check (
    (status = 'voided' and void_reason is not null and voided_at is not null) or
    (status = 'active' and void_reason is null and voided_at is null)
  )
);

comment on table public.payments is 'Pagos recibidos de los préstamos. Inserción y anulación controladas exclusivamente por RPC.';

-- Trigger para RN-09: impedir modificar datos fuera de los campos de anulación
create or replace function public.fn_payments_prevent_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or
     new.owner_id is distinct from old.owner_id or
     new.loan_id is distinct from old.loan_id or
     new.amount is distinct from old.amount or
     new.payment_date is distinct from old.payment_date or
     new.notes is distinct from old.notes or
     new.created_at is distinct from old.created_at then
    raise exception 'No está permitido modificar los datos originales de un pago registrado';
  end if;

  if old.status = 'voided' then
    raise exception 'Un pago ya anulado no puede ser modificado';
  end if;

  return new;
end;
$$;

create trigger trg_payments_prevent_edit
before update on public.payments
for each row
execute function public.fn_payments_prevent_edit();

-- Habilitar Row Level Security (RLS)
alter table public.payments enable row level security;

-- Lectura para el usuario autenticado propietario
create policy "payments_select_policy"
  on public.payments
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

-- RN-10: Retirar permisos directos de escritura al rol authenticated y anon
revoke insert, update, delete on table public.payments from authenticated;
revoke insert, update, delete on table public.payments from anon;
