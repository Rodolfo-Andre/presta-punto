# Spec 018: Alertas de vencimiento solo con interés del periodo pendiente

**Estado:** Hecha (2026-12-26)

---

## Descripción del requerimiento

En el dashboard, el listado de préstamos, reportes y el detalle se muestran alertas y avisos de vencimiento («Por vencer», «Vencido», «Vence en N días») con base en el próximo cierre o los días de atraso y el saldo pendiente. Un préstamo con capital pendiente, todos los intereses pagados y próximo cierre dentro de 7 días sigue apareciendo aunque el interés del periodo sea S/ 0.00 (caso detectado en el préstamo de Paty).

El usuario definió que **no debe alertarse cuando el interés del periodo sea 0.00**, tanto para «Por vencer» como para «Vencido». Esta spec recoge la regla aprobada.

## Objetivo

Evitar alertas y avisos de vencimiento sin interés pendiente real, manteniendo intactos los saldos, los estados financieros, los reportes y las alertas de vencimiento que sí tienen interés pendiente.

## Alcance

### Incluye

- Ajustar `v_loan_alerts` para excluir las alertas `due_soon` y `overdue` cuando el interés pendiente del periodo sea 0.00.
- Ajustar el aviso «Vence en N días» / «Vence hoy» en el listado de Préstamos, las tablas de Reportes y el detalle del préstamo para que no se muestre cuando el interés del periodo sea 0.00.
- Ajustar el aviso «Vencido hace N días» del detalle del préstamo para que no se muestre cuando el interés pendiente sea 0.00.
- Mantener la tarjeta «Cobros por vencer» y la tabla «Próximos cobros» del dashboard derivadas de `v_loan_alerts`.
- Migración 030 posterior a la 029.
- Pruebas pgTAP, unitarias y e2e de regresión.
- Actualización de reglas, modelo de datos, QA, roadmap y changelog.

### No incluye

- Cambiar los saldos, `financial_status`, días de atraso ni el cálculo de intereses.
- Cambiar la etiqueta de estado financiero («Vigente», «Vencido», «Cancelado», «Anulado») del listado, reportes, detalle, filtros o gráficos.
- Ocultar préstamos del listado, detalle, reportes o cartera.
- Cambiar la lógica de pagos, anulaciones o devoluciones.

## Reglas de negocio

Referencias a `docs/BUSINESS_RULES.md`. Se sustituye RN-37; RN-36 y RN-40 se mantienen.

| ID | Regla |
|---|---|
| RN-37 (v2) | «Por vencer» si el próximo cierre cae dentro de 7 días, hay saldo y el interés pendiente del periodo es mayor que 0.00. La alerta «Vencido» también exige interés pendiente del periodo mayor que 0.00. Si el interés del periodo es 0.00 no se genera alerta ni aviso de vencimiento («Por vencer» o «Vencido»). El estado financiero del préstamo no cambia. |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | `v_loan_alerts` no devuelve alertas `due_soon` ni `overdue` cuando `period_interest = 0.00`. Las alertas con interés pendiente mayor que 0.00 se mantienen sin cambios. |
| RF-02 | La tarjeta «Cobros por vencer» y la tabla «Próximos cobros» del dashboard reflejan la exclusión sin recalcular en el frontend. |
| RF-03 | El listado de Préstamos, las tablas de Reportes (préstamos y por beneficiario) y el detalle del préstamo no muestran «Vence en N días» ni «Vence hoy» cuando el interés pendiente es 0.00. |
| RF-04 | El préstamo sigue visible en todas las pantallas con su estado financiero, saldo y demás datos sin cambios; solo se suprime la alerta o el aviso de vencimiento. |
| RF-05 | `financial_status`, los días de atraso, la etiqueta de estado financiero («Vencido» incluida) y los filtros no cambian. La alerta `overdue` de `v_loan_alerts` y el aviso de vencido del detalle exigen interés pendiente mayor que 0.00. |
| RF-06 | La migración 030 recrea `v_loan_alerts` y su comentario; no altera tablas, RLS ni permisos. |
| RF-07 | El detalle del préstamo no muestra «Vencido hace N días» cuando el interés pendiente es 0.00. |
| RF-08 | Un préstamo con tasa 0 % tampoco genera alerta ni aviso de vencimiento mientras no tenga interés pendiente. |

## Requerimientos no funcionales

- Migración idempotente con `notify pgrst, 'reload schema'` al final; sin cambios de esquema en tablas.
- RLS por propietario sin cambios; `anon` sin acceso.
- TypeScript estricto, sin `any`; el aviso se calcula en una única función auxiliar reutilizada por listado, reportes y detalle.
- Sin `RN-XX` en textos visibles.
- Pruebas pgTAP, unitarias, e2e, `lint`, `build` y formato en verde.
- No se registran documentos de identidad ni datos sensibles en logs o errores.

## Modelo de datos involucrado

| Objeto | Cambio |
|---|---|
| `v_loan_alerts` | Las alertas `due_soon` y `overdue` exigen interés pendiente del periodo (`period_interest`) mayor que 0.00. Mantiene columnas, permisos y `period_interest`. |
| `v_loans_overview`, `v_report_loans` | Sin cambios de columnas: ya exponen `interest_outstanding`, `days_to_due` y `next_due_date`. |
| `fn_loan_interest_summary`, `v_loan_balances` | Sin cambios. |

## Diseño técnico

1. Migración `20261226000030_030_due_soon_period_interest.sql`: recrear `v_loan_alerts` con la condición `coalesce(p.interest_outstanding, 0) > 0` para todas las alertas; conservar columnas, `security_invoker`, `revoke`/`grant`, comentario y `notify pgrst, 'reload schema'`.
2. Frontend: extender `dueSoonLabel` en `web/src/app/features/loans/utils/loan-format.ts` para recibir también el interés pendiente (`interest_outstanding`) y devolver `null` cuando sea 0.00. Actualizar las llamadas de `loans.component.ts`, `reports.component.ts` (préstamos y beneficiarios) y `loan-detail-dialog.component.ts`. En el detalle, ocultar el mensaje de vencido cuando `interest_outstanding` sea 0.00.
3. Pruebas: pgTAP para `v_loan_alerts` con interés 0.00 y mayor que 0.00 en `due_soon`, `overdue` y tasa 0 %; unitarias de `dueSoonLabel` y de las plantillas afectadas; regresión e2e existente.

## Interfaz

- No se agregan pantallas ni cambios visuales nuevos. El cambio se limita a no renderizar el `p-tag` de aviso «Vence en N días» / «Vence hoy» ni el mensaje de vencido cuando no hay interés pendiente.
- La etiqueta de estado financiero se mantiene y la celda conserva la separación de 8 px cuando hay dos etiquetas.
- Se respeta `docs/UI_GUIDELINES.md`.

## Criterios de aceptación

1. **Dado** un préstamo vigente con capital pendiente, todos los intereses pagados y próximo cierre dentro de 7 días, **cuando** se consultan «Próximos cobros», «Cobros por vencer» y el listado/reportes/detalle, **entonces** no aparece alerta ni aviso de vencimiento y el préstamo sigue visible como «Vigente».
2. **Dado** un préstamo con interés pendiente del periodo mayor que 0.00 y próximo cierre dentro de 7 días, **cuando** se consultan las mismas pantallas, **entonces** se mantiene la alerta «Por vencer» con su interés y el aviso «Vence en N días» / «Vence hoy».
3. **Dado** un préstamo vencido con interés pendiente mayor que 0.00, **cuando** se consultan las alertas y el detalle, **entonces** se mantiene la alerta «Vencido» y el aviso «Vencido hace N días». **Dado** un préstamo vencido sin interés pendiente, **entonces** no aparece en «Próximos cobros», no muestra aviso de vencido en el detalle y conserva su estado financiero.
4. **Dado** un pago o una anulación que deja el interés del periodo en 0.00, **cuando** se refrescan las pantallas, **entonces** el aviso y la alerta desaparecen sin afectar el estado financiero ni los saldos.
5. **Dado** un préstamo con tasa 0 %, cierre próximo o atraso y sin interés pendiente, **cuando** se consultan las alertas, **entonces** no aparece alerta ni aviso de vencimiento.

## Casos de prueba

| Capa | Caso | Qué verifica |
|---|---|---|
| pgTAP | CP-220 | Préstamo con capital pendiente, interés pagado y próximo cierre en 5 días: sin alerta `due_soon`; tras anular el pago vuelve la alerta con su interés. |
| pgTAP | CP-221 | Préstamo con interés pendiente del periodo y próximo cierre dentro de 7 días: mantiene alerta `due_soon` y `period_interest` correcto. |
| pgTAP | CP-222 | Préstamo vencido con interés pendiente mantiene alerta `overdue`; préstamo vencido sin interés pendiente y préstamo con tasa 0 % con cierre próximo no generan alerta. |
| Unitarias | `dueSoonLabel` | Devuelve `null` con interés 0.00 y mantiene «Vence en N días» / «Vence hoy» con interés mayor que 0.00. |
| Unitarias | Listado, reportes y detalle | No renderizan el aviso de vencimiento cuando el interés pendiente es 0.00; el detalle oculta «Vencido hace N días» sin interés pendiente. |
| E2E | Regresión e2e completa | Dashboard, reportes, préstamos, pagos y catálogos siguen en verde con el seed QA. |

Resultado (2026-12-26): migración 030 aplicada en desarrollo; pgTAP `due_soon_period_interest.sql` 13/13, 408/408 unitarias, 58/58 e2e con `qa_seed.sql` restaurado y `lint`, `build` y `format:check` en verde.

## Preguntas abiertas

Ninguna. Decisiones aprobadas por el usuario el 2026-12-26:

| ID | Pregunta | Decisión |
|---|---|---|
| PA-01 | ¿La regla aplica solo a «Por vencer» o también a «Vencido»? | También a «Vencido»: las alertas `overdue` y el aviso de vencido exigen interés pendiente mayor que 0.00. La etiqueta de estado financiero «Vencido» no cambia. |
| PA-02 | ¿Se usa `interest_outstanding > 0` y también aplica a tasa 0 %? | Sí, sin interés pendiente no hay alerta ni aviso, incluida la tasa 0 %. |
| PA-03 | ¿Se oculta «Vence en N días» / «Vence hoy» en listado, reportes y detalle? | Sí, en todas las pantallas para evitar avisos contradictorios. |
