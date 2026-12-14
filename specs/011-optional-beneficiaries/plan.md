# Plan 011: Beneficiarios opcionales y deudor excluido

**Spec:** `specs/011-optional-beneficiaries/spec.md`
**Estado:** Hecha (2026-12-14)

---

## 1. Base de datos

Migración `supabase/migrations/20261214000024_024_optional_beneficiaries.sql`, aplicada después de la 023.

### 1.1 Triggers

`fn_loan_beneficiaries_validate`:

- En `INSERT` y `UPDATE`, tras validar propietario y persona activa, leer `loans.person_id` y rechazar `new.person_id = v_loan_person_id` con «El deudor no puede ser beneficiario (RN-42)».
- En `DELETE` no cambia.

`fn_loan_beneficiaries_check_totals`:

- Si `v_count = 0`, `return null`.
- Si `v_count > 0`, mantener `v_sum = v_loan_amount`.

`fn_loan_beneficiaries_replace`:

- Aceptar `p_beneficiaries` nulo o `[]`: borrar las filas del préstamo y terminar.
- Validar que ninguna persona sea `loans.person_id` antes de insertar.
- Mantener validación de monto > 0, duplicados y suma exacta.

### 1.2 Datos existentes

```sql
-- El reparto que incluye al deudor deja de ser válido. Se retira completo
-- para no romper la suma; el préstamo pasa a beneficiario implícito.
delete from public.loan_beneficiaries b
using public.loans l
where b.loan_id = l.id
  and exists (
    select 1
    from public.loan_beneficiaries d
    where d.loan_id = l.id
      and d.person_id = l.person_id
  );
```

Se ejecuta antes de recrear las vistas y es idempotente.

### 1.3 Vistas

`v_loan_beneficiary_balances`:

1. CTE `explicit` con la consulta actual (reparto explícito).
2. CTE `implicit`:
   - `o.id` como `beneficiary_id` sintético.
   - `o.owner_id`, `o.id` como `loan_id`, `o.person_id`, `o.person_full_name`.
   - `o.amount` como monto y 100.00 como `share`.
   - Totales del préstamo sin reparto proporcional.
   - `is_implicit = true`.
   - `where not exists (select 1 from public.loan_beneficiaries b where b.loan_id = o.id)`.
3. `union all` de ambas y cálculo de residuo solo para las filas explícitas.
4. Exponer `is_implicit` en el resultado.

`v_report_beneficiaries` hereda `is_implicit` y mantiene el filtro `financial_status <> 'voided'`.

### 1.4 Permisos

- `revoke all` + `grant select` a `authenticated` en las vistas recreadas.
- `notify pgrst, 'reload schema'`.

## 2. Frontend

| Archivo | Cambio |
|---|---|
| `models/loan.model.ts` | `is_implicit: boolean` en `LoanBeneficiary` |
| `validators/loan-form.validators.ts` | `beneficiariesValidator` acepta arreglo vacío; recibe `debtorId`; error solo si hay filas y no suman; error si el deudor aparece |
| `components/loan-form-dialog.component.ts` | Quitar obligatoriedad, textos «opcional», estado vacío, opciones del selector sin el deudor, total solo con filas |
| `components/loan-detail-dialog.component.ts` | Mostrar fila implícita con etiqueta «Deudor»; estado vacío si la vista no devuelve filas |
| `reports/components/reports.component.ts` | Columna/etiqueta «Deudor» para filas implícitas |
| `reports/components/dashboard.component.ts` | Cartera incluye filas implícitas; sin cambio de tarjetas |

El formulario envía `p_beneficiaries: []` cuando no hay filas.

## 3. Seed y pruebas

`supabase/seed/qa_seed.sql`:

- Eliminar el insert masivo que asigna el deudor como beneficiario.
- Agregar una tercera persona QA para poder probar un reparto entre dos personas distintas del deudor.
- Mantener un préstamo con reparto explícito (dos beneficiarios, suma exacta).
- El resto de préstamos queda sin beneficiarios.

Pruebas:

- `beneficiaries.sql`: reescribir CP-140 a CP-152 y agregar CP-153 a CP-158 para cero filas, deudor rechazado e implícito.
- `reports.sql`: ajustar totales y agregar el caso implícito.
- Unitarias: validador, formulario, detalle y reportes.
- e2e: CP-101 (alta sin beneficiarios), CP-102 (deudor rechazado), CP-103 (reporte implícito); ajustar CP-39 a CP-41 y CP-84 al nuevo seed.

## 4. Riesgos

| Riesgo | Mitigación |
|---|---|
| La fila implícita duplica el préstamo si la condición `not exists` falla | Prueba pgTAP que cuenta filas por préstamo |
| El residuo de redondeo se aplica a la fila implícita | El cálculo de residuo solo recorre filas explícitas |
| El seed antiguo vuelve a insertar al deudor | El trigger lo rechaza; el seed se actualiza en el mismo cambio |
| Los e2e dependen de 617.28/617.28 | Recalcular con la tercera persona y actualizar expectativas |

## 5. Orden de implementación

1. Migración 024 y pgTAP.
2. Seed de QA.
3. Modelos, validador y formulario.
4. Detalle y reportes/dashboard.
5. Unitarias y e2e.
6. Documentación y veredicto.
