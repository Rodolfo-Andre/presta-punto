# Plan 015: Interés inicial pendiente y prepago de interés

**Spec:** `specs/015-initial-and-prepaid-interest/spec.md`
**Estado:** Hecha (2026-12-16)

---

## 1. Enfoque técnico

El motor derivado de la spec 009 se mantiene, pero cambia el momento de reconocimiento del interés:

- El interés de cada periodo se reconoce completo al **iniciar** el periodo.
- Mientras el periodo está abierto, se recalcula como proyección de los días restantes con el capital vigente.
- Un pago de capital corta el periodo en tramos por días y recalcula el interés.
- Si el capital llega a cero, el periodo solo cobra los días transcurridos.
- Los pagos de interés cubren primero el interés reconocido; el excedente es prepagado y se consume al iniciar los siguientes periodos.

No se crean tablas de periodos ni de saldos. Solo se agrega `loan_refunds` para registrar devoluciones de prepagado, porque son movimientos de dinero que deben conservar fecha, motivo y trazabilidad.

## 2. Fórmulas derivadas por préstamo

Para la fecha de corte `p_as_of`:

| Concepto | Fórmula |
|---|---|
| `interest_generated` | Suma de intereses de periodos iniciados hasta la fecha de corte; el periodo en curso se proyecta según el capital vigente |
| `interest_recovered` | Suma de pagos de interés vigentes − suma de devoluciones vigentes |
| `interest_outstanding` | `max(interest_generated − interest_recovered, 0)` |
| `interest_prepaid` | `max(interest_recovered − interest_generated, 0)` |
| `capital_outstanding` | Capital del préstamo − pagos de capital vigentes |
| `balance` | `capital_outstanding + interest_outstanding` |
| `total_due` | `capital del préstamo + interest_generated` |

El interés por periodo se distribuye FIFO: primero periodos cerrados impagos, luego el periodo en curso. El prepagado no se asigna a periodos futuros hasta que estos inician. En reportes agregados, `interest_outstanding` e `interest_prepaid` se suman por préstamo antes de agregar; nunca se compensa el prepagado de un préstamo con la deuda de otro.

## 3. Base de datos

Migración `supabase/migrations/20261215000027_027_prepaid_interest.sql`:

1. Comprobar que no haya pagos ni devoluciones de prueba; abortar con mensaje que remita a `seed/cleanup_keep_system_catalogs.sql`.
2. Crear `loan_refunds`:
   - `id`, `owner_id`, `loan_id`, `amount`, `refund_date`, `reason`, `status`, `void_reason`, `voided_at`, `created_at`.
   - CHECK de monto > 0, estado `active`/`voided` y motivo no vacío.
   - FK a `loans` y `auth.users`; índices por `loan_id` y `owner_id`.
   - RLS con políticas de `select` por `owner_id`; sin escrituras directas para `authenticated`.
   - `grant select` a `authenticated`; `revoke` a `anon`.
3. Reescribir `fn_loan_interest_core`:
   - Para cada préstamo, avanzar por periodos mensuales desde el desembolso hasta el periodo que contiene `p_as_of` (o la fecha de anulación si está anulado).
   - Reconocer cada periodo iniciado completo; proyectar los días restantes del periodo en curso con el capital vigente.
   - Cortar tramos en pagos de capital; si el capital queda en cero, cerrar el devengo en esa fecha.
   - Ajustar el periodo completo sin cambios de capital a la tasa mensual exacta (RN-29).
4. Reescribir `fn_loan_payment_allocations`:
   - Pagos de interés aplicados a periodos reconocidos en orden cronológico.
   - Excedente marcado como prepagado; pagos de capital separados.
5. Actualizar `fn_loan_interest_summary` y `fn_loan_balance_at` con las fórmulas de la sección 2.
6. Crear RPC:
   - `register_interest_refund(p_loan_id, p_amount, p_refund_date, p_reason)`:
     - Bloquea el préstamo.
     - Exige capital pendiente cero, monto > 0 y <= prepagado vigente, fecha entre desembolso y `today()`, motivo no vacío.
     - Inserta devolución activa.
   - `void_interest_refund(p_refund_id, p_reason)`:
     - Bloquea el préstamo y la devolución; exige motivo; marca `voided`.
7. Actualizar `register_payment` a v5:
   - Tipo válido.
   - Fecha entre desembolso y `today()`.
   - Capital: monto <= capital pendiente a la fecha.
   - Interés: si hay capital pendiente a la fecha, monto sin tope superior; si no hay capital, monto <= interés pendiente.
   - Recalcular después de insertar y rechazar solo saldos de capital negativos o pagos sin cobertura en su tipo; el exceso de interés es prepagado válido.
8. Recrear vistas dependientes:
   - `v_loan_interest_periods`: periodos iniciados, interés, pagado, pendiente y estado; sin periodos futuros.
   - `v_loan_balances`: agrega `interest_prepaid`, `interest_refunded`; `balance` y `financial_status` según RN-40 v3.
   - `v_loans_overview`, `v_loan_alerts`, `v_report_loans`, `v_report_beneficiaries`, `v_loan_beneficiary_balances`.
   - `v_loan_movements`: unión con devoluciones y anulaciones de devolución; tipo de movimiento nuevo.
   - `get_report_summary`: nuevos campos de prepagado y recuperado; por cobrar no negativo.
9. Comentarios, permisos y `notify pgrst, 'reload schema'`.

## 4. Frontend

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `interest_prepaid`, `interest_refunded`, `interest_recovered` |
| `features/payments/models/payment.model.ts` | `InterestRefund`, tipos de movimiento de devolución |
| `features/payments/services/payments.service.ts` | RPC de devolución y anulación; refresco |
| `features/payments/components/payment-form-dialog.component.ts` | Tope de interés según RN-07 v4, ayuda de prepago |
| `features/payments/validators/payment-form.validators.ts` | Validación de interés con y sin capital pendiente |
| `features/payments/components/interest-refund-dialog.component.ts` | Nuevo diálogo de devolución con monto, fecha y motivo |
| `features/loans/components/loan-detail-dialog.component.ts` | Tarjeta de prepagado, cronograma, acciones y movimientos de devolución |
| `features/loans/components/loan-form-dialog.component.ts` | Ayuda de interés inicial si la guía lo requiere |
| `features/reports/**` | Columnas, tarjetas y totales con prepagado/recuperado |
| `features/dashboard/**` | Indicador de prepagado y cartera |

Mensajes de error traducidos en los servicios mediante `postgrest-error.ts`; sin `RN-XX` en textos visibles (`spec 013`).

## 5. Pruebas

- pgTAP:
  - Nuevo `supabase/tests/prepaid_interest.sql` o ampliación de `loans.sql`, `payments.sql` y `reports.sql`: CP-174 en adelante.
  - Primer periodo pendiente desde el desembolso, no vencido antes del cierre.
  - Prorrateo por pago total y parcial de capital; mes de 31 días y febrero.
  - Prepago con cualquier monto, consumo automático al iniciar el siguiente periodo, tope con capital cero.
  - Devolución, anulación de devolución, RLS.
  - Reportes, dashboard, beneficiarios y cuadre de totales.
  - Regresión completa sin fallos.
- Unitarias: modelos, validadores, diálogo de pago, detalle, devolución, reportes, dashboard.
- e2e: CP-110 a CP-112 y ajustes de los CP existentes de saldos, alertas y reportes; reejecutar `qa_seed.sql` antes de la suite.
- `npm run lint`, `npm run build`, `npm run format:check`.

## 6. Datos de QA

- Vaciar datos de prueba con `seed/cleanup_keep_system_catalogs.sql` antes de aplicar la migración 027.
- Recargar `seed/qa_seed.sql` después de la migración y ajustar el seed:
  - Un préstamo con interés inicial pendiente y pago parcial.
  - Un préstamo con prepago de interés (dos pagos de interés que cubren periodos).
  - Un préstamo con devolución de prepagado tras cancelar capital.
  - Actualizar los conteos y escenarios de reportes/e2e.

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Cambio de semántica de RN-30 afecta casi todos los escenarios de saldo | Recalcular pgTAP y seed desde cero; documentar el nuevo criterio en `docs/BUSINESS_RULES.md` |
| «Interés recuperado» puede superar al generado | Mostrar `interest_prepaid` aparte y calcular `interest_outstanding` por préstamo con `max(..., 0)` |
| Sobreprecio por prepago de interés en un periodo que luego se prorratea | Convertir el exceso en prepagado y permitir devolución con motivo cuando no haya capital |
| Periodos futuros ambiguos en el cronograma | Mostrar solo periodos iniciados; el prepagado se muestra en tarjeta y movimiento |
| Devoluciones sin trazabilidad | Tabla `loan_refunds` con RLS, motivo, estado y anulación con motivo |
| Complejidad retroactiva | Mantener el recorrido cronológico derivado y probar anulaciones y pagos retroactivos |

## 8. Orden de implementación

1. Aprobación de la spec 015 y cierre de preguntas abiertas.
2. Migración 027 y pgTAP.
3. Modelos, servicios y formulario de pago.
4. Detalle, cronograma y devolución.
5. Reportes, dashboard y beneficiarios.
6. Seed QA, unitarias y e2e.
7. Documentación, ROADMAP, changelog y veredicto del reviewer.
