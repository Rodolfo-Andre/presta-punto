# Spec 005: Reports & Dashboard

**Estado:** Hecha (2026-12-05)

## Descripción del requerimiento

El prestamista necesita una vista consolidada de su cartera: cuánto ha prestado, cuánto ha recuperado, cuánto interés ha generado y cuánto saldo sigue pendiente, con filtros por fecha de desembolso, persona y estado financiero. Además, una pantalla de reportes con el detalle de los préstamos que alimentan esos indicadores. Todos los importes se calculan en la base de datos y se muestran por moneda (RN-06).

## Objetivo

Que el prestamista entienda el estado de su negocio en segundos, detecte cartera vencida y compare lo recuperado con lo pendiente, sin exportar datos ni recalcular nada en el navegador.

## Alcance

### Incluye

- Dashboard con tarjetas de indicadores y dos gráficos: préstamos por estado y recuperado frente a pendiente.
- Filtros por rango de fechas de desembolso, persona y estado financiero, aplicados a tarjetas, gráficos y reporte.
- Pantalla de reportes con tabla paginada de préstamos y sus importes, estado y fechas.
- Cálculo de agregados en la base de datos mediante una función RPC; el frontend solo presenta.
- Estados de carga, vacío y error con «Reintentar»; accesibilidad de gráficos y tablas.
- Cobertura pgTAP, unitaria y e2e.

### No incluye

- Exportación a PDF, Excel o CSV (queda para después del MVP, ver `docs/ROADMAP.md`).
- Gráficos interactivos avanzados, comparación entre períodos ni proyecciones.
- Nuevas reglas financieras: se reutilizan `v_loan_balances` y `v_loans_overview`.
- Pagos a nivel global: el detalle de pagos sigue en el préstamo (spec 004).

## Reglas de negocio

| Regla | Aplicación |
|---|---|
| RN-03 | El saldo pendiente excluye los pagos anulados. |
| RN-04 | Interés recuperado = `min(pagado, interés)` por préstamo. |
| RN-06 | Los totales se muestran y calculan por moneda; nunca se suman monedas distintas. |
| RN-17 | Las fechas y vencimientos usan `today()` en `America/Lima`. |

Definiciones de reportes en `docs/BUSINESS_RULES.md` (sección 7): todas excluyen préstamos anulados y pagos anulados, y se calculan por moneda.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El dashboard muestra tarjetas por moneda: total prestado, total recuperado, intereses generados, intereses recuperados y saldo pendiente. |
| RF-02 | El dashboard muestra un gráfico de préstamos por estado (vigentes, vencidos y cancelados) y otro de recuperado frente a pendiente. |
| RF-03 | Los filtros de fecha de desembolso (desde/hasta), persona y estado financiero afectan a tarjetas, gráficos y reporte. |
| RF-04 | «Limpiar filtros» restablece el estado inicial y vuelve a consultar. |
| RF-05 | La pantalla de reportes lista los préstamos con persona, monto, interés, total, pagado, saldo, estado, desembolso y vencimiento, con paginación. |
| RF-06 | Los agregados se calculan en la base de datos; el frontend no suma ni deriva saldos ni estados. |
| RF-07 | Los préstamos anulados y los pagos anulados no se cuentan en tarjetas, gráficos ni reporte. |
| RF-08 | Toda pantalla que carga datos muestra esqueleto, vacío, error y «Reintentar». |
| RF-09 | Los gráficos tienen leyenda y una tabla o resumen textual accesible; la información no depende solo del color. |
| RF-10 | El dashboard y el reporte funcionan en móvil sin desbordar. |

## Requerimientos no funcionales

- TypeScript estricto, sin `any`; modelos centralizados en el feature de reportes.
- RLS: cada usuario ve solo sus préstamos y pagos; los agregados respetan la sesión.
- Sin secretos ni documentos de identidad en logs, errores ni gráficos.
- Consultas con filtros indexados por `owner_id` y fecha de desembolso.
- Gráficos con `chart.js` + `p-chart` de PrimeNG (dependencia nueva aprobada).

## Modelo de datos involucrado

- `v_loan_balances`: fuente de `total_due`, `paid_amount`, `balance`, `interest_recovered`, `principal_recovered` y `financial_status`.
- `v_loans_overview`: nombre de persona, moneda, modalidad y contadores de pagos vigentes.
- `loans` y `payments`: datos base; nunca se consultan para recalcular en el frontend.
- Nueva función `get_report_summary(p_currency, p_from, p_to, p_person_id, p_status)` (migración 018): devuelve una fila con totales y conteos.
- Nueva vista `v_report_loans` (migración 018): préstamos no anulados con las columnas del reporte.

## Diseño técnico

- Backend: migración 018 con `v_report_loans` y `get_report_summary`, ambas `security invoker`, con `set search_path = ''` y permisos mínimos; pruebas en `supabase/tests/reports.sql`.
- Frontend: `web/src/app/features/reports/` con modelo, servicio y configuración de gráficos; el dashboard y el reporte comparten filtros y servicio.
- Filtros enviados como parámetros a la RPC; la tabla usa `v_report_loans` con paginación del servidor.
- La moneda se toma de la cartera del usuario; el selector muestra las monedas con datos y hoy tiene una sola opción (PEN).

## Interfaz

- **Dashboard:** selector de moneda, filtros, tarjetas, gráfico de estados y gráfico recuperado/pendiente; esqueleto, vacío y error.
- **Reportes:** mismos filtros, tabla paginada y acción «Limpiar filtros»; sin exportación en el MVP.
- Patrones de `docs/UI_GUIDELINES.md`: tarjetas y gráficos de la sección Dashboard, estados de pantalla y accesibilidad.
- Navegación existente: Dashboard y Reportes ya están en el menú.

## Criterios de aceptación

### CA-01: Tarjetas correctas
**Dado** el dataset QA sin filtros,
**Cuando** se abre el dashboard,
**Entonces** total prestado, recuperado, intereses, saldo y conteos coinciden con los cálculos de la base de datos.

### CA-02: Filtros consistentes
**Dado** un filtro de fechas, persona o estado,
**Cuando** se aplica,
**Entonces** tarjetas, gráficos y reporte cambian de forma coherente y se puede limpiar el filtro.

### CA-03: Exclusión de anulados
**Dado** un préstamo anulado o un pago anulado,
**Cuando** se calculan los indicadores,
**Entonces** no suma en importes ni conteos.

### CA-04: Gráficos accesibles
**Dado** un gráfico del dashboard,
**Cuando** se navega con teclado o lector de pantalla,
**Entonces** hay leyenda y una tabla o resumen textual equivalente.

### CA-05: Estados de pantalla
**Dado** que la consulta tarda o falla,
**Cuando** se carga el dashboard o el reporte,
**Entonces** se muestra esqueleto o error con «Reintentar» y se recupera al reintentar.

### CA-06: Aislamiento por usuario
**Dado** dos usuarios con datos,
**Cuando** cada uno abre el dashboard,
**Entonces** solo ve sus préstamos y pagos.

### CA-07: Sin recálculo en el frontend
**Dado** el código del feature de reportes,
**Cuando** se revisa,
**Entonces** no suma importes ni deriva estados; solo presenta la RPC y la vista.

## Casos de prueba

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| CP-71 | Tarjetas del dashboard | pgTAP / e2e | Totales y conteos coinciden con el dataset |
| CP-72 | Préstamos por estado | pgTAP / e2e | Vigentes, vencidos y cancelados correctos; anulados excluidos |
| CP-73 | Recuperado frente a pendiente | pgTAP / e2e | Dos valores coherentes con tarjetas |
| CP-74 | Filtro por rango de fechas | pgTAP / e2e | Solo incluye desembolsos dentro del rango |
| CP-75 | Filtro por persona | pgTAP / e2e | Solo incluye los préstamos de la persona |
| CP-76 | Filtro por estado | pgTAP / e2e | Solo incluye el estado elegido |
| CP-77 | Filtros combinados | pgTAP / e2e | Intersección correcta y sin duplicados |
| CP-78 | Limpiar filtros | e2e | Vuelve al estado inicial |
| CP-79 | Tabla de reportes y paginación | e2e | Columnas, formatos y páginas correctas |
| CP-80 | Exclusión de anulados | pgTAP | Préstamos y pagos anulados no suman |
| CP-81 | Carga, vacío, error y reintento | e2e | Esqueleto, vacío, error y recuperación |
| CP-82 | Accesibilidad de gráficos | e2e / manual | Leyenda, tabla o resumen y foco visible |
| CP-83 | Móvil | e2e / manual | Sin desbordamiento y filtros usables |
| CP-84 | Aislamiento por usuario | pgTAP | Cada usuario solo ve sus datos |
| CP-85 | Moneda única | e2e / manual | Se muestra PEN sin sumar monedas distintas |

## Decisiones adoptadas

Respondidas el 2026-12-04.

| ID | Pregunta | Decisión |
|---|---|---|
| P-01 | ¿Dashboard y Reportes son dos pantallas o una sola? | Dos pantallas: dashboard con tarjetas y gráficos; reportes con tabla detallada. Comparten filtros. |
| P-02 | ¿Qué filtros se aplican y a qué? | Fechas de desembolso, persona y estado financiero; afectan a tarjetas, gráficos y reporte. |
| P-03 | ¿Selector de moneda visible si el MVP solo admite PEN? | Selector con las monedas que tengan datos; hoy una sola opción (PEN), listo para RN-06. |
| P-04 | ¿Qué biblioteca de gráficos? | `chart.js` + `p-chart` de PrimeNG; se añade la dependencia. |
| P-05 | ¿Se muestra la tarjeta «intereses recuperados»? | Sí, como quinta tarjeta (RN-04). |
| P-06 | ¿Rango de fechas por defecto? | Sin filtro inicial (toda la cartera); «Limpiar filtros» vuelve a ese estado. |
| P-07 | ¿La exportación entra en el MVP? | No; queda para después del MVP. |
| P-08 | ¿El reporte incluye préstamos anulados? | No; se excluyen como en las definiciones de reportes. |

La spec y el plan fueron aprobados el 2026-12-04. Antes de escribir código se actualizaron `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md` y `docs/UI_GUIDELINES.md` (regla 1 de `AGENTS.md`).

## Cierre

| Verificación | Resultado |
|---|---|
| Migración 018 en desarrollo | Aplicada con `psql` y verificada por MCP |
| pgTAP `tests/people.sql` | 34/34 |
| pgTAP `tests/loans.sql` | 61/61 |
| pgTAP `tests/payments.sql` | 55/55 |
| pgTAP `tests/reports.sql` | 53/53 (CP-71 a CP-77, CP-80 y CP-84) |
| Pruebas unitarias | 168/168 |
| Playwright Test | 25/25 (CP-31 a CP-36, CP-63 a CP-68 y CP-71 a CP-83, CP-85) |
| QA MCP | Dashboard, reportes y móvil verificados en navegador; capturas en `.playwright-mcp/qa-005/` |
| Build, lint y formato | En verde |

Spec cerrada el 2026-12-05. El detalle de tareas y el veredicto del reviewer están en `tasks.md`.
