# Plan 018: Alertas de vencimiento solo con interés del periodo pendiente

## Enfoque técnico

Recrear `v_loan_alerts` con la condición de interés pendiente del periodo mayor que 0.00 para las alertas `due_soon` y `overdue`, y alinear los avisos de listado, reportes y detalle con el mismo criterio usando `interest_outstanding`, que ya existe en los modelos de préstamo y reportes.

## Cambios en base de datos (migraciones, RLS, funciones)

- Migración `20261226000030_030_due_soon_period_interest.sql`:
  - Recrear `public.v_loan_alerts` con la condición `coalesce(p.interest_outstanding, 0) > 0` para todas las alertas (PA-01: también `overdue`).
  - Conservar columnas, `security_invoker`, permisos (`authenticated` solo lectura) y comentario.
  - Terminar con `notify pgrst, 'reload schema'`.
- No cambian tablas, `fn_loan_interest_summary`, `v_loan_balances`, `v_loans_overview` ni `v_report_loans`.

## Cambios en frontend (componentes, servicios, rutas)

- `web/src/app/features/loans/utils/loan-format.ts`: `dueSoonLabel(daysToDue, interestOutstanding)` devuelve `null` si `interestOutstanding <= 0`.
- `loans.component.ts`, `reports.component.ts` (préstamos y beneficiarios) y `loan-detail-dialog.component.ts`: pasar `interest_outstanding` al helper.
- `loan-detail-dialog.component.ts`: el mensaje «Vencido hace N días» exige además `interest_outstanding > 0`.
- Modelos y servicios sin cambios de contrato.
- Pruebas unitarias de `dueSoonLabel` y de los componentes afectados.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| Consultas que filtran `v_loan_alerts` por `alert_type` | Mantener columnas y permisos; probar `due_soon` y `overdue` en pgTAP y regresión |
| Avisos contradictorios entre dashboard y listado | Aplicar el mismo criterio en frontend y base de datos |
| Préstamos con estado financiero «Vencido» sin interés pendiente | Mantener `financial_status` y la etiqueta de estado; solo se suprime la alerta y el aviso de vencimiento |
| Préstamos sin interés pero con capital pendiente | Documentar en RN-37 y cubrir con pgTAP tasa 0 % |
