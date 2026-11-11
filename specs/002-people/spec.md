# Spec 002: People

**Estado:** Hecha

---

## Descripción del requerimiento

Gestión de las personas (prestatarios) del prestamista: listado con búsqueda y filtros, alta, consulta de detalle, edición y baja lógica. La persona es la entidad a la que se asocian los préstamos; su historial debe conservarse aunque se dé de baja.

## Objetivo

Que el prestamista pueda mantener un directorio fiable de prestatarios desde la aplicación, con las reglas de negocio de personas (RN-15 y RN-16) garantizadas por la base de datos y una interfaz acorde a `docs/UI_GUIDELINES.md`.

## Alcance

### Incluye

- Listado paginado de personas con búsqueda por nombre, apellidos, documento y teléfono, filtro por estado y orden por apellidos y nombre.
- Alta de persona mediante formulario en diálogo.
- Consulta de detalle en diálogo: datos personales, contacto, documento y observaciones.
- Edición de persona.
- Baja lógica con confirmación (RN-15); la persona deja de aparecer en el listado por defecto y su historial se conserva.
- Migración para reforzar en la base de datos las reglas de alta, edición y baja de personas.
- Pruebas pgTAP de las reglas de personas (primera spec con pruebas de base de datos, según lo previsto en la spec 001).
- Pruebas unitarias del servicio y de las validaciones del formulario.
- Estados de carga, vacío y error en la pantalla, y accesibilidad según `docs/UI_GUIDELINES.md`.

### No incluye

- Préstamos de la persona y su historial financiero (spec 003).
- Alta o edición de catálogos (spec de catálogos).
- Personas que no sean prestatarios (proveedores, avales, etc.).
- Restauración de personas dadas de baja (ver PA-03).
- Exportación del directorio.
- Validaciones adicionales no definidas en esta spec (por ejemplo, formatos telefónicos internacionales complejos).

## Pre-requisitos

| # | Acción | Responsable |
|---|---|---|
| P-01 | PA-01 a PA-07 respondidas por el usuario el 8 de noviembre de 2026. | Usuario |
| P-02 | Confirmar que la migración 012 está aplicada en el proyecto de desarrollo. | Usuario / backend |

## Reglas de negocio

| Referencia | Aplicación en esta spec |
|---|---|
| RN-15 | La baja es lógica (`deleted_at`), exige motivo y no se permite si la persona tiene préstamos activos con saldo mayor que 0. Se conserva el historial. |
| RN-16 | El documento es opcional y único por usuario y tipo entre las personas no eliminadas (índice único parcial de la migración 011). Si se registra número, el tipo es obligatorio y el número debe ser un DNI de 8 dígitos. |
| RN-18 | El email y el teléfono, si se registran, deben tener un formato válido; la validación se hace en la base de datos. |
| Reglas generales, sección 8 | RLS por propietario. El documento de identidad no se registra en logs ni aparece en mensajes de error técnicos. |

### Precisión de RN-15

"Préstamo activo con saldo mayor que 0" significa: `loans.status = 'active'` y `amount + interest_amount − pagos vigentes > 0`. Los préstamos anulados (`voided`) y los que ya tienen saldo 0 no impiden la baja. La comprobación se hace en la base de datos, dentro de una transacción. El motivo es obligatorio y se conserva en `deleted_reason`.

### Precisión de RN-16 y RN-18

- Documento: `document_number` debe tener exactamente 8 dígitos numéricos. `document_type_id` es obligatorio cuando hay número y hoy solo existe DNI.
- Email: formato estándar `usuario@dominio.tld`, con longitud máxima de 254 caracteres.
- Teléfono: 6 a 20 caracteres, con dígitos, `+`, espacios, guiones y paréntesis; debe contener al menos 6 dígitos.
- Los campos vacíos se guardan como `null`, no como cadena vacía.
- Los valores se comparan y validan sin espacios al inicio ni al final.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El listado muestra solo las personas del usuario autenticado y, por defecto, solo las no dadas de baja. |
| RF-02 | La búsqueda filtra por nombre, apellidos, número de documento y teléfono, sin distinguir mayúsculas. |
| RF-03 | El listado se puede filtrar por estado: activas, dadas de baja o todas. |
| RF-04 | El listado se ordena por apellidos y luego por nombre, y se pagina en el servidor. |
| RF-05 | El prestamista puede registrar una persona con nombre y apellidos obligatorios; documento, teléfono, email, dirección y observaciones son opcionales. |
| RF-06 | El formulario de alta valida los campos obligatorios y los formatos de email, teléfono y documento antes de enviar. |
| RF-07 | El sistema rechaza un documento duplicado para el mismo usuario y tipo entre personas no eliminadas, con un mensaje claro y sin exponer detalles técnicos. |
| RF-08 | El prestamista puede editar los datos de una persona activa. |
| RF-09 | El prestamista puede consultar el detalle de una persona desde la fila del listado. |
| RF-10 | El prestamista puede dar de baja a una persona con confirmación explícita y motivo obligatorio; la acción se rechaza si hay préstamos activos con saldo. |
| RF-11 | Una persona dada de baja no se puede editar ni volver a dar de baja. |
| RF-12 | Ninguna acción de la pantalla borra filas físicamente. |

## Requerimientos no funcionales

| ID | Requerimiento |
|---|---|
| RNF-01 | TypeScript estricto; sin `any`. |
| RNF-02 | Componentes standalone, señales para el estado y control flow nativo (`@if`, `@for`). |
| RNF-03 | `inject()` en servicios y componentes. |
| RNF-04 | Los datos financieros y de estado se leen de la base de datos; el frontend no calcula saldos. |
| RNF-05 | RLS activo; el cliente nunca recibe filas de otro usuario. |
| RNF-06 | El documento de identidad no se escribe en logs ni en mensajes de error. |
| RNF-07 | Migraciones versionadas en `supabase/migrations/`; nada se aplica a producción sin aprobación. |
| RNF-08 | Interfaz según `docs/UI_GUIDELINES.md`: tokens del tema, estados de carga/vacío/error, foco visible y navegación por teclado. |
| RNF-09 | Tabla usable en móvil mediante scroll horizontal controlado o columnas reducidas. |
| RNF-10 | Textos de interfaz en español y términos coherentes con `docs/BUSINESS_RULES.md`. |

## Modelo de datos involucrado

Tabla `people` (`docs/DATA_MODEL.md`, sección 3.2):

- `first_name`, `last_name`: obligatorios.
- `document_type_id` + `document_number`: documento opcional y único (RN-16). Si hay número, tipo obligatorio y DNI de 8 dígitos.
- `phone`, `email`, `address`, `notes`: opcionales, con formato validado en la base de datos (RN-18).
- `is_active` y `deleted_at`: `is_active` es el reflejo de `deleted_at` (`is_active = (deleted_at is null)`).
- `deleted_reason`: obligatorio cuando la persona está dada de baja (RN-15).
- `created_at`, `updated_at`.

Catálogo `catalogs` de tipo `document_type` para el desplegable (hoy solo DNI).

## Diseño técnico

### Base de datos

Migración `20261109000013_013_people_rules.sql` (aplicada):

1. **Columna de motivo de baja (RN-15).**
   ```sql
   alter table public.people
     add column if not exists deleted_reason text null;
   ```
2. **Restricciones de integridad.** Se añaden como `CHECK` para que la regla no dependa solo del trigger:
   - `is_active = (deleted_at is null)`.
   - `deleted_at is null or (deleted_reason is not null and btrim(deleted_reason) <> '')`.
   - `document_number is null or (document_type_id is not null and document_number ~ '^[0-9]{8}$')`.
   - `email is null or (length(btrim(email)) <= 254 and btrim(email) ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')`.
   - `phone is null or (length(btrim(phone)) between 6 and 20 and btrim(phone) ~ '^\+?[0-9][0-9 ()\-]{5,19}$')` (la 014 añade el mínimo de 6 dígitos).
3. **Consistencia de estado y fechas.** Trigger `before insert or update` en `people` que:
   - Fuerza `owner_id = auth.uid()`.
   - En alta, fuerza `deleted_at = null`, `deleted_reason = null` e `is_active = true`.
   - Normaliza a `null` los campos de texto vacíos y recorta espacios al inicio y al final.
   - Actualiza `updated_at = now()` en cada edición.
4. **Protección de la baja (RN-15).** En la misma función o en un trigger específico:
   - Si `old.deleted_at is not null`, rechaza cualquier modificación (persona dada de baja es inmutable).
   - Si se intenta pasar de activa a dada de baja:
     - Exige `deleted_reason` no vacío.
     - Rechaza si existe un préstamo del usuario con `status = 'active'` y saldo mayor que 0, calculado con los pagos vigentes.
     - Fija `deleted_at = now()` e `is_active = false`.
   - Si se intenta restaurar (`old.deleted_at is not null` y `new.deleted_at is null`), rechaza siempre (PA-03).
5. **Índice de listado.** Índice parcial para el orden y la búsqueda:
   ```sql
   create index people_list_idx
     on public.people (owner_id, last_name, first_name)
     where deleted_at is null;
   ```
6. **Sin borrado físico.** Se mantiene la ausencia de política `DELETE` y el `REVOKE DELETE` de la migración 012.

Migración `20261109000014_014_people_phone_digits.sql` (aplicada): reemplaza `people_phone_format` como `not valid`, añade `length(regexp_replace(btrim(phone), '[^0-9]', '', 'g')) >= 6` y valida la restricción al final. No reescribe datos.

La migración no elimina ni reescribe datos existentes. La columna `deleted_reason` se añade con `alter table ... add column if not exists`.

### Frontend

```
web/src/app/features/people/
  people.component.ts                 ← listado, búsqueda, filtros, paginación
  people.service.ts                   ← consultas y mutaciones a Supabase
  person.model.ts                     ← Person, PersonInput, PersonFilters
  person-form-dialog.component.ts     ← alta y edición
  person-detail-dialog.component.ts   ← consulta
  person-deactivate-dialog.component.ts
```

- `PeopleService` encapsula `supabase.client.from('people')`; no se usa `any`.
- Los tipos se generan desde Supabase o se declaran en `person.model.ts` alineados con el esquema; se prefiere el tipo generado si está disponible.
- Listado con `p-table` en modo servidor: `count: 'exact'`, `range()` y `order()`.
- Búsqueda con retardo de 300 ms; el texto se sanea antes de construir el filtro `or`.
- Mutaciones con `insert`, `update` y `select`; nunca `delete`.
- Errores de unicidad (`23505` sobre `people_owner_doc_unique_idx`) se traducen a "Ya existe una persona con ese documento." sin incluir el número.
- Mensajes de éxito y error con `p-toast`; los errores no muestran detalles técnicos.
- La baja envía `deleted_at`, `is_active` y `deleted_reason`; el trigger de la base de datos es la autoridad final.

## Interfaz

### Pantalla Personas

- Cabecera con título "Personas" y botón primario "Registrar persona" a la derecha.
- Barra sobre la tabla: buscador, filtro de estado y selector de tamaño de página.
- Tabla: Nombre completo, Documento, Teléfono, Email, Estado y acciones.
  - Estado "Activa" o "Dada de baja" con texto e icono, no solo color.
  - El nombre de la fila es un botón que abre el detalle; la fila no es clicable para no duplicar destinos de foco.
  - Menú de fila con "Ver detalle", "Editar" y "Dar de baja"; "Editar" y "Dar de baja" solo para personas activas.
- Móvil: columnas reducidas a Nombre, Documento y Estado, con scroll horizontal controlado.
- **Cargando:** `p-skeleton` con la forma de la tabla.
- **Vacío:** "Aún no hay personas registradas." y botón "Registrar persona".
- **Error:** mensaje claro y botón "Reintentar".
- **Operación en curso:** botón deshabilitado con indicador de progreso.

### Diálogo de alta y edición

- Campos: Nombre, Apellidos, Tipo de documento, Número de documento, Teléfono, Email, Dirección y Observaciones.
- Nombre y apellidos obligatorios; documento, contacto y observaciones opcionales.
- Tipo de documento por defecto DNI; el desplegable solo muestra catálogos activos.
- Si se escribe número de documento, el tipo es obligatorio y el número debe tener 8 dígitos.
- Email con formato estándar y máximo 254 caracteres; teléfono de 6 a 20 caracteres con dígitos, `+`, espacios, guiones y paréntesis, y al menos 6 dígitos.
- Los campos vacíos se envían como `null`.
- Errores debajo de cada campo, en lenguaje claro; se validan al salir del campo y al enviar.
- Botón primario "Guardar" / "Guardar cambios" a la derecha; se deshabilita mientras se envía.
- Al guardar con éxito se cierra el diálogo, se refresca el listado y se muestra un toast.

### Diálogo de detalle

- Muestra todos los datos de la persona en modo lectura y su estado.
- Acciones "Editar" y "Dar de baja" para personas activas.
- Si la persona está dada de baja, muestra la fecha y el motivo de la baja.

### Diálogo de baja

- Confirmación explícita con el texto "Dar de baja".
- Botón en color de peligro con el texto "Dar de baja".
- Motivo obligatorio, con validación antes de enviar.
- Si la base de datos rechaza la baja por RN-15, el diálogo permanece abierto y muestra el mensaje de la regla.

## Criterios de aceptación

### CA-01: Listado inicial
**Dado** que el prestamista autenticado tiene personas registradas,
**Cuando** abre la pantalla Personas,
**Entonces** ve solo sus personas no dadas de baja, ordenadas por apellidos y nombre, paginadas.

### CA-02: Búsqueda
**Dado** que hay personas registradas,
**Cuando** escribe parte de un nombre, apellido, documento o teléfono,
**Entonces** el listado muestra solo las coincidencias y se reinicia a la primera página.

### CA-03: Alta válida
**Dado** que el prestamista abre el diálogo de alta,
**Cuando** completa nombre y apellidos y guarda,
**Entonces** la persona aparece en el listado y se muestra un toast de éxito.

### CA-04: Campos obligatorios
**Dado** que el prestamista está en el diálogo de alta,
**Cuando** intenta guardar sin nombre o sin apellidos,
**Entonces** el formulario muestra el error y no llama a Supabase.

### CA-05: Documento duplicado
**Dado** que ya existe una persona activa con un documento,
**Cuando** se intenta registrar otra persona con el mismo tipo y número,
**Entonces** la operación falla y se muestra "Ya existe una persona con ese documento." sin exponer el número ni detalles técnicos.

### CA-06: Documento opcional
**Dado** que el prestamista registra una persona sin documento,
**Cuando** guarda,
**Entonces** la persona se crea correctamente y pueden existir varias personas sin documento.

### CA-07: Edición
**Dado** que existe una persona activa,
**Cuando** el prestamista modifica sus datos y guarda,
**Entonces** los cambios se reflejan en el listado y en el detalle.

### CA-08: Baja permitida
**Dado** que una persona no tiene préstamos activos con saldo mayor que 0,
**Cuando** el prestamista confirma "Dar de baja",
**Entonces** la persona deja de aparecer en el listado por defecto, se conserva su historial y se muestra un toast de éxito.

### CA-09: Baja bloqueada por RN-15
**Dado** que una persona tiene al menos un préstamo activo con saldo mayor que 0,
**Cuando** el prestamista intenta darla de baja,
**Entonces** la base de datos rechaza la operación y se muestra un mensaje claro que menciona el saldo pendiente, sin cifras ni detalles técnicos.

### CA-10: Persona dada de baja inmutable
**Dado** que una persona está dada de baja,
**Cuando** se intenta editar o volver a dar de baja (desde la interfaz o directamente),
**Entonces** la base de datos rechaza la operación.

### CA-11: Sin borrado físico
**Dado** que un usuario autenticado intenta `DELETE` sobre `people`,
**Cuando** ejecuta la instrucción,
**Entonces** la operación falla por permisos y las políticas RLS no lo permiten.

### CA-12: Aislamiento por usuario
**Dado** que existen dos usuarios con personas registradas,
**Cuando** cada uno consulta `people`,
**Entonces** solo ve sus propias personas.

### CA-13: Estados de pantalla
**Dado** que la pantalla carga datos,
**Cuando** está esperando, no hay resultados o falla la consulta,
**Entonces** muestra esqueleto, estado vacío con acción o mensaje de error con "Reintentar", respectivamente.

### CA-14: Accesibilidad y móvil
**Dado** que se usa la pantalla con teclado o en un viewport móvil,
**Cuando** se navega y se usan los diálogos,
**Entonces** el foco es visible, el orden de tabulación es lógico y la tabla no desborda la página.

### CA-15: Formatos inválidos
**Dado** que el prestamista completa email, teléfono o documento,
**Cuando** introduce un valor con formato inválido,
**Entonces** el formulario lo señala antes de enviar y, si se intenta guardar directamente en la base de datos, la restricción `CHECK` lo rechaza.

## Casos de prueba

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| CP-01 | Alta con nombre y apellidos | pgTAP / manual | Fila creada con `owner_id = auth.uid()`, `deleted_at` nulo e `is_active = true` |
| CP-02 | Alta sin nombre o apellidos | Unitario / manual | Validación de formulario; sin llamada a Supabase |
| CP-03 | Alta sin documento | pgTAP / manual | Permitida; varias personas sin documento conviven |
| CP-04 | Documento duplicado, mismo tipo | pgTAP | Falla por `people_owner_doc_unique_idx` |
| CP-05 | Documento con número y tipo nulo | pgTAP | Falla por `people_document_format`: el tipo es obligatorio cuando hay número (RN-16) |
| CP-06 | Mismo documento tras dar de baja a la primera persona | pgTAP | Permitido: el índice excluye las dadas de baja |
| CP-07 | Edición de datos de contacto | pgTAP / manual | Cambios persistidos y `updated_at` actualizado |
| CP-08 | Baja sin préstamos y con motivo | pgTAP / manual | `deleted_at`, `deleted_reason` e `is_active` actualizados; historial conservado |
| CP-09 | Baja con préstamo activo y saldo > 0 | pgTAP | Rechazada con mensaje de RN-15 |
| CP-10 | Baja con préstamo activo saldado | pgTAP | Permitida |
| CP-11 | Baja con préstamo anulado | pgTAP | Permitida |
| CP-12 | Intento de restaurar una persona dada de baja | pgTAP | Rechazado (PA-03) |
| CP-13 | Edición de una persona dada de baja | pgTAP | Rechazada |
| CP-14 | `DELETE` directo sobre `people` | pgTAP / SQL | Error de permisos |
| CP-15 | Consulta de `people` con otro usuario | pgTAP / SQL | Solo filas propias |
| CP-16 | Búsqueda por nombre, documento y teléfono | Unitario / manual | Devuelve las coincidencias esperadas |
| CP-17 | Búsqueda sin resultados | Manual | Estado vacío con acción |
| CP-18 | Error de red al listar | Manual | Mensaje de error y botón "Reintentar" |
| CP-19 | Navegación por teclado en lista y diálogos | Manual | Foco visible y orden lógico |
| CP-20 | Vista móvil de la tabla | Manual | Columnas esenciales y sin desbordar la página |
| CP-21 | Email con formato inválido | Unitario / pgTAP | Rechazado por el formulario y por el `CHECK` |
| CP-22 | Teléfono con formato inválido | Unitario / pgTAP | Rechazado por el formulario y por el `CHECK` |
| CP-23 | Documento con menos o más de 8 dígitos | Unitario / pgTAP | Rechazado por el formulario y por el `CHECK` |
| CP-24 | Baja sin motivo | pgTAP / manual | Rechazada por el trigger (P0001); el `CHECK` de motivo actúa como red de seguridad y el formulario exige el motivo |
| CP-25 | Cambio manual de `is_active` que contradice `deleted_at` | pgTAP | Rechazado por el trigger (P0001); el `CHECK` de consistencia actúa como red de seguridad |

## Preguntas abiertas

_Todas las preguntas fueron resueltas por el usuario el 8 de noviembre de 2026. No quedan decisiones pendientes._

| ID | Pregunta | Decisión |
|---|---|---|
| PA-01 | ¿Qué significa `is_active` frente a `deleted_at`? | `is_active` es el reflejo de `deleted_at`: activa ⇔ `deleted_at is null`. No hay pausa separada en el MVP. |
| PA-02 | ¿La baja exige motivo? | Sí. Se añade `deleted_reason text null` y se exige un motivo no vacío al dar de baja. |
| PA-03 | ¿Se puede restaurar una persona dada de baja? | No en el MVP. La restauración queda fuera y el trigger la rechaza. |
| PA-04 | ¿Se puede editar el documento de una persona que ya tiene préstamos? | Sí, para corregir errores, respetando la unicidad de RN-16. |
| PA-05 | ¿Qué validación de email y teléfono se aplica? | También en la base de datos, con `CHECK`. Email estándar de hasta 254 caracteres; teléfono flexible de 6 a 20 caracteres y al menos 6 dígitos. |
| PA-06 | ¿Cómo se consultan las personas dadas de baja? | Filtro de estado con "Activas" (por defecto), "Dadas de baja" y "Todas"; las dadas de baja se muestran en modo lectura. |
| PA-07 | ¿El número de documento exige tipo? | Sí. Si hay número, el tipo es obligatorio y el número debe ser un DNI de 8 dígitos. |
