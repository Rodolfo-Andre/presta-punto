# Spec 006: Catálogos

**Estado:** Hecha (aprobada el 2026-12-05, cerrada el 2026-12-06)

## Descripción del requerimiento

La pantalla **Catálogos** existe en la navegación, pero su contenido es un placeholder. La base de datos ya tiene la tabla `catalogs` con los catálogos del sistema (`PEN`, `free_payment`, `single_payment` y `DNI`) y soporte para catálogos propios. El prestamista necesita un mantenimiento genérico de catálogos: registrar, actualizar y desactivar registros de cualquier tipo, con una tabla única y filtro por tipo. Los tipos deben poder crecer sin rediseñar la pantalla ni el esquema, y cada tipo aporta sus propios metadatos (por ejemplo, el símbolo de una moneda o la longitud de un documento). Los catálogos del sistema son de solo lectura.

## Objetivo

Centralizar el mantenimiento de los desplegables que alimentan personas y préstamos, con validaciones en la base de datos, sin borrar historial, sin hardcodear los tipos en el frontend y sin romper las reglas financieras del MVP.

## Alcance

### Incluye

- Pantalla única con tabla, búsqueda, orden, paginación y filtro por tipo.
- Listado de todos los catálogos visibles (sistema y propios) con nombre, código, tipo, orden, estado, origen y detalle de metadatos.
- Alta, edición y activación/desactivación de catálogos propios de cualquier tipo activo.
- Tipos de catálogo administrados en la tabla `catalog_types`; añadir un tipo nuevo es una fila más el desarrollo que lo consume.
- Catálogos del sistema en solo lectura.
- Metadatos por tipo:
  - **Moneda:** símbolo (`metadata.symbol`) y código ISO 4217 de 3 letras.
  - **Tipo de documento:** longitud (`metadata.length`) y si es numérico (`metadata.numeric`).
  - **Modalidad de pago:** sin metadatos obligatorios.
  - **Tipos futuros:** el desarrollo que los incorpora define sus campos.
- Validación de personas basada en los metadatos del tipo de documento (RN-16 actualizada).
- Selector de moneda en el formulario de préstamo con las monedas activas (PA-01 actualizada).
- Bloqueo de desactivación cuando el catálogo está en uso, con mensaje claro.
- Estados de carga, vacío, error y «Reintentar»; accesibilidad y móvil.
- Cobertura pgTAP, unitaria y e2e.

### No incluye

- Borrado físico de catálogos.
- Edición o desactivación de catálogos del sistema.
- Cambiar el tipo o el código de un catálogo después del alta.
- Administrar la lista de tipos desde la interfaz: `catalog_types` se mantiene con migraciones/seed y cada tipo nuevo se acompaña de su desarrollo.
- Administración de estados financieros: son valores fijos con lógica en la base de datos (ADR 0003).
- Traducciones o multiidioma.
- Historial de cambios o auditoría detallada de catálogos.

## Reglas de negocio

| Regla | Aplicación |
|---|---|
| RN-06 | Cada préstamo tiene una sola moneda y los totales se muestran por moneda. Se pueden crear monedas ISO 4217; el dashboard y los reportes ya se calculan por moneda. |
| RN-16 (actualizada) | El documento de identidad es opcional. Si se registra, el tipo es obligatorio y el número se valida con la longitud y numericidad del tipo. `DNI` exige 8 dígitos numéricos. Sigue siendo único por usuario y tipo entre las personas no eliminadas. |
| RN-23 | La modalidad de pago es informativa: no altera el vencimiento ni limita la cantidad de pagos. Las modalidades propias heredan ese carácter. |
| RN-24 (nueva) | Los catálogos no se borran: se desactivan. No se puede desactivar un catálogo en uso por préstamos o personas. Los catálogos del sistema son de solo lectura. |
| ADR 0003 | `catalogs` guarda desplegables informativos; los estados con lógica financiera son valores fijos `CHECK`. |
| ADR 0010 (nueva) | Los tipos de catálogo viven en `catalog_types` y los campos específicos de cada tipo viven en `catalogs.metadata`. Añadir un tipo es una fila más el desarrollo que lo consume. |
| PA-01 (actualizada) | `PEN` sigue siendo la moneda del sistema; se pueden crear otras monedas ISO 4217. |
| PA-02 (actualizada) | `DNI` sigue siendo el tipo de documento del sistema; se pueden crear otros tipos con su longitud y numericidad. |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | La pantalla muestra una tabla única con todos los catálogos visibles, un buscador por nombre o código y un filtro por tipo con la opción «Todos». |
| RF-02 | Cada fila muestra nombre, código, tipo, orden, estado (Activo / Inactivo), origen (Sistema / Propio) y un detalle de metadatos según el tipo. |
| RF-03 | Los catálogos del sistema se muestran en solo lectura, sin acciones de edición, desactivación ni borrado. |
| RF-04 | El usuario puede crear un catálogo propio eligiendo un tipo activo, un código, un nombre, un orden, un estado inicial y los metadatos del tipo. |
| RF-05 | El usuario puede editar el nombre, el orden, el estado y los metadatos de un catálogo propio; el tipo y el código no cambian. |
| RF-06 | El usuario puede desactivar y reactivar un catálogo propio. Nunca se borra físicamente. |
| RF-07 | Antes de desactivar, el sistema comprueba el uso. Si el catálogo está en uso, muestra cuántos préstamos y personas lo referencian y no permite la acción. |
| RF-08 | Los formularios de personas y préstamos siguen mostrando solo catálogos activos. Un catálogo en uso no se puede desactivar, así que los registros existentes siempre conservan una referencia activa. |
| RF-09 | El código es único por tipo y propietario, no puede coincidir (sin distinguir mayúsculas) con un catálogo del sistema del mismo tipo y cumple el formato definido. |
| RF-10 | Las monedas usan códigos ISO 4217 de 3 letras y un símbolo obligatorio en `metadata.symbol`. El formulario de préstamo permite elegir entre las monedas activas. |
| RF-11 | Los tipos de documento usan `metadata.length` (1–30) y `metadata.numeric`. La validación del número de documento en personas usa esos metadatos. |
| RF-12 | La pantalla implementa esqueleto, vacío, error y «Reintentar»; las operaciones muestran progreso y un aviso de éxito o error. |
| RF-13 | La pantalla funciona en móvil sin desbordar la página y es operable con teclado. |
| RF-14 | La base de datos es la autoridad de validación; el frontend solo anticipa errores de experiencia de usuario. |
| RF-15 | La lista de tipos se obtiene de `catalog_types`; el frontend no hardcodea los tres tipos actuales. |

## Requerimientos no funcionales

- TypeScript estricto, sin `any`; modelos centralizados en el feature de catálogos.
- RLS: cada usuario ve los catálogos del sistema y los propios; no puede modificar los del sistema ni los de otro usuario.
- Sin secretos ni datos sensibles en logs, errores o mensajes de la interfaz.
- Validaciones y restricciones en la base de datos, no solo en el formulario.
- Interfaz según `docs/UI_GUIDELINES.md`: tablas, formularios, acciones reversibles, estados de pantalla y accesibilidad.
- Sin nuevas dependencias de frontend.
- Rendimiento suficiente con el volumen de catálogos del MVP; la búsqueda y el filtro se resuelven en el cliente.

## Modelo de datos involucrado

### Nueva tabla `catalog_types`

| Columna | Tipo | Notas |
|---|---|---|
| code | text PK | Identificador estable del tipo (`currency`, `payment_modality`, `document_type`). |
| name | text | Nombre visible («Moneda», «Modalidad de pago», «Tipo de documento»). |
| description | text null | Texto breve para la interfaz. |
| sort_order | integer | Orden del filtro y del formulario. |
| is_active | boolean | Los tipos inactivos no se ofrecen para altas nuevas. |
| created_at, updated_at | timestamptz | Auditoría. |

Seed inicial: `currency`, `payment_modality` y `document_type`. RLS: lectura para `authenticated`; sin escritura para usuarios (se mantiene por migraciones/seed).

### Tabla `catalogs`

| Columna | Uso en el módulo |
|---|---|
| id | Identificador; no se muestra. |
| owner_id | `null` = sistema; `auth.uid()` = propio. Se añade `default auth.uid()` para las altas del usuario. |
| type | FK a `catalog_types(code)`; reemplaza el `CHECK` fijo actual. |
| code | Código estable; inmutable después del alta. |
| name | Texto visible y editable. |
| sort_order | Orden en los desplegables; editable. |
| is_active | Activo/Inactivo; se oculta de los formularios sin borrar. |
| is_system | Distingue sistema de propio; inmutable. |
| metadata | Campos específicos del tipo. |
| created_at, updated_at | Auditoría; `updated_at` se actualiza en cada cambio. |

Metadatos por tipo:

| Tipo | Metadatos | Validación |
|---|---|---|
| `currency` | `{ "symbol": "S/" }` | `symbol` obligatorio, no vacío; `code` ISO 4217 de 3 letras, en mayúsculas. |
| `document_type` | `{ "length": 8, "numeric": true }` | `length` entero 1–30; `numeric` booleano. |
| `payment_modality` | `{}` | Sin claves obligatorias. |
| Tipos futuros | Definidos por su desarrollo | `metadata` debe ser un objeto JSON. |

Restricciones existentes que se reutilizan:

- `unique nulls not distinct (type, code, owner_id)`.
- `unique (id, type)` para las claves foráneas compuestas.
- `check ((is_system = true and owner_id is null) or (is_system = false and owner_id is not null))`.
- Claves foráneas de `loans` y `people` con `on delete restrict`.

### RLS y permisos

- `catalogs`: se mantienen las políticas de lectura y escritura propias; se retira el borrado físico (`revoke delete` y `drop policy "catalogs_delete_policy"`).
- `catalog_types`: `select` para `authenticated`; sin escritura para usuarios.
- `get_catalog_usage`: `execute` para `authenticated`; sin acceso para `anon`.
- `anon` sigue sin acceso a datos.

### Funciones y triggers

- `get_catalog_usage(p_catalog_id uuid)` devuelve `loans_count`, `people_count` y `total_count` para el catálogo, respetando RLS. `security invoker`, `stable`, `set search_path = ''`.
- `fn_catalogs_enforce_rules()` y `trg_catalogs_enforce_rules` `before insert or update`: normalizan, validan el tipo y los metadatos, bloquean cambios de tipo/código/propietario/origen y bloquean la desactivación en uso.
- `fn_people_validate_document_format()` y `trg_people_validate_document_format`: validan el número de documento con `metadata.length` y `metadata.numeric` del tipo elegido. Reemplazan el `CHECK people_document_format` de 8 dígitos fijos.

### Migración propuesta

- Nueva migración `019` (sin modificar las anteriores) con la tabla `catalog_types`, el cambio de FK de `catalogs.type`, los triggers, la función de uso, los permisos y la actualización de los metadatos del `DNI` del sistema.
- Sin tablas adicionales ni cambios en las vistas de reportes.

## Diseño técnico

### Backend

- Migración `20261205000019_019_catalogs_rules.sql`:
  1. Crear `catalog_types` con RLS y seed de los tres tipos actuales.
  2. Eliminar el `CHECK catalogs_type_check` y añadir la FK `catalogs_type_fk` a `catalog_types(code)`.
  3. Añadir `default auth.uid()` a `catalogs.owner_id`.
  4. Actualizar los metadatos del `DNI` del sistema a `{"length": 8, "numeric": true}`.
  5. Crear `get_catalog_usage`.
  6. Crear `fn_catalogs_enforce_rules` y su trigger:
     - `btrim` de `code` y `name`; mayúsculas para monedas.
     - Formato de código `^[A-Za-z0-9_]{2,40}$`; monedas `^[A-Z]{3}$`.
     - Tipo existente y activo en `catalog_types`.
     - Metadatos válidos según el tipo.
     - Colisión de código sin distinguir mayúsculas contra el sistema y los propios (solo en altas propias; los seeds del sistema usan `on conflict`).
     - En edición: inmutabilidad de `type`, `code`, `owner_id` e `is_system`; `updated_at = now()`.
     - En desactivación: consultar `get_catalog_usage`; si hay referencias, lanzar excepción con mensaje claro.
  7. Retirar `people_document_format`; crear el trigger de validación por metadatos y comprobar las filas existentes.
  8. `revoke delete on table public.catalogs from authenticated` y `drop policy "catalogs_delete_policy"`.
  9. `notify pgrst, 'reload schema'`.
- Pruebas pgTAP en `supabase/tests/catalogs.sql` con usuarios sintéticos, `set_config('request.jwt.claims', ...)` y `plan(N)`.

### Frontend

```
web/src/app/features/catalogs/
  catalog.model.ts                    ← tipos, catálogos, metadatos, uso y entradas
  catalogs.service.ts                 ← listado, alta, edición, uso y traducción de errores
  catalogs.component.ts               ← tabla única, búsqueda, filtro y acciones
  catalog-form-dialog.component.ts    ← alta y edición con campos por tipo
  catalog-status-dialog.component.ts  ← confirmación y bloqueo por uso
```

- La ruta `/catalogs` ya existe en `app.routes.ts`; se reemplaza el placeholder.
- El servicio usa la tabla `catalogs`, `catalog_types` y la RPC `get_catalog_usage`; no hay RPC de escritura.
- El componente carga tipos y catálogos en paralelo, resuelve el nombre del tipo y aplica búsqueda, filtro y orden en el cliente.
- El formulario fija el tipo y el código en modo edición; los campos de metadatos dependen del tipo:
  - Moneda: símbolo.
  - Tipo de documento: longitud y «Solo números».
  - Modalidad de pago: sin campos extra.
  - Tipos futuros: solo campos genéricos hasta que su desarrollo añada los específicos.
- El diálogo de estado consulta `get_catalog_usage` antes de desactivar; si hay uso, muestra el mensaje y no permite continuar. La base de datos vuelve a validar.
- El formulario de préstamo cambia la moneda de solo lectura por un `p-select` de monedas activas; en alta usa `PEN` si está disponible y, si no, la primera moneda activa.
- El formulario de personas valida el número con los metadatos del tipo seleccionado y muestra un mensaje dinámico; el `inputmode` y el `maxlength` se ajustan al tipo.
- `formatCurrency` se refuerza con un respaldo si `Intl.NumberFormat` no reconoce un código, para no romper la interfaz.
- El formulario de préstamo y el de personas mantienen el patrón de diálogos existente.

### Estados y accesibilidad

- Esqueleto, vacío, error y «Reintentar» en la pantalla.
- Tabla con encabezados asociados, orden por columna y búsqueda con etiqueta.
- Filtro de tipo con etiqueta y opción «Todos».
- Etiquetas de estado y origen con texto e icono, no solo color.
- Diálogos con título, foco inicial, cierre por teclado y errores debajo del campo.
- Avisos de éxito y error con `aria-live`.
- Móvil: columnas reducidas (Nombre, Estado, Origen y Acciones) y acciones en menú; sin desbordamiento horizontal.

### Pruebas

- Unitarias: `catalogs.service.spec.ts`, `catalog-form.validators.spec.ts` (si se extraen validadores) y `catalogs.component.spec.ts`.
- e2e: `web/e2e/catalogs.spec.ts` con CP-86 a CP-89, CP-91, CP-95, CP-96, CP-99 y CP-100.
- pgTAP: `supabase/tests/catalogs.sql` con CP-86 a CP-94 y CP-96 a CP-99.
- QA MCP: capturas de la tabla, el formulario por tipo, el bloqueo por uso y la vista móvil en `.playwright-mcp/qa-006/`.

## Interfaz

- **Cabecera:** título «Catálogos» y descripción breve; botón primario «Nuevo catálogo».
- **Filtros:** buscador por nombre o código y selector de tipo con «Todos»; botón «Limpiar filtros» cuando haya filtros activos.
- **Tabla:** columnas Nombre, Código, Tipo, Orden, Estado, Origen, Detalle y Acciones. Orden por defecto: tipo, orden y nombre. Paginación si supera 10 filas.
- **Origen:** etiqueta «Sistema» o «Propio». Los del sistema muestran un candado con `aria-label` y no tienen acciones.
- **Acciones:** menú de fila con «Editar» y «Desactivar»/«Activar» para los propios.
- **Detalle:** símbolo para monedas; «8 dígitos» o «9 alfanumérico» para tipos de documento; «—» para modalidades y tipos futuros sin detalle.
- **Formulario:** tipo (solo alta), código (solo alta), nombre, orden, estado y metadatos del tipo; validación al salir y al enviar.
- **Estado:** diálogo de confirmación. Si el catálogo está en uso, muestra «No se puede desactivar: está en uso por X préstamos y Y personas» y solo permite cerrar.
- **Estados:** esqueleto con la forma de la tabla; vacío con el botón de alta o «Limpiar filtros»; error con «Reintentar».
- **Móvil:** tabla con scroll controlado o columnas reducidas; filtros apilados; diálogo a ancho completo.

## Criterios de aceptación

### CA-01: Catálogos del sistema visibles
**Dado** el usuario autenticado,
**Cuando** abre Catálogos,
**Entonces** ve `PEN`, `free_payment`, `single_payment` y `DNI` con origen Sistema y sin acciones de edición.

### CA-02: Alta de catálogo propio
**Dado** un usuario en Catálogos,
**Cuando** crea un catálogo de un tipo activo con datos válidos,
**Entonces** la fila aparece como Propia y el catálogo queda disponible en los formularios si está activo.

### CA-03: Edición de catálogo propio
**Dado** un catálogo propio,
**Cuando** se cambian nombre, orden, estado o metadatos,
**Entonces** el cambio se guarda y el tipo y el código permanecen iguales.

### CA-04: Desactivación y reactivación
**Dado** un catálogo propio sin uso,
**Cuando** se desactiva,
**Entonces** deja de ofrecerse en formularios nuevos, se conserva en el listado y puede reactivarse.

### CA-05: Bloqueo por uso
**Dado** un catálogo propio referenciado por préstamos o personas,
**Cuando** se intenta desactivar,
**Entonces** la interfaz muestra el uso y la base de datos rechaza la operación.

### CA-06: Catálogos del sistema inmutables
**Dado** un catálogo del sistema,
**Cuando** se intenta editar, desactivar o borrar por API,
**Entonces** la base de datos lo rechaza.

### CA-07: Código válido y único
**Dado** un alta o edición de catálogo propio,
**Cuando** el código no cumple el formato, se repite en el mismo tipo o coincide con uno del sistema,
**Entonces** la base de datos rechaza la operación con un mensaje claro.

### CA-08: Sin borrado físico
**Dado** un catálogo propio en uso o no,
**Cuando** se intenta borrar,
**Entonces** la operación no está permitida; solo se desactiva.

### CA-09: Aislamiento por usuario
**Dado** dos usuarios con catálogos propios,
**Cuando** cada uno abre Catálogos,
**Entonces** solo ve los del sistema y los suyos, y no puede modificar los del otro.

### CA-10: Metadatos por tipo
**Dado** un catálogo de moneda o de tipo de documento,
**Cuando** se guarda,
**Entonces** los metadatos obligatorios del tipo están presentes y son válidos.

### CA-11: Validación de personas por tipo
**Dado** un tipo de documento con longitud y numericidad,
**Cuando** se registra una persona con ese tipo,
**Entonces** el número se valida con esos metadatos en la base de datos y en el formulario.

### CA-12: Moneda en préstamos
**Dado** una moneda propia activa,
**Cuando** se registra un préstamo,
**Entonces** el formulario permite elegirla y los importes se muestran con su código.

### CA-13: Estados de pantalla
**Dado** que la consulta tarda o falla,
**Cuando** se abre Catálogos,
**Entonces** se muestra esqueleto o error con «Reintentar» y se recupera al reintentar.

### CA-14: Móvil y accesibilidad
**Dado** un viewport de 375 px,
**Cuando** se usa Catálogos,
**Entonces** no hay desbordamiento horizontal, los filtros y acciones son operables con teclado y los avisos se anuncian.

## Casos de prueba

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| CP-86 | Listado de catálogos del sistema | pgTAP / e2e | Se ven los cuatro catálogos con origen Sistema |
| CP-87 | Alta de catálogo propio por tipo | pgTAP / e2e | Se crean moneda, modalidad y tipo de documento con `owner_id`, `is_system = false` y metadatos |
| CP-88 | Edición de catálogo propio | pgTAP / e2e | Cambian nombre, orden, estado y metadatos; tipo y código no |
| CP-89 | Desactivar y reactivar sin uso | pgTAP / e2e | `is_active` cambia y el catálogo puede reactivarse |
| CP-90 | Catálogos del sistema inmutables | pgTAP | Update y delete rechazados por RLS y trigger |
| CP-91 | Código válido, único y sin colisión con el sistema | pgTAP / e2e | Altas inválidas rechazadas con mensaje |
| CP-92 | Tipo, código, propietario y origen inmutables | pgTAP | Update rechazado por el trigger |
| CP-93 | Sin borrado físico | pgTAP | `delete` sin privilegio y política retirada |
| CP-94 | Aislamiento por usuario | pgTAP | Cada usuario ve sistema + propios y no modifica los ajenos |
| CP-95 | Carga, vacío, error, búsqueda, filtro, móvil y accesibilidad | e2e / manual | Estados correctos, sin desbordamiento y con foco visible |
| CP-96 | Bloqueo de desactivación en uso | pgTAP / e2e | La interfaz muestra el uso y la base de datos rechaza la desactivación |
| CP-97 | `catalog_types` y crecimiento de tipos | pgTAP | Los tipos se leen de la tabla; un tipo inactivo no permite altas |
| CP-98 | Metadatos por tipo | pgTAP | Símbolo de moneda y longitud/numericidad del documento obligatorios y validados |
| CP-99 | Validación de personas según el tipo | pgTAP / e2e | DNI de 8 dígitos y tipo propio con su longitud/numericidad |
| CP-100 | Moneda en préstamos y formato de importes | e2e | El préstamo usa la moneda elegida y los importes se muestran con su código |

## Decisiones adoptadas

Respondidas el 2026-12-05.

| ID | Pregunta | Decisión |
|---|---|---|
| P-01 | ¿Qué alcance tiene el módulo? | Mantenimiento genérico: registrar, actualizar y desactivar catálogos propios de cualquier tipo; no limitado a los tres tipos actuales. |
| P-02 | ¿Cómo se da de baja un catálogo propio? | Desactivar (`is_active = false`), nunca borrar; se puede reactivar. |
| P-03 | ¿Cómo se define el código? | Manual e inmutable, con formato `^[A-Za-z0-9_]{2,40}$`; las monedas usan ISO 4217 en mayúsculas. |
| P-04 | ¿Se puede desactivar un catálogo en uso? | No; se muestra un mensaje con el uso y la base de datos rechaza la operación. |
| P-05 | ¿Cómo se organiza la pantalla? | Tabla única con filtro por tipo, búsqueda, orden y paginación. |
| P-06 | ¿Cómo crece la lista de tipos? | Tabla `catalog_types`; añadir un tipo es una fila más el desarrollo que lo consume. |
| P-07 | ¿Cómo se validan las monedas? | Código ISO 4217 de 3 letras y símbolo en `metadata.symbol`; el formulario de préstamo elige entre las monedas activas. |
| P-08 | ¿Cómo se validan los tipos de documento? | Longitud y numericidad en `metadata`; la validación de personas usa esos campos. |
| P-09 | ¿Los catálogos del sistema se editan? | No; son de solo lectura. |

## Preguntas abiertas

Ninguna. La spec y el plan fueron aprobados el 2026-12-05. Antes de implementar se actualizan `docs/BUSINESS_RULES.md`, `docs/DATA_MODEL.md`, `docs/UI_GUIDELINES.md` y se registra la ADR 0010.
