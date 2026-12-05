# Plan 005: Reports & Dashboard

## Enfoque técnico

Se implementa en tres bloques, en este orden:

1. **Decisiones:** responder P-01 a P-08 y aprobar la spec y este plan.
2. **Backend (`backend-supabase`):** migración 018 con la vista `v_report_loans` y la función `get_report_summary`, permisos mínimos y pruebas pgTAP.
3. **Frontend (`frontend`):** feature de reportes con modelo, servicio, filtros compartidos, dashboard y tabla; gráficos con `chart.js` + `p-chart` (P-04 aprobada).

La autoridad de los cálculos es la base de datos. El frontend no suma importes ni deriva estados: envía filtros y muestra los resultados.

## Cambios en base de datos (migraciones, RLS, funciones)

### Migración 018 — `20261205000018_018_reports.sql`

| # | Cambio | Motivo |
|---|---|---|
| 1 | `create view public.v_report_loans with (security_invoker = true)` que parte de `v_loans_overview` y excluye `financial_status = 'voided'`. | Fuente estable del reporte, sin préstamos anulados. |
| 2 | `create function public.get_report_summary(p_currency text, p_from date, p_to date, p_person_id uuid, p_status text)` `security invoker`, `set search_path = ''`, que devuelve una fila con `total_lent`, `total_recovered`, `interest_generated`, `interest_recovered`, `pending_balance`, `current_count`, `overdue_count` y `paid_count`. | Agregados por moneda y filtros, calculados en la base de datos (RN-03, RN-04, RN-06). |
| 3 | Filtros opcionales: `p_currency` nulo usa todas las monedas con datos; `p_from`/`p_to` nulos no limitan; `p_person_id` nulo no limita; `p_status` nulo o `'all'` no limita. | Contrato simple para la interfaz. |
| 4 | `revoke all` de `anon` y `public`; `grant select` sobre `v_report_loans` y `grant execute` sobre `get_report_summary` a `authenticated`. | Privilegios mínimos. |
| 5 | `notify pgrst, 'reload schema';`. | Refrescar la API. |

Notas de diseño:

- No se duplican cálculos: `v_report_loans` reutiliza `v_loans_overview`, que a su vez reutiliza `v_loan_balances`.
- No se crea tabla nueva ni se guardan agregados.
- El estado financiero se filtra después de derivarlo en la vista; para el MVP es aceptable con los índices existentes (`idx_loans_owner_disbursement_date`, `idx_loans_owner_person`).
- Si el rendimiento lo exige más adelante, se añade un índice o una vista materializada en otra spec.

### Pruebas pgTAP

- Nuevo `supabase/tests/reports.sql`, ejecutable en el SQL Editor, con `plan(N)`.
- Cobertura CP-71 a CP-77, CP-80 y CP-84: totales, conteos, filtros, exclusión de anulados y RLS.
- Usuarios sintéticos y fechas relativas a `public.today()`; sin documentos reales en mensajes.

## Cambios en frontend (componentes, servicios, rutas)

### Estructura

```
web/src/app/features/reports/
  report.model.ts            ← filtros, resumen y fila del reporte
  reports.service.ts         ← RPC de resumen y consulta paginada de v_report_loans
  report-filters.component.ts← filtros compartidos por dashboard y reportes
  dashboard.component.ts     ← tarjetas y gráficos
  reports.component.ts       ← tabla paginada
  report-chart.ts            ← configuración de chart.js
```

- `web/package.json`: añadir `chart.js` (P-04 aprobada).
- Rutas `/dashboard` y `/reports` ya existen; no se añaden pantallas nuevas.
- El dashboard y el reporte comparten el estado de filtros mediante el servicio o la URL; el estado inicial no aplica filtros (P-06).
- Selector de moneda con las monedas con datos; hoy solo PEN (P-03).
- Cinco tarjetas en el dashboard, incluida «intereses recuperados» (P-05).
- Formato de importes y fechas con los helpers existentes (`loan-format`).

### Estados y accesibilidad

- Esqueleto, vacío, error y «Reintentar» en ambas pantallas.
- Gráficos con leyenda y tabla/resumen textual accesible; sin depender solo del color.
- Filtros con etiquetas asociadas y áreas táctiles de 44 px.

### Pruebas

- Unitarias: servicio, modelo de filtros y configuración de gráficos.
- e2e: CP-71 a CP-79 y CP-81 a CP-83, con el dataset QA; CP-80 y CP-84 en pgTAP.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| `chart.js` no está instalado | Instalarlo junto con `p-chart` (P-04 aprobada) y verificar el build. |
| Filtros sobre estado derivado pueden no usar índice | Medir con el dataset QA; añadir índice o vista materializada solo si hace falta. |
| RLS en funciones de agregación | `security invoker` y pruebas con dos usuarios. |
| El seed QA cambia los totales | Documentar los valores esperados y re-ejecutar el seed antes de la QA. |
| Dependencia de la spec 004 | `v_loan_balances` y `v_loans_overview` ya están cerradas y estables. |
