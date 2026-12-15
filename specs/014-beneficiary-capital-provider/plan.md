# Plan 014: Beneficiarios como aportantes de capital

**Spec:** `specs/014-beneficiary-capital-provider/spec.md`
**Estado:** Hecho (2026-12-15)

---

## 1. Enfoque técnico

La estructura y los cálculos de las specs 010 y 011 se conservan. El cambio es semántico:

- `loan_beneficiaries.amount` se documenta y se presenta como **capital aportado**.
- La fila derivada de un préstamo sin reparto deja de ser el deudor y pasa a ser el prestamista.
- El filtro por beneficiario distingue aportantes explícitos de la fila implícita.

No se duplican cálculos en el frontend: las vistas siguen entregando los montos proporcionales.

## 2. Cambios en base de datos

Migración `supabase/migrations/20261215000026_026_beneficiary_provider_semantics.sql`:

1. Recrear `v_loan_beneficiary_balances`:
   - CTE `implicit`: `beneficiary_id = loan.id`, `person_id = null`, `person_full_name = 'Prestamista'`, `amount = loan.amount`, `share = 100`, `is_implicit = true`.
   - Se conserva la unión, el redondeo y el reparto del residuo por `position`.
2. Recrear `v_report_beneficiaries` con las mismas columnas; el filtro usará `is_implicit`.
3. Actualizar comentarios de `v_loan_beneficiary_balances`, `v_report_beneficiaries`, `fn_loan_beneficiaries_replace` y `fn_loan_beneficiaries_check_totals` para hablar de aportantes y prestamista.
4. `revoke`, `grant select` y `notify pgrst, 'reload schema'`.

No hay cambios de tabla, RLS ni datos.

## 3. Cambios en frontend

| Archivo | Cambio |
|---|---|
| `features/reports/models/report.model.ts` | `OWNER_BENEFICIARY_ID = 'owner'` y tipo del filtro |
| `features/reports/components/report-filters.component.ts` | Opción «Prestamista» con el valor centinela |
| `features/reports/services/reports.service.ts` | `beneficiaryId === OWNER_BENEFICIARY_ID` → `is_implicit = true`; resto → `person_id` |
| `features/reports/components/reports.component.ts` | Etiqueta «Prestamista» en la fila implícita |
| `features/loans/components/loan-detail-dialog.component.ts` | Etiqueta «Prestamista» en la tabla de beneficiarios |
| `features/loans/components/loan-form-dialog.component.ts` | Ayuda, título y estado vacío con «aporta el capital» |
| `features/loans/**` y `features/payments/**` | Comentarios y textos que digan «deudor como beneficiario» |

El filtro por persona ya no debe devolver los préstamos donde la persona es deudora: al filtrar por `person_id` de la fila de beneficiario, la fila implícita (`person_id` nulo) queda fuera.

## 4. Pruebas

- pgTAP en `supabase/tests/beneficiaries.sql` y `reports.sql`: CP-169 a CP-175.
  - Fila implícita con `person_id` nulo y nombre «Prestamista».
  - El deudor no aparece ni como fila explícita ni implícita.
  - Totales por beneficiario iguales al préstamo.
  - Filtro por `is_implicit` en la vista de reportes.
- Unitarias:
  - `report-filters.component.spec.ts`: opción «Prestamista».
  - `reports.service.spec.ts`: condición `is_implicit` y condición `person_id`.
  - `loan-detail-dialog.component.spec.ts`: etiqueta «Prestamista».
  - `loan-form-dialog.component.spec.ts`: textos de aporte.
- e2e:
  - CP-108: detalle de un préstamo sin beneficiarios muestra «Prestamista» al 100 %.
  - CP-109: filtro «Prestamista» en reportes.
  - Ajustar CP-84 y CP-103: Ana ya no aparece en los préstamos de los que es deudora; los conteos se recalculan con el seed.

## 5. Datos de QA

`supabase/seed/qa_seed.sql` no requiere cambios estructurales:

- El préstamo 003 (deudor Luis) mantiene el reparto explícito Ana/Rosa; ahora se lee como aporte de Ana y Rosa.
- El resto de préstamos queda con la fila implícita «Prestamista».
- Los casos e2e de reportes se ajustan a los nuevos conteos.

## 6. Riesgos

| Riesgo | Mitigación |
|---|---|
| Confundir la fila implícita con una persona real | `person_id` nulo y etiqueta «Prestamista»; nunca se inserta en `people` |
| El filtro «Prestamista» no distingue préstamos | Valor centinela explícito y condición `is_implicit` |
| Cambian los conteos de CP-84/CP-103 | Recalcular con el seed y documentar los nuevos valores |
| Textos antiguos en docs o pruebas | Búsqueda de «deudor implícito» y «recibe» en docs, plantillas y specs |

## 7. Orden de implementación

1. Migración 026 y pgTAP.
2. Modelos, filtro y servicio de reportes.
3. Detalle y formulario de préstamo.
4. Seed y e2e.
5. Documentación, ROADMAP y veredicto.
