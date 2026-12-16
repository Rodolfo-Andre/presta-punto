# Spec 015: Interés inicial pendiente y prepago de interés

**Estado:** Hecha (2026-12-16)

---

## Descripción del requerimiento

Al crear un préstamo, el interés del primer periodo debe quedar pendiente de pago **desde el día del desembolso**, aunque su fecha de vencimiento sea el cierre mensual. Si el deudor paga todo el capital antes del cierre, el interés del periodo se prorratea por los días transcurridos y el exceso pagado queda como saldo a favor.

Además, el deudor puede **adelantar interés de periodos futuros**: un pago de tipo «Interés» que supere el interés pendiente queda como interés prepagado y se aplica automáticamente a los siguientes periodos al iniciar. El interés prepagado cuenta como interés recuperado; las devoluciones lo reducen.

Ejemplo base: préstamo de S/ 1,000.00 al 10 % mensual con desembolso el 15/12/2026.

| Periodo | Rango | Interés |
|---|---|---|
| P1 | 15/12/2026 – 15/01/2027 | S/ 100.00 |
| P2 | 15/01/2027 – 15/02/2027 | S/ 100.00 |
| P3 | 15/02/2027 – 15/03/2027 | S/ 100.00 |

- El 15/12/2026, P1 queda pendiente por S/ 100.00; todavía no está vencido.
- En el primer mes el deudor paga S/ 100.00 de interés: cubre P1.
- En el segundo mes paga S/ 200.00 de interés: cubre P2 y deja S/ 100.00 prepagados para P3.
- El 15/02/2027, al iniciar P3, el prepagado cubre su interés automáticamente.

Los datos y pagos actuales son de prueba y se eliminan antes de aplicar la migración; no hay historial que migrar.

## Objetivo

Reconocer el interés desde el inicio de cada periodo, permitir el pago anticipado de interés y prorratear por días cuando cambie el capital, manteniendo el cálculo derivado en la base de datos y la separación estricta entre pagos de capital e interés.

## Alcance

### Incluye

- Interés del primer periodo pendiente desde el desembolso.
- Interés de cada periodo reconocido completo al iniciar el periodo, ajustado por días cuando cambia el capital.
- Prorrateo del periodo en curso al pagar capital antes del cierre.
- Pagos de tipo «Interés» que superen el interés pendiente: el excedente queda como interés prepagado.
- Aplicación automática del prepagado a los siguientes periodos, en orden cronológico.
- Devolución del interés prepagado cuando ya no hay capital pendiente.
- Conteo del prepagado como interés recuperado, con indicador separado de prepagado.
- Vistas, reportes, dashboard, detalle, formulario de pago, seed y pruebas adaptados.
- Migración 027 posterior a la 026.

### No incluye

- Interés moratorio, interés compuesto ni cronograma de cuotas de capital.
- Pagos mixtos en una sola fila (capital e interés siguen siendo pagos separados).
- Aplicación automática del prepagado al capital (requiere una devolución explícita).
- Transferencia de saldo a favor entre préstamos.
- Cambiar la modalidad de pago ni la fecha límite opcional.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se sustituyen RN-07, RN-30, RN-32, RN-33, RN-36 y RN-40, y se agregan RN-50 a RN-55.

| ID | Regla |
|---|---|
| RN-07 (v4) | El monto del pago debe ser mayor que 0. Capital: no supera el capital pendiente. Interés: si hay capital pendiente puede ser cualquier monto; si no hay capital pendiente, no supera el interés pendiente. |
| RN-27 | La tasa mensual se aplica sobre el capital pendiente al inicio de cada tramo. |
| RN-28 | Los periodos son mensuales desde el desembolso, con cierre el mismo día del mes siguiente o el último día si no existe. |
| RN-29 | Prorrateo por días con base de 30 días por mes; un periodo completo sin cambios de capital equivale a la tasa mensual. |
| RN-30 (v3) | El interés de un periodo se reconoce completo al iniciar el periodo. Solo se reconoce el periodo en curso y los anteriores; los periodos futuros no se generan hasta su fecha de inicio. El periodo en curso se recalcula por días si cambia el capital. |
| RN-31 | Solo se reconoce interés mientras haya capital pendiente. |
| RN-32 (v3) | Dentro de los pagos de tipo interés, el interés pendiente se cubre del periodo más antiguo al más reciente; el excedente queda como interés prepagado. |
| RN-33 (v2) | Un pago de capital recalcula el interés del periodo en curso por días: días transcurridos con el capital anterior y días restantes con el capital nuevo. Si el capital queda en cero, solo se cobran los días transcurridos. |
| RN-34 | El interés impago se acumula y no genera interés. El interés prepagado no genera interés. |
| RN-35 | Cada cuota vence al cierre de su periodo mensual. |
| RN-36 (v2) | «Pendiente» no es «vencido»: el interés del periodo en curso está pendiente desde el inicio del periodo, pero solo se marca vencido al superar el cierre o la fecha límite. Los días de atraso se cuentan desde el primer cierre impago o la fecha límite. |
| RN-38 | La fecha de pago no puede ser futura ni anterior al desembolso. |
| RN-39 | Anular un pago o registrar uno retroactivo recalcula todo el historial de forma cronológica. |
| RN-40 (v3) | Interés generado = interés reconocido de los periodos iniciados. Interés recuperado = pagos de interés vigentes menos devoluciones vigentes, incluido el prepagado. Interés pendiente por préstamo = `max(generado − recuperado, 0)`. Interés prepagado = `max(recuperado − generado, 0)`. |
| RN-47 | Todo pago tiene un tipo activo del catálogo de sistema `payment_type`: `capital` o `interest`. |
| RN-48 | Un pago de interés no amortiza capital y un pago de capital no paga interés. El interés prepagado nunca reduce capital automáticamente. |
| RN-49 (v2) | Un pago retroactivo o una anulación no pueden dejar pagos existentes sin cobertura en su componente; el interés que exceda lo reconocido se convierte en prepagado y no se rechaza por ese motivo. |
| RN-50 | El interés del primer periodo queda pendiente desde la fecha de desembolso. |
| RN-51 | El excedente de un pago de interés sobre el interés pendiente queda como interés prepagado y se consume automáticamente al iniciar los siguientes periodos. El pago no se divide ni se duplica en el historial. |
| RN-52 | Si al pagar capital el interés reconocido baja por debajo del interés ya recuperado, la diferencia queda como interés prepagado. |
| RN-53 | Cuando el capital pendiente es cero, el interés prepagado se puede devolver mediante un movimiento de devolución con fecha no futura y motivo obligatorio. La devolución no supera el prepagado vigente. |
| RN-54 | Las devoluciones reducen el interés recuperado y el prepagado. Se registran y no se editan; un error se corrige anulando la devolución con motivo. |
| RN-55 | El interés prepagado se reparte entre los beneficiarios en la misma proporción que el capital aportado, igual que el interés recuperado (RN-44). Las devoluciones reducen ese reparto. |

### Ejemplo de prorrateo

Préstamo de S/ 1,000.00 al 10 % mensual desembolsado el 15/12/2026. El 25/12/2026 (10 días después) se paga todo el capital:

| Concepto | Monto |
|---|---|
| Interés reconocido del periodo (10/30) | S/ 33.33 |
| Interés pagado el 15/12 | S/ 100.00 |
| Interés prepagado resultante | S/ 66.67 |
| Capital pendiente | S/ 0.00 |
| Devolución posible | Hasta S/ 66.67 |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | Al crear un préstamo, el detalle muestra el interés del primer periodo como pendiente y el saldo incluye capital más interés pendiente. El préstamo no figura vencido antes del cierre. |
| RF-02 | El cronograma incluye los periodos iniciados con su interés reconocido, pagado, pendiente y estado. |
| RF-03 | El resumen del detalle muestra «Interés prepagado» cuando es mayor que cero. |
| RF-04 | El formulario de pago de tipo «Interés» permite un monto mayor al interés pendiente si hay capital pendiente y explica que el excedente queda prepagado. |
| RF-05 | Si no hay capital pendiente, el pago de interés se limita al interés pendiente. |
| RF-06 | El historial conserva un solo movimiento por pago, con su tipo y monto; el detalle explica que parte del pago de interés quedó prepagada cuando corresponda. |
| RF-07 | El detalle permite registrar una «Devolución de interés prepagado» cuando el capital pendiente es cero y el prepagado es mayor que cero, con fecha y motivo. |
| RF-08 | La devolución se muestra en el historial como movimiento propio; la anulación de una devolución requiere motivo. |
| RF-09 | Dashboard y reportes muestran el interés recuperado incluyendo el prepagado y un indicador separado de interés prepagado; «interés por cobrar» nunca es negativo. |
| RF-10 | Los reportes por beneficiario y la cartera cuadran con los totales del préstamo, incluido el prepagado y las devoluciones. |
| RF-11 | Registrar o anular pagos o devoluciones refresca el detalle, el cronograma, los reportes y el dashboard. |

## Requerimientos no funcionales

- Todo el cálculo sigue siendo derivado en la base de datos; el frontend no recalcula intereses, prepagado ni saldos.
- Sin tablas de periodos ni de saldos; el historial se reconstruye cronológicamente desde pagos y devoluciones.
- RLS por `owner_id` en las devoluciones; `anon` sin acceso.
- Fechas con `today()` (America/Lima); sin fechas futuras.
- Migración 027 segura e idempotente sobre una base sin pagos ni devoluciones de prueba; termina con `notify pgrst, 'reload schema'`.
- Rendimiento: listado de 500 préstamos con periodos y prepagado en menos de 1 s en desarrollo.
- Sin documentos de identidad en logs ni errores.

## Modelo de datos involucrado

### `loan_refunds` (nueva)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK, `gen_random_uuid()` |
| `owner_id` | uuid | FK a `auth.users`, obligatorio; RLS |
| `loan_id` | uuid | FK a `loans`, obligatorio |
| `amount` | numeric(14,2) | > 0; no supera el prepagado vigente |
| `refund_date` | date | No futura, no anterior al desembolso |
| `reason` | text | Obligatorio, no vacío |
| `status` | text | `active` o `voided` |
| `void_reason`, `voided_at` | text, timestamptz | Solo al anular |
| `created_at` | timestamptz | `now()` |

Restricciones: `unique (loan_id, ...)` no aplica; sí triggers de validación y permiso de escritura solo por RPC.

### Funciones

| Función | Cambio |
|---|---|
| `fn_loan_interest_core` | Reconoce el periodo iniciado completo y lo recalcula por días ante cambios de capital; devuelve segmentos del periodo en curso proyectado hasta su cierre |
| `fn_loan_interest_ledger` | Sin cambio de firma; tramos del periodo reconocido |
| `fn_loan_payment_allocations` | Interés aplicado a periodos reconocidos en orden FIFO y excedente prepagado |
| `fn_loan_interest_summary` | Agrega `interest_prepaid`, `interest_refunded`; `interest_outstanding` no negativo |
| `fn_loan_balance_at` | Saldo de capital e interés a una fecha con la nueva semántica |
| `register_payment` | v5: valida RN-07 v4, RN-38 y RN-49 v2; permite prepago de interés |
| `register_interest_refund` | Nueva RPC transaccional: valida RN-53, registra devolución y bloquea el préstamo |
| `void_interest_refund` | Nueva RPC: anula una devolución con motivo (RN-54) |
| `get_report_summary` | Interés recuperado incluye prepagado; agrega interés prepagado; por cobrar nunca negativo |

### Vistas

| Vista | Cambio |
|---|---|
| `v_loan_interest_periods` | Periodos iniciados; `interest_paid`, `interest_outstanding` y estado; el prepagado se refleja cuando cubre el periodo |
| `v_loan_balances` | `interest_prepaid`, `interest_refunded`, `interest_recovered`; `balance` sin negativos; semántica de RN-40 v3 y RN-03 v2 |
| `v_loans_overview` | Hereda los campos nuevos |
| `v_loan_alerts` | Alerta de vencimiento con el interés pendiente del próximo periodo iniciado; no marca vencido un periodo abierto |
| `v_report_loans` | Campos nuevos de interés prepagado y recuperado |
| `v_loan_movements` | Incluye devoluciones y anulaciones de devolución |
| `v_loan_beneficiary_balances` / `v_report_beneficiaries` | Reparten interés recuperado y prepagado por aportación de capital |

### Cambios de reglas existentes

- RN-03 v2: `saldo = capital pendiente + interés pendiente` (sin restar el prepagado; el prepagado se muestra aparte).
- RN-04 v3 y RN-47 sin cambios de tipo; cambia el tope del interés y la regla FIFO del prepago.
- RN-02 v2 se mantiene: `total devengado = capital + interés acumulado`.

## Diseño técnico

Migración `supabase/migrations/20261215000027_027_prepaid_interest.sql`:

1. Verificar que no existan pagos ni devoluciones de prueba; si existen, abortar con mensaje que remita a `seed/cleanup_keep_system_catalogs.sql`.
2. Crear `loan_refunds` con RLS, políticas por `owner_id` y permisos de solo lectura para `authenticated`.
3. Reescribir `fn_loan_interest_core`:
   - Reconoce el periodo en curso completo al inicio y proyecta los días restantes con el capital vigente.
   - Corta la proyección si el capital llega a cero; el interés queda prorrateado por los días transcurridos.
   - Divide el periodo en tramos por pagos de capital.
4. Reescribir la asignación de pagos: los pagos de interés se aplican a los periodos reconocidos en orden y el excedente es prepagado; los pagos de capital no consumen interés.
5. Calcular el resumen por préstamo con `interest_prepaid = max(recuperado − generado, 0)` e `interest_outstanding = max(generado − recuperado, 0)`.
6. Crear `register_interest_refund` y `void_interest_refund`; actualizar `register_payment` a v5; bloquear el préstamo en cada RPC.
7. Recrear vistas de periodos, saldos, listado, alertas, reportes, movimientos y beneficiarios; actualizar `get_report_summary`.
8. Comentarios, `grant`, `revoke` y `notify pgrst, 'reload schema'`.

Frontend:

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `interest_prepaid`, `interest_refunded`, `interest_recovered` |
| `features/payments/models/payment.model.ts` | Movimientos de devolución y anulación de devolución |
| `features/payments/components/payment-form-dialog.component.ts` | Tope de interés según RN-07 v4 y texto de prepago |
| `features/payments/validators/payment-form.validators.ts` | Permitir monto de interés mayor al pendiente si hay capital |
| `features/payments/components/interest-refund-dialog.component.ts` | Alta y anulación de devolución |
| `features/loans/components/loan-detail-dialog.component.ts` | Tarjeta «Interés prepagado», acción de devolución y estados del cronograma |
| `features/loans/components/loan-form-dialog.component.ts` | Sin cambios funcionales; textos de ayuda del interés inicial si aplica |
| `features/reports/**` | Campos de prepagado/recuperado, filtros y totales |
| `features/dashboard/**` | Indicador de interés prepagado y cartera actualizada |

## Interfaz

- El detalle muestra, además de los importes actuales, «Interés prepagado» cuando sea mayor que cero, con el texto «Se aplicará automáticamente a los próximos periodos».
- El cronograma muestra solo periodos iniciados; al iniciar un periodo cubierto por prepagado aparece como pagado. No se proyectan meses futuros ilimitados.
- El formulario de pago mantiene «Tipo de pago» obligatorio. Con «Interés» y capital pendiente muestra: «Puedes adelantar interés para los próximos periodos; el excedente quedará prepagado». Sin capital pendiente muestra el interés pendiente como disponible máximo.
- La devolución se ofrece en el detalle cuando el capital pendiente es cero y hay prepagado; pide monto, fecha y motivo obligatorio. Se muestra en el historial como movimiento propio con estado Vigente/Anulado.
- Reportes y dashboard muestran el prepagado en un indicador separado; «Interés por cobrar» nunca se muestra negativo.
- Se mantienen los patrones de `docs/UI_GUIDELINES.md`; cualquier tarjeta o columna nueva se documenta antes de implementar.

## Criterios de aceptación

1. **Dado** un préstamo de S/ 1,000.00 al 10 % mensual desembolsado el 15/12/2026, **cuando** se consulta el mismo día, **entonces** el interés del primer periodo es S/ 100.00 pendiente, el saldo es S/ 1,100.00 y el préstamo no está vencido.
2. **Dado** ese préstamo, **cuando** en el primer mes se paga S/ 100.00 de interés, **entonces** el interés pendiente queda en S/ 0.00 y el capital sigue en S/ 1,000.00.
3. **Dado** el mismo préstamo con P2 iniciado, **cuando** se paga S/ 200.00 de interés, **entonces** S/ 100.00 cubren P2, S/ 100.00 quedan prepagados, el interés recuperado es S/ 200.00 y el pendiente es S/ 0.00.
4. **Dado** ese préstamo con S/ 100.00 prepagados, **cuando** llega el 15/02/2027, **entonces** P3 se reconoce por S/ 100.00 y el prepagado se consume automáticamente sin nuevo pago.
5. **Dado** el préstamo de S/ 1,000.00 al 10 %, **cuando** el 25/12/2026 se paga todo el capital, **entonces** el interés del periodo es S/ 33.33; si ya se habían pagado S/ 100.00 de interés, el prepagado es S/ 66.67.
6. **Dado** un préstamo con capital pendiente cero y S/ 66.67 prepagados, **cuando** se registra una devolución por S/ 66.67 con motivo, **entonces** el prepagado y el interés recuperado neto bajan a S/ 33.33.
7. **Dado** un préstamo de S/ 1,000.00 al 10 % con un pago parcial de capital de S/ 100.00 el día 10, **cuando** se consulta el interés del periodo, **entonces** es S/ 93.33 (10 días sobre S/ 1,000.00 y 20 días sobre S/ 900.00).
8. **Dado** un préstamo con capital pendiente cero, **cuando** se intenta un pago de interés mayor al interés pendiente, **entonces** la base de datos lo rechaza.
9. **Dado** un pago de interés con capital pendiente, **cuando** supera el interés pendiente, **entonces** la base de datos lo acepta y el excedente no reduce capital.
10. **Dado** un préstamo con prepagado, **cuando** se consultan dashboard, reportes y beneficiarios, **entonces** los totales cuadran, el interés por cobrar no es negativo y el prepagado se muestra aparte.
11. **Dado** una anulación o un pago retroactivo, **cuando** se recalcula el historial, **entonces** el interés, el prepagado y el saldo se reconstruyen de forma cronológica.
12. **Dado** el cambio, **cuando** se ejecuta la regresión, **entonces** pgTAP, unitarias, e2e, `lint`, `build` y formato pasan.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/loans.sql` | Primer periodo pendiente desde el desembolso, periodo abierto no vencido, prorrateo por pago total y parcial, monto fijo |
| `supabase/tests/payments.sql` | Prepago de interés, tope con capital cero, pago de capital que genera prepagado, anulación, pago retroactivo, RN-49 v2 |
| `supabase/tests/loans.sql` / nuevos `prepaid_interest.sql` | Devoluciones, anulación de devolución, prepagado consumido al iniciar periodo, RLS |
| `supabase/tests/reports.sql` | Interés recuperado con prepagado, por cobrar no negativo, indicador de prepagado, totales por beneficiario |
| `web/src/app/features/payments/**/*.spec.ts` | Formulario de interés con prepago, tope con capital cero, devolución |
| `web/src/app/features/loans/**/*.spec.ts` | Detalle con prepagado, cronograma, movimientos de devolución |
| `web/src/app/features/reports/**/*.spec.ts` | Tarjetas y columnas nuevas, totales |
| `web/e2e/loans.spec.ts` | CP-110: interés inicial pendiente; CP-111: prepago de interés y consumo; CP-112: devolución |
| `web/e2e/payments.spec.ts` | Pago de interés adelantado, pago de capital con prorrateo, anulación |
| `web/e2e/reports.spec.ts` | Interés recuperado y prepagado en dashboard y reportes |

## Preguntas abiertas

Ninguna. Decisiones cerradas el 2026-12-15:

1. **Presentación del saldo y reportes con prepagado.** Interés recuperado = pagos de interés vigentes − devoluciones vigentes (incluye prepagado). Interés prepagado = `max(recuperado − generado, 0)`; interés por cobrar = `max(generado − recuperado, 0)` por préstamo. Saldo pendiente = capital pendiente + interés pendiente (sin restar el prepagado), con «Interés prepagado» mostrado aparte y como indicador en dashboard y columna en reportes.
2. **Reparto del prepagado a beneficiarios.** El prepagado se reparte en la misma proporción que el capital aportado (RN-44, RN-55) y las devoluciones reducen ese reparto.
