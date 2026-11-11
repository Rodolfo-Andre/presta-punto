-- ==============================================================================
-- Migración 014: el teléfono debe contener al menos 6 dígitos (spec 002)
-- Aplicar DESPUÉS de la 013. No modifica las migraciones 001-013.
--
-- Alcance: QA-01. La migración 013 validaba la longitud (6 a 20 caracteres) y
-- los caracteres permitidos, pero aceptaba valores como '+1 2345' con solo 5
-- dígitos. La spec exige al menos 6 dígitos además de esas reglas.
--
-- La restricción existente se reemplaza como NOT VALID y se valida al final
-- para no perder la comprobación de las filas nuevas si hubiera datos previos
-- que corregir. No se reescribe ningún dato.
-- ==============================================================================

alter table public.people
  drop constraint if exists people_phone_format;

alter table public.people
  add constraint people_phone_format
    check (
      phone is null
      or (
        length(btrim(phone)) between 6 and 20
        and btrim(phone) ~ '^\+?[0-9][0-9 ()\-]{5,19}$'
        and length(regexp_replace(btrim(phone), '[^0-9]', '', 'g')) >= 6
      )
    ) not valid;

alter table public.people validate constraint people_phone_format;

comment on constraint people_phone_format on public.people is
  'Teléfono opcional de 6 a 20 caracteres, con +, espacios, guiones y paréntesis, y al menos 6 dígitos (RN-18).';

notify pgrst, 'reload schema';
