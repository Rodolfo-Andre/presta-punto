# Spec 009: Interés mensual y pagos de solo interés

**Estado:** Aprobada (2026-12-10)

---

## Descripción del requerimiento

El modelo actual cobra un interés único calculado al crear el préstamo. El negocio cobra **interés mensual sobre el capital pendiente**: cada mes vence el interés, el deudor puede pagarlo (total o parcialmente) sin amortizar capital, y puede pagar capital cuando quiera. Mientras haya capital pendiente se siguen generando intereses; si el interés no se paga, se acumula.

Ejemplo del usuario: préstamo de 1,000.00 al 10 % mensual. Cada mes vencen 100.00. Si el deudor paga el capital completo el día 20 (20 días después del desembolso), el interés se calcula por los días transcurridos y el préstamo queda pagado.

## Objetivo

Reemplazar el interés único por un motor de devengo mensual prorrateado por días, con pagos que se aplican primero al interés y luego al capital, interés acumulado sin capitalizar, alertas de vencimiento y reportes basados en el interés devengado.

## Alcance

### Incluye

- Motor de devengo mensual (porcentaje o monto fijo, según la spec 008) sobre el capital pendiente.
- Prorrateo por días transcurridos y recálculo del tramo en curso cuando se paga capital.
- Acumulación del interés impago sin generar más interés.
- Aplicación de cada pago: primero interés pendiente, luego capital.
- Estados financieros y alertas basados en la cuota de interés y, si existe, en la fecha límite.
- Vistas de periodos de interés, saldos, alertas y reportes.
- Pantallas: detalle del préstamo con cronograma de intereses, listado con alertas, dashboard y reportes.
- Pruebas pgTAP de cálculo, unitarias y e2e.

### No incluye

- Interés moratorio o penalidades (sigue fuera del MVP).
- Interés compuesto.
- Cuotas fijas con cronograma de amortización.
- Beneficiarios (spec 010).

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Las reglas 27–40 son nuevas; las modificadas se marcan «(v2)».

| ID | Regla |
|---|---|
| RN-01 (v2) | Interés del tramo = `round(base × tasa / 100 × días / 30, 2)` si el tipo es porcentaje; `round(monto_fijo × días / 30, 2)` si es monto fijo. Redondeo half-up a 2 decimales por tramo. |
| RN-02 (v2) | `total devengado = capital + interés acumulado a la fecha`. |
| RN-03 (v2) | `saldo = capital pendiente + interés pendiente`. Los pagos anulados no se cuentan. |
| RN-04 (v2) | Cada pago se aplica primero al interés pendiente a su fecha y el excedente al capital. Se deriva del historial, no se guarda. |
| RN-27 | La tasa es mensual y se aplica sobre el capital pendiente al inicio de cada tramo. |
| RN-28 | Los periodos son mensuales desde la fecha de desembolso: el mismo día de cada mes. Si el mes no tiene ese día, el cierre es el último día del mes (31/01 → 28/02). |
| RN-29 | El interés se prorratea por días con base de 30 días por mes: un periodo completo siempre equivale a la tasa mensual. |
| RN-30 | El devengo se corta en `today()`: nunca se muestra interés de días que no han transcurrido. |
| RN-31 | Solo se devenga interés mientras haya capital pendiente. Pagado el capital, el devengo se detiene. |
| RN-32 | Un pago se aplica primero al interés pendiente y, si sobra, reduce capital. |
| RN-33 | Si el pago reduce capital antes del cierre del periodo, los días restantes se calculan sobre el nuevo capital (recálculo por días). |
| RN-34 | El interés impago se acumula y **no** genera interés: sin capitalización. |
| RN-35 | El vencimiento de cada cuota es el cierre de su periodo mensual. |
| RN-36 | «Vencido»: existe al menos un periodo cerrado con interés pendiente, o la fecha límite acordada pasó con saldo mayor que 0. Los días de atraso se cuentan desde el primer cierre impago (o desde la fecha límite, si es anterior). |
| RN-37 | Alerta «Por vencer»: el próximo cierre de interés cae dentro de los próximos 7 días y hay saldo. Alerta «Vencido»: muestra los días transcurridos desde el primer cierre impago. |
| RN-38 | La fecha de pago no puede ser anterior al desembolso ni posterior a `today()` (RN-11 v2: se elimina el pago con fecha futura). |
| RN-39 | Anular un pago recalcula el historial completo de forma cronológica; no se guarda ningún acumulado intermedio. |
| RN-40 | «Intereses generados» = interés acumulado a la fecha; «intereses recuperados» = interés pagado; «intereses por cobrar» = diferencia. |

**Ejemplo (RN-27 a RN-33):** desembolso 10/12/2026 de 1,000.00 al 10 % mensual.

| Fecha | Hecho | Interés del tramo | Pendiente |
|---|---|---|---|
| 10/01/2027 | cierre del primer periodo, sin pagos | 100.00 | interés 100.00 |
| 15/01/2027 | paga 150.00 | — | interés 0, capital 950.00 |
| 10/02/2027 | cierre del segundo periodo | 99.00 (5 días sobre 1,000 = 16.67 + 26 días sobre 950 = 82.33) | interés 99.00 |
| 20/12/2026 (*) | paga capital completo | 33.33 (1,000 × 10 % × 10/30) | pagado |

(*) Variante del usuario: capital pagado a los 10 días, interés solo por esos 10 días.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El detalle muestra: capital, tasa, interés acumulado, interés pagado, interés pendiente, capital pendiente y saldo (destacado). |
| RF-02 | El detalle muestra la alerta de vencimiento: «Vence en N días» o «Vencido hace N días», con texto e icono. |
| RF-03 | El detalle incluye el cronograma de periodos de interés: periodo, capital base, días, interés, interés pagado y estado. |
| RF-04 | El diálogo de pago muestra el interés pendiente y el saldo a la fecha, y advierte que el pago se aplica primero al interés. |
| RF-05 | El formulario de pago no permite fechas futuras (RN-38). |
| RF-06 | El listado de préstamos muestra el saldo compuesto y la alerta de vencimiento en la columna de estado o en una columna propia. |
| RF-07 | El dashboard muestra «Interés por cobrar», «Por vencer (7 días)» y «Vencidos», y una tabla de próximos cobros con fecha e interés del periodo. |
| RF-08 | El reporte de préstamos muestra interés acumulado, interés pendiente, próximo cierre y días de atraso. |
| RF-09 | El resumen de cartera usa interés acumulado y añade intereses por cobrar. |
| RF-10 | Registrar o anular un pago refresca el detalle, el cronograma y las alertas. |

## Requerimientos no funcionales

- El cálculo vive únicamente en la base de datos (`docs/ARCHITECTURE.md`, regla 3); el frontend solo muestra.
- Todo el historial es derivado: no hay tablas de saldos ni de periodos.
- Listado de 500 préstamos con sus periodos en menos de 1 s en el proyecto de desarrollo; si no se cumple, se documenta la medición y se evalúa una vista materializada.
- RLS sin cambios; `anon` sin acceso.
- Fechas con `today()` (America/Lima), nunca con la hora del navegador.
- Pruebas de cálculo con casos límite: mes de 31 días, febrero, pago el mismo día del desembolso, pago el día del cierre, pago parcial de capital, pago que solo cubre interés, anulación.

## Modelo de datos involucrado

### `loans`

| Cambio | Detalle |
|---|---|
| `interest_amount` | Se elimina la columna generada: el interés ya no es un valor único |
| `interest_rate` / `fixed_interest_amount` | Misma estructura de la spec 008; ahora su valor es **mensual** |
| `due_date` | Sigue siendo opcional y solo actúa como fecha límite acordada (RN-36) |

### `payments`

Sin columnas nuevas: la parte de interés y la de capital se derivan de la fecha y el monto (RN-04 v2, RN-39). Se conserva el bloqueo de edición (RN-09) y la anulación con motivo.

### Funciones nuevas

| Función | Contrato |
|---|---|
| `fn_loan_interest_ledger(p_loan_id uuid default null)` | `returns table(loan_id, period_index, period_start, period_end, segment_start, segment_end, days, base_capital, interest)`; `null` = todos los préstamos visibles por RLS. `stable`, `security invoker` |
| `fn_loan_payment_allocations(p_loan_id uuid default null)` | `returns table(payment_id, loan_id, payment_date, amount, interest_portion, capital_portion)`; mismo recorrido cronológico |
| `fn_loan_interest_summary(p_loan_id uuid)` | `returns table(capital_outstanding, interest_accrued, interest_paid, interest_outstanding, capital_paid, next_period_end, first_unpaid_period_end, overdue_days, current_period_start, current_period_end)` |

Recorrido único y secuencial: para cada pago, en orden `(payment_date, created_at, id)`, se devenga desde el cursor hasta la fecha del pago dividiendo por cierres mensuales, se asigna interés y capital, y se avanza el cursor. No existe dependencia circular porque cada tramo usa el capital vigente al inicio del tramo.

### Vistas

| Vista | Contenido |
|---|---|
| `v_loan_interest_periods` | Agrega el ledger por periodo: `loan_id, period_index, period_start, period_end, base_capital, days, interest, interest_paid, interest_outstanding`, `status` (`pending` = periodo abierto, `due` = cerrado e impago, `partial`, `paid`) |
| `v_loan_balances` (redefinida) | `capital_outstanding`, `interest_accrued`, `interest_paid`, `interest_outstanding`, `total_due`, `paid_amount`, `balance`, `interest_recovered`, `principal_recovered`, `financial_status`, `next_due_date`, `days_to_due`, `overdue_days`, `overdue_since` |
| `v_loans_overview` (redefinida) | Añade `interest_type_code`, `interest_type_name`, `next_due_date`, `days_to_due`, `overdue_days` |
| `v_report_loans` (redefinida) | Añade `interest_accrued`, `interest_outstanding`, `next_due_date`, `overdue_days` |
| `v_loan_alerts` (nueva) | Préstamos no anulados con `alert_type` (`due_soon` / `overdue`), `alert_date` y `days` |

### Funciones modificadas

| Función | Cambio |
|---|---|
| `register_payment` | Valida RN-38, valida el monto contra el saldo **a la fecha del pago** y bloquea el préstamo |
| `get_report_summary` | Se elimina y recrea con `interest_pending`; intereses generados = acumulados (RN-40) |
| `fn_loans_enforce_update_rules` | RN-13 sigue bloqueando monto, tasa, moneda y desembolso con pagos vigentes |
| `void_payment`, `void_loan` | Sin cambios de firma; el efecto se recalcula en las vistas |

## Diseño técnico

Migración `021_interest_accrual.sql`:

1. Eliminar vistas dependientes y `get_report_summary` (por cambio de columnas).
2. `alter table loans drop column interest_amount`.
3. Crear `fn_loan_interest_ledger`, `fn_loan_payment_allocations` y `fn_loan_interest_summary` (plpgsql, `security invoker`, `search_path = ''`).
4. Crear `v_loan_interest_periods`, `v_loan_alerts` y recrear `v_loan_balances`, `v_loans_overview`, `v_report_loans`.
5. Recrear `get_report_summary` con `interest_pending`.
6. Reemplazar `register_payment` (RN-38 y saldo a la fecha).
7. `grant`, `comment`, `notify pgrst, 'reload schema'`.

Decisiones de implementación:

| ID | Decisión | Motivo |
|---|---|---|
| D-01 | Todo derivado, sin tablas de periodos ni de saldos | RN-03; las anulaciones y los pagos retroactivos no deben dejar acumulados obsoletos |
| D-02 | Base de 30 días por mes | Un periodo completo equivale exactamente a la tasa mensual y evita saltos entre meses de 28 y 31 días |
| D-03 | Redondeo por tramo a 2 decimales | Coincide con RN-05 y con lo que se muestra; el total es la suma de tramos visibles |
| D-04 | Un pago con fecha futura deja de permitirse | No se puede pagar interés que aún no se devengó (RN-38) |
| D-05 | El pago por encima del interés reduce capital en la misma fecha y recalcula el tramo | Pedido explícito del usuario (respuesta 6) |
| D-06 | «Vencido» también por fecha límite acordada, si existe | Conserva el sentido de `due_date` sin obligar a usarla |

## Interfaz

- Detalle del préstamo (sección «Detalle de préstamo» de `docs/UI_GUIDELINES.md`): el resumen pasa de «monto, interés, total» a «capital, tasa, interés acumulado, interés pagado, interés pendiente, capital pendiente y saldo».
- Alerta de vencimiento con color de estado de la sección «Colores de estado» y siempre texto + icono.
- Cronograma de intereses como tabla dentro del detalle, con paginación simple o desplazamiento; estado con las etiquetas Vigente/Cancelado/Vencido ya definidas.
- Diálogo de pago: bloque informativo con interés pendiente y saldo; sin recálculos en el cliente.
- Dashboard: dos tarjetas nuevas y una tabla de próximos cobros; estados de carga, vacío y error existentes.
- Reportes: columnas nuevas en la tabla y `—` cuando no aplique.
- No se añaden colores, tipografías ni patrones; cualquier necesidad nueva se anota como pregunta abierta.

## Criterios de aceptación

1. **Dado** un préstamo de 1,000.00 al 10 % mensual desembolsado el 10/12/2026, **cuando** es 10/01/2027, **entonces** el interés acumulado es 100.00.
2. **Dado** ese préstamo, **cuando** el 10/01/2027 el deudor paga 60.00, **entonces** el interés pendiente es 40.00, el capital pendiente 1,000.00 y el saldo 1,040.00.
3. **Dado** el mismo préstamo sin pagos, **cuando** el 10/02/2027 paga 300.00, **entonces** se aplican 200.00 al interés acumulado y 100.00 al capital; el capital pendiente es 900.00.
4. **Dado** un pago de 300.00 el 20/12/2026 con 1,000.00 de capital, **cuando** se registra, **entonces** el interés generado es 33.33 (10/30 del 10 %) y el saldo queda en 733.33.
5. **Dado** un préstamo con capital pendiente cero, **cuando** pasa un mes, **entonces** el interés acumulado no aumenta.
6. **Dado** un periodo cerrado con interés pendiente, **cuando** se consulta el listado, **entonces** el préstamo figura Vencido y los días se cuentan desde ese cierre.
7. **Dado** un préstamo cuyo próximo cierre es en 3 días, **cuando** se consulta el dashboard, **entonces** aparece en «Por vencer (7 días)».
8. **Dado** un pago anulado, **cuando** se recargan el detalle y los reportes, **entonces** el interés vuelve a estar pendiente y los totales coinciden con el historial.
9. **Dado** un pago con fecha de mañana, **cuando** se intenta registrar, **entonces** la base de datos lo rechaza (RN-38).
10. **Dado** un pago mayor que el saldo a su fecha, **cuando** se intenta registrar, **entonces** se rechaza (RN-07 v2).
11. **Dado** un préstamo con tipo monto fijo de 60.00, **cuando** transcurre un mes completo, **entonces** el interés acumulado es 60.00.
12. **Dado** el reporte de una moneda, **cuando** se calcula el resumen, **entonces** intereses generados = intereses recuperados + intereses por cobrar.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/loans.sql` | Devengo por periodo, prorrateo, mes de 31, febrero, pago el día del desembolso, pago el día del cierre, tipo monto fijo |
| `supabase/tests/payments.sql` | Asignación interés/capital, pago que solo cubre interés, pago que amortiza capital, anulación y recálculo, fecha futura rechazada, pago mayor al saldo de la fecha |
| `supabase/tests/reports.sql` | Interés acumulado, por cobrar, conteos y alertas |
| `web/src/app/features/loans/**/*.spec.ts` | Modelo, formato de tasa y de saldo, cronograma, alertas |
| `web/src/app/features/payments/**/*.spec.ts` | Validadores de fecha y monto; mensajes |
| `web/src/app/features/reports/**/*.spec.ts` | Nuevas tarjetas y columnas |
| `web/e2e/loans.spec.ts` | Alta, detalle con cronograma, alerta por vencer, pago de solo interés y pago total |
| `web/e2e/payments.spec.ts` | Pago parcial de interés, pago de capital, anulación y recálculo |
| `web/e2e/reports.spec.ts` | Intereses acumulados y por cobrar |

## Preguntas abiertas

Ninguna. Las decisiones D-01 a D-06 son las aprobadas en la conversación del 2026-12-10; cualquier cambio se anota aquí antes de implementar.
