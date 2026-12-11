# Plan 008: Términos del préstamo

## Enfoque técnico

Cambio aditivo sobre el modelo actual: el interés sigue siendo único, pero pasa a poder ser porcentual o un monto fijo. El tipo de interés se modela como catálogo de sistema para reutilizar el patrón de moneda y modalidad (FK compuesta `(id, type)`), y el valor se valida en un trigger porque un CHECK no puede leer el código del catálogo referenciado.

La fecha de vencimiento pasa a ser opcional. Las vistas que dependen de `loans.interest_amount` se eliminan y se recrean en la misma migración, porque Postgres no permite redefinir una columna usada por una vista.

## Cambios en base de datos (migraciones, RLS, funciones)

Migración `supabase/migrations/20261210000020_020_loan_terms.sql`:

| Paso | Detalle |
|---|---|
| 1 | Insertar `catalog_types('interest_type')` y los catálogos `percentage` / `fixed_amount` (`is_system = true`, `owner_id = null`) |
| 2 | Desactivar `payment_modality/single_payment` |
| 3 | `alter table loans`: `interest_type_catalog_type`, `interest_type_id`, `fixed_interest_amount`; backfill a «Porcentaje» |
| 4 | `drop view` de `v_report_loans`, `v_report_currencies`, `v_loans_overview`, `v_loan_balances` (orden inverso de dependencia) |
| 5 | `alter table loans drop column interest_amount`, `drop column interest_type`; hacer `due_date` y `interest_rate` nulos; nuevos CHECK y FK compuesta |
| 6 | Recrear `interest_amount` como columna generada con `coalesce(round(amount * interest_rate / 100.0, 2), fixed_interest_amount)` |
| 7 | Recrear las cuatro vistas con `financial_status` que trata `due_date is null` como `current` |
| 8 | Recrear `get_report_summary` (sin cambios de cálculo) |
| 9 | Reemplazar `fn_loans_validate_ownership` y `fn_loans_enforce_update_rules` para validar el catálogo de interés (RN-25) y omitir RN-21 sin vencimiento |
| 10 | Reemplazar `get_catalog_usage` para contar `interest_type_id` |
| 11 | `grant`, `comment`, `notify pgrst, 'reload schema'` |

SQL de datos de desarrollo: `supabase/seed/reset_test_loans.sql` (pagos → préstamos), con `raise notice` de conteos antes y después.

## Cambios en frontend (componentes, servicios, rutas)

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | Tipos nuevos y `due_date` nulo |
| `features/loans/validators/loan-form.validators.ts` | Validador de grupo: tipo → campo obligatorio y el otro vacío |
| `features/loans/components/loan-form-dialog.component.ts` | Control `interest_type_id`, alternancia de tasa/monto fijo, vencimiento opcional |
| `features/loans/components/loan-detail-dialog.component.ts` | Etiqueta de tasa según tipo, vencimiento con `—` |
| `features/loans/components/loans.component.ts` | Columna de vencimiento con `—` |
| `features/loans/services/loans.service.ts` | Columnas nuevas, `listInterestTypes`, mensajes de RN-25 |
| `features/loans/testing/*` | Fixtures con los campos nuevos |
| `features/reports/**` | Vencimiento opcional |
| `features/catalogs/utils/*` | Detalle `—` para `interest_type` |

No hay rutas nuevas.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| El `drop` de vistas rompe la API mientras corre la migración | Se ejecuta en una sola transacción; frontend se despliega después |
| Backfill incorrecto en préstamos sin tasa | El CHECK actual exige tasa; no hay filas sin valor |
| El catálogo `interest_type` aparece en la pantalla de catálogos | Se añade el detalle `—` y las pruebas de catálogos cubren el tipo |
| Dependencia con la spec 009 | Los nombres de columna se mantienen; la 009 solo cambia la derivación, no el esquema de términos |
