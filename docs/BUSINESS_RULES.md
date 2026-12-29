# Reglas de negocio — PrestaPunto

**Estado:** Aprobado
**Ubicación en el repo:** `docs/BUSINESS_RULES.md`

## 1. Alcance del MVP

- Un único usuario (el prestamista) con un único rol. Las personas registradas son prestatarios.
- Un solo tipo de interés: **fijo** (porcentaje único sobre el monto).
- Modalidades de pago: **pago libre** y **pago único**. En el MVP son informativas: no alteran el vencimiento ni limitan la cantidad de pagos (RN-23).
- Catálogos: el prestamista puede mantener monedas, modalidades de pago y tipos de documento propios; los catálogos del sistema (`PEN`, `free_payment`, `single_payment`, `DNI`) son de solo lectura (RN-24).
- Fuera del MVP: interés compuesto, interés moratorio, cronograma de cuotas, varios roles, varias organizaciones.

## 2. Definiciones

| Término | Significado |
|---|---|
| Monto | Capital desembolsado |
| Interés | Valor fijo calculado una sola vez al registrar el préstamo |
| Total a pagar | Monto + interés |
| Pagos vigentes | Pagos y devoluciones no anulados |
| Pagado | Suma de los pagos vigentes netos de devoluciones |
| Saldo | Capital pendiente + interés pendiente (el prepagado se muestra aparte) |
| Interés prepagado | Interés recuperado que supera el interés generado; se aplica a los siguientes periodos |
| Devolución de prepagado | Movimiento con fecha y motivo que reduce el interés prepagado cuando ya no hay capital |

### Glosario de identificadores (español → inglés)

| Término | Identificador |
|---|---|
| Persona | `people` / `person` |
| Préstamo | `loans` / `loan` |
| Pago | `payments` / `payment` |
| Fecha de pago | `payment_date` |
| Cambio de fecha de pago (auditoría) | `payment_date_changes` / `payment_date_changed` |
| Catálogo | `catalogs` |
| Tipo de catálogo | `catalog_types` |
| Metadatos del catálogo | `metadata` |
| Monto | `amount` |
| Tasa de interés | `interest_rate` |
| Interés acumulado / pagado / pendiente | `interest_accrued` / `interest_paid` / `interest_outstanding` |
| Interés recuperado / prepagado / devuelto | `interest_recovered` / `interest_prepaid` / `interest_refunded` |
| Devolución de prepagado | `loan_refunds` / `interest_refund` |
| Aporte por beneficiario | `loan_beneficiaries` / `beneficiary` |
| Total a pagar | `total_due` |
| Pagado | `paid_amount` |
| Saldo | `balance` |
| Fecha de desembolso | `disbursement_date` |
| Fecha límite | `due_date` |
| Modalidad de pago | `payment_modality` (`free_payment`; `single_payment` inactiva) |
| Tipo de pago | `payment_type` (`capital`, `interest`) |
| Beneficiario implícito | `is_implicit` (fila del prestamista al 100 %) |
| Moneda | `currency` |
| Activo / Anulado (estado guardado) | `active` / `voided` |
| Vigente / Vencido / Cancelado / Anulado (estado financiero) | `current` / `overdue` / `paid` / `voided` |
| Baja lógica | `deleted_at` |
| Motivo de baja | `deleted_reason` |
| Hoy | `today()` |

## 3. Cálculo financiero

> Las reglas de la sección 10.2 (spec 009) y 10.5 (spec 012) sustituyen a RN-01 a RN-04 y RN-07 de esta sección desde las migraciones 022 y 025.

| ID | Regla |
|---|---|
| RN-01 | `interés = round(monto × tasa / 100, 2)`, redondeo half-up a 2 decimales. Se fija al registrar y no cambia con el tiempo ni con los pagos. |
| RN-02 | `total a pagar = monto + interés`. |
| RN-03 | `saldo = total a pagar − pagado`. Los pagos anulados no se cuentan. |
| RN-04 | Los pagos se aplican primero al interés y luego al capital. En términos acumulados: `interés recuperado = min(pagado, interés)` y `capital recuperado = pagado − interés recuperado`. No se guarda por pago; se deriva, por lo que es correcto aunque se anule un pago intermedio. |
| RN-05 | Montos con `numeric(14,2)`. La tasa es `numeric(5,2)` con rango 0 a 100. Una tasa de 0 es válida (interés 0). |
| RN-06 | Cada préstamo tiene una sola moneda. Los totales del dashboard y de los reportes se muestran por moneda, sin sumar monedas distintas. `PEN` es la moneda del sistema; el usuario puede crear otras monedas con código ISO 4217 de 3 letras. |
| RN-17 | La fecha "hoy" para calcular vencimientos sale de una única función `today()`, que usa la zona horaria de negocio definida en un solo lugar. La zona horaria de negocio es `America/Lima` (D19). |

**Ejemplo:** monto 1,000.00, tasa 10 → interés 100.00, total 1,100.00.
Un pago de interés de 60 → interés pagado 60, capital pendiente 1,000, saldo 1,040.
Otro pago de interés de 40 → interés pagado 100, capital pendiente 1,000, saldo 1,000.
Un pago de capital de 100 → capital pendiente 900, interés pagado 100, saldo 900.

## 4. Pagos

| ID | Regla |
|---|---|
| RN-07 | El monto de un pago debe ser mayor que 0 y no puede superar el componente pendiente del tipo elegido (RN-07 v3 de la sección 10.2). |
| RN-08 | Solo se registran pagos en préstamos activos (no anulados) con saldo mayor que 0. |
| RN-09 (v2) | Los pagos no se editan ni se borran. Se **anulan** con un motivo obligatorio y el registro se conserva. Una anulación no se revierte: se registra un pago nuevo. **Excepción única:** la fecha (`payment_date`) de un pago de interés vigente puede corregirse mediante la RPC `update_payment_date`, con motivo obligatorio, validaciones y auditoría visible en el historial (RN-62). Ningún otro campo del pago es editable. |
| RN-10 | Registrar y anular pagos se hace mediante funciones transaccionales en la base de datos (`register_payment`, `register_period_interest_payment`, `void_payment`, `void_loan`), que bloquean el préstamo para evitar pagos simultáneos que superen el saldo. No hay inserciones directas desde el cliente. |
| RN-11 | La fecha de pago no puede ser anterior a la fecha de desembolso del préstamo. |

**Fecha de pago:** RN-11 fija el límite inferior y RN-38 el superior; no se permiten pagos con fecha futura. Anular un pago puede reabrir un préstamo cancelado; el saldo y el estado se recalculan en la base de datos (PA-04).

## 5. Estados

**Estado guardado del préstamo:** `active` o `voided` (voided = registrado por error). Un préstamo anulado puede eliminarse lógicamente con motivo (RN-57) y deja de aparecer en la interfaz.

**Estado financiero** (derivado, nunca guardado):

| Estado | Condición |
|---|---|
| Anulado (`voided`) | El préstamo está anulado |
| Cancelado (`paid`) | Saldo = 0 (pagado en su totalidad) |
| Vencido (`overdue`) | Saldo > 0 y fecha límite anterior a hoy |
| Vigente (`current`) | Saldo > 0 y fecha límite igual o posterior a hoy |

Estado guardado del pago: `active` o `voided`.

## 6. Préstamos y personas

| ID | Regla |
|---|---|
| RN-12 | Fecha límite obligatoria y no anterior a la fecha de desembolso. |
| RN-13 | Con al menos un pago vigente, quedan bloqueados monto, tasa, moneda y fecha de desembolso. Descripción y fecha límite siguen editables. |
| RN-14 | Un préstamo solo se puede anular si no tiene pagos vigentes (hay que anular antes sus pagos). Requiere motivo. |
| RN-15 | Una persona no se puede dar de baja si tiene préstamos activos con saldo mayor que 0. Tampoco se puede crear un préstamo para una persona dada de baja. La baja es lógica: el historial se conserva y se exige un motivo. |
| RN-16 | El documento de identidad es opcional. Si se registra, el tipo es obligatorio, el número se valida con la longitud (`metadata.length`) y la numericidad (`metadata.numeric`) del tipo de documento y es único por usuario y tipo entre las personas no eliminadas. `DNI` exige 8 dígitos numéricos. |
| RN-18 | El email y el teléfono, si se registran, deben tener un formato válido; la validación se hace en la base de datos. El email usa un formato estándar de hasta 254 caracteres; el teléfono, de 6 a 20 caracteres con dígitos, `+`, espacios, guiones y paréntesis, y al menos 6 dígitos. |
| RN-19 | La fecha de desembolso no puede ser futura: debe ser igual o anterior a `today()`. Se valida en la base de datos y en el formulario. |
| RN-20 | La persona de un préstamo es inmutable después del alta. Para corregirla se anula el préstamo y se crea otro. |
| RN-21 | Al editar la fecha límite, no puede quedar anterior a la fecha de ningún pago vigente del préstamo. Un pago posterior al vencimiento sigue siendo válido (RN-11 solo exige que no sea anterior al desembolso). |
| RN-22 | Una persona puede tener varios préstamos activos al mismo tiempo. |
| RN-23 | La modalidad de pago es informativa en el MVP: no altera el vencimiento ni limita la cantidad de pagos. Las modalidades propias heredan ese carácter. |
| RN-24 | Los catálogos no se borran: se desactivan y se pueden reactivar. No se puede desactivar un catálogo en uso por préstamos o personas. Los catálogos del sistema son de solo lectura. El código y el tipo de un catálogo son inmutables después del alta. |

## 7. Definiciones de reportes

Las definiciones vigentes son las de la sección 10.4 (v2, desde la migración 022). Los filtros son moneda obligatoria, rango de desembolso, persona, estado financiero y, en el reporte por beneficiario, beneficiario (spec 010), con la opción «Prestamista» para la fila implícita (spec 014).

## 8. Seguridad y datos sensibles

- Todas las tablas tienen RLS por usuario propietario.
- El documento de identidad no se escribe en logs ni se expone en mensajes de error.
- Las validaciones de estas reglas viven en la base de datos; las del frontend son solo de experiencia de usuario.

## 9. Pendientes

Las specs 008 a 019 están implementadas (migraciones 020 a 032): las secciones 10.1 a 10.10 rigen; las secciones 10.2 a 10.6 sustituyen las definiciones previas, las secciones 10.7 y 10.8 añaden el pago rápido, los órdenes y la eliminación lógica, la sección 10.9 condiciona las alertas y avisos de vencimiento al interés pendiente del periodo, y la sección 10.10 añade los filtros múltiples, el beneficiario en el dashboard, la navegación fija y la corrección auditada de la fecha de pago.

## 10. Reglas de las specs 008–019

### 10.1 Términos (spec 008, implementada)

| ID | Regla |
|---|---|
| RN-01 (v2) | Interés del periodo = `round(monto × tasa / 100, 2)` con tipo porcentaje o el monto fijo con tipo monto fijo. |
| RN-05 (v2) | La tasa porcentual es `numeric(5,2)` entre 0 y 100; el monto fijo es `numeric(14,2)` mayor que 0. |
| RN-12 (v2) | El vencimiento es opcional; si existe, no es anterior al desembolso. |
| RN-21 (v2) | Al editar el vencimiento no puede quedar anterior a un pago vigente; sin vencimiento no aplica. |
| RN-23 (v2) | «Pago libre» es la única modalidad; «Pago único» se desactiva. |
| RN-25 | Existe exactamente uno de tasa o monto fijo, coherente con el tipo de interés elegido. |
| RN-26 | Sin vencimiento, el préstamo solo puede ser Vigente o Cancelado. |

### 10.2 Interés mensual (spec 009)

| ID | Regla |
|---|---|
| RN-02 (v2) | `total devengado = capital + interés acumulado a la fecha`. |
| RN-03 (v2) | `saldo = capital pendiente + interés pendiente`. |
| RN-04 (v3) | Cada pago se aplica al componente indicado por su tipo: «Interés» paga solo interés y «Capital» reduce solo capital. No hay aplicación cruzada. |
| RN-07 (v4) | El monto del pago debe ser mayor que 0. Capital: no supera el capital pendiente. Interés: si hay capital pendiente puede ser cualquier monto; si no hay capital pendiente, no supera el interés pendiente. |
| RN-27 | Tasa mensual sobre el capital pendiente al inicio de cada tramo. |
| RN-28 | Periodos mensuales desde el desembolso, con cierre en el último día del mes si el día no existe. |
| RN-29 | Prorrateo por días con base de 30 días por mes; un periodo completo sin cambios de capital equivale a la tasa mensual. |
| RN-30 (v3) | El interés de un periodo se reconoce completo al iniciar el periodo. Solo se reconoce el periodo en curso y los anteriores; los futuros no se generan hasta su inicio. El periodo en curso se recalcula por días si cambia el capital. |
| RN-31 | Solo se devenga interés mientras haya capital pendiente. |
| RN-32 (v3) | Los pagos de interés cubren el interés pendiente del periodo más antiguo al más reciente; el excedente queda prepagado. |
| RN-33 (v2) | Un pago de capital recalcula el interés del periodo en curso por días: días transcurridos con el capital anterior y días restantes con el capital nuevo. Si el capital queda en cero, solo se cobran los días transcurridos. |
| RN-34 | El interés impago se acumula y no genera interés; el prepagado tampoco genera interés. |
| RN-35 | Cada cuota vence al cierre de su periodo mensual. |
| RN-36 (v2) | «Pendiente» no es «vencido»: el interés del periodo en curso está pendiente desde su inicio y solo se marca vencido al superar el cierre o la fecha límite. Los días de atraso se cuentan desde el primer cierre impago o la fecha límite. |
| RN-37 | «Por vencer» si el próximo cierre cae dentro de 7 días; «Vencido» con los días transcurridos. |
| RN-38 | La fecha de pago no es futura ni anterior al desembolso. |
| RN-39 | Anular un pago o registrar uno retroactivo recalcula todo el historial de forma cronológica. |
| RN-40 (v3) | Interés generado = interés reconocido de los periodos iniciados. Interés recuperado = pagos de interés vigentes − devoluciones vigentes, incluido el prepagado. Interés pendiente = `max(generado − recuperado, 0)`. Interés prepagado = `max(recuperado − generado, 0)`. |

### 10.3 Beneficiarios (specs 010, 011 y 014)

> El beneficiario es la persona que **aporta el capital** del préstamo; el deudor lo recibe y nunca es beneficiario. La spec 014 corrige la semántica de la 010 y la 011.

| ID | Regla |
|---|---|
| RN-41 (v3) | Los beneficiarios son los aportantes del capital y son opcionales. Si hay filas, sus montos son capital aportado y suman exactamente el capital; sin filas, el prestamista aporta el 100 %. |
| RN-42 (v3) | Beneficiarios: personas activas del mismo usuario, sin repetir y **nunca el deudor**, tanto al crear como al editar. El deudor tampoco aparece como beneficiario implícito. |
| RN-43 | Beneficiarios y montos son inmutables desde el primer pago vigente. |
| RN-44 | Reparto proporcional al capital aportado; el residuo de redondeo va al mayor monto. |
| RN-45 (v3) | El detalle, el reporte de beneficiarios y la cartera incluyen al prestamista como fila implícita al 100 % cuando no hay aportantes explícitos, y cuadran exactamente con los totales del préstamo. |
| RN-46 | Alta y edición con beneficiarios son atómicas (RPC transaccional). |

### 10.4 Definiciones de reportes (v2)

| Indicador | Cálculo |
|---|---|
| Total prestado | Suma de capital |
| Total recuperado | Suma de pagos vigentes (interés + capital) netos de devoluciones |
| Intereses generados | Suma del interés acumulado a la fecha |
| Intereses recuperados | Suma del interés recuperado, incluido el prepagado y neto de devoluciones |
| Intereses prepagados | Suma del interés prepagado por préstamo, sin compensarlo con el pendiente |
| Intereses por cobrar | `max(intereses generados − recuperados, 0)` por préstamo |
| Saldo pendiente | Capital pendiente + interés pendiente |
| Conteos | Préstamos vigentes, vencidos y cancelados |

Los filtros no cambian: moneda obligatoria, rango de desembolso, persona y estado financiero. Se añade el filtro por beneficiario (spec 010), con la opción «Prestamista» para los préstamos sin aportantes explícitos (spec 014).

### 10.5 Tipo de pago (spec 012)

| ID | Regla |
|---|---|
| RN-47 | Todo pago indica un tipo activo del catálogo de sistema `payment_type`: `capital` o `interest`. El tipo es obligatorio y no se edita después. |
| RN-48 | Un pago de interés no amortiza capital y un pago de capital no paga interés. El interés pendiente se acumula sin generar interés (RN-34). |
| RN-49 | Un pago retroactivo o una anulación no pueden dejar pagos existentes sin cobertura en su componente; la operación se rechaza y se revierte. |

### 10.6 Interés inicial, prepago y devoluciones (spec 015)

> Sustituye RN-07, RN-30, RN-32, RN-33, RN-36 y RN-40. El detalle técnico está en `specs/015-initial-and-prepaid-interest/spec.md`.

| ID | Regla |
|---|---|
| RN-49 (v2) | Un pago retroactivo o una anulación no pueden dejar pagos existentes sin cobertura en su componente; el interés que excede lo reconocido se convierte en prepagado y no se rechaza por ese motivo. Solo los saldos de capital negativos se rechazan. |
| RN-50 | El interés del primer periodo queda pendiente desde la fecha de desembolso; el préstamo no se marca vencido antes del cierre. |
| RN-51 | El excedente de un pago de interés sobre el interés pendiente queda prepagado y se consume automáticamente al iniciar los siguientes periodos, en orden cronológico. El pago no se divide ni se duplica en el historial. |
| RN-52 | Si al pagar capital el interés reconocido baja por debajo del interés ya recuperado, la diferencia queda como interés prepagado. |
| RN-53 | Con capital pendiente cero, el prepagado se devuelve mediante un movimiento con fecha no futura y motivo obligatorio; la devolución no supera el prepagado vigente a esa fecha ni al día de hoy. |
| RN-54 | Las devoluciones reducen el interés recuperado y el prepagado; no se editan ni se borran. Un error se corrige anulando la devolución con motivo. No se puede anular un pago de interés que deje devoluciones vigentes sin respaldo ni un préstamo con devoluciones vigentes. |
| RN-55 | El interés prepagado se reparte entre los beneficiarios en la misma proporción que el capital aportado (RN-44); las devoluciones reducen ese reparto. |

### 10.7 Pago rápido de interés y orden (spec 016)

> Complementa RN-07 v4, RN-08, RN-09, RN-11, RN-32 v3, RN-38, RN-47, RN-48 y RN-49 v2. Detalle en `specs/016-quick-interest-and-ordering/spec.md`.

| ID | Regla |
|---|---|
| RN-56 | En el cronograma de un préstamo activo, el pago rápido se ofrece solo para el periodo más antiguo con `interest_outstanding > 0`, sea vencido (`due`), vencido con pago parcial (`partial`) o en curso (`pending`). La acción abre «Registrar pago» con los campos precargados: tipo «Interés», monto igual al interés pendiente del periodo, fecha `today()` y nota «Pago de interés del periodo N». Todos los campos son editables y no aplica ninguna restricción adicional: es un pago normal que se rige por RN-07 v4, RN-32 v3, RN-38, RN-47 y RN-48, y se anula con motivo como cualquier pago (RN-09). |

- Historial de movimientos: orden por `created_at` de la acción descendente (en anulaciones, el timestamp de la anulación); desempate `movement_date desc`, `movement_type asc`, `movement_id asc`. La fecha mostrada en cada fila sigue siendo `movement_date`.
- Orden por defecto de los listados de registros: Préstamos `created_at desc, id asc`; Personas `created_at desc, last_name asc, first_name asc, id asc`; Catálogos `created_at desc, type asc, sort_order asc, name asc, id asc`; Reportes de préstamos `created_at desc, id asc`. No cambian el reporte por beneficiario, el dashboard, el cronograma, los beneficiarios del detalle ni los selectores.

### 10.8 Eliminación lógica de préstamos anulados (spec 017)

> Detalle en `specs/017-loan-soft-delete/spec.md`.

| ID | Regla |
|---|---|
| RN-57 | Un préstamo con estado guardado Anulado (`voided`) puede eliminarse lógicamente con motivo obligatorio. La eliminación conserva el registro, sus pagos, devoluciones y beneficiarios para auditoría; no se revierte desde la interfaz y lo oculta del listado y del detalle. Un préstamo activo no se elimina: primero se anula (RN-14). Un préstamo eliminado no cuenta como uso de catálogos (RN-24). |

- «Eliminar» existe solo en el menú de fila y en el detalle de préstamos anulados, con confirmación y motivo obligatorio. No hay filtro de eliminados ni restauración desde la interfaz.
- Un préstamo eliminado queda fuera de `v_loans_overview` y de las vistas, alertas, reportes y beneficiarios que dependen de ella. Su fila, pagos, devoluciones y beneficiarios se conservan en la base de datos; no se permite modificar ni restaurar un préstamo eliminado.

### 10.9 Alertas de vencimiento con interés del periodo pendiente (spec 018)

> Sustituye RN-37. Detalle en `specs/018-due-soon-period-interest/spec.md`.

| ID | Regla |
|---|---|
| RN-37 (v2) | «Por vencer» si el próximo cierre cae dentro de 7 días, hay saldo y el interés pendiente del periodo es mayor que 0.00; «Vencido» si hay días de atraso y el interés pendiente del periodo es mayor que 0.00. Con interés pendiente del periodo igual a 0.00 no se genera alerta ni aviso de vencimiento en el dashboard, el listado, los reportes ni el detalle, incluida la tasa 0 %. El estado financiero («Vigente», «Vencido», «Cancelado», «Anulado»), los días de atraso y los saldos no cambian. |

### 10.10 Filtros múltiples, beneficiario en Dashboard, navegación fija y fecha de pago (spec 019)

> Detalle en `specs/019-filters-navigation-payment-date/spec.md`.

| ID | Regla |
|---|---|
| RN-58 | En el Dashboard, el filtro por beneficiario se aplica **solo** a la tabla «Cartera por beneficiario». La cartera respeta todos los filtros activos (moneda, rango de desembolso, personas, beneficiarios y estados), muestra como máximo 5 filas ordenadas por saldo descendente y `beneficiary_id` ascendente, y ofrece personas activas más «Prestamista». Tarjetas, gráficos y alertas no usan el filtro de beneficiario; «Próximos cobros» sigue dependiendo solo de la moneda. |
| RN-59 | En los filtros de selección múltiple, los valores de un mismo filtro se combinan con OR y los filtros distintos con AND. La selección vacía equivale a todos. No existe una opción «Todos/Todas» dentro de la lista: se muestra como placeholder. Personas inicia en «Activas» y «Limpiar filtros» vuelve a «Activas»; Préstamos, Reportes y Dashboard inician sin selección. Préstamos incluye el estado «Anulados»; Reportes y Dashboard no. |
| RN-60 | En escritorio, la cabecera y la barra lateral permanecen visibles; solo el contenido central tiene scroll. Si la altura de la ventana no alcanza, la navegación de la barra lateral hace scroll propio sin desplazar la página. En móvil se conserva el menú desplegable actual. |
| RN-61 | La «Fecha de Pago» de un periodo del cronograma es el `payment_date` del último pago de interés vigente que aportó al monto pagado del periodo según la asignación FIFO, neta de devoluciones vigentes. En un periodo pagado es el pago que lo completó; en uno parcial, el último pago parcial recibido; en uno cubierto por prepagado, el pago que lo cubre. Si el periodo tiene interés 0.00 o no tiene pagos, se muestra `—` y no hay acción de edición. La fecha se recalcula desde la base cada vez que se consulta o cambia un pago, devolución o anulación. |
| RN-62 | Se puede corregir únicamente `payment_date` de un pago de interés vigente de un préstamo activo o cancelado (nunca anulado ni eliminado), con motivo obligatorio. La nueva fecha debe cumplir RN-11 y RN-38, ser distinta de la actual, mantener la validez del pago conforme a RN-07 v4 a la nueva fecha y no dejar devoluciones de interés prepagado vigentes sin respaldo (RN-54). La operación registra fecha anterior, fecha nueva, motivo, usuario y timestamp en una auditoría visible en el historial del préstamo. El pago conserva monto, tipo, notas, préstamo y estado. |
