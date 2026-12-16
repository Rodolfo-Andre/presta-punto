# Tareas 015: Interés inicial pendiente y prepago de interés

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Cerrar preguntas abiertas y aprobar la spec 015 | spec-architect | Hecho |
| 2 | Migración 027: motor de interés inicial, prepago, devoluciones y vistas | backend-supabase | Hecho |
| 3 | pgTAP de interés inicial, prepago, devoluciones y reportes | backend-supabase | Hecho |
| 4 | Modelos, servicios, formulario de pago y validadores | frontend | Hecho |
| 5 | Detalle, cronograma y diálogo de devolución de prepagado | frontend | Hecho |
| 6 | Reportes, dashboard y beneficiarios | frontend | Hecho |
| 7 | Seed QA, pruebas unitarias y e2e | qa | Hecho |
| 8 | Documentación: reglas, modelo, UI, QA, changelog y roadmap | spec-architect | Hecho |
| 9 | Revisión de regresión y veredicto | reviewer | Hecho |

## Defectos reportados por QA

| ID | Caso | Descripción | Estado |
|---|---|---|---|
| QA-015-01 | CP-31 | El helper `openSelect` leía `aria-expanded` antes del render y alternaba abierto/cerrado. Se espera el estado real entre clics. | Resuelto |
| QA-015-02 | CP-64/CP-65 | El saldo esperado tras pagar 60 de capital era 594.20, no 654.20. | Resuelto |
| QA-015-03 | CP-110/CP-112 | El préstamo 007 no estaba en la primera página; se aísla con búsqueda por persona y total. | Resuelto |
| QA-015-04 | CP-79 | La segunda página de reportes se valida por fila, no por posición. | Resuelto |
| QA-015-05 | CP-96 (pgTAP) | El alta de prueba usaba `current_date`; de noche la fecha UTC es futura para RN-19. Se usa `public.today()`. | Resuelto |

## Veredicto del reviewer

**Aprobado (2026-12-16).** No hay defectos bloqueantes. El interés se reconoce al iniciar cada periodo, el prorrateo y el prepago FIFO se calculan solo en la base de datos, las devoluciones son inmutables con anulación motivada y las vistas, reportes y beneficiarios usan la semántica de RN-40 v3. Verificación: pgTAP 34/34, 47/47, 76/76, 74/74, 60/60, 47/47 y 44/44; 372/372 unitarias; 51/51 e2e; `lint`, `ng build` y `format` correctos; seed restaurado a 16 préstamos (8/3/3/2).

Riesgos residuales: el prepagado se consume al iniciar periodos futuros, por lo que el saldo mostrado hoy no incluye intereses aún no reconocidos; la fecha de corte depende de `public.today()` en `America/Lima`.
