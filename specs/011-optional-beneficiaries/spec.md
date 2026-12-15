# Spec 011: Beneficiarios opcionales y deudor excluido

**Estado:** Hecha (2026-12-14)

> **Corrección vigente (spec 014):** la exclusión del deudor es correcta, pero la fila implícita no es el deudor: es el prestamista al 100 %. El beneficiario es quien aporta el capital.

---

## Descripción del requerimiento

El reparto del capital entre beneficiarios deja de ser obligatorio. Un préstamo puede registrarse sin ningún beneficiario; en ese caso el capital corresponde al deudor y así debe reflejarse en el detalle, en los reportes y en la cartera del dashboard. Además, el deudor ya no puede figurar como beneficiario, ni al crear ni al editar el préstamo.

Esta spec ajusta la spec 010: mantiene el reparto manual cuando existe, pero elimina la obligación de al menos un beneficiario y la posibilidad de que el deudor aparezca en el reparto.

## Objetivo

Permitir préstamos sin reparto explícito sin romper los totales del préstamo ni de la cartera, y evitar que el deudor se registre como beneficiario de su propio préstamo.

## Alcance

### Incluye

- Cero beneficiarios permitido; con uno o más, la suma sigue siendo exactamente el capital.
- Prohibición de que el deudor sea beneficiario al crear y al editar.
- Fila implícita del deudor al 100 % en las vistas por beneficiario cuando no hay reparto explícito.
- Formulario, detalle, reportes y cartera adaptados al caso sin beneficiarios.
- Migración 024, pgTAP, pruebas unitarias, e2e y seed de QA.

### No incluye

- Cambiar al deudor del préstamo (sigue inmutable, RN-20).
- Varios deudores por préstamo.
- Repartos parciales: si hay filas, deben sumar el capital completo.
- Reparto por porcentajes fijos distintos al capital aportado.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se modifican RN-41, RN-42 y RN-45.

| ID | Regla |
|---|---|
| RN-41 | El reparto de beneficiarios es opcional. Si existen filas, la suma de sus montos es exactamente el capital del préstamo. Se valida en la base de datos al confirmar la transacción. |
| RN-42 | Los beneficiarios se eligen entre las personas activas del mismo usuario. El deudor no puede ser beneficiario, ni al crear ni al editar el préstamo. No se repiten personas en el mismo reparto. |
| RN-43 | Los beneficiarios y sus montos son inmutables desde el primer pago vigente del préstamo (junto con monto, tasa, moneda y fecha de desembolso, RN-13). |
| RN-44 | El reparto de interés acumulado, interés pagado, capital pendiente y pagos es proporcional al monto de cada beneficiario: `parte = total × monto_i / capital`. El residuo de redondeo se asigna al beneficiario de mayor monto (desempate por `id`). |
| RN-45 | Los reportes por beneficiario suman exactamente los totales del préstamo y de la cartera. Si un préstamo no tiene reparto explícito, el deudor figura con el 100 % del capital como beneficiario implícito. |
| RN-46 | El alta y la edición del préstamo con beneficiarios son operaciones atómicas: o se guardan el préstamo y sus beneficiarios, o no se guarda nada. |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El formulario de préstamo muestra la sección «Beneficiarios (opcional)» y permite guardar sin filas. |
| RF-02 | Si hay filas, el formulario muestra el total asignado y no permite guardar hasta que coincida exactamente con el capital. |
| RF-03 | El selector de beneficiario excluye al deudor seleccionado en el formulario; la base de datos también lo rechaza. |
| RF-04 | No se permite repetir una persona en el reparto ni elegir personas inactivas o de otro usuario. |
| RF-05 | El detalle del préstamo sin reparto explícito muestra al deudor como beneficiario implícito con el 100 % y una marca «Deudor». |
| RF-06 | El detalle con reparto explícito mantiene la tabla por beneficiario y sus porcentajes. |
| RF-07 | La tabla «Por beneficiario» de reportes y la cartera del dashboard incluyen la fila implícita del deudor y cuadran con los totales del préstamo. |
| RF-08 | El filtro por beneficiario incluye al deudor implícito cuando el préstamo no tiene reparto. |
| RF-09 | Con pagos vigentes, el reparto sigue siendo de solo lectura (RN-43); un préstamo sin beneficiarios también permanece sin ellos. |
| RF-10 | El seed de QA deja de asignar al deudor como beneficiario y conserva un préstamo con reparto explícito entre personas distintas al deudor. |

## Requerimientos no funcionales

- Cálculo, reparto y fila implícita en la base de datos; el frontend solo muestra.
- RLS por `owner_id` sin cambios.
- La migración es segura con datos existentes: si un préstamo tiene al deudor como beneficiario, se retira todo su reparto y pasa a beneficiario implícito.
- Sin documentos de identidad en listados ni errores.
- Listado de 500 préstamos con beneficiarios en menos de 1 s.

## Modelo de datos involucrado

### `loan_beneficiaries`

Sin cambios de columnas. Se mantiene `unique (loan_id, person_id)` y los índices actuales.

Invariantes:

- `count = 0` permitido.
- Si `count > 0`, `sum(amount) = loans.amount`.
- `person_id <> loans.person_id` en todas las filas.
- Se comprueban al confirmar la transacción y cuando cambia `loans.amount`.

### Vistas

| Vista | Cambio |
|---|---|
| `v_loan_beneficiary_balances` | Une el reparto explícito con una fila implícita por préstamo sin filas. La fila implícita usa `loan_id` como `beneficiary_id` sintético, el deudor como persona, el capital total como monto, 100 % de participación y `is_implicit = true`. |
| `v_report_beneficiaries` | Hereda la fila implícita; sigue excluyendo préstamos anulados. |
| `v_loans_overview` | Sin cambios. |

### Funciones

| Función | Cambio |
|---|---|
| `fn_loan_beneficiaries_check_totals()` | Acepta cero filas; si hay filas, exige suma exacta. |
| `fn_loan_beneficiaries_validate()` | Rechaza `person_id = loans.person_id` en INSERT y UPDATE. |
| `fn_loan_beneficiaries_replace(...)` | Acepta `null` o arreglo vacío y borra el reparto; valida deudor excluido, duplicados y suma. |
| `create_loan(...)` / `update_loan(...)` | Sin cambio de firma; `p_beneficiaries` opcional. |

## Diseño técnico

Migración `024_optional_beneficiaries.sql`:

1. Ajustar `fn_loan_beneficiaries_check_totals` para permitir `count = 0`.
2. Ajustar `fn_loan_beneficiaries_validate` para rechazar al deudor.
3. Ajustar `fn_loan_beneficiaries_replace` para aceptar arreglo vacío o nulo.
4. Retirar filas donde `person_id = loans.person_id`; si el préstamo tenía otras filas, retirar todo su reparto para no romper la suma (pasa a implícito).
5. Recrear `v_loan_beneficiary_balances` y `v_report_beneficiaries` con `is_implicit`.
6. Comentarios, `grant`, `notify pgrst, 'reload schema'`.

Frontend:

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `LoanBeneficiary.is_implicit` |
| `features/loans/validators/loan-form.validators.ts` | Cero filas válido; suma solo si hay filas; deudor excluido |
| `features/loans/components/loan-form-dialog.component.ts` | Sección opcional, estado vacío, selector sin el deudor |
| `features/loans/components/loan-detail-dialog.component.ts` | Fila implícita con marca «Deudor» |
| `features/reports/**` | Fila implícita en tabla y filtro |
| `features/reports/components/dashboard.component.ts` | Cartera con fila implícita |

## Interfaz

- Título «Beneficiarios (opcional)» y texto de ayuda: «Si no agregas beneficiarios, el capital corresponde al deudor».
- Estado vacío: «Sin beneficiarios: el capital corresponde al deudor».
- El total asignado solo aparece cuando hay filas; con cero filas no se muestra error.
- En detalle y reportes, la fila implícita lleva la etiqueta «Deudor» y no se puede confundir con un reparto manual.
- Se mantienen las clases `app-form-grid`, `app-field`, `app-help` y `app-error` de `docs/UI_GUIDELINES.md`.

## Criterios de aceptación

1. **Dado** un alta sin beneficiarios, **cuando** se guarda, **entonces** el préstamo queda registrado y el detalle muestra al deudor como beneficiario implícito al 100 %.
2. **Dado** un alta con dos beneficiarios que suman el capital, **cuando** se guarda, **entonces** el reparto se registra y el detalle muestra sus porcentajes.
3. **Dado** un alta con beneficiarios que no suman el capital, **cuando** se intenta guardar, **entonces** la base de datos la rechaza.
4. **Dado** un alta con el deudor como beneficiario, **cuando** se intenta guardar, **entonces** se rechaza (RN-42).
5. **Dado** un préstamo existente, **cuando** se edita e intenta agregar al deudor como beneficiario, **entonces** se rechaza (RN-42).
6. **Dado** un préstamo sin beneficiarios, **cuando** se consulta el reporte por beneficiario, **entonces** aparece el deudor con el 100 % y los totales cuadran con la cartera.
7. **Dado** el filtro por beneficiario con el deudor, **cuando** se aplica, **entonces** incluye los préstamos sin reparto explícito de ese deudor.
8. **Dado** un préstamo con un pago vigente, **cuando** se intenta cambiar el reparto, **entonces** se rechaza (RN-43).
9. **Dado** el seed de QA, **cuando** se ejecuta, **entonces** ningún préstamo tiene al deudor como beneficiario y existe al menos un reparto entre personas distintas.
10. **Dado** el cambio, **cuando** se ejecuta la regresión, **entonces** pgTAP, unitarias, e2e, `lint` y `build` pasan.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/beneficiaries.sql` | Cero beneficiarios, suma exacta, deudor rechazado en alta y edición, fila implícita, totales |
| `supabase/tests/reports.sql` | Reporte con deudor implícito y cuadre con la cartera |
| `web/src/app/features/loans/**/*.spec.ts` | Cero filas válido, deudor excluido, total asignado, modo solo lectura |
| `web/src/app/features/reports/**/*.spec.ts` | Fila implícita y filtro |
| `web/e2e/loans.spec.ts` | CP-101 alta sin beneficiarios, CP-102 deudor rechazado |
| `web/e2e/reports.spec.ts` | CP-103 reporte con deudor implícito |

## Preguntas abiertas

Ninguna. Decisiones del 2026-12-14: el deudor se muestra como beneficiario implícito al 100 % en reportes y cartera; la prohibición de ser beneficiario aplica al crear y al editar.
