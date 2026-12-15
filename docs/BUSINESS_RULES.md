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
| Pagos vigentes | Pagos no anulados |
| Pagado | Suma de los pagos vigentes |
| Saldo | Total a pagar − pagado |

### Glosario de identificadores (español → inglés)

| Término | Identificador |
|---|---|
| Persona | `people` / `person` |
| Préstamo | `loans` / `loan` |
| Pago | `payments` / `payment` |
| Catálogo | `catalogs` |
| Tipo de catálogo | `catalog_types` |
| Metadatos del catálogo | `metadata` |
| Monto | `amount` |
| Tasa de interés | `interest_rate` |
| Interés acumulado / pagado / pendiente | `interest_accrued` / `interest_paid` / `interest_outstanding` |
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
| RN-09 | Los pagos no se editan ni se borran. Se **anulan** con un motivo obligatorio y el registro se conserva. Una anulación no se revierte: se registra un pago nuevo. |
| RN-10 | Registrar y anular pagos se hace mediante funciones transaccionales en la base de datos (`register_payment`, `void_payment`, `void_loan`), que bloquean el préstamo para evitar pagos simultáneos que superen el saldo. No hay inserciones directas desde el cliente. |
| RN-11 | La fecha de pago no puede ser anterior a la fecha de desembolso del préstamo. |

**Fecha de pago:** RN-11 fija el límite inferior y RN-38 el superior; no se permiten pagos con fecha futura. Anular un pago puede reabrir un préstamo cancelado; el saldo y el estado se recalculan en la base de datos (PA-04).

## 5. Estados

**Estado guardado del préstamo:** `active` o `voided` (voided = registrado por error).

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

La spec 008 (términos del préstamo) está implementada desde la migración 020. Las specs 009, 010, 011, 012 y 014 también están implementadas (migraciones 022 a 026): las secciones 10.2 a 10.5 rigen y sustituyen a las secciones 3 a 7.

## 10. Reglas de las specs 008–014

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
| RN-07 (v3) | El monto del pago no puede superar el componente pendiente del tipo elegido a la fecha del pago: interés pendiente o capital pendiente. |
| RN-27 | Tasa mensual sobre el capital pendiente al inicio de cada tramo. |
| RN-28 | Periodos mensuales desde el desembolso, con cierre en el último día del mes si el día no existe. |
| RN-29 | Prorrateo por días con base de 30 días por mes. |
| RN-30 | El devengo se corta en `today()`. |
| RN-31 | Solo se devenga interés mientras haya capital pendiente. |
| RN-32 | El pago cubre primero el interés pendiente. |
| RN-33 | El pago parcial de capital recalcula por días el resto del periodo. |
| RN-34 | El interés impago se acumula y no genera interés. |
| RN-35 | Cada cuota vence al cierre de su periodo mensual. |
| RN-36 | Vencido por cuota cerrada impaga o por fecha límite superada; días desde el primer cierre impago. |
| RN-37 | «Por vencer» si el próximo cierre cae dentro de 7 días; «Vencido» con los días transcurridos. |
| RN-38 | La fecha de pago no es futura (sustituye a PA-01 de la spec 004). |
| RN-39 | Anular un pago recalcula todo el historial de forma cronológica. |
| RN-40 | Intereses generados = acumulados; recuperados = pagados; por cobrar = diferencia. |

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
| Total recuperado | Suma de pagos vigentes (interés + capital) |
| Intereses generados | Suma del interés acumulado a la fecha |
| Intereses recuperados | Suma del interés pagado |
| Intereses por cobrar | Intereses generados − recuperados |
| Saldo pendiente | Capital pendiente + interés pendiente |
| Conteos | Préstamos vigentes, vencidos y cancelados |

Los filtros no cambian: moneda obligatoria, rango de desembolso, persona y estado financiero. Se añade el filtro por beneficiario (spec 010), con la opción «Prestamista» para los préstamos sin aportantes explícitos (spec 014).

### 10.5 Tipo de pago (spec 012)

| ID | Regla |
|---|---|
| RN-47 | Todo pago indica un tipo activo del catálogo de sistema `payment_type`: `capital` o `interest`. El tipo es obligatorio y no se edita después. |
| RN-48 | Un pago de interés no amortiza capital y un pago de capital no paga interés. El interés pendiente se acumula sin generar interés (RN-34). |
| RN-49 | Un pago retroactivo o una anulación no pueden dejar pagos existentes sin cobertura en su componente; la operación se rechaza y se revierte. |
