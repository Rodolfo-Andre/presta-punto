# Automatización de QA — PrestaPunto

Cómo se ejecutan y evidencian los casos CP de las specs 003 a 006 con Playwright. La decisión está en el ADR 0009.

## 1. Alcance

| Capa | Herramienta | Para | Estado |
|---|---|---|---|
| Agéntica | Playwright MCP `0.0.85` | Ejecutar los CP, explorar y adjuntar evidencias | Hecha para CP-31 a CP-36 (2026-12-02) y CP-63 a CP-66/CP-68 (2026-12-04) |
| Regresión | Playwright Test | Repetir los flujos con aserciones y reporte | Hecha (CP-31 a CP-38, CP-63 a CP-68, CP-71 a CP-85 y CP-86 a CP-100) |

No sustituye a pgTAP ni a las pruebas unitarias: las complementa en la capa de interfaz.

## 2. Entorno

| Requisito | Valor |
|---|---|
| Node | ≥ 20 (verificado con 26.13.1) |
| Aplicación | `http://localhost:4200` |
| Arranque | `npm start` en `web/`, o `devserver_start` del MCP de Angular |
| Navegador | Chromium de Playwright, `--headless` |
| Navegador e2e | `npx playwright install chromium` en `web/` (una vez) |
| Perfil | Persistente por defecto; conserva la sesión de Supabase |

El MCP escribe sus artefactos en `.playwright-mcp/` (raíz del workspace), ignorado en git.

## 3. Credenciales y sesión

| Elemento | Ubicación |
|---|---|
| Archivo real | `%USERPROFILE%\.config\prestapunto\.env.qa` (fuera del workspace) |
| Plantilla | `.env.qa.example` (versionada, sin valores) |
| Carga | Argumento `--secrets` del MCP |
| Carga e2e | `web/playwright.config.ts` lee el mismo archivo (o `PP_QA_ENV_FILE`) sin copiarlo al repo |
| Variables | `PP_QA_EMAIL`, `PP_QA_PASSWORD`, `SUPABASE_DB_URL` |

`SUPABASE_DB_URL` solo la usan los guiones manuales de pgTAP y concurrencia de `supabase/README.md`; la aplicación no la lee. Se guarda en el mismo archivo externo y nunca en el repo.

Reglas:

- El agente escribe el **nombre** de la variable (`PP_QA_EMAIL`); el MCP sustituye el valor y lo redacta en sus respuestas.
- `SUPABASE_DB_URL` no se imprime en consola ni se pega en documentos; se pasa a `psql` por variable de entorno.
- Nunca se escribe el valor en prompts, documentos, capturas, consola ni red.
- La sesión de Supabase vive en `localStorage`: se inicia una vez por perfil y se reutiliza entre navegaciones y reinicios del MCP.
- Un perfil nuevo exige volver a iniciar sesión; no se guardan credenciales en el repo para evitarlo.

## 4. Datos de prueba

El dataset se crea con `supabase/seed/qa_seed.sql`, **no** es una migración:

| Aspecto | Detalle |
|---|---|
| Ejecución | SQL Editor del proyecto de desarrollo, como `postgres` |
| Efecto | Borra y recrea pagos, préstamos, personas y catálogos propios del único usuario |
| Prohibido | Producción |
| Fechas | Relativas a `public.today()`; no caducan |

Contenido: 2 personas activas (`QA Ana Torres`, `QA Luis Ramos`) y 13 préstamos. El préstamo `QA · Capital de trabajo` conserva un pago anulado de S/ 100.00 con su motivo, para los casos de historial y anulación (CP-61 y CP-66).

La suite e2e asume exactamente 13 préstamos. Si una QA manual o CP-62 crea préstamos o pagos extra, re-ejecuta el seed antes de correr Playwright Test; de lo contrario el paginador muestra «de 14» o más y los CP fallan por datos, no por código.

Para dejar el proyecto sin datos de negocio, ejecuta `supabase/seed/cleanup_keep_system_catalogs.sql`: borra pagos, préstamos, personas y catálogos propios, y conserva las cuentas y los catálogos del sistema. El detalle está en `supabase/README.md`.

| Estado | Casos | Qué cubre |
|---|---|---|
| Vigente | 6 | Filtro, paginación, tasa 0, descripción vacía, montos con miles y decimales |
| Vencido | 3 | Filtro y formato de estado |
| Cancelado | 2 | Filtro, saldo 0 y pago total |
| Anulado | 2 | Filtro y estado con texto e icono |

Dos préstamos comparten fecha de desembolso para probar el desempate por `id`. La comprobación final del script debe devolver `loans_total = 13`, `current = 6`, `overdue = 3`, `paid = 2`, `voided = 2`.

## 5. Contrato de selectores

Se usan ids y roles existentes; no se añaden `data-testid`.

| Pantalla | Elemento | Selector |
|---|---|---|
| Login | Correo | `getByRole('textbox', { name: 'Correo electrónico' })` |
| Login | Contraseña | `getByRole('textbox', { name: 'Contraseña' })` |
| Login | Enviar | `getByRole('button', { name: 'Iniciar sesión' })` |
| Préstamos | Búsqueda | `#loans-search` |
| Préstamos | Estado | `#loans-status` |
| Préstamos | Persona | `#loans-person` |
| Préstamos | Desde / hasta | `#loans-from`, `#loans-to` |
| Préstamos | Filas por página | `#loans-pagesize` |
| Préstamos | Limpiar | Botón «Limpiar filtros» |
| Préstamos | Alta | Botón «Registrar préstamo» |
| Préstamos | Paginación | «Página anterior», «Página siguiente», «Mostrando … de …» |
| Préstamos | Filas | `p-table` con `dataKey="id"`; leer celdas por texto |
| Pagos | Monto, fecha y notas | `#payment_amount`, `#payment_date`, `#payment_notes` |
| Pagos | Motivo de anulación | `#void_payment_reason` |
| Pagos | Registrar / anular | Botones «Registrar pago» y «Anular pago» dentro del detalle |

Reglas: preferir rol + nombre accesible; usar ids cuando existan; no depender de `nth` ni de estilos.

## 6. Runbook por caso

Cada ejecución termina con captura, mensajes de consola y peticiones de red revisadas. El resultado se anota en `specs/003-loans/tasks.md` o `specs/004-payments/tasks.md` según la spec.

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-31 | Dataset cargado | Buscar «Ana»; filtrar por cada estado; filtrar por persona; rango de fechas; «Limpiar filtros» | Solo coincidencias, total correcto, vuelta a página 1 |
| CP-32 | ≥ 11 préstamos | Cambiar filas a 10/20/50; avanzar y retroceder; comparar ids entre páginas | Sin duplicados ni saltos; orden por desembolso descendente y `id` |
| CP-33 | Dataset cargado | Forzar vacío con filtros; interceptar la petición de la vista para ver el esqueleto; abortarla para ver el error; restaurar y «Reintentar» | Esqueleto, vacío con acción y error con «Reintentar» |
| CP-34 | Dataset cargado | Leer importes, fechas, tasas, vacíos y saldo; calcular el valor esperado con `Intl` en la página | Formato `es-PE`, moneda visible, saldo destacado y «—» en vacíos |
| CP-35 | Dataset cargado | Recorrer con Tab; Enter en una fila; Esc en diálogos; redimensionar a 375×812 | Foco visible, orden lógico, sin desbordamiento de página y tabla con scroll interno |
| CP-36 | Sesión iniciada | Abrir alta; enviar vacío; monto 0, tasa 101, vencimiento anterior al desembolso; persona sin elegir | Mensajes por campo, sin exigir vencimiento y ninguna petición a `/rest/v1/loans` |
| CP-37 | Sesión iniciada | Alternar tipo «Porcentaje»/«Monto fijo»; abrir modalidades | Se muestra solo el campo del tipo elegido y la única modalidad es «Pago libre» |
| CP-38 | Sesión iniciada | Alta con monto fijo 60, monto 1000, sin fecha límite; interceptar el `POST` | Se envía `fixed_interest_amount: 60`, `interest_rate: null` y `due_date: null` |

### Detalles que no son obvios

- La búsqueda tiene *debounce* de 300 ms: hay que esperar la respuesta de red, no solo el texto.
- `p-select` no es un `<select>`: se abre con clic y se elige la opción del overlay.
- Los campos de fecha son de solo lectura: se opera el calendario de PrimeNG.
- CP-33 requiere `browser_run_code_unsafe` para `page.route`; al terminar se restauran las rutas.
- CP-35 usa estilos calculados para el foco: es una comprobación heurística, no semántica.
- En el formulario de pago el calendario no se abre al enfocar el campo: se abre al pulsarlo o al pulsar «Elegir fecha». Así `Escape` cierra el diálogo en vez de consumirse en el calendario.

### Runbook de pagos (CP-63 a CP-68)

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-63 | Préstamo activo con saldo | Abrir «Registrar pago»; enviar vacío; monto 0; fecha futura; cancelar | Errores por campo, aviso informativo de fecha futura y ninguna petición a `register_payment` ni `payments` |
| CP-64 | Primer préstamo con saldo 660.00 | Registrar 60.00 | Toast «Pago registrado», saldo 600.00 y el pago en el historial |
| CP-65 | Pago vigente de CP-64 | «Anular pago» sin motivo y luego con motivo | Motivo obligatorio; toast «Pago anulado», saldo 660.00 y dos movimientos en el historial |
| CP-66 | Pago anulado del seed | Abrir el detalle del préstamo de S/ 1,100.00 | Montos `es-PE`, fechas locales, pago original y anulación con motivo; sin «Anular pago» en filas anuladas |
| CP-67 | Dataset cargado | Retrasar y abortar `v_loan_movements` | Esqueleto, error con «Reintentar» y recuperación |
| CP-68 | Préstamo activo con saldo | Tab por monto, fecha y notas; Escape; viewport 375×812 | Orden lógico, calendario sin abrirse solo, diálogo que cierra con Escape y sin desbordamiento |

Los CP-44 a CP-61, CP-69 y CP-70 son pgTAP en `supabase/tests/payments.sql`; CP-62 es el guion de dos sesiones de `supabase/README.md`; CP-110 a CP-119 y CP-120 son pgTAP de los términos del préstamo en `loans.sql` y `reports.sql`. Resultado del 2026-12-10 contra el proyecto de desarrollo: `people.sql` 34/34, `loans.sql` 71/71, `payments.sql` 55/55, `reports.sql` 55/55 y `catalogs.sql` 47/47; CP-62 en ambos órdenes (un pago confirmado y el otro rechazado con RN-07).

### Módulos limpios (sin datos)

Antes de cargar el dataset, cada pantalla debe hacer **una sola** petición a su fuente y no repetirla:

| Pantalla | Petición | Esperado |
|---|---|---|
| Préstamos | `v_loans_overview` | 1 petición con `order=disbursement_date.desc`; sin repeticiones en 6 s |
| Personas | `people` | 1 petición; sin repeticiones |
| Dashboard y reportes | `get_report_summary` | 1 petición por moneda; sin repeticiones |

Está automatizado en `loans.component.spec.ts`: con 0 préstamos se llama una sola vez a `list()`, y el orden solo cambia ante un evento de cabecera real. La comprobación de red se hace con `browser_network_requests` o con `page.route` y un contador.

## 7. Suite de regresión (Playwright Test)

| Aspecto | Detalle |
|---|---|
| Ubicación | `web/e2e/` |
| Configuración | `web/playwright.config.ts` |
| Ejecución | `npm run test:e2e` en `web/` (reutiliza el servidor de `4200` o lo arranca) |
| Credenciales | El config carga `PP_QA_ENV_FILE` o, por defecto, `%USERPROFILE%\.config\prestapunto\.env.qa` |
| Sesión | El proyecto `setup` inicia sesión y guarda `e2e/.auth/state.json`; los CP lo reutilizan |
| Datos | Requiere el dataset de `supabase/seed/qa_seed.sql`. CP-63, CP-66, CP-67 y CP-68 son de solo lectura; CP-64 registra un pago y CP-65 lo anula. El pago anulado se conserva en el historial, así que conviene re-ejecutar el seed antes de una QA manual que dependa del historial exacto |
| Paralelismo | `workers: 1` para no interferir con el dataset compartido |
| Artefactos | `.playwright-artifacts/` y `.playwright-report/`, ignorados en git |

Cobertura actual: CP-31 a CP-38 en `e2e/loans.spec.ts`; CP-63 a CP-68 en `e2e/payments.spec.ts`; CP-71 a CP-79, CP-81 a CP-83 y CP-85 en `e2e/reports.spec.ts`; CP-86 a CP-89, CP-91, CP-95, CP-96, CP-99 y CP-100 en `e2e/catalogs.spec.ts`. CP-33 intercepta la red con `page.route`; CP-35 comprueba foco, teclado y 375×812; CP-36 verifica que la validación no envía `POST /rest/v1/loans`; CP-37 alterna el tipo de interés y CP-38 intercepta el alta con monto fijo y sin vencimiento. CP-63 hace lo mismo con `register_payment` y `payments`; CP-64 registra un pago de 60.00 y CP-65 lo anula para devolver el dataset a su estado inicial; CP-67 intercepta `v_loan_movements` para ver el esqueleto y el error.

Reglas: no escribe datos, no usa `data-testid`, espera por estado visible y no por tiempos fijos (salvo la estabilización del calendario) y falla con captura, video y traza.

## 8. Evidencias y reporte

| Evidencia | Cómo |
|---|---|
| Captura | `browser_take_screenshot` con nombre `CP-NN-<paso>.png` en `.playwright-mcp/` |
| Consola | `browser_console_messages` (solo errores y advertencias) |
| Red | `browser_network_requests`, sin inspeccionar endpoints de Auth |
| Resultado | Tabla por CP en `tasks.md`: caso, resultado, evidencia, defecto |
| Reporte e2e | `npx playwright show-report` sobre `.playwright-report/` |

No se adjuntan capturas con datos personales fuera del repo ni se conservan más de lo necesario.

## 9. Esperas y errores

- Esperar por estado visible o por respuesta de red; nunca por tiempo fijo.
- Un fallo se reporta con pasos de reproducción; no se reintenta para ocultarlo.
- Si la app no está en `4200`, detener y arrancarla antes de ejecutar.
- Al terminar: cerrar diálogos, limpiar rutas interceptadas y anotar el resultado real.

## 10. Limitaciones conocidas

| Limitación | Impacto |
|---|---|
| El MCP no tiene motor de aserciones ni reporte | La regresión determinista vive en Playwright Test |
| No hay herramienta de *route mocking* en el MCP | CP-33 depende de `browser_run_code_unsafe` |
| El esqueleto de carga es breve | Solo observable retrasando la petición |
| Formatos dependen de ICU | El valor esperado se calcula en la página, no se escribe a mano |
| `p-inputnumber` recorta en silencio | Deuda O-02, ya documentada |
| Los datos de QA son permanentes | Aparecerán en dashboard y reportes hasta que exista limpieza |
| La suite e2e exige sesión y dataset | Sin credenciales o sin seed, el `setup` falla con un mensaje explícito |

## 11. Casos futuros

Plantilla mínima para un CP nuevo:

1. Dado / cuando / entonces, con el criterio de aceptación que cubre.
2. Precondición de datos y cómo se crea.
3. Selectores estables (rol, nombre accesible o id).
4. Resultado esperado observable y evidencia requerida.
5. Independencia: qué deja limpio al terminar.
