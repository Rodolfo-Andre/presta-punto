# Spec 014: Beneficiarios como aportantes de capital

**Estado:** Hecha (2026-12-15)

---

## Descripción del requerimiento

El término **beneficiario** designa a la persona que **aporta el capital** de un préstamo, no a quien lo recibe. El deudor (`loans.person_id`) recibe el dinero y nunca es beneficiario.

La implementación de las specs 010 y 011 interpretó al beneficiario como la persona a quien se atribuye o entrega el capital y, como respaldo, creó una fila implícita con el **deudor** al 100 %. Esa semántica es incorrecta: el reparto de intereses y capital sigue siendo válido, pero debe representar lo que cada aportante puso y lo que le corresponde recuperar. Cuando un préstamo no tiene beneficiarios registrados, el capital lo aporta el **prestamista** (el usuario dueño de la cartera).

## Objetivo

Corregir la semántica de los beneficiarios en base de datos, reportes, detalle, formulario y documentación, sin alterar los cálculos proporcionales ni los totales del préstamo.

## Alcance

### Incluye

- Reinterpretar `loan_beneficiaries.amount` como **capital aportado** por cada beneficiario.
- Mantener la regla de que la suma de aportes, si hay filas, es exactamente el capital del préstamo.
- Sustituir la fila implícita del deudor por una fila implícita del **prestamista** al 100 %.
- Excluir al deudor como beneficiario siempre, incluida la fila implícita.
- Añadir la opción «Prestamista» al filtro por beneficiario de reportes.
- Ajustar textos, etiquetas y ayudas de formulario, detalle, reportes y dashboard.
- Migración 026, pgTAP, pruebas unitarias, e2e y documentación.

### No incluye

- Cambiar el cálculo proporcional de interés acumulado, interés pagado, capital pendiente y saldo (RN-44 se mantiene).
- Varios prestamistas por préstamo: la aplicación tiene un único usuario dueño de la cartera.
- Registrar al prestamista en la tabla `people` ni crear una persona ficticia.
- Cambiar el deudor de un préstamo (RN-20).
- Comisiones, gastos o porcentajes de reparto distintos al capital aportado.

## Reglas de negocio

Actualiza las reglas de `docs/BUSINESS_RULES.md` (sección 10.3).

| ID | Regla |
|---|---|
| RN-41 (v3) | Los beneficiarios son las personas que aportan el capital del préstamo. Son opcionales: si hay filas, sus montos son capital aportado y suman exactamente el capital; sin filas, el prestamista aporta el 100 %. |
| RN-42 (v3) | Los beneficiarios se eligen entre personas activas del mismo usuario, sin repetir y **nunca el deudor**, tanto al crear como al editar. El deudor tampoco aparece como beneficiario implícito. |
| RN-45 (v3) | El detalle, el reporte y la cartera por beneficiario muestran al prestamista como fila implícita al 100 % cuando el préstamo no tiene aportantes explícitos; los totales siguen cuadrando con el préstamo. |

Se mantienen RN-43 (inmutabilidad desde el primer pago vigente), RN-44 (reparto proporcional al capital aportado) y RN-46 (alta y edición atómicas).

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El formulario de préstamo explica que los beneficiarios aportan el capital y que, sin ellos, lo aporta el prestamista. |
| RF-02 | El estado vacío del formulario dice «Sin beneficiarios: el capital lo aporta el prestamista». |
| RF-03 | El deudor no se ofrece en el selector de beneficiarios ni al crear ni al editar. |
| RF-04 | El detalle muestra una fila implícita «Prestamista» al 100 % cuando no hay aportantes explícitos, sin la etiqueta «Deudor». |
| RF-05 | El reporte «Por beneficiario» y la cartera del dashboard muestran la fila «Prestamista» con los mismos montos del préstamo. |
| RF-06 | El filtro por beneficiario incluye la opción «Prestamista» y, al elegirla, muestra solo los préstamos sin aportantes explícitos. |
| RF-07 | Al filtrar por una persona, solo aparecen los préstamos donde esa persona aportó capital; ya no aparecen los préstamos de los que es deudora. |
| RF-08 | Los repartos explícitos existentes se conservan; sus montos pasan a leerse como capital aportado. |
| RF-09 | Los mensajes de error y las ayudas no muestran referencias `RN-XX`. |

## Requerimientos no funcionales

- Los cálculos siguen viviendo en las vistas y funciones de la base de datos; el frontend no recalcula saldos ni estados.
- RLS y permisos no cambian: cada usuario solo ve sus préstamos, personas y beneficiarios.
- TypeScript estricto, sin `any`; modelos centralizados.
- Accesibilidad: la etiqueta «Prestamista» es texto visible y no depende solo del color.
- Sin secretos ni datos personales en logs.

## Modelo de datos involucrado

- `loan_beneficiaries`: sin cambios estructurales. `amount` representa el capital aportado; `person_id` sigue siendo el aportante.
- `v_loan_beneficiary_balances`: la fila implícita pasa a `person_id = null`, `person_full_name = 'Prestamista'`, `beneficiary_id = loan.id`, `is_implicit = true` y `amount = capital del préstamo`.
- `v_report_beneficiaries`: hereda la fila implícita y expone `is_implicit` para el filtro.
- No se crean personas ni filas en `loan_beneficiaries` para el prestamista: la fila es derivada.

## Diseño técnico

Migración `026_beneficiary_provider_semantics.sql`, después de la 025:

1. Recrear `v_loan_beneficiary_balances` con la fila implícita del prestamista (`person_id` nulo, nombre «Prestamista»).
2. Recrear `v_report_beneficiaries` sobre la vista anterior, conservando `is_implicit`.
3. Actualizar comentarios de vistas y funciones que describan al «deudor implícito».
4. `grant`, `revoke` y `notify pgrst, 'reload schema'` como en las migraciones anteriores.

No hay migración de datos: los repartos explícitos ya representan aportes y los préstamos sin filas pasan a mostrarse con el prestamista implícito.

Frontend:

| Archivo | Cambio |
|---|---|
| `features/reports/models/report.model.ts` | Constante del valor centinela del filtro «Prestamista» |
| `features/reports/components/report-filters.component.ts` | Opción «Prestamista» en el filtro por beneficiario |
| `features/reports/services/reports.service.ts` | Filtrar por `is_implicit` cuando se elige «Prestamista»; por `person_id` en el resto |
| `features/reports/components/reports.component.ts` | Etiqueta «Prestamista» en la fila implícita |
| `features/loans/components/loan-detail-dialog.component.ts` | Etiqueta «Prestamista» en el desglose |
| `features/loans/components/loan-form-dialog.component.ts` | Título, ayuda y estado vacío con la semántica de aporte |
| `features/loans/**` y `features/payments/**` | Textos y pruebas que mencionen al deudor como beneficiario |

## Interfaz

- Sección «Beneficiarios (opcional)» con ayuda: «Personas que aportan el capital del préstamo. Si no agregas ninguna, el capital lo aporta el prestamista».
- Estado vacío: «Sin beneficiarios: el capital lo aporta el prestamista».
- Detalle y reportes: la fila implícita se muestra como «Prestamista» con una etiqueta secundaria; nunca como «Deudor».
- Filtro «Beneficiario» con las personas activas y la opción «Prestamista».
- Se mantienen las tablas y columnas actuales («Monto», «% capital», «Interés acumulado», «Interés pagado», «Capital pendiente», «Saldo»); la ayuda y la etiqueta aclaran que el monto es capital aportado.
- Se conservan los patrones `app-form-grid`, `app-field`, `app-help`, `app-error` y las tablas con esqueleto, vacío, error y «Reintentar» de `docs/UI_GUIDELINES.md`.

## Criterios de aceptación

1. **Dado** un préstamo sin beneficiarios, **cuando** se abre el detalle, **entonces** aparece «Prestamista» al 100 % y el deudor no figura como beneficiario.
2. **Dado** un préstamo con beneficiarios, **cuando** se guarda, **entonces** la suma de sus montos es el capital del préstamo y el deudor no está entre ellos.
3. **Dado** el reporte por beneficiario, **cuando** se filtra por «Prestamista», **entonces** solo aparecen los préstamos sin aportantes explícitos.
4. **Dado** el reporte por beneficiario, **cuando** se filtra por una persona, **entonces** solo aparecen los préstamos donde esa persona aportó capital.
5. **Dado** cualquier préstamo, **cuando** se suman las filas por beneficiario, **entonces** los totales coinciden con los del préstamo y la cartera.
6. **Dado** el formulario, el detalle y los reportes, **cuando** se revisan los textos, **entonces** no hay referencias `RN-XX` ni al deudor como beneficiario.

## Casos de prueba

| Capa | Casos |
|---|---|
| pgTAP | CP-169 a CP-175: fila implícita del prestamista, deudor nunca beneficiario, filtro por `is_implicit`, totales y RLS |
| Unitarias | Filtro por «Prestamista», servicio de reportes, etiqueta del detalle y textos del formulario |
| e2e | CP-108 (detalle con prestamista implícito), CP-109 (filtro «Prestamista»); ajuste de CP-84 y CP-103 |
| Regresión | Suites pgTAP completas, unitarias, e2e y `ng build` |

## Preguntas abiertas

Ninguna. Decisiones cerradas con el usuario el 2026-12-15:

- Sin beneficiarios, el capital lo aporta el prestamista (fila implícita).
- El término de interfaz se mantiene: «Beneficiario».
- El deudor nunca es beneficiario.
- El monto de cada beneficiario es capital aportado.
