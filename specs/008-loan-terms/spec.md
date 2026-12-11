# Spec 008: Términos del préstamo

**Estado:** Hecha (2026-12-11)

---

## Descripción del requerimiento

Hoy todo préstamo usa un único interés porcentual calculado una sola vez sobre el monto, exige fecha de vencimiento y ofrece dos modalidades de pago que no alteran ningún comportamiento. El prestamista necesita registrar la tasa que realmente cobra —porcentaje o monto fijo en soles—, dejar el vencimiento como opcional y eliminar la modalidad «Pago único», que no tiene funcionalidad.

Esta spec cambia **solo los términos del préstamo**. El motor de cálculo sigue siendo el actual (interés único); el interés mensual, la acumulación y el prorrateo se abordan en la spec 009.

## Objetivo

Que el préstamo se registre con su tasa real (% mensual o S/. fijo) y con o sin vencimiento, sin tocar todavía la forma de calcular y cobrar el interés, y con la base de datos como única autoridad de validación.

## Alcance

### Incluye

- Catálogo de sistema `interest_type` con `percentage` («Porcentaje») y `fixed_amount` («Monto fijo»), de solo lectura (RN-24).
- Nuevos campos del préstamo: tipo de interés, tasa porcentual opcional y monto fijo opcional; `interest_amount` se deriva del tipo.
- Fecha de vencimiento opcional y estado financiero sin vencimiento.
- Desactivación del catálogo de sistema `single_payment`: «Pago libre» queda como única modalidad.
- Limpieza de los préstamos y pagos de prueba del proyecto de desarrollo (script de seed, no migración).
- Formulario de alta/edición, listado, detalle, reportes y exportación de modelos adaptados.
- Pruebas unitarias, pgTAP y e2e.

### No incluye

- Interés mensual, acumulación, pago de solo intereses y prorrateo por días (spec 009).
- Beneficiarios y reparto de intereses (spec 010).
- Interés moratorio, cuotas y cronograma.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Las reglas nuevas se numeran a partir de RN-25 y las modificadas se indican como «(v2)»; la sección 10 de `docs/BUSINESS_RULES.md` las recoge hasta que se implementen.

| ID | Regla |
|---|---|
| RN-01 (v2) | Interés = `round(monto × tasa / 100, 2)` si el tipo es porcentaje; si el tipo es monto fijo, interés = el monto fijo ingresado. Redondeo half-up a 2 decimales. |
| RN-02 | `total a pagar = monto + interés`. Sin cambios. |
| RN-05 (v2) | Montos `numeric(14,2)`. La tasa porcentual es `numeric(5,2)` entre 0 y 100; el monto fijo debe ser mayor que 0. |
| RN-12 (v2) | La fecha de vencimiento es opcional. Si existe, no puede ser anterior a la fecha de desembolso. |
| RN-21 (v2) | Al editar la fecha de vencimiento, no puede quedar anterior a la fecha de ningún pago vigente. Sin vencimiento la regla no aplica. |
| RN-23 (v2) | «Pago libre» es la única modalidad disponible. «Pago único» queda desactivado como catálogo del sistema; sigue existiendo para los préstamos que ya lo referencian. |
| RN-25 | Existe exactamente un valor de interés: tasa porcentual o monto fijo, nunca ambos, y debe corresponder al tipo elegido. |
| RN-26 | Sin vencimiento, el préstamo no puede pasar a «Vencido» por fecha. Solo puede estar Vigente o Cancelado. |

**Ejemplo:** monto 1,000.00 con tipo «Porcentaje» y tasa 10 → interés 100.00, total 1,100.00.
Monto 1,000.00 con tipo «Monto fijo» y 60 → interés 60.00, total 1,060.00.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El formulario de préstamo muestra el tipo de interés como desplegable obligatorio con los valores activos del catálogo `interest_type`. |
| RF-02 | Con tipo «Porcentaje» se muestra el campo de tasa (%) y se oculta el monto fijo; con tipo «Monto fijo», al revés. Solo uno de los dos se envía a la base de datos. |
| RF-03 | La fecha de vencimiento es opcional; el formulario deja de exigirla y no bloquea el envío sin ella. |
| RF-04 | El listado, el detalle y el reporte muestran `—` cuando no hay vencimiento y ordenan los valores nulos al final. |
| RF-05 | El detalle indica la tasa según el tipo («10 %» o «S/ 60,00 fijo») y el interés calculado. |
| RF-06 | El filtro «estado financiero» no ofrece «Vencido» como resultado posible para préstamos sin vencimiento; el estado se deriva igual en la base de datos. |
| RF-07 | El desplegable de modalidad de pago solo muestra catálogos activos; al desactivarse «Pago único», deja de aparecer sin cambios de código adicionales. |
| RF-08 | Editar un préstamo permite cambiar el tipo de interés y su valor siempre que no tenga pagos vigentes (RN-13); con pagos, ambos campos quedan bloqueados junto con monto, moneda y desembolso. |

## Requerimientos no funcionales

- Las validaciones viven en la base de datos; el formulario solo evita el error.
- RLS sin cambios: cada usuario ve y escribe solo sus préstamos.
- Ningún documento de identidad en logs ni mensajes.
- El listado de préstamos con 500 registros responde en menos de 1 s en el proyecto de desarrollo.
- Accesibilidad: campos con etiqueta, error asociado por `aria-describedby` y foco en el primer error.

## Modelo de datos involucrado

### Catálogos nuevos (migración 020)

| Elemento | Valor |
|---|---|
| `catalog_types` | Fila `interest_type` («Tipo de interés»), `sort_order` 4, activa |
| `catalogs` | `interest_type/percentage` («Porcentaje», orden 1, sistema) y `interest_type/fixed_amount` («Monto fijo», orden 2, sistema) |
| `payment_modality/single_payment` | `is_active = false` (RN-23 v2) |

### `loans`

| Columna | Tipo | Notas |
|---|---|---|
| `interest_type_id` | uuid not null | FK compuesta `(interest_type_id, interest_type_catalog_type)` → `catalogs (id, type)` |
| `interest_type_catalog_type` | text not null default `'interest_type'` | CHECK del tipo, igual que moneda y modalidad |
| `interest_rate` | numeric(5,2) null | Obligatoria solo con tipo «Porcentaje» (RN-25) |
| `fixed_interest_amount` | numeric(14,2) null | Obligatorio solo con tipo «Monto fijo», `> 0` (RN-25) |
| `interest_amount` | numeric(14,2) generated | `coalesce(round(amount * interest_rate / 100.0, 2), fixed_interest_amount)` |
| `due_date` | date null | CHECK `due_date is null or due_date >= disbursement_date` (RN-12 v2) |
| `interest_type` | — | Se elimina la columna de texto actual en favor del catálogo |

Restricciones: `check (num_nonnulls(interest_rate, fixed_interest_amount) = 1)`; coherencia tipo/valor en el trigger, porque el código del catálogo no está en la fila.

### Vistas y funciones

| Objeto | Cambio |
|---|---|
| `v_loan_balances` | Se recrea: `financial_status` sin vencimiento nunca es `overdue` (RN-26) |
| `v_loans_overview` | Añade `interest_type_code`, `interest_type_name`; `due_date` puede ser nulo |
| `v_report_loans`, `v_report_currencies`, `get_report_summary` | Se recrean sin cambios de cálculo |
| `fn_loans_enforce_update_rules` | RN-21 omite la comparación cuando `due_date` es nulo |

Las vistas dependen de `loans.interest_amount`, por lo que la migración las elimina en orden inverso y las recrea con las nuevas columnas.

## Diseño técnico

Migración `020_loan_terms.sql`:

1. Insertar el tipo `interest_type` y sus dos catálogos de sistema.
2. Añadir `interest_type_catalog_type`, `interest_type_id`, `fixed_interest_amount`.
3. Backfill: `interest_type_id` = «Porcentaje» y `fixed_interest_amount` = `null` para los préstamos existentes (todos tienen tasa).
4. Eliminar las vistas dependientes (`v_report_loans`, `v_report_currencies`, `v_loans_overview`, `v_loan_balances`), eliminar `loans.interest_type` y `loans.interest_amount`, volver a crearlas con la nueva derivación, y recrear `get_report_summary`.
5. Reemplazar el trigger de validación de catálogos del préstamo para incluir `interest_type_id` y aplicar RN-25.
6. Hacer `interest_rate` y `due_date` nulos y ajustar los CHECK.
7. Desactivar `payment_modality/single_payment`.
8. Actualizar `get_catalog_usage` para contar también `loans.interest_type_id`.
9. `notify pgrst, 'reload schema'`.

Script de datos `supabase/seed/reset_test_loans.sql` (solo desarrollo): borra pagos y préstamos del usuario de pruebas con `service_role`, previa comprobación de conteos. No es una migración y no se aplica a producción.

Frontend (`web/src/app/features/`):

| Archivo | Cambio |
|---|---|
| `loans/models/loan.model.ts` | `interest_type_id`, `interest_type_code`, `interest_type_name`, `interest_rate: number \| null`, `fixed_interest_amount: number \| null`, `due_date: string \| null` |
| `loans/validators/loan-form.validators.ts` | Validación condicional por tipo; vencimiento opcional |
| `loans/components/loan-form-dialog.component.ts` | Desplegable de tipo y campos alternos |
| `loans/components/loan-detail-dialog.component.ts` | Tasa según tipo y vencimiento vacío |
| `loans/components/loans.component.ts` | Columna de vencimiento con `—`, orden con nulos al final |
| `loans/services/loans.service.ts` | Columnas nuevas, traducción de errores de RN-25, carga del catálogo `interest_type` |
| `reports/**` | Vencimiento vacío y etiqueta de tasa |
| `catalogs/**` | Detalle `—` para el tipo `interest_type` |

## Interfaz

- Patrón de formulario y diálogo de `docs/UI_GUIDELINES.md` (sección 6).
- El tipo de interés es un `p-select` obligatorio; los campos de tasa y monto fijo se alternan en el mismo lugar para no mover el resto del formulario.
- Ayuda bajo el campo: «El interés se calcula una vez sobre el monto» (se actualiza en la spec 009).
- Vencimiento con etiqueta «Fecha de vencimiento (opcional)» y ayuda «Sin fecha, el préstamo no vence».
- Valores vacíos con `—` (sección 5).
- Sin colores ni patrones nuevos.

## Criterios de aceptación

1. **Dado** un alta con tipo «Porcentaje», tasa 10 y monto 1,000, **cuando** se guarda, **entonces** el interés es 100.00 y el total 1,100.00.
2. **Dado** un alta con tipo «Monto fijo» e importe 60 y monto 1,000, **cuando** se guarda, **entonces** el interés es 60.00.
3. **Dado** un alta con tipo «Porcentaje» sin tasa, **cuando** se guarda, **entonces** la base de datos la rechaza con un mensaje claro.
4. **Dado** un alta con tipo «Monto fijo» y tasa porcentual informada, **cuando** se guarda, **entonces** se rechaza (RN-25).
5. **Dado** un alta sin fecha de vencimiento, **cuando** se guarda, **entonces** el préstamo queda Vigente y el listado muestra `—`.
6. **Dado** un préstamo sin vencimiento con saldo, **cuando** pasa el tiempo, **entonces** nunca figura como Vencido.
7. **Dado** un préstamo sin vencimiento, **cuando** se paga completo, **entonces** figura como Cancelado.
8. **Dado** el formulario de pago, **cuando** se abre la modalidad, **entonces** solo aparece «Pago libre».
9. **Dado** un préstamo con pagos vigentes, **cuando** se intenta cambiar el tipo de interés, **entonces** la base de datos lo bloquea (RN-13).
10. **Dado** un préstamo con vencimiento y un pago vigente posterior, **cuando** se intenta mover el vencimiento antes de ese pago, **entonces** se rechaza (RN-21 v2).
11. **Dado** un préstamo sin vencimiento, **cuando** se consulta el reporte, **entonces** la columna de vencimiento muestra `—` sin errores.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `supabase/tests/loans.sql` | Tipo/valor coherentes (RN-25), vencimiento nulo, RN-21 sin vencimiento, backfill, catálogo `interest_type` de solo lectura |
| `supabase/tests/catalogs.sql` | `single_payment` inactivo, `interest_type` visible y bloqueado para el usuario |
| `supabase/tests/reports.sql` | Resumen con préstamos sin vencimiento |
| `web/src/app/features/loans/**/*.spec.ts` | Validadores condicionales, alternancia de campos, formato de tasa, orden con nulos |
| `web/e2e/loans.spec.ts` | Alta con monto fijo, alta sin vencimiento, error de tasa faltante, modalidades disponibles |
| `web/e2e/reports.spec.ts` | Vencimiento vacío |

## Decisiones

| ID | Decisión | Motivo |
|---|---|---|
| D-01 | El tipo de interés es un catálogo de sistema y no un CHECK | Consistencia con moneda y modalidad; el usuario podrá añadir tipos propios si el negocio lo pide (ADR 0010) |
| D-02 | «Pago único» se desactiva, no se borra | RN-24 impide borrar catálogos; los préstamos que ya lo usan deben seguir mostrándolo |
| D-03 | Un préstamo sin vencimiento nunca es «Vencido» por fecha | Sin fecha no hay condición objetiva de vencimiento; la spec 009 añade el vencimiento por cuota de interés |
| D-04 | Los datos de prueba se eliminan con un script de seed, no con la migración | Una migración destructiva afectaría producción; el script se ejecuta solo en el proyecto de desarrollo |

## Preguntas abiertas

Ninguna. La spec 009 cambia la semántica de `interest_rate` y `fixed_interest_amount` de «una vez» a «mensual»; los nombres de columna se mantienen a propósito para no migrar dos veces.
