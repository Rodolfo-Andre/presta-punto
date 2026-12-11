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
| Interés | `interest_amount` |
| Total a pagar | `total_due` |
| Pagado | `paid_amount` |
| Saldo | `balance` |
| Fecha de desembolso | `disbursement_date` |
| Fecha límite | `due_date` |
| Modalidad de pago | `payment_modality` (`free_payment`, `single_payment`) |
| Moneda | `currency` |
| Activo / Anulado (estado guardado) | `active` / `voided` |
| Vigente / Vencido / Cancelado / Anulado (estado financiero) | `current` / `overdue` / `paid` / `voided` |
| Baja lógica | `deleted_at` |
| Motivo de baja | `deleted_reason` |
| Hoy | `today()` |

## 3. Cálculo financiero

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
Tras pagar 60 → interés recuperado 60, capital recuperado 0, saldo 1,040.
Tras pagar 140 más (pagado 200) → interés recuperado 100, capital recuperado 100, saldo 900.

## 4. Pagos

| ID | Regla |
|---|---|
| RN-07 | El monto de un pago debe ser mayor que 0 y no puede superar el saldo pendiente. |
| RN-08 | Solo se registran pagos en préstamos activos (no anulados) con saldo mayor que 0. |
| RN-09 | Los pagos no se editan ni se borran. Se **anulan** con un motivo obligatorio y el registro se conserva. Una anulación no se revierte: se registra un pago nuevo. |
| RN-10 | Registrar y anular pagos se hace mediante funciones transaccionales en la base de datos (`register_payment`, `void_payment`, `void_loan`), que bloquean el préstamo para evitar pagos simultáneos que superen el saldo. No hay inserciones directas desde el cliente. |
| RN-11 | La fecha de pago no puede ser anterior a la fecha de desembolso del préstamo. |

**Fecha de pago (PA-01 de la spec 004):** RN-11 fija solo el límite inferior. Se permiten fechas futuras; el pago se contabiliza al registrarse y reduce el saldo. El formulario avisa cuando la fecha es futura. Anular un pago puede reabrir un préstamo cancelado; el saldo y el estado se recalculan en la base de datos (PA-04).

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

Todas excluyen préstamos anulados y pagos anulados, y se calculan por moneda.

| Indicador | Cálculo |
|---|---|
| Total prestado | Suma de los montos |
| Total recuperado | Suma de pagos vigentes |
| Intereses generados | Suma de los intereses |
| Intereses recuperados | Suma de `min(pagado, interés)` por préstamo |
| Saldo pendiente | Suma de los saldos |
| Conteos | Préstamos vigentes, vencidos y cancelados |

Los filtros disponibles son por rango de fechas (de desembolso), persona y estado financiero. El resumen siempre se calcula para una sola moneda elegida: nunca se suman monedas distintas (RN-06).

## 8. Seguridad y datos sensibles

- Todas las tablas tienen RLS por usuario propietario.
- El documento de identidad no se escribe en logs ni se expone en mensajes de error.
- Las validaciones de estas reglas viven en la base de datos; las del frontend son solo de experiencia de usuario.

## 9. Pendientes

La spec 008 (términos del préstamo) está implementada: las reglas de la sección 10.1 rigen desde la migración 020. Las specs 009 y 010 (aprobadas el 2026-12-10) cambian el modelo de interés, los estados y los reportes; sus reglas están en las secciones 10.2 y 10.3 y sustituirán a las de las secciones 3 a 7 cuando se implementen.

## 10. Reglas de las specs 008–010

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
| RN-04 (v2) | Cada pago se aplica primero al interés pendiente y luego al capital; se deriva del historial. |
| RN-07 (v2) | El monto del pago no puede superar el saldo a la fecha del pago (capital pendiente + interés pendiente de esa fecha). |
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

### 10.3 Beneficiarios (spec 010)

| ID | Regla |
|---|---|
| RN-41 | Todo préstamo tiene al menos un beneficiario y sus montos suman exactamente el capital. |
| RN-42 | Beneficiarios: personas activas del mismo usuario, sin repetir; el deudor puede ser beneficiario. |
| RN-43 | Beneficiarios y montos son inmutables desde el primer pago vigente. |
| RN-44 | Reparto proporcional al monto aportado; el residuo de redondeo va al mayor monto. |
| RN-45 | Los reportes por beneficiario suman exactamente los totales del préstamo. |
| RN-46 | Alta y edición con beneficiarios son atómicas (RPC transaccional). |

### 10.4 Definiciones de reportes (v2)

| Indicador | Cálculo |
|---|---|
| Total prestado | Suma de capital |
| Intereses generados | Suma del interés acumulado a la fecha |
| Intereses recuperados | Suma del interés pagado |
| Intereses por cobrar | Intereses generados − recuperados |
| Saldo pendiente | Capital pendiente + interés pendiente |

Los filtros no cambian: moneda obligatoria, rango de desembolso, persona y estado financiero. Se añade el filtro por beneficiario en la spec 010.
