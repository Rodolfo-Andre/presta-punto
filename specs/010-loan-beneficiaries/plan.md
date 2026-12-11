# Plan 010: Beneficiarios del préstamo

## Enfoque técnico

Los beneficiarios son una tabla hija con una invariante fuerte: la suma de montos debe igualar el capital del préstamo en el momento del commit. Se implementa con **constraint triggers diferidos** para que la RPC pueda insertar el préstamo y sus filas en la misma transacción sin estados intermedios inválidos.

Las escrituras del préstamo pasan a dos RPC transaccionales (`create_loan`, `update_loan`) y se retiran los permisos directos de `INSERT`/`UPDATE`. Así la invariante no depende de que el cliente haga dos llamadas correctas.

El reparto por beneficiario es una vista derivada sobre `v_loan_balances` y `fn_loan_interest_summary`; no se guarda ningún importe por beneficiario. El residuo de redondeo se asigna al beneficiario de mayor monto para que la suma cuadre al céntimo (RN-44).

## Cambios en base de datos (migraciones, RLS, funciones)

Migración `supabase/migrations/20261210000022_022_loan_beneficiaries.sql`:

| Paso | Detalle |
|---|---|
| 1 | Crear `loan_beneficiaries` con FK, CHECK `amount > 0`, `unique (loan_id, person_id)`, RLS y `grant select` |
| 2 | Índices `(owner_id, loan_id)` y `(person_id)` |
| 3 | Backfill desde `loans`: un beneficiario por préstamo con el deudor y el capital |
| 4 | `fn_loan_beneficiaries_validate`: fuerza `owner_id`, valida persona activa y del usuario, préstamo del usuario, monto sensible a `auth.uid()` |
| 5 | `fn_loan_beneficiaries_check_totals`: constraint trigger diferido `after insert/update/delete` y `after update of amount on loans` |
| 6 | `create_loan(p_person_id, p_amount, p_currency_id, p_interest_type_id, p_interest_rate, p_fixed_interest_amount, p_disbursement_date, p_due_date, p_description, p_beneficiaries jsonb)` |
| 7 | `update_loan(p_loan_id, …)` con bloqueo `for update`, sin cambiar `person_id` |
| 8 | `revoke insert, update on loans from authenticated`; `revoke all on loan_beneficiaries` salvo `select` |
| 9 | `v_loan_beneficiary_balances` y `v_report_beneficiaries` con reparto proporcional y residuo |
| 10 | `grant`, `comment`, `notify pgrst, 'reload schema'` |

Reglas de implementación:

- Validación de `p_beneficiaries` en la RPC: JSON válido, 1..N elementos, montos `> 0` con 2 decimales, sin personas repetidas, suma exacta, personas activas y propias.
- La RPC bloquea el préstamo antes de leer pagos para serializarse con `register_payment`.
- Los constraint triggers son `deferrable initially deferred`.
- El reparto usa `round(total × monto_i / capital, 2)` y ajusta el último en orden de monto descendente.

## Cambios en frontend (componentes, servicios, rutas)

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `LoanBeneficiaryInput { person_id, amount }`, `LoanBeneficiary` con montos derivados y `share` |
| `features/loans/services/loans.service.ts` | `create`/`update` llaman a `create_loan`/`update_loan`; `listBeneficiaries` |
| `features/loans/validators/loan-form.validators.ts` | Validador de sección: suma, mínimo uno, sin repetidos |
| `features/loans/components/loan-form-dialog.component.ts` | `FormArray` de beneficiarios con `p-select` de personas y monto |
| `features/loans/components/loan-detail-dialog.component.ts` | Lista y desglose por beneficiario |
| `features/reports/models/report.model.ts` | `BeneficiaryReportRow` |
| `features/reports/services/reports.service.ts` | `listBeneficiaries` sobre `v_report_beneficiaries` |
| `features/reports/components/*` | Tabla y filtro por beneficiario |
| `features/dashboard/**` | Tabla «Cartera por beneficiario» |

No hay rutas nuevas.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| Backfill de préstamos sin beneficiarios | Migración crea el beneficiario del deudor; cubierto por pgTAP |
| Constraint diferido que nunca se dispara por escrituras directas | Se retiran `INSERT`/`UPDATE` a `authenticated`; solo las RPC escriben |
| Residuo de redondeo asimétrico entre beneficiarios | Regla determinista (mayor monto, desempate por `id`) y prueba de suma exacta |
| Cambio del flujo de alta | La spec se implementa después de 008 y 009; el formulario ya está estabilizado |
| Rendimiento de las vistas por beneficiario | Se apoyan en las vistas existentes y en `fn_loan_interest_summary`; medición con 500 préstamos |
