# Tareas 014: Beneficiarios como aportantes de capital

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Migración 026: vistas con fila implícita del prestamista | backend-supabase | Hecha |
| 2 | pgTAP CP-169 a CP-173 y ajuste de beneficiarios/reportes | backend-supabase | Hecha |
| 3 | Modelo y filtro «Prestamista» en reportes | frontend | Hecha |
| 4 | Etiqueta «Aporte propio» en detalle y reportes | frontend | Hecha |
| 5 | Textos de aporte en el formulario de préstamo | frontend | Hecha |
| 6 | Pruebas unitarias de filtro, servicio y componentes | frontend | Hecha |
| 7 | e2e CP-108/CP-109 y ajuste de CP-84/CP-103 | qa | Hecha |
| 8 | Documentación: reglas, modelo, UI, QA, changelog y roadmap | spec-architect | Hecha |
| 9 | Revisión de regresión y veredicto | reviewer | Hecha |

## Defectos reportados por QA

Ninguno.

## Veredicto del reviewer

Aprobada el 2026-12-15. Migración 026 aplicada en desarrollo; `beneficiaries.sql` 47/47 y regresión pgTAP completa (`catalogs` 47, `people` 34, `loans` 76, `payments` 73, `reports` 58) en verde; 355/355 unitarias, 48/48 e2e con `qa_seed.sql` restaurado, `lint` y `ng build` correctos. Sin referencias `RN-XX` nuevas en la interfaz ni menciones al deudor como beneficiario fuera de las notas de corrección de las specs 010/011. Sin defectos bloqueantes.
