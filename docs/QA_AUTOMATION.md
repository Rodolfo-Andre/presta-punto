# Automatización de QA — PrestaPunto

Cómo se ejecutan y evidencian los casos CP de la spec 003 con Playwright. La decisión está en el ADR 0009.

## 1. Alcance

| Capa | Herramienta | Para | Estado |
|---|---|---|---|
| Agéntica | Playwright MCP `0.0.85` | Ejecutar los CP, explorar y adjuntar evidencias | Hecha (CP-31 a CP-36 el 2026-12-02) |
| Regresión | Playwright Test | Repetir los flujos con aserciones y reporte | Hecha (CP-31 a CP-36) |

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
| Variables | `PP_QA_EMAIL`, `PP_QA_PASSWORD` |

Reglas:

- El agente escribe el **nombre** de la variable (`PP_QA_EMAIL`); el MCP sustituye el valor y lo redacta en sus respuestas.
- Nunca se escribe el valor en prompts, documentos, capturas, consola ni red.
- La sesión de Supabase vive en `localStorage`: se inicia una vez por perfil y se reutiliza entre navegaciones y reinicios del MCP.
- Un perfil nuevo exige volver a iniciar sesión; no se guardan credenciales en el repo para evitarlo.

## 4. Datos de prueba

El dataset se crea con `supabase/seed/qa_seed.sql`, **no** es una migración:

| Aspecto | Detalle |
|---|---|
| Ejecución | SQL Editor del proyecto de desarrollo, como `postgres` |
| Efecto | Borra y recrea pagos, préstamos y personas del único usuario |
| Prohibido | Producción |
| Fechas | Relativas a `public.today()`; no caducan |

Contenido: 2 personas activas (`QA Ana Torres`, `QA Luis Ramos`) y 13 préstamos.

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

Reglas: preferir rol + nombre accesible; usar ids cuando existan; no depender de `nth` ni de estilos.

## 6. Runbook por caso

Cada ejecución termina con captura, mensajes de consola y peticiones de red revisadas. El resultado se anota en `specs/003-loans/tasks.md`.

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-31 | Dataset cargado | Buscar «Ana»; filtrar por cada estado; filtrar por persona; rango de fechas; «Limpiar filtros» | Solo coincidencias, total correcto, vuelta a página 1 |
| CP-32 | ≥ 11 préstamos | Cambiar filas a 10/20/50; avanzar y retroceder; comparar ids entre páginas | Sin duplicados ni saltos; orden por desembolso descendente y `id` |
| CP-33 | Dataset cargado | Forzar vacío con filtros; interceptar la petición de la vista para ver el esqueleto; abortarla para ver el error; restaurar y «Reintentar» | Esqueleto, vacío con acción y error con «Reintentar» |
| CP-34 | Dataset cargado | Leer importes, fechas, tasas, vacíos y saldo; calcular el valor esperado con `Intl` en la página | Formato `es-PE`, moneda visible, saldo destacado y «—» en vacíos |
| CP-35 | Dataset cargado | Recorrer con Tab; Enter en una fila; Esc en diálogos; redimensionar a 375×812 | Foco visible, orden lógico, sin desbordamiento de página y tabla con scroll interno |
| CP-36 | Sesión iniciada | Abrir alta; enviar vacío; monto 0, tasa 101, vencimiento anterior; persona sin elegir | Mensajes por campo y ninguna petición a `/rest/v1/loans` |

### Detalles que no son obvios

- La búsqueda tiene *debounce* de 300 ms: hay que esperar la respuesta de red, no solo el texto.
- `p-select` no es un `<select>`: se abre con clic y se elige la opción del overlay.
- Los campos de fecha son de solo lectura: se opera el calendario de PrimeNG.
- CP-33 requiere `browser_run_code_unsafe` para `page.route`; al terminar se restauran las rutas.
- CP-35 usa estilos calculados para el foco: es una comprobación heurística, no semántica.

### Módulos limpios (sin datos)

Antes de cargar el dataset, cada pantalla debe hacer **una sola** petición a su fuente y no repetirla:

| Pantalla | Petición | Esperado |
|---|---|---|
| Préstamos | `v_loans_overview` | 1 petición con `order=disbursement_date.desc`; sin repeticiones en 6 s |
| Personas | `people` | 1 petición; sin repeticiones |
| Dashboard y reportes | — | Sin peticiones de datos hasta que exista su spec |

Está automatizado en `loans.component.spec.ts`: con 0 préstamos se llama una sola vez a `list()`, y el orden solo cambia ante un evento de cabecera real. La comprobación de red se hace con `browser_network_requests` o con `page.route` y un contador.

## 7. Suite de regresión (Playwright Test)

| Aspecto | Detalle |
|---|---|
| Ubicación | `web/e2e/` |
| Configuración | `web/playwright.config.ts` |
| Ejecución | `npm run test:e2e` en `web/` (reutiliza el servidor de `4200` o lo arranca) |
| Credenciales | El config carga `PP_QA_ENV_FILE` o, por defecto, `%USERPROFILE%\.config\prestapunto\.env.qa` |
| Sesión | El proyecto `setup` inicia sesión y guarda `e2e/.auth/state.json`; los CP lo reutilizan |
| Datos | Requiere el dataset de `supabase/seed/qa_seed.sql`; las pruebas son de solo lectura |
| Paralelismo | `workers: 1` para no interferir con el dataset compartido |
| Artefactos | `.playwright-artifacts/` y `.playwright-report/`, ignorados en git |

Cobertura actual: CP-31 a CP-36 en `e2e/loans.spec.ts`. CP-33 intercepta la red con `page.route`; CP-35 comprueba foco, teclado y 375×812; CP-36 verifica que la validación no envía `POST /rest/v1/loans`.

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
