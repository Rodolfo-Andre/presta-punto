# Automatización de QA — PrestaPunto

Cómo se ejecutan y evidencian los casos CP de las specs 003 a 019 con Playwright. La decisión está en el ADR 0009.

## 1. Alcance

| Capa | Herramienta | Para | Estado |
|---|---|---|---|
| Agéntica | Playwright MCP `0.0.85` | Ejecutar los CP, explorar y adjuntar evidencias | Hecha para CP-31 a CP-36 (2026-12-02), CP-63 a CP-66/CP-68 (2026-12-04) y CP-71 a CP-85 (2026-12-05) |
| Regresión | Playwright Test | Repetir los flujos con aserciones y reporte | Hecha (CP-31 a CP-41, CP-63 a CP-68, CP-71 a CP-112, CP-125 a CP-131 y CP-228 a CP-233) |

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

Contenido: 3 personas activas (`QA Ana Torres`, `QA Luis Ramos`, `QA Rosa Vega`) y 16 préstamos. El préstamo `QA · Capital de trabajo` conserva un pago anulado de S/ 100.00 con su motivo, para los casos de historial y anulación (CP-61 y CP-66). El préstamo 003 (deudor Luis) reparte el capital al 50 % entre Ana y Rosa (617.28 cada una; el saldo por beneficiario asciende a 694.44) para los casos de beneficiarios; el resto usa la fila implícita del prestamista al 100 % y varios préstamos no tienen fecha límite. Los pagos del seed indican tipo (capital o interés) y los préstamos cancelados se pagan en dos pasos, uno por componente. El préstamo 007 conserva interés prepagado y una devolución vigente; el 015 tiene prepagado con capital pendiente y el 016 una devolución para los casos de anulación.

La suite e2e asume exactamente 16 préstamos. Si una QA manual o CP-62 crea préstamos o pagos extra, re-ejecuta el seed antes de correr Playwright Test; de lo contrario el paginador muestra «de 17» o más y los CP fallan por datos, no por código.

Para dejar el proyecto sin datos de negocio, ejecuta `supabase/seed/cleanup_keep_system_catalogs.sql`: borra beneficiarios, devoluciones de prepagado, pagos, préstamos, personas y catálogos propios, y conserva las cuentas y los catálogos del sistema. El detalle está en `supabase/README.md`.

| Estado | Casos | Qué cubre |
|---|---|---|
| Vigente | 8 | Filtro, paginación, tasa 0, descripción vacía, montos con miles y decimales, interés prepagado |
| Vencido | 3 | Filtro y formato de estado |
| Cancelado | 3 | Filtro, saldo 0, pago total y devolución de prepagado |
| Anulado | 2 | Filtro y estado con texto e icono |

Desde la spec 016 el seed escalona `created_at` de forma determinista para el orden por creación: personas `Vega, QA Rosa` (más reciente), `Ramos, QA Luis` y `Torres, QA Ana`; préstamos `013, 011, 012, 003, 014, 002, 016, 010, 001, 015` en la página 1 y `006, 009, 004, 005, 007, 008` en la página 2. Los préstamos con la misma fecha de desembolso comparten `created_at` y conservan el desempate por `id` ascendente. La comprobación final del script debe devolver `loans_total = 16`, `current = 8`, `overdue = 3`, `paid = 3`, `voided = 2`.

La suite `catalogs.spec.ts` crea tres catálogos propios (`QA Moneda …`, `QA Modalidad …` y `QA Documento …`, más la moneda editada) y no los limpia; CP-128 y `loans.spec.ts` se ejecutan después para verificar el orden por creación. Re-ejecuta el seed antes de cualquier CP que dependa del historial exacto o del dataset inicial.

Desde la spec 019 el seed deja `payment_date_changes` vacía. `spec019.spec.ts` muta el dataset: CP-231 registra y anula un pago parcial en el préstamo 013 (deja el pago anulado en el historial), CP-232 cambia a ayer la fecha del pago compartido del préstamo 007 y CP-233 cambia a ayer la fecha del pago de interés del periodo 2 del préstamo 015 y luego lo anula. Por eso `spec019.spec.ts` corre al final (alfabéticamente después de `reports.spec.ts`) y hay que restaurar el seed antes de repetir la suite, un CP aislado de la spec 019 o una QA manual que dependa del estado inicial. Los scripts de seed y limpieza borran `payment_date_changes` antes de pagos y préstamos por las claves foráneas `on delete restrict`.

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
| Préstamos | Menú de fila | Botón `Acciones del préstamo de {persona}`; `menuitem` «Ver detalle», «Editar», «Anular» o «Eliminar» |
| Préstamos | Eliminar préstamo | Diálogo con `#delete_loan_reason`; botón «Eliminar» |
| Cronograma | Pago rápido | Botón «Pagar interés del periodo del … al …»; abre «Registrar pago» con tipo «Interés», monto, fecha y notas precargados (`#payment_amount`, `#payment_date`, `#payment_notes`, `#payment_type`) |
| Pagos | Monto, fecha y notas | `#payment_amount`, `#payment_date`, `#payment_notes` |
| Pagos | Tipo | `#payment_type` |
| Pagos | Motivo de anulación | `#void_payment_reason` |
| Pagos | Registrar / anular | Botones «Registrar pago» y «Anular pago» dentro del detalle |
| Préstamos | Beneficiarios | `#beneficiary_person_<i>`, `#beneficiary_amount_<i>`, botón «Agregar beneficiario» y total asignado |
| Reportes | Filtros | `#reports-currency`, `#reports-from`, `#reports-to`, `#reports-person`, `#reports-status`, `#reports-beneficiary` |
| Reportes | Por beneficiario | `section[aria-labelledby="beneficiaries-title"]` |
| Dashboard | Cartera por beneficiario | `section[aria-labelledby="portfolio-title"]` |
| Filtros múltiples | Host y control | Host `p-multiselect` que contiene el input oculto (`#reports-person`, `#reports-status`, `#reports-beneficiary`, `#loans-status`, `#loans-person`, `#people-status`); se opera el host (`.p-multiselect-label-container`), no el input |
| Filtros múltiples | Overlay y opciones | Overlay `[id="<aria-controls>"]`; opciones `li[role="option"]`; chips `.p-multiselect-chip` (quitar con `.p-chip-remove-icon`); placeholder `.p-multiselect-label.p-placeholder` |
| Cronograma | Fecha de pago | Columna «Fecha de Pago» tras «Estado» (índice 6); `—` sin pago; botón «Editar fecha de pago del periodo <n>» |
| Fecha de pago | Diálogo | Botón «Editar fecha de pago»; diálogo con `#payment_new_date`, `#payment_date_reason`, errores `#payment_new_date-error` y `#payment_date_reason-error`; botones «Guardar cambios» y «Cancelar» |
| Historial | Auditoría | `ul.divide-y > li` con «Cambio de fecha de pago», «Fecha de pago: <anterior> → <nueva>», «Motivo: …» y «Usuario: …»; sin botones ni montos |

Reglas: preferir rol + nombre accesible; usar ids cuando existan; no depender de `nth` ni de estilos. Los `p-multiselect` dejan el input oculto por accesibilidad: para comprobar visibilidad se usa el host o el placeholder, no el input. `openMultiselect`, `closeMultiselect`, `selectMultiOptions`, `removeMultiOption` y `clearMultiselect` de `e2e/support.ts` encapsulan la apertura, el cierre con `Escape` esperando `aria-expanded="false"` y los chips; al elegir una opción el filtro se deshabilita mientras recarga y el panel se cierra, por lo que `selectMultiOptions` reabre por opción.

## 6. Runbook por caso

Cada ejecución termina con captura, mensajes de consola y peticiones de red revisadas. El resultado se anota en `specs/003-loans/tasks.md` o `specs/004-payments/tasks.md` según la spec.

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-31 | Dataset cargado | Buscar «Ana»; filtrar por cada estado; filtrar por persona; rango de fechas; «Limpiar filtros» | Solo coincidencias, total correcto, vuelta a página 1 |
| CP-32 | ≥ 11 préstamos | Cambiar filas a 10/20/50; avanzar y retroceder; comparar ids entre páginas | Sin duplicados ni saltos; orden por creación descendente (`created_at desc`) y `id` ascendente |
| CP-33 | Dataset cargado | Forzar vacío con filtros; interceptar la petición de la vista para ver el esqueleto; abortarla para ver el error; restaurar y «Reintentar» | Esqueleto, vacío con acción y error con «Reintentar» |
| CP-34 | Dataset cargado | Leer importes, fechas, tasas, vacíos y saldo; calcular el valor esperado con `Intl` en la página | Formato `es-PE`, moneda visible, saldo destacado y «—» en vacíos |
| CP-35 | Dataset cargado | Recorrer con Tab; Enter en una fila; Esc en diálogos; redimensionar a 375×812 | Foco visible, orden lógico, sin desbordamiento de página y tabla con scroll interno |
| CP-36 | Sesión iniciada | Abrir alta; enviar vacío; monto 0, tasa 101, vencimiento anterior al desembolso; persona sin elegir | Mensajes por campo, sin exigir vencimiento y ninguna petición a `/rest/v1/loans` |
| CP-37 | Sesión iniciada | Alternar tipo «Porcentaje»/«Monto fijo»; abrir modalidades | Se muestra solo el campo del tipo elegido y la única modalidad es «Pago libre» |
| CP-38 | Sesión iniciada | Alta con monto fijo 60, monto 1000, sin fecha límite; interceptar el `POST` | Se envía `p_fixed_interest_amount: 60`, `p_interest_rate: null` y `p_due_date: null` a `create_loan` |
| CP-39 | Sesión iniciada | Reparto 600/300 sobre 1,000; intentar guardar; completar a 600/400 | «Faltan S/ 100.00.», error de suma sin petición y «Reparto completo.» |
| CP-40 | Préstamo de S/ 1,234.56 con dos beneficiarios | Abrir el detalle | Tabla con ambas personas, 50 % y S/ 617.28 cada una |
| CP-41 | Préstamo de S/ 1,234.56 | Registrar un pago de capital de 1.00, recargar, abrir la edición y anular el pago | Reparto deshabilitado con aviso de pagos vigentes y sin «Agregar»; se libera al anular |
| CP-101 | Sesión iniciada | Alta completa sin agregar beneficiarios; interceptar el `POST` | Aviso «Sin beneficiarios: el capital lo aporta el prestamista» y `p_beneficiaries: []` |
| CP-102 | Sesión iniciada | Elegir a Ana como deudor y abrir el selector de beneficiario | El deudor no aparece entre las opciones |
| CP-108 | Préstamo de S/ 1,000.00 sin beneficiarios | Abrir el detalle | Tabla «Beneficiarios» con una fila «Prestamista», etiqueta «Aporte propio», 100 % y S/ 1,000.00; nunca «Deudor» |

### Detalles que no son obvios

- La búsqueda tiene *debounce* de 300 ms: hay que esperar la respuesta de red, no solo el texto.
- `p-select` no es un `<select>`: se abre con clic y se elige la opción del overlay.
- Los campos de fecha son de solo lectura: se opera el calendario de PrimeNG.
- CP-33 requiere `browser_run_code_unsafe` para `page.route`; al terminar se restauran las rutas.
- CP-35 usa estilos calculados para el foco: es una comprobación heurística, no semántica.
- En el formulario de pago el calendario no se abre al enfocar el campo: se abre al pulsarlo o al pulsar «Elegir fecha». Así `Escape` cierra el diálogo en vez de consumirse en el calendario.
- El menú de fila de Préstamos se cierra si se desplaza su contenedor mientras está abierto: CP-129 centra el botón, espera `scrollend` y luego abre el menú para que el clic en «Eliminar» no quede inestable.

### Runbook de pagos (CP-63 a CP-68)

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-63 | Préstamo activo con saldo | Abrir «Registrar pago»; pulsar el campo de fecha y elegir ayer; enviar vacío; monto 0; comprobar que mañana está deshabilitado; cancelar | El campo abre el calendario montado en `body` (sin panel dentro del diálogo) y sin scroll horizontal del modal; cambia la fecha; errores por campo (tipo y monto obligatorios), disponible del tipo y ninguna petición a `register_payment` ni `payments` |
| CP-64 | Primer préstamo con total 660.00 y saldo 660.00 | Registrar un pago de capital de 60.00 | Toast «Pago registrado», saldo 594.20 (el interés del periodo se prorratea por días) y el pago en el historial |
| CP-65 | Pago vigente de CP-64 | «Anular pago» sin motivo y luego con motivo | Motivo obligatorio; toast «Pago anulado», saldo 660.00 y dos movimientos en el historial |
| CP-66 | Pago anulado del seed | Abrir el detalle del préstamo de Torres, QA Ana por S/ 1,200.00 | Montos `es-PE`, fechas locales, pago original y anulación con motivo; sin «Anular pago» en filas anuladas |
| CP-67 | Dataset cargado | Retrasar y abortar `v_loan_movements` | Esqueleto, error con «Reintentar» y recuperación |
| CP-68 | Préstamo activo con saldo | Tab por tipo, monto, fecha y notas; Escape; viewport 375×812 | Orden lógico, calendario sin abrirse solo, diálogo que cierra con Escape y sin desbordamiento |
| CP-104 | Primer préstamo con total 660.00 y saldo 660.00 | Registrar un pago de interés de 2.00 y anularlo | Interés pendiente S/ 60.00, saldo 658.00 sin amortizar capital; la anulación devuelve 660.00 |
| CP-105 | Primer préstamo con total 660.00 y saldo 660.00 | Registrar un pago de capital de 5.00 y anularlo | Disponible S/ 600.00, interés prorrateado a 59.52 y saldo 654.52; la anulación devuelve 660.00 |
| CP-106 | Primer préstamo con total 660.00 y saldo 660.00 | Elegir «Interés», escribir 100 y enviar | Aviso de prepago, saldo 600.00, interés prepagado 40.00 y la anulación devuelve 660.00 |
| CP-107 | Dataset cargado | Abrir el historial del primer préstamo | Cada pago muestra su etiqueta «Capital» o «Interés» |
| CP-110 | Préstamo 007 con prepagado 112.00 | Abrir el detalle, «Devolver prepagado», pulsar el campo de fecha, registrar con 12.00 y motivo, y anular la devolución | El campo abre el calendario; prepagado 100.00 y movimiento «Devolución de interés prepagado»; la anulación devuelve 112.00 y deja «Anulación de devolución» |
| CP-111 | Préstamo 015 con prepagado y capital pendiente | Abrir el detalle | Muestra el interés prepagado y no ofrece «Devolver prepagado» |
| CP-112 | Préstamo 007 con prepagado 112.00 | Abrir «Devolver prepagado»; enviar vacío; escribir 200 | «El monto es obligatorio.» y «El motivo es obligatorio.»; «El monto no puede superar el interés prepagado.» y ninguna petición a `register_interest_refund` |

Los CP-44 a CP-61, CP-69 y CP-70 son pgTAP en `supabase/tests/payments.sql`; CP-62 es el guion de dos sesiones de `supabase/README.md`; CP-110 a CP-124 y CP-120 a CP-122 son pgTAP de términos, devengo y reportes en `loans.sql`, `payments.sql` y `reports.sql`; CP-140 a CP-152 son pgTAP de beneficiarios en `beneficiaries.sql`, CP-169 a CP-173 son pgTAP de la semántica de aportantes de la spec 014 en `beneficiaries.sql`, CP-159 a CP-168 son pgTAP del tipo de pago en `payments.sql` y CP-174 a CP-192 son pgTAP de interés inicial, prepago y devoluciones en `prepaid_interest.sql`. Resultado del 2026-12-15 contra el proyecto de desarrollo: `catalogs.sql` 47/47, `people.sql` 34/34, `loans.sql` 76/76, `payments.sql` 74/74, `reports.sql` 60/60, `beneficiaries.sql` 47/47 y `prepaid_interest.sql` 44/44; CP-62 en ambos órdenes (un pago confirmado y el otro rechazado con RN-07). Resultado del 2026-12-23 contra el proyecto de desarrollo: `quick_interest.sql` 34/34 (CP-200 a CP-209), `loan_soft_delete.sql` 41/41 (CP-210 a CP-219) y regresión completa en verde. Resultado del 2026-12-26: `due_soon_period_interest.sql` 13/13 (CP-220 a CP-222) y regresión de `reports.sql` 60/60, `prepaid_interest.sql` 44/44, `loan_soft_delete.sql` 41/41 y `quick_interest.sql` 34/34 en verde.

### Runbook de pago rápido, orden y eliminación (CP-125 a CP-130)

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-125 | Préstamo 013 con saldo S/ 660.00 y periodo 1 pendiente de S/ 60.00 | Abrir el detalle; comprobar que «Pagar interés» solo está en el primer periodo y que no hay scroll horizontal; pulsar «Pagar interés»; revisar los campos precargados; confirmar; anular el pago | «Registrar pago» con tipo «Interés» editable, monto 60, fecha de hoy y nota «Pago de interés del periodo 1»; al confirmar, `POST` a `register_payment` (sin llamar a la RPC 028), toast «Pago registrado» / «El pago se registró correctamente.», saldo S/ 600.00, periodo «Pagado», botón ausente y pago en el historial; al anular vuelve S/ 660.00 y reaparece el botón |
| CP-126 | Préstamo 004 vencido (S/ 10,000.00), préstamo anulado 010 y cancelado 007 | Abrir 004; pulsar «Pagar interés» y cancelar; abrir un anulado y el cancelado | La acción solo aparece en la primera fila del cronograma de 004; «Cancelar» no envía peticiones; anulado y cancelado no muestran el botón |
| CP-131 | Préstamo 013 con saldo S/ 660.00 y periodo 1 pendiente de S/ 60.00 | Pulsar «Pagar interés»; cambiar el monto a 25 y la fecha a ayer; confirmar; volver a pulsar «Pagar interés» y cancelar; anular el pago parcial | `POST` a `register_payment` con monto 25 y fecha de ayer; el detalle muestra S/ 635.00 y el periodo sigue «Pendiente» (o «Parcial» si venciera) con S/ 25.00 pagado y S/ 35.00 pendiente; el botón sigue en el mismo periodo y reabre el formulario con 35 precargado; al anular vuelve a S/ 660.00 y S/ 60.00 pendiente |
| CP-127 | Préstamo 013 con saldo S/ 660.00 | Registrar y anular un pago de capital de 5.00; registrar otro pago de capital de 5.00 con fecha de ayer; anular el último | Historial ordenado por timestamp de la acción: Pago vigente con fecha de ayer, Anulación de hoy, Pago anulado de hoy y Desembolso; cada fila muestra la fecha del hecho; el saldo vuelve a S/ 660.00 |
| CP-128 | `catalogs.spec.ts` ejecutado antes y dataset QA | Abrir Préstamos, Personas, Catálogos y Reportes de préstamos; capturar `order` y filas | Peticiones con los órdenes por creación de la spec 016 y filas esperadas en los cuatro listados; el reporte de préstamos excluye anulados (14 filas) |
| CP-129 | Dataset QA | Crear un préstamo desechable (Ramos, 100.00, 10 %, hoy, Pago libre); anularlo desde el detalle; abrir el menú de fila y pulsar «Eliminar»; intentar sin motivo y con espacios; confirmar con motivo | «El motivo es obligatorio.» y ninguna petición a `soft_delete_loan` en los intentos vacíos; toast «Préstamo eliminado» / «El préstamo ya no aparece en el listado y conserva su historial.»; desaparece de «Todos» (16) y de «Anulados» (quedan 010 y 009) |
| CP-130 | Dataset QA | Crear un préstamo desechable (Ramos, 200.00); anularlo; pulsar «Eliminar» en el pie del detalle y confirmar con motivo | Se cierra el diálogo y el detalle, toast de éxito, total 16 y el préstamo no aparece en «Anulados» |

### Runbook de reportes y beneficiarios (CP-84, CP-103 y CP-109)

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-84 | Dataset cargado | Abrir reportes; filtrar por beneficiario `Torres, QA Ana`; abrir el dashboard | Tabla «Por beneficiario» paginada (15 filas, 1 para Ana), el préstamo compartido con 50 % y saldo S/ 694.44, filtro de beneficiario visible con placeholder «Todos» en el dashboard y cartera de 5 filas con «Prestamista» y «Torres, QA Ana» |
| CP-103 | Dataset cargado | Filtrar por `Prestamista` en «Por beneficiario» | Las filas sin aportantes explícitos muestran «Prestamista» con la etiqueta «Aporte propio»; nunca «Deudor» |
| CP-109 | Dataset cargado | Filtrar por `Prestamista` y luego por `Torres, QA Ana` | Con «Prestamista»: 13 filas y ningún préstamo con aportantes explícitos (sin S/ 694.44); con Ana: 1 fila (el préstamo 003) y sin «Aporte propio» |

### Runbook de filtros, navegación y fecha de pago (CP-228 a CP-233)

| CP | Precondición | Pasos | Esperado |
|---|---|---|---|
| CP-228 | Dataset QA | Abrir Dashboard; comprobar filtro Beneficiario visible con placeholder «Todos» y cartera de 5 filas; capturar tarjetas, gráfico de estados y «Próximos cobros»; filtrar por `Torres, QA Ana`; comprobar opciones sin «Todos»; combinar fechas -5/-3, persona `Ramos, QA Luis`, estado Vigentes y beneficiario Ana; limpiar filtros; combinar `Prestamista` + Ana y persona Luis | Solo cambia la cartera: con Ana, 1 fila (Luis, 50 %, S/ 694.44) y petición `person_id=in.(<Ana>)` sin `is_implicit`; tarjetas, gráfico y alertas iguales. Combinado: `loan_person_id=in.(Luis)`, `person_id=in.(Ana)`, `financial_status=in.(current)`, fechas `gte`/`lte`, `get_report_summary` con `p_person_ids=[Luis]` y `p_statuses=['current']`, 1 fila. Limpiar restaura total S/ 22,285.06 y placeholders «Todas»/«Todos». Con Prestamista + Ana: 5 filas, `or=(is_implicit.eq.true,person_id.in.(Ana))` y filas de ambos |
| CP-229 | Dataset QA | En Dashboard, Reportes, Préstamos y Personas abrir cada multiselect; elegir/quitar/limpiar chips y combinar filtros; revisar peticiones | Opciones sin «Todos/Todas»; Dashboard/Reportes ofrecen Vigentes/Vencidos/Cancelados y Préstamos además Anulados; chips y OR dentro del filtro/AND entre filtros; peticiones con `in.(...)` y `.or` para Prestamista; `get_report_summary` con arreglos; vacío = todos; placeholders «Todas»/«Todos»; Personas inicia con chip «Activas» y `deleted_at=is.null`, «Dadas de baja» da vacío con `not.is.null`, quitar «Activas» muestra todas sin condición y «Limpiar filtros» vuelve a Activas |
| CP-230 | Dataset QA | A 1280×800 abrir Préstamos y desplazar `<main>` 250 px; reducir a 1280×240 y desplazar nav y `<main>`; a 375×812 abrir/cerrar el menú móvil con botón, Escape, backdrop y enlace | Solo se mueve `<main>` (`document`/`body` en 0); cabecera y aside fijos; a 240 px el nav y `<main>` tienen scroll propio (`nav=80`, `main=300`); en móvil `inert`/`aria-hidden`, foco en «Cerrar menú», Escape devuelve foco al botón, backdrop y enlace cierran el menú y limpian el estado |
| CP-231 | Dataset QA | Abrir cronograma de préstamos 013, 002, 015, 007, 016 y 010; en 013 registrar un pago parcial de 25.00 y anularlo | Cabeceras: Periodo, Días, Interés, Pagado, Pendiente, Estado, Fecha de Pago, Acción. 013 pendiente: `—` y sin botón editar, con «Pagar interés»; tras pago parcial: fecha de hoy, «Pagado» parcial y ambos botones; al anular: `—` sin botón. 002 con interés 0.00: `—` y sin botones. 015: fechas de hace 30 días y hoy, botón editar en ambos periodos, sin «Pagar interés». 007 cancelado: 4 periodos pagados con la misma fecha, botón por fila y sin scroll horizontal. 016 cancelado con devolución: fecha de hoy y botón. 010 anulado: sin botón |
| CP-232 | Dataset QA | Abrir préstamo 007 (cancelado) y «Editar fecha de pago» del periodo 1; probar vacío, fecha futura, anterior al desembolso, igual y motivo con espacios; guardar ayer con motivo; reabrir e interceptar la RPC con error de negocio | Diálogo muestra tipo Interés, monto S/ 640.00, fecha actual y aviso de 4 periodos; errores «La fecha de pago es obligatoria.», «El motivo es obligatorio.» y «La nueva fecha debe ser diferente a la actual.» sin enviar la RPC; días futuro y anterior al desembolso deshabilitados. Guardar envía `update_payment_date` con fecha de ayer y motivo; toast «Fecha de pago actualizada» / «La fecha del pago se actualizó correctamente.»; los 4 periodos muestran ayer; se recargan movimientos, periodos y beneficiarios; aparece la fila de auditoría. Con la RPC simulada en error 400 el mensaje queda dentro del diálogo, no se cierra y las fechas no cambian |
| CP-233 | Dataset QA | Abrir préstamo 015 y editar la fecha del pago de interés del periodo 2 a ayer; anular después ese pago; volver al Dashboard | Diálogo sin aviso de pago compartido (Periodo, S/ 200.00 y fecha actual); guardar actualiza solo el periodo 2 a ayer manteniendo el periodo 1 en hace 30 días; fila «Cambio de fecha de pago» con anterior → nueva, motivo, usuario, fecha y hora, sin monto ni botones. Tras anular el pago la auditoría permanece, el periodo 2 muestra `—` sin botón editar y el periodo 1 conserva su botón |

### Módulos limpios (sin datos)

Antes de cargar el dataset, cada pantalla debe hacer **una sola** petición a su fuente y no repetirla:

| Pantalla | Petición | Esperado |
|---|---|---|
| Préstamos | `v_loans_overview` | 1 petición con `order=created_at.desc.nullslast,id.asc`; sin repeticiones en 6 s |
| Personas | `people` | 1 petición con `order=created_at.desc,last_name.asc,first_name.asc,id.asc`; sin repeticiones |
| Catálogos | `catalogs` | 1 petición con `order=created_at.desc,type.asc,sort_order.asc,name.asc,id.asc`; sin repeticiones |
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
| Datos | Requiere el dataset de `supabase/seed/qa_seed.sql`. CP-63, CP-66 a CP-68, CP-84, CP-85, CP-103, CP-108, CP-109 y CP-111 son de solo lectura; CP-64 registra un pago de capital y CP-65 lo anula; CP-104 y CP-105 registran un pago de interés o capital y lo anulan; CP-106 registra un prepago y lo anula; CP-110 y CP-112 operan sobre el prepagado del préstamo 007 y restauran su estado; CP-41 registra y anula un pago de 1.00; CP-125 registra el pago rápido del préstamo 013 y lo anula; CP-131 registra un pago parcial de 25.00 con fecha de ayer sobre el préstamo 013 y lo anula; CP-127 deja en el historial de 013 los pagos y anulaciones de prueba; CP-129 y CP-130 crean, anulan y eliminan lógicamente un préstamo desechable cada uno (quedan ocultos y el total visible vuelve a 16); CP-231 registra y anula un pago parcial en el préstamo 013 (deja el pago anulado); CP-232 cambia la fecha del pago compartido del préstamo 007 y CP-233 la del pago de interés del periodo 2 del préstamo 015 y lo anula. `catalogs.spec.ts` crea tres catálogos propios que CP-128 necesita; `spec019.spec.ts` corre al final (después de `reports.spec.ts`); ejecuta las suites en el orden `catalogs`, `loans`, `payments`, `reports`, `spec019` y re-ejecuta el seed antes de repetir la suite o una QA manual que dependa del historial exacto |
| Paralelismo | `workers: 1` para no interferir con el dataset compartido |
| Artefactos | `.playwright-artifacts/` y `.playwright-report/`, ignorados en git |

Cobertura actual: CP-31 a CP-41, CP-101, CP-102, CP-108 y CP-127 a CP-130 en `e2e/loans.spec.ts`; CP-63 a CP-68, CP-104 a CP-112, CP-125, CP-126 y CP-131 en `e2e/payments.spec.ts`; CP-71 a CP-79, CP-81 a CP-85, CP-103 y CP-109 en `e2e/reports.spec.ts`; CP-86 a CP-89, CP-91, CP-95, CP-96, CP-99 y CP-100 en `e2e/catalogs.spec.ts`. CP-33 intercepta la red con `page.route`; CP-35 comprueba foco, teclado y 375×812; CP-36 verifica que la validación no envía `POST /rest/v1/rpc/create_loan`; CP-37 alterna el tipo de interés; CP-38 intercepta el alta con monto fijo y sin vencimiento; CP-39 valida el reparto; CP-40 lee el desglose del detalle y CP-41 comprueba el bloqueo por pagos vigentes. CP-101 intercepta el alta sin beneficiarios y CP-102 comprueba que el deudor no se ofrece como beneficiario; CP-108 verifica la fila «Prestamista» con «Aporte propio» en el detalle. CP-63 hace lo mismo con `register_payment` y `payments`; CP-64 registra un pago de capital de 60.00 y CP-65 lo anula para devolver el dataset a su estado inicial; CP-67 intercepta `v_loan_movements` para ver el esqueleto y el error; CP-104 y CP-105 registran y anulan un pago de interés y de capital con el interés prorrateado; CP-106 adelanta 100 de interés y comprueba el prepagado de 40.00; CP-107 lee las etiquetas del historial; CP-110 registra y anula una devolución de prepagado; CP-111 comprueba que no se ofrece devolver con capital pendiente y CP-112 valida monto, motivo y tope del prepagado sin peticiones; CP-125 usa «Registrar pago» precargado desde el primer periodo, comprueba el envío a `register_payment`, el refresco del cronograma y del historial y la ausencia de scroll horizontal a 1280 px; CP-126 cancela sin peticiones y verifica que no hay acción en anulados ni cancelados; CP-131 registra un pago parcial con fecha editada, verifica el nuevo pendiente precargado y anula el pago para restaurar el seed; CP-127 valida el orden por timestamp de la acción con un pago retroactivo; CP-128 verifica los órdenes por creación en los cuatro listados; CP-129 y CP-130 eliminan lógicamente préstamos anulados desde el menú y desde el detalle. CP-228 valida el filtro de beneficiario en Dashboard, la cartera con todos los filtros y el límite de 5; CP-229 los multiselect con chips, OR/AND, placeholders, valores iniciales, limpieza y filtros `in`/`or` en las cuatro pantallas; CP-230 la navegación fija, el scroll exclusivo de `<main>`, el scroll propio del nav y el menú móvil; CP-231 la columna «Fecha de Pago», el botón según préstamo/pago y el pago parcial; CP-232 las validaciones del diálogo, el guardado con refresco/auditoría, el aviso de pago compartido y el error de servidor; CP-233 la auditoría en el historial y su permanencia tras anular el pago. CP-84 cubre el reporte y la cartera por beneficiario, CP-103 la fila implícita del prestamista y CP-109 el filtro «Prestamista» frente a un aportante explícito. CP-63 comprueba además que el calendario se monta en `body` y que el contenido del diálogo no gana scroll horizontal; CP-87 espera a que la fila del catálogo recién creado aparezca antes de abrir el siguiente alta para no pulsar «Nuevo catálogo» mientras la tabla está recargando. Estado del 2026-12-17 tras corregir la fecha de pago y de devolución: **51/51 e2e** con `qa_seed.sql` restaurado, 374/374 unitarias, `lint`, `ng build` y `format` correctos; pgTAP `people` 34/34, `catalogs` 47/47, `loans` 76/76, `payments` 74/74, `reports` 60/60, `beneficiaries` 47/47 y `prepaid_interest` 44/44. Estado del 2026-12-25: **58/58 e2e** (57 CP y setup) con `qa_seed.sql` restaurado y CP-125 a CP-131 incluidos; 398/398 unitarias, `lint`, `ng build` y `format` correctos; pgTAP `quick_interest` 34/34, `loan_soft_delete` 41/41 y regresión completa en verde. Estado del 2026-12-26 tras los ajustes de calendario y separación de estados: **58/58 e2e**, **401/401 unitarias**, `lint`, `ng build` y `format:check` correctos, con `qa_seed.sql` restaurado. Estado del 2026-12-26 tras la spec 018: **58/58 e2e**, **408/408 unitarias**, `lint`, `ng build` y `format:check` correctos, con `qa_seed.sql` restaurado (16 | 8 | 3 | 3 | 2); pgTAP `due_soon_period_interest` 13/13 y regresión en verde. Estado del 2026-12-29 tras la spec 019: **64/64 e2e** (1 setup, 57 CP anteriores y CP-228 a CP-233) con `qa_seed.sql` restaurado; **469/469 unitarias** y cobertura 75.57 % statements, 59.76 % branches, 72.44 % functions y 75.58 % lines; `lint`, `ng build` y `format:check` correctos; pgTAP `multiselect_report_summary` 24/24 (CP-223), `period_payment_date` 26/26 (CP-224), `payment_date_change` 46/46 (CP-225 a CP-227) y regresión `reports` 60/60, `prepaid_interest` 44/44, `quick_interest` 34/34, `loan_soft_delete` 41/41, `due_soon_period_interest` 13/13, `payments` 74/74 y `beneficiaries` 47/47.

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
