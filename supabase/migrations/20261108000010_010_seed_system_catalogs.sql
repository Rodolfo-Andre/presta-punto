-- Seed de catálogos de sistema con is_system = true y owner_id = null
-- Decisiones confirmadas: PEN, free_payment, single_payment, DNI

insert into public.catalogs (type, code, name, sort_order, is_active, is_system, metadata, owner_id)
values
  ('currency', 'PEN', 'Sol peruano', 1, true, true, '{"symbol": "S/"}'::jsonb, null),
  ('payment_modality', 'free_payment', 'Pago libre', 1, true, true, '{}'::jsonb, null),
  ('payment_modality', 'single_payment', 'Pago único', 2, true, true, '{}'::jsonb, null),
  ('document_type', 'DNI', 'DNI', 1, true, true, '{}'::jsonb, null)
on conflict (type, code, owner_id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_system = excluded.is_system,
  metadata = excluded.metadata,
  updated_at = now();
