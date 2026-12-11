# Plan 009: Interés mensual y pagos de solo interés

## Enfoque técnico

El motor se implementa como una **derivación cronológica**, no como un libro de periodos almacenado. Un recorrido único por préstamo avanza desde el desembolso hasta `today()`, corta por cierres mensuales y por fechas de pago, y produce tramos con capital base, días e interés. Sobre ese mismo recorrido se calcula la asignación interés/capital de cada pago. Así, anular o retrofechar un pago no deja acumulados obsoletos: todo se recalcula solo.

Se descarta guardar `loan_interest_periods` porque requeriría mantenimiento por triggers y reparaciones ante anulaciones; a la escala del MVP (un prestamista, cientos de préstamos) el cálculo es asumible y la corrección es más valiosa que el rendimiento.

## Cambios en base de datos (migraciones, RLS, funciones)

Migración `supabase/migrations/20261210000021_021_interest_accrual.sql`:

| Paso | Detalle |
|---|---|
| 1 | `drop view` de `v_report_loans`, `v_loans_overview`, `v_loan_balances`; `drop function get_report_summary` |
| 2 | `alter table loans drop column interest_amount` |
| 3 | `fn_loan_interest_ledger`: recorre periodos y pagos; devuelve tramos |
| 4 | `fn_loan_payment_allocations`: misma iteración, devuelve `interest_portion` / `capital_portion` |
| 5 | `fn_loan_interest_summary`: totales y fechas de alerta por préstamo |
| 6 | `v_loan_interest_periods` (agrega el ledger por periodo) y `v_loan_alerts` |
| 7 | `v_loan_balances`, `v_loans_overview` y `v_report_loans` redefinidas |
| 8 | `get_report_summary` recreada con `interest_pending` |
| 9 | `register_payment` v3: RN-38, saldo a la fecha del pago, mismo bloqueo `for update` |
| 10 | `grant`, `comment`, `notify pgrst, 'reload schema'` |

Reglas de implementación:

- Todos los cortes de fecha usan `public.today()` (America/Lima) y nunca `now()`.
- El cierre mensual se calcula con `least(día_aniversario, último_día_del_mes)`.
- La suma de tramos se redondea por tramo; nunca se redondea el total agregado.
- Las funciones son `security invoker` para respetar RLS; `register_payment` sigue siendo `security definer` con `search_path = ''`.
- Sin tablas nuevas, sin cambios de RLS, sin cambios de privilegios salvo los `grant select` de las vistas nuevas.

## Cambios en frontend (componentes, servicios, rutas)

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `capital_outstanding`, `interest_accrued`, `interest_paid`, `interest_outstanding`, `next_due_date`, `days_to_due`, `overdue_days`, `overdue_since`; se retiran `interest_amount` |
| `features/loans/services/loans.service.ts` | Columnas nuevas; `listPeriods(loanId)` sobre `v_loan_interest_periods`; `listAlerts()` sobre `v_loan_alerts` |
| `features/loans/components/loan-detail-dialog.component.ts` | Resumen nuevo, alerta y cronograma de intereses |
| `features/loans/components/loans.component.ts` | Alerta y saldo compuesto en el listado |
| `features/payments/components/payment-form-dialog.component.ts` | Bloque informativo con interés pendiente y saldo; fecha máxima hoy |
| `features/payments/validators/payment-form.validators.ts` | RN-38 (sin fechas futuras) |
| `features/payments/services/payments.service.ts` | Mensajes de RN-38 y de saldo a la fecha |
| `features/reports/models/report.model.ts` | Columnas y tarjeta de interés por cobrar |
| `features/reports/components/*` | Estadísticas, tabla de préstamos y gráfico de recuperado frente a pendiente ajustados |
| `features/dashboard/**` | Tarjetas «Por vencer (7 días)» y «Vencidos», tabla de próximos cobros |

No hay rutas nuevas. No se crean pantallas nuevas: todo vive en detalle, listado, dashboard y reportes.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| Coste del ledger en el listado (una llamada por préstamo) | Medición con 500 préstamos; índices `payments(loan_id, payment_date)` ya existen; si excede 1 s se documenta y se evalúa vista materializada |
| Diferencias de redondeo entre tramos y totales | Redondeo por tramo y pruebas con casos de 30, 28 y 31 días |
| Cambio de semántica de `interest_rate` (mensual) | La spec 008 se implementa antes; los préstamos de prueba se eliminan con el script de seed |
| Pagos retroactivos | Bloqueo del préstamo y validación del monto contra el saldo a esa fecha |
| Ambigüedad de días en el tramo | Base fija de 30 días documentada (D-02) |
| Dependencia con la spec 010 | Los beneficiarios se reparten sobre `interest_accrued` y `interest_paid`, que esta spec ya expone |
