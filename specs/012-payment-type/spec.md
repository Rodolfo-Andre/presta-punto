# Spec 012: Tipo de pago (capital o interés)

**Estado:** Hecha (2026-12-14)

---

## Descripción del requerimiento

Al registrar un pago, el usuario debe indicar si el dinero corresponde a **capital** o a **interés** mediante un desplegable obligatorio alimentado por un catálogo de sistema. El tipo determina la asignación: un pago de capital reduce el capital pendiente y recalcula el interés prorrateado; un pago de interés paga el interés acumulado sin amortizar capital. Un pago no puede mezclar ambos componentes.

Los pagos actuales son datos de prueba y se eliminan; no hay pagos históricos que migrar.

## Objetivo

Dar control explícito al prestamista sobre el destino de cada pago, sin que el sistema decida siempre «interés primero», y mantener el devengo mensual derivado de la spec 009.

## Alcance

### Incluye

- Catálogo de sistema `payment_type` con los valores `capital` e `interest`.
- Columna `payments.payment_type_id` obligatoria.
- `register_payment` v4 con validación del componente y rechazo del exceso.
- Motor de devengo con asignación estricta por tipo.
- Desplegable «Tipo de pago» en el diálogo de pago y tipo visible en el historial.
- Seed, pgTAP, unitarias y e2e adaptados.
- Migración 025.

### No incluye

- Pagos mixtos en una sola fila (se registran dos pagos).
- Cambiar el tipo de un pago ya registrado; se anula y se registra de nuevo.
- Interés moratorio o compuesto.
- Reportes con desglose por tipo de pago (solo historial).

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se sustituye RN-04 v2 y se agregan RN-47 a RN-49.

| ID | Regla |
|---|---|
| RN-04 v3 | La asignación del pago depende de su tipo: capital reduce capital; interés paga interés. No se aplica automáticamente «interés primero». |
| RN-07 v3 | El monto del pago no puede superar el componente pendiente del tipo elegido a la fecha del pago. |
| RN-47 | Todo pago tiene un tipo activo del catálogo de sistema `payment_type`: `capital` o `interest`. |
| RN-48 | Un pago de interés no amortiza capital y un pago de capital no paga interés. El interés pendiente se acumula sin generar interés (RN-34). |
| RN-49 | Un pago retroactivo o una anulación no pueden dejar pagos existentes sin cobertura en su componente; la operación se rechaza y se revierte. |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El catálogo `payment_type` es de sistema y muestra «Capital» e «Interés»; no se edita desde catálogos. |
| RF-02 | El diálogo de pago exige «Tipo de pago» antes de guardar. |
| RF-03 | Al elegir el tipo, el diálogo muestra el disponible de ese componente (interés pendiente o capital pendiente) y valida que el monto no lo supere. |
| RF-04 | Un pago de interés deja el capital pendiente igual; un pago de capital no paga el interés ya devengado y el devengo posterior se calcula sobre el capital menor. |
| RF-05 | El historial de movimientos muestra el tipo del pago (`Capital` o `Interés`) y «—» en desembolso y anulación de préstamo. |
| RF-06 | Una anulación recalcula el historial con los tipos originales y restaura los saldos. |
| RF-07 | Para cancelar un préstamo con interés pendiente se requieren dos pagos: uno de interés y uno de capital. |
| RF-08 | El seed de QA registra pagos con tipo; los préstamos cancelados usan dos pagos. |

## Requerimientos no funcionales

- El motor sigue siendo derivado: sin tablas de saldos ni de asignaciones.
- Validación y cálculo en la base de datos; el frontend solo refleja.
- `register_payment` es `security definer`, `search_path = ''` y bloquea el préstamo.
- RLS sin cambios.
- La migración falla con un mensaje claro si existen pagos sin tipo; el entorno se limpia antes.

## Modelo de datos involucrado

### `payments`

| Columna | Tipo | Notas |
|---|---|---|
| `payment_type_catalog_type` | text not null default `'payment_type'` | CHECK `= 'payment_type'` |
| `payment_type_id` | uuid not null | FK compuesta a `catalogs (id, type)` |

### Catálogo

| Tipo | Código | Nombre | Sistema |
|---|---|---|---|
| `payment_type` | `capital` | Capital | Sí |
| `payment_type` | `interest` | Interés | Sí |

### Funciones

| Función | Cambio |
|---|---|
| `fn_loan_interest_core(...)` | Lee el tipo de cada pago y asigna estrictamente; el pago de interés no reduce capital |
| `fn_loan_payment_allocations(...)` | Sin cambio de firma; las porciones reflejan el tipo |
| `register_payment(...)` | v4: recibe `p_payment_type_id`, valida componente y consistencia posterior |
| `v_loan_movements` | Agrega `payment_type_id` y `payment_type_name` |

## Diseño técnico

Migración `20261214000025_025_payment_type.sql`:

1. Insertar el tipo de catálogo y los dos valores del sistema.
2. Verificar que `payments` esté vacía; si no, abortar con un mensaje que remita a `seed/cleanup_keep_system_catalogs.sql`.
3. Agregar `payment_type_id` y `payment_type_catalog_type`, CHECK y FK compuesta; `payment_type_id` NOT NULL.
4. Recrear `fn_loan_interest_core` con la asignación estricta.
5. Recrear `register_payment` v4; eliminar la versión anterior de 4 argumentos.
6. Recrear `v_loan_movements` con el tipo.
7. Comentarios, `grant`, `notify pgrst, 'reload schema'`.

Validación de `register_payment`:

- Tipo existente, activo y del catálogo `payment_type`.
- Fecha no futura, no anterior al desembolso, préstamo activo.
- Interés: `monto <= interés pendiente a la fecha`.
- Capital: `monto <= capital pendiente a la fecha`.
- Tras insertar, comprobar que cada pago vigente conserva su asignación completa y que el capital no queda negativo; si falla, revertir.

Frontend:

| Archivo | Cambio |
|---|---|
| `features/payments/models/payment.model.ts` | `payment_type_id` en `PaymentInput`; `payment_type_name` en `PaymentMovement` |
| `features/payments/services/payments.service.ts` | Cargar tipos y enviar `p_payment_type_id` |
| `features/payments/components/payment-form-dialog.component.ts` | Desplegable obligatorio, disponible por tipo y validación |
| `features/payments/validators/payment-form.validators.ts` | Tipo obligatorio y tope por componente |
| `features/loans/components/loan-detail-dialog.component.ts` | Columna «Tipo» en el historial |

## Interfaz

- Desplegable «Tipo de pago» con «Capital» e «Interés», obligatorio.
- Texto de ayuda: «El pago se aplica solo al componente elegido. Para pagar ambos, registra dos pagos».
- El disponible mostrado cambia con el tipo: interés pendiente o capital pendiente.
- El historial agrega la columna «Tipo»; los movimientos sin tipo muestran «—».
- Se mantienen los patrones de `docs/UI_GUIDELINES.md`.

## Criterios de aceptación

1. **Dado** un préstamo con interés pendiente, **cuando** se registra un pago de interés, **entonces** el interés pendiente baja y el capital no cambia.
2. **Dado** un préstamo con capital pendiente, **cuando** se registra un pago de capital, **entonces** el capital baja y el interés se recalcula por los días transcurridos.
3. **Dado** un pago de interés mayor al interés pendiente, **cuando** se intenta registrar, **entonces** se rechaza.
4. **Dado** un pago de capital mayor al capital pendiente, **cuando** se intenta registrar, **entonces** se rechaza.
5. **Dado** un pago sin tipo, **cuando** se intenta registrar, **entonces** se rechaza.
6. **Dado** un préstamo con interés pendiente, **cuando** se paga solo el capital, **entonces** el préstamo sigue con saldo por el interés y no se cancela.
7. **Dado** un préstamo con interés y capital pendientes, **cuando** se registran los dos pagos, **entonces** queda cancelado.
8. **Dado** un pago retroactivo que dejaría sin cobertura un pago posterior, **cuando** se intenta registrar, **entonces** se rechaza y no se guarda.
9. **Dado** el historial, **cuando** se consulta, **entonces** cada pago muestra su tipo.
10. **Dado** la regresión, **entonces** pgTAP, unitarias, e2e, `lint` y `build` pasan.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/payments.sql` | Tipo obligatorio, pago de interés, pago de capital, exceso por componente, anulación, retroactivo |
| `supabase/tests/loans.sql` | Cancelación con dos pagos, saldo con interés pendiente |
| `supabase/tests/reports.sql` | Totales pagados y saldo con ambos tipos |
| `web/src/app/features/payments/**/*.spec.ts` | Desplegable, disponible por tipo, validación, envío del RPC |
| `web/src/app/features/loans/**/*.spec.ts` | Columna «Tipo» en el historial |
| `web/e2e/payments.spec.ts` | CP-104 pago de interés, CP-105 pago de capital, CP-106 exceso, CP-107 historial |
| `web/e2e/loans.spec.ts` | Ajuste de CP-41 con tipo de pago |

## Preguntas abiertas

Ninguna. Decisiones del 2026-12-14: asignación estricta por tipo; se rechaza el monto que supera el componente; se eliminan los datos de prueba y los pagos nuevos exigen tipo.
