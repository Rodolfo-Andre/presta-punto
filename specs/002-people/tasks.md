# Tareas 002: People

| # | Tarea | Agente | Estado |
|---|---|---|---|
| 1 | Responder las preguntas abiertas PA-01 a PA-07 | Usuario | Hecha |
| 2 | Actualizar `docs/DATA_MODEL.md` y `docs/BUSINESS_RULES.md` con las decisiones de PA-01 a PA-07 | spec-architect | Hecha |
| 3 | Crear migración 013: `deleted_reason`, restricciones `CHECK`, triggers de integridad y RN-15, e índice de listado | backend-supabase | Hecha |
| 4 | Crear `supabase/tests/people.sql` con las pruebas pgTAP de personas | backend-supabase | Hecha |
| 5 | Aplicar la migración 013 al proyecto de desarrollo y verificar con MCP (solo lectura) | backend-supabase | Hecha |
| 6 | Regenerar o alinear los tipos de Supabase para `people` | backend-supabase | Pendiente (deuda QA-10) |
| 7 | Implementar `person.model.ts` y `people.service.ts` | frontend | Hecha |
| 8 | Implementar `people.component.ts`: tabla, búsqueda, filtros, paginación y estados | frontend | Hecha |
| 9 | Implementar `person-form-dialog.component.ts` para alta y edición | frontend | Hecha |
| 10 | Implementar `person-detail-dialog.component.ts` | frontend | Hecha |
| 11 | Implementar `person-deactivate-dialog.component.ts` con confirmación y motivo | frontend | Hecha |
| 12 | Verificar estados de carga, vacío y error, responsive y accesibilidad | frontend | Hecha |
| 13 | Añadir pruebas unitarias del servicio y del formulario | frontend | Hecha |
| 14 | Verificar CP-01 a CP-25 (pgTAP, unitarias y manuales) | qa | Hecha (Aprobado con observaciones) |
| 15 | Revisión independiente de la spec, el código y la seguridad | reviewer | Hecha (Aprobado con observaciones) |
| 16 | Actualizar `docs/ROADMAP.md`: estado de 002 a "En implementación" | frontend | Hecha |
| 17 | Actualizar `docs/ROADMAP.md` y `tasks.md`: estado de 002 a "Hecha" al cerrar | frontend | Hecha |
| 18 | Crear migración 014: teléfono con al menos 6 dígitos (QA-01) | backend-supabase | Hecha |
| 19 | Corregir hallazgos del QA en frontend, validadores, pruebas y documentación | frontend / backend-supabase | Hecha |
| 20 | Repetir build, lint, format:check y pruebas unitarias tras las correcciones | qa | Hecha |
| 21 | Aplicar la migración 014 y repetir `supabase/tests/people.sql` | Usuario / backend-supabase | Hecha |
| 22 | Revisión independiente final de las correcciones | reviewer | Hecha (Aprobado con observaciones) |
| 23 | Cerrar la spec: `tasks.md` y `docs/ROADMAP.md` en "Hecha" | frontend | Hecha |

## Estado de la base de datos

- La migración **013 está aplicada** y verificada por MCP: columna `deleted_reason`, restricciones `people_active_consistency`, `people_deleted_reason_required`, `people_document_format`, `people_email_format`, `people_phone_format`, trigger `trg_people_enforce_rules`, función `fn_people_enforce_rules` e índice `people_list_idx`.
- La migración **014 está aplicada** y verificada por MCP: `people_phone_format` incluye la comprobación de al menos 6 dígitos (`length(regexp_replace(btrim(phone), '[^0-9]', '', 'g')) >= 6`) y está validada.
- Datos actuales de desarrollo: 1 persona con teléfono y 0 personas con menos de 6 dígitos.
- El MCP de Supabase es de solo lectura y no hay `SUPABASE_DB_URL` en este entorno. Las migraciones y pgTAP se ejecutaron pegando los archivos en el SQL Editor.

## Verificación local

| Comprobación | Resultado |
|---|---|
| `npm run build` | OK |
| `npm run lint` | OK |
| `npm run format:check` | OK |
| `npm test -- --watch=false --browsers=ChromeHeadless` | 39/39 SUCCESS |
| Aserciones pgTAP | 34/34 OK (`ok 34 - CP-15: el usuario 2 sí ve su propia persona`) |

## QA

**Veredicto:** Aprobado con observaciones. Sin defectos bloqueantes.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| QA-01 | Menor | El teléfono no exigía al menos 6 dígitos en base de datos ni en el formulario. | Corregido en migración 014 y `phoneValidator`; 014 aplicada y validada. |
| QA-02 | Menor | `maxlength="8"` truncaba en silencio un DNI de 9+ dígitos. | Corregido: se eliminó `maxlength`; el validador muestra el error. |
| QA-03 | Menor | `update` y `deactivate` podían afectar 0 filas y mostrar éxito. | Corregido: `.select('id').maybeSingle()` y error si no hay fila. |
| QA-04 | Menor | Con filtro "Todas" la baja decrementaba la página aunque la fila siguiera visible. | Corregido: solo se decrementa con filtro "Activas". |
| QA-05 | Menor | Fecha de baja con formato `dd/MM/yyyy` escrito a mano. | Corregido: `DatePipe` con locale `es-PE`. |
| QA-06 | Menor | Sin foco al primer error y error del tipo de documento sin asociación accesible. | Corregido: foco al primer campo inválido y `aria-labelledby` enlaza el error. |
| QA-07 | Menor | El clic de fila no era operable por teclado. | Corregido: se retiró el clic de fila; el botón del nombre abre el detalle. |
| QA-08 | Menor | PrimeNG sin traducciones: etiquetas ARIA y textos internos en inglés. | Corregido: `translation` en español en `app.config.ts`; verificación visual pendiente. |
| QA-09 | Observación | CP-05 atribuía el fallo al índice `NULLS NOT DISTINCT`, pero el `CHECK` tiene precedencia. | Corregido: spec y prueba aclaran `people_document_format`. |
| QA-10 | Observación | Tipos de Supabase no generados y tres `as unknown as` en el servicio. | Diferido: tarea 6. |
| QA-11 | Observación | Orden sin desempate único en la paginación. | Corregido: `.order('id')` como desempate. |
| QA-12 | Observación | Posible concurrencia entre la baja de una persona y el alta de un préstamo. | Diferido a la spec de préstamos; requiere serialización en ambos lados. |
| QA-13 | Observación | El diálogo de alta/edición se podía cerrar mientras guardaba. | Corregido: se bloquean X, Escape y Cancelar durante el guardado. |
| QA-14 | Observación | Los errores de guardado no se limpiaban al corregir el campo. | Corregido en alta/edición y baja: se limpian en `valueChanges`. |
| QA-15 | Observación | El detalle muestra el número de documento pero no el tipo. | Diferido: requiere cargar el catálogo en el detalle. |
| QA-16 | Observación | No hay pruebas de componente para lista y diálogos. | Diferido: deuda de pruebas de interfaz. |
| QA-17 | Observación | El índice de listado no cubre búsquedas por documento o teléfono. | Diferido: evaluar cuando crezca el volumen. |
| QA-18 | Observación | El campo de email no tenía `spellcheck="false"`. | Corregido. |

## Pendientes de verificación manual

- **CP-17:** estado vacío real sin datos y con búsqueda sin resultados.
- **CP-18:** fallo de red al listar, mensaje y botón "Reintentar".
- **CP-19:** tabulación, menú de fila, diálogos, Escape, retorno de foco y foco al primer error.
- **CP-20:** viewports de 360, 390 y 768 px; columnas reducidas, scroll y áreas táctiles de 44 px.
- **CP-16 / CA-02:** búsqueda real contra Supabase por nombre, apellidos, documento y teléfono.
- **CA-01:** orden, filtros y paginación con más de una página de datos.
- **CA-13 / CA-14:** skeleton, error, vacío, toasts con lector de pantalla y contraste.
- **QA-08:** comprobar en runtime que las etiquetas de PrimeNG están en español.

Estas comprobaciones son de aceptación visual y no bloquean el cierre; se harán en la validación manual del MVP.

## Veredicto del reviewer

**Aprobado con observaciones.** Sin defectos bloqueantes ni mayores. Verificó de forma independiente las migraciones 013 y 014, el trigger, las restricciones, RLS, permisos y los 39/39 tests locales.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| R-01 | Menor | La spec y `UI_GUIDELINES` decían "clic en la fila"; la implementación usa el botón del nombre. | Corregido: se actualizaron ambas guías para documentar el botón y evitar duplicar destinos de foco. |
| R-02 | Menor | El botón del nombre no tenía área táctil de 44 px. | Corregido: se añadió `app-touch` al botón. Verificación visual pendiente. |
| R-03 | Observación | El diseño técnico no mencionaba la 014 y había numeración duplicada. | Corregido en `spec.md`. |
| R-04 | Observación | CP-24 y CP-25 atribuían el rechazo solo al `CHECK`, pero el trigger lanza `P0001` antes. | Corregido en `spec.md`: el trigger es la primera barrera y el `CHECK` la red de seguridad. |
| R-05 | Observación | El saneamiento de búsqueda no eliminaba comillas dobles. | Corregido: se eliminan y se añadió prueba unitaria. |
| R-06 | Observación | El resumen de pgTAP va después de `finish(true)`. | Aceptado: `finish(true)` muestra el fallo de inmediato; el resumen es informativo. |
| R-07 | Observación | La 014 no envuelve el DDL en `begin/commit`. | Aceptado: el SQL Editor la aplicó correctamente y la restricción quedó validada. |
| R-08 | Observación | `web/README.md` seguía siendo el README genérico de Angular CLI 20. | Corregido: README del proyecto actualizado. |

La revisión confirma que la migración 014 es correcta, idempotente, no reescribe datos y no modifica las migraciones anteriores. Las correcciones del QA quedaron verificadas en código; las pruebas manuales en navegador siguen pendientes y no bloquean el cierre.
