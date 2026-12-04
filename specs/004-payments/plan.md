# Plan 004: Payments

## Enfoque técnico

La spec se implementa en tres bloques, en este orden:

1. **Decisiones:** PA-01 a PA-04 están respondidas (2026-12-02) y la spec queda pendiente de aprobación. Se actualizan `docs/BUSINESS_RULES.md` (solo si hace falta aclarar que se permiten fechas futuras), `docs/DATA_MODEL.md` y `docs/UI_GUIDELINES.md` antes del código.
2. **Backend (`backend-supabase`):** migración 017 para completar `v_loan_movements`, añadir el índice del historial y normalizar las notas de `register_payment`. No se añade cota superior de fecha. Pruebas pgTAP y guion de concurrencia.
3. **Frontend (`frontend`):** servicio y modelos de pagos, historial dentro del detalle del préstamo, diálogo de registro y diálogo de anulación. No se crea una pantalla global de pagos.

La autoridad de las reglas es la base de datos. El frontend valida para la experiencia de usuario, traduce errores y presenta los importes, estados y movimientos que calcula la base de datos.

## Cambios en base de datos (migraciones, RLS, funciones)

### Migración 017 — `20261202000017_017_payments_rules.sql`

Numeración a confirmar al implementar. Contenido previsto:

| # | Cambio | Motivo |
|---|---|---|
| 1 | `create or replace view public.v_loan_movements` con `movement_id uuid` y `payment_status text` (`active`/`voided`, nulo en movimientos del préstamo). | La interfaz necesita identificar el pago que se anula y distinguir un pago vigente de uno anulado sin consultar `payments` por fila. |
| 2 | El pago aparece siempre como movimiento `payment` con su fecha original y estado, y los pagos anulados añaden además un movimiento `payment_voided` con fecha y motivo (PA-02). | Conserva la trazabilidad y la fecha original del pago. |
| 3 | `create index if not exists idx_payments_loan_history on public.payments (loan_id, payment_date, created_at)`. | El índice actual `idx_payments_loan_id_active` solo cubre pagos vigentes; el historial lee también los anulados. |
| 4 | En `register_payment`, normalizar `p_notes` con `nullif(btrim(p_notes), '')`. | Evita cadenas vacías en el historial. |
| 5 | No se añade una cota superior de fecha en `register_payment`: las fechas futuras se permiten (PA-01). | La decisión mantiene RN-11 como única restricción de fecha. |
| 6 | No se modifica `void_payment`: la reapertura del préstamo es consecuencia derivada de RN-03 y RN-09 (PA-04). | Evita una regla nueva innecesaria. |
| 7 | Conservar los permisos: `select` para `authenticated` sobre `v_loan_movements`; ejecución de las RPC para `authenticated`; sin escritura directa en `payments`; sin acceso para `anon`. | Privilegios mínimos y RLS. |

Notas de diseño:

- **Sin tabla nueva.** El historial sigue siendo una vista; no se duplican movimientos en una tabla de auditoría.
- **Sin cambios en `v_loan_balances`.** Sigue siendo la única fuente de saldos y estados.
- **Sin RPC nueva.** Se reutilizan `register_payment` y `void_payment`; solo se reemplaza `register_payment` para normalizar las notas. Las fechas futuras se permiten (PA-01).
- **El estado del pago no se deriva.** Es `active` o `voided` y se guarda; el estado financiero del préstamo sigue siendo derivado.
- **No se añaden políticas `DELETE`** ni privilegios de escritura directa sobre `payments`.
- **La vista no calcula importes.** `amount` es el importe del movimiento; el saldo y el estado financiero siguen saliendo de `v_loan_balances`.

### Pruebas pgTAP

- Nuevo `supabase/tests/payments.sql`, ejecutable pegando el archivo en el SQL Editor (sin metacomandos de `psql`), con `plan(N)`.
- Cobertura mínima: CP-44 a CP-61 y CP-69/CP-70.
- Usuarios sintéticos y fechas relativas a `public.today()`; sin documentos reales en mensajes ni logs.
- Comprobar que `v_loan_movements` devuelve los movimientos esperados, que un pago anulado conserva su fecha original y que cada usuario solo ve sus filas.
- Comprobar que `authenticated` no puede hacer `INSERT`, `UPDATE` ni `DELETE` directo en `payments`.

### Concurrencia

- CP-62 se prueba con dos sesiones `psql` reales, igual que CP-29/CP-30 de la spec 003. No se simula con una sola sesión.
- Escenario: un préstamo con saldo para un solo pago; dos sesiones registran pagos cuya suma supera el saldo. Una debe esperar al bloqueo de la fila del préstamo y fallar al recalcular el saldo.
- Se documenta el guion en `supabase/README.md` y se registra el resultado real en `tasks.md`.
- También se revisa la combinación `void_payment` + `void_loan`: puede producir un rechazo conservador, pero no un préstamo anulado con pagos vigentes.

## Cambios en frontend (componentes, servicios, rutas)

### Estructura

```
web/src/app/features/payments/
  payment.model.ts                     ← Payment, PaymentInput, PaymentMovement, tipos
  payments.service.ts                  ← historial, registro, anulación y traducción de errores
  payment-form-dialog.component.ts     ← registro de pago
  payment-void-dialog.component.ts     ← anulación de pago
  payment-form.validators.ts           ← validadores puros del formulario
  payment-form.validators.spec.ts
  payments.service.spec.ts
```

Se modifica `web/src/app/features/loans/loan-detail-dialog.component.ts` para mostrar el historial, el botón "Registrar pago" y abrir los diálogos de pagos. No se crea una ruta nueva.

### Modelo

| Tipo | Campos principales |
|---|---|
| `Payment` | `id`, `loan_id`, `amount`, `payment_date`, `notes`, `status`, `void_reason`, `voided_at`, `created_at` |
| `PaymentInput` | `amount`, `payment_date`, `notes` |
| `PaymentMovement` | `movement_id`, `loan_id`, `movement_type`, `movement_date`, `amount`, `notes`, `void_reason`, `payment_status`, `created_at` |
| `PaymentMovementType` | `'disbursement' \| 'payment' \| 'payment_voided' \| 'loan_voided'` |
| `PaymentStatus` | `'active' \| 'voided'` |

- `payment_status` es `null` en desembolso y anulación del préstamo.
- No se incluyen campos calculados localmente ni `any`.

### Servicio

| Método | Comportamiento |
|---|---|
| `listMovements(loanId)` | Consulta `v_loan_movements` por `loan_id`, del más reciente al más antiguo, con desempate por `created_at` y tipo de movimiento, en una sola petición. |
| `register(loanId, input)` | Llama a `rpc('register_payment', { p_loan_id, p_amount, p_payment_date, p_notes })`; normaliza notas vacías a `null`. |
| `void(paymentId, reason)` | Llama a `rpc('void_payment', { p_payment_id, p_reason })`; recorta el motivo y rechaza vacío. |

- Los errores se traducen sin detalles técnicos:
  - Saldo insuficiente o pago mayor al saldo → "El monto no puede superar el saldo pendiente."
  - Monto inválido → "El monto debe ser mayor que 0."
  - Fecha anterior al desembolso → "La fecha de pago no puede ser anterior al desembolso."
  - Fecha futura → no es un error; se muestra un aviso informativo de que el saldo se reducirá al registrar el pago.
  - Préstamo anulado o sin saldo → "El préstamo no está disponible para recibir pagos."
  - Motivo vacío → "El motivo de anulación es obligatorio."
  - Pago ya anulado → "El pago ya está anulado."
  - `42501` → "No tienes permiso para realizar esta acción."
  - Resto → "No se pudo completar la operación. Inténtalo de nuevo."
- No se registran datos sensibles en logs ni en mensajes.

### Componentes

| Archivo | Responsabilidad |
|---|---|
| `loan-detail-dialog.component.ts` | Añade el historial, el estado de carga/error y el botón "Registrar pago"; abre los diálogos y refresca el préstamo y el historial tras cada operación. |
| `payment-form-dialog.component.ts` | Formulario reactivo tipado con monto, fecha y notas; saldo visible; validación de monto, fecha y 2 decimales; bloqueo del cierre mientras guarda. |
| `payment-void-dialog.component.ts` | Confirmación con monto y fecha, motivo obligatorio, advertencia de reapertura si el préstamo está cancelado (PA-04) y llamada a `void_payment`. |

- `p-dialog`, `p-inputnumber`, `p-datepicker`, `p-textarea`, `p-button`, `p-tag`, `p-message`, `p-skeleton`, `p-toast` y `p-table` si el historial se muestra como tabla.
- El monto usa `p-inputnumber` con 2 decimales y máximo el saldo; no se formatea como moneda mientras se escribe.
- Las fechas se envían como `YYYY-MM-DD` y se construyen como fecha local para evitar el desplazamiento de un día por UTC.
- El botón "Registrar pago" solo se muestra si `loan.status === 'active' && loan.balance > 0`; si el préstamo está cancelado se deshabilita con explicación; si está anulado se oculta.
- "Anular pago" solo aparece en movimientos de pago con `payment_status === 'active'`.
- Después de registrar o anular: se refresca el préstamo con `LoansService.getById`, se recarga el historial y se emite un evento al listado para que actualice la fila.
- El historial implementa carga, error con "Reintentar" y vacío defensivo; el detalle mantiene los estados de la spec 003.
- En móvil, el historial usa columnas reducidas o tarjetas apiladas; los diálogos ocupan el ancho disponible sin desbordar.

### Rutas

- No se añade una ruta nueva. El detalle sigue siendo un diálogo en `/loans`; el registro y la anulación se hacen desde allí.
- No se modifica la navegación principal ni se añade "Pagos" al menú.

### Pruebas unitarias

- `payment-form.validators.spec.ts`: monto obligatorio, mayor que 0, máximo el saldo, 2 decimales y fecha obligatoria no anterior al desembolso. La fecha futura es válida y activa el aviso informativo.
- `payments.service.spec.ts`: construcción del historial, orden, normalización de notas, llamadas a las RPC, traducción de errores y rechazo de motivo vacío.
- Pruebas de componente para el estado del botón "Registrar pago", la visibilidad de "Anular pago" y la recarga tras una operación.
- No se prueban cálculos financieros en el cliente porque no existen.

### Pruebas e2e

- Ampliar `web/e2e/` con CP-63 a CP-68 sobre el dataset QA.
- El flujo de registro debe verificar el saldo antes y después, el toast y la aparición del movimiento.
- El flujo de anulación debe verificar el estado del pago, el saldo y el motivo.
- La validación del formulario se comprueba interceptando `POST` a `payments` y a la RPC: no debe haber ninguna petición.
- Las pruebas son de solo lectura sobre los datos existentes salvo que se cree un pago temporal y se anule al final; si se crea, se documenta y se limpia en el mismo test.

## Riesgos y dependencias

| Riesgo / dependencia | Mitigación |
|---|---|
| `v_loan_movements` no expone el id del pago ni conserva la fecha original de un pago anulado. | La migración 017 lo corrige antes de implementar la interfaz; PA-02 fija la representación. |
| Las fechas futuras reducen el saldo antes de que el cobro exista. | PA-01 decidió permitirlas; el formulario muestra un aviso informativo y se prueba CP-49. |
| Anular un pago puede reabrir un préstamo cancelado. | PA-04 decidió permitirlo con advertencia; se prueba CP-57. |
| Dos pagos concurrentes podrían superar el saldo. | `register_payment` bloquea la fila del préstamo; CP-62 con dos sesiones reales. |
| El historial podría hacer N+1. | Se lee de `v_loan_movements` en una sola consulta. |
| El índice actual solo cubre pagos vigentes. | Nuevo índice por `loan_id`, `payment_date` y `created_at`. |
| `p-inputnumber` puede recortar en silencio valores fuera de rango. | Validadores de máximo y 2 decimales; deuda O-02 ya documentada. |
| El dataset QA no tiene un pago anulado. | Se amplía `supabase/seed/qa_seed.sql` con un pago anulado de prueba antes de la QA manual. |
| La suite e2e exige sesión y dataset. | Reutiliza el `setup` y el dotenv externo de `docs/QA_AUTOMATION.md`. |
| Cambiar la vista puede afectar a consumidores existentes. | Solo se añaden columnas; no se renombran ni se eliminan las actuales. |
| Dependencia de la spec 005 para reportes. | Esta spec no agrega indicadores ni dashboard. |
