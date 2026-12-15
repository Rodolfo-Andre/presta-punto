# Spec 010: Beneficiarios del préstamo

**Estado:** Hecha (2026-12-12)

> **Corrección vigente (spec 014):** el beneficiario es la persona que **aporta** el capital del préstamo; el deudor lo recibe y nunca es beneficiario. La fila implícita de un préstamo sin reparto es el prestamista, no el deudor.

---

## Descripción del requerimiento

El capital de un préstamo puede entregarse entre varias personas. El administrador define, al crear el préstamo, cuánto recibe cada beneficiario (por ejemplo, 2,000.00 repartidos en 1,000.00 para A y 1,000.00 para B). El interés que genera el préstamo se reparte entre los beneficiarios en la misma proporción y el control debe verse en el detalle, en el dashboard y en los reportes.

Hoy el préstamo tiene un solo `person_id` (el deudor) y no existe el concepto de beneficiario.

## Objetivo

Registrar el reparto manual del capital entre personas del módulo de personas, repartir intereses y pagos en esa proporción y mostrar el resultado por beneficiario, sin alterar los totales del préstamo ni de la cartera.

## Alcance

### Incluye

- Tabla `loan_beneficiaries` con RLS y validaciones.
- Reparto manual de montos que debe sumar exactamente el capital del préstamo.
- Alta y edición del préstamo con beneficiarios mediante RPC transaccionales.
- Reparto proporcional de interés acumulado, interés pagado, capital pendiente y pagos.
- Detalle del préstamo con la lista de beneficiarios y sus porcentajes.
- Reporte y dashboard por beneficiario, con totales que cuadran con el préstamo.
- Pruebas pgTAP, unitarias y e2e.

### No incluye

- Cambiar al deudor del préstamo (sigue siendo inmutable, RN-20).
- Varios deudores por préstamo.
- Reparto por porcentajes fijos distintos al capital aportado.
- Comisiones o gastos por beneficiario.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Reglas nuevas 41–46.

| ID | Regla |
|---|---|
| RN-41 | Todo préstamo tiene al menos un beneficiario y la suma de sus montos es exactamente el capital del préstamo. Se valida en la base de datos y se comprueba al confirmar la transacción. |
| RN-42 | Los beneficiarios se eligen entre las personas activas del mismo usuario. El deudor puede ser beneficiario. No se repiten personas en el mismo préstamo. |
| RN-43 | Los beneficiarios y sus montos son inmutables desde el primer pago vigente del préstamo (junto con monto, tasa, moneda y fecha de desembolso, RN-13). |
| RN-44 | El reparto de interés acumulado, interés pagado, capital pendiente y pagos es proporcional al monto de cada beneficiario: `parte = total × monto_i / capital`. El residuo de redondeo se asigna al beneficiario de mayor monto (desempate por `id`) para que la suma cuadre al céntimo. |
| RN-45 | Los reportes por beneficiario suman exactamente los totales del préstamo y de la cartera; no se muestran diferencias de redondeo. |
| RN-46 | El alta y la edición del préstamo con beneficiarios son operaciones atómicas: o se guardan el préstamo y sus beneficiarios, o no se guarda nada. |

**Ejemplo:** préstamo de 2,000.00 al 10 % mensual con A (1,000.00) y B (1,000.00). Tras un mes, el interés acumulado es 200.00 y corresponde 100.00 a cada uno. Si se paga 300.00 (200.00 de interés y 100.00 de capital), A y B quedan con 50.00 de capital recuperado cada uno.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El formulario de préstamo incluye la sección «Beneficiarios» con filas de persona y monto, botón «Agregar beneficiario» y acción de quitar. |
| RF-02 | El formulario muestra el total asignado y lo que falta o sobra respecto al capital; no permite guardar hasta que coincida. |
| RF-03 | El formulario exige al menos un beneficiario y no permite repetir persona. |
| RF-04 | El detalle del préstamo muestra a los beneficiarios con monto y porcentaje del capital. |
| RF-05 | El detalle muestra, por beneficiario, interés acumulado, interés pagado, capital pendiente y saldo. |
| RF-06 | El reporte incluye una tabla «Por beneficiario» con nombre, préstamo, monto, interés acumulado, interés pendiente, capital pendiente y saldo, filtrable por beneficiario. |
| RF-07 | El dashboard muestra la cartera por beneficiario (al menos los cinco mayores saldos) y mantiene las tarjetas actuales con los totales del préstamo. |
| RF-08 | Editar un préstamo sin pagos permite cambiar beneficiarios y montos; con pagos vigentes la sección es de solo lectura con la explicación de RN-43. |
| RF-09 | Un préstamo existente sin beneficiarios se migra con un único beneficiario igual al deudor por el capital total. |

## Requerimientos no funcionales

- Cálculo y reparto en la base de datos; el frontend solo muestra porcentajes y montos.
- RLS por `owner_id` en `loan_beneficiaries`; `anon` sin acceso.
- El alta y la edición no dejan estados intermedios: RPC transaccional.
- Ningún documento de identidad en listados de beneficiarios ni en errores.
- Listado de 500 préstamos con sus beneficiarios en menos de 1 s.

## Modelo de datos involucrado

### `loan_beneficiaries` (nueva)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `owner_id` | uuid not null | FK a `auth.users`, RLS |
| `loan_id` | uuid not null | FK a `loans` (`on delete restrict`) |
| `person_id` | uuid not null | FK a `people`; activa y del mismo usuario (RN-42) |
| `amount` | numeric(14,2) | `> 0` (RN-41) |
| `created_at` | timestamptz | |

Restricciones: `unique (loan_id, person_id)`; índice `(owner_id, loan_id)` y `(person_id)`.

Invariantes (constraint triggers diferidos):

- `sum(amount) = loans.amount` por préstamo.
- Al menos una fila por préstamo.
- Se comprueban al confirmar la transacción, para permitir que la RPC inserte el préstamo y sus beneficiarios en el mismo acto.
- Se comprueban también cuando cambia `loans.amount`.

### Funciones nuevas

| Función | Contrato |
|---|---|
| `create_loan(...)` | Recibe los términos del préstamo y `p_beneficiaries jsonb` (`[{"person_id":"…","amount":1000}]`); valida RN-41, RN-42 y RN-46; devuelve el `loan_id` |
| `update_loan(p_loan_id, ...)` | Actualiza términos y beneficiarios mientras no haya pagos vigentes; no cambia `person_id` (RN-20) |
| `fn_loan_beneficiaries_validate()` | Trigger: propietario, persona activa, monto y unicidad |
| `fn_loan_beneficiaries_check_totals()` | Constraint trigger diferido: suma y mínimo (RN-41) |

Se retiran a `authenticated` los permisos de `INSERT` y `UPDATE` directos sobre `loans` y `loan_beneficiaries`; las escrituras pasan por las RPC. `void_loan` sigue siendo `security definer` y no se ve afectada.

### Vistas

| Vista | Contenido |
|---|---|
| `v_loan_beneficiary_balances` | Por préstamo y beneficiario: `amount`, `share`, `interest_accrued`, `interest_paid`, `interest_outstanding`, `capital_outstanding`, `paid_amount`, `balance` |
| `v_report_beneficiaries` | Igual que la anterior, con persona, moneda y estado del préstamo; excluye anulados |
| `v_loan_balances` / `v_loans_overview` | Sin cambios; el total del préstamo sigue siendo la autoridad |

## Diseño técnico

Migración `023_loan_beneficiaries.sql`:

1. Crear `loan_beneficiaries`, índices, RLS y `grant select`.
2. Backfill: un beneficiario por préstamo existente (el deudor, monto total).
3. Triggers de validación y constraint triggers diferidos.
4. Crear `create_loan` y `update_loan` (`security definer`, `search_path = ''`, bloqueo de la fila del préstamo).
5. Crear `v_loan_beneficiary_balances` y `v_report_beneficiaries` (reparto con residuo al mayor monto).
6. Retirar `INSERT`/`UPDATE` directos sobre `loans`; conservar `SELECT`.
7. `grant`, `comment`, `notify pgrst, 'reload schema'`.

Frontend:

| Archivo | Cambio |
|---|---|
| `features/loans/models/loan.model.ts` | `LoanBeneficiaryInput`, `LoanBeneficiary` |
| `features/loans/services/loans.service.ts` | `create` / `update` llaman a las RPC; `listBeneficiaries(loanId)` |
| `features/loans/components/loan-form-dialog.component.ts` | Sección de beneficiarios con filas dinámicas y suma en vivo |
| `features/loans/validators/loan-form.validators.ts` | Suma igual al capital y sin personas repetidas |
| `features/loans/components/loan-detail-dialog.component.ts` | Lista y desglose por beneficiario |
| `features/loans/components/loans.component.ts` | Sin cambios de columnas |
| `features/reports/**` | Tabla y filtro por beneficiario |
| `features/dashboard/**` | Cartera por beneficiario |

## Interfaz

- Sección «Beneficiarios» dentro del formulario, con el patrón de filas de `docs/UI_GUIDELINES.md` y las mismas clases `app-form-grid` / `app-field`.
- El total asignado se muestra como texto de ayuda; cuando no coincide, el error aparece bajo la sección y se asocia con `aria-describedby`.
- En detalle y reportes, el porcentaje se muestra con hasta 2 decimales y los montos con la moneda del préstamo.
- El dashboard usa una tabla, no un gráfico nuevo, para no introducir patrones visuales.
- Estados vacíos: «Sin beneficiarios» solo puede ocurrir en datos históricos; después de la migración no se muestra.

## Criterios de aceptación

1. **Dado** un alta de 2,000.00 con A (1,000.00) y B (1,000.00), **cuando** se guarda, **entonces** el préstamo y sus dos beneficiarios quedan registrados y el detalle muestra 50 % para cada uno.
2. **Dado** un alta con montos que suman 1,900.00 sobre 2,000.00, **cuando** se intenta guardar, **entonces** la base de datos la rechaza y no se crea el préstamo.
3. **Dado** un alta sin beneficiarios, **cuando** se intenta guardar, **entonces** se rechaza (RN-41).
4. **Dado** un alta con la misma persona dos veces, **cuando** se intenta guardar, **entonces** se rechaza (RN-42).
5. **Dado** un préstamo con un pago vigente, **cuando** se intenta cambiar beneficiarios, **entonces** se rechaza (RN-43).
6. **Dado** un préstamo de 2,000.00 al 10 % con dos beneficiarios iguales, **cuando** pasa un mes, **entonces** cada uno acumula 100.00 y la suma es 200.00 (RN-45).
7. **Dado** un pago de 300.00 con 200.00 de interés pendiente, **cuando** se registra, **entonces** cada beneficiario registra 150.00 pagados y 50.00 de capital recuperado.
8. **Dado** el reporte por beneficiario, **cuando** se suman sus filas, **entonces** coinciden con el total del préstamo y con el resumen de cartera.
9. **Dado** un préstamo anulado, **cuando** se consulta el reporte por beneficiario, **entonces** no aparece.
10. **Dado** un préstamo migrado sin beneficiarios previos, **cuando** se consulta, **entonces** figura el deudor como único beneficiario por el capital total.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/loans.sql` | Suma exacta, mínimo uno, persona repetida, persona ajena o dada de baja, inmutabilidad con pagos, backfill |
| `supabase/tests/reports.sql` | Reparto proporcional, residuo de redondeo, totales que cuadran, exclusión de anulados |
| `web/src/app/features/loans/**/*.spec.ts` | Validador de suma, filas dinámicas, porcentajes, modo solo lectura |
| `web/src/app/features/reports/**/*.spec.ts` | Tabla por beneficiario y filtro |
| `web/e2e/loans.spec.ts` | Alta con dos beneficiarios, error de suma, detalle con desglose, bloqueo tras pago |
| `web/e2e/reports.spec.ts` | Reporte por beneficiario y totales |

## Preguntas abiertas

Ninguna. El ejemplo del usuario sobre el reparto era ilustrativo; la regla es que la suma de montos coincida con el capital del préstamo (RN-41).
