-- ==============================================================================
-- Migración 021: tipo de interés deducido (spec 008)
--
-- Aplicar DESPUÉS de la 020. No modifica las migraciones anteriores.
--
-- Motivo: la migración 020 exige `interest_type_id` no nulo. Para no romper
-- altas que solo informan el valor (importaciones, pruebas, clientes previos),
-- si el tipo no se envía se deduce del único valor de interés presente:
--   - solo tasa            → `percentage`
--   - solo monto fijo      → `fixed_amount`
--   - ambos o ninguno      → error (RN-25)
-- Si el tipo sí se envía, se valida la coherencia como hasta ahora.
-- ==============================================================================

create or replace function public.fn_loans_enforce_interest_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_is_active boolean;
  v_unchanged boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_unchanged :=
      new.interest_type_id is not distinct from old.interest_type_id
      and new.interest_rate is not distinct from old.interest_rate
      and new.fixed_interest_amount is not distinct from old.fixed_interest_amount;
  end if;

  -- Tipo deducido cuando no se informa (RN-25).
  if new.interest_type_id is null then
    if new.interest_rate is not null and new.fixed_interest_amount is null then
      select c.id
      into new.interest_type_id
      from public.catalogs c
      where c.type = 'interest_type'
        and c.code = 'percentage'
        and c.owner_id is null;
    elsif new.fixed_interest_amount is not null and new.interest_rate is null then
      select c.id
      into new.interest_type_id
      from public.catalogs c
      where c.type = 'interest_type'
        and c.code = 'fixed_amount'
        and c.owner_id is null;
    else
      raise exception
        'Indica el tipo de interés y exactamente un valor: tasa porcentual o monto fijo (RN-25)';
    end if;
  end if;

  select c.code, c.is_active
  into v_code, v_is_active
  from public.catalogs c
  where c.id = new.interest_type_id
    and c.type = 'interest_type'
    and (c.owner_id is null or c.owner_id = new.owner_id);

  if not found then
    raise exception
      'El tipo de interés no es un catálogo del sistema ni pertenece al usuario (RN-25)';
  end if;

  if not v_is_active and not v_unchanged then
    raise exception 'El tipo de interés está desactivado y no admite altas ni cambios (RN-25)';
  end if;

  if v_code = 'percentage' then
    if new.interest_rate is null then
      raise exception 'La tasa de interés es obligatoria para el tipo Porcentaje (RN-25)';
    end if;
    if new.fixed_interest_amount is not null then
      raise exception 'Un préstamo con tipo Porcentaje no puede tener monto fijo de interés (RN-25)';
    end if;
  elsif v_code = 'fixed_amount' then
    if new.fixed_interest_amount is null then
      raise exception 'El monto fijo de interés es obligatorio para el tipo Monto fijo (RN-25)';
    end if;
    if new.interest_rate is not null then
      raise exception 'Un préstamo con tipo Monto fijo no puede tener tasa porcentual (RN-25)';
    end if;
  else
    raise exception 'El tipo de interés % no está soportado (RN-25)', v_code;
  end if;

  return new;
end;
$$;

comment on function public.fn_loans_enforce_interest_terms() is
  'Deduce el tipo de interés cuando falta y valida que el valor corresponda al tipo: exactamente tasa porcentual o monto fijo (RN-25).';

revoke execute on function public.fn_loans_enforce_interest_terms() from public, anon;

notify pgrst, 'reload schema';
