# Plan 002: People

## Enfoque técnico

La spec se implementa en dos bloques que se integran al final:

1. **Backend (`backend-supabase`):** dos migraciones nuevas (013 y 014) que refuerzan las reglas de personas en la base de datos y pruebas pgTAP. No se reescriben las migraciones 001 a 012.
2. **Frontend (`frontend`):** servicio y componentes de la funcionalidad Personas, con la pantalla placeholder reemplazada.

La autoridad de las reglas es la base de datos. El frontend solo valida para dar mejor experiencia y traduce errores.

## Cambios en base de datos (migraciones, RLS, funciones)

### Migración 013 — `20261109000013_013_people_rules.sql`

Contenido (decisiones PA-01 a PA-07 ya resueltas):

1. **Columna de motivo de baja (RN-15):**
   ```sql
   alter table public.people
     add column if not exists deleted_reason text null;
   ```
2. **Restricciones `CHECK`** (se añaden con `not valid` y luego `validate constraint` si hubiera filas previas):
   - `people_active_consistency`: `is_active = (deleted_at is null)`.
   - `people_deleted_reason_required`: `deleted_at is null or (deleted_reason is not null and btrim(deleted_reason) <> '')`.
   - `people_document_format`: `document_number is null or (document_type_id is not null and document_number ~ '^[0-9]{8}$')`.
   - `people_email_format`: `email is null or (length(btrim(email)) <= 254 and btrim(email) ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')`.
   - `people_phone_format`: `phone is null or (length(btrim(phone)) between 6 and 20 and btrim(phone) ~ '^\+?[0-9][0-9 ()\-]{5,19}$')`. La migración 014 refuerza esta restricción para exigir al menos 6 dígitos.
3. **Trigger de integridad de la fila:**
   - `before insert`: fuerza `owner_id = auth.uid()`, `deleted_at = null`, `deleted_reason = null`, `is_active = true`, `created_at = now()` y `updated_at = now()`.
   - `before update`: fuerza `owner_id = old.owner_id` (inmutable) y `updated_at = now()`.
   - Normaliza a `null` los textos vacíos y recorta espacios en nombres, documento, teléfono, email y dirección.
4. **Trigger de baja lógica (RN-15):**
   - Si `old.deleted_at is not null`, cualquier `UPDATE` falla con un mensaje claro.
   - Si `old.deleted_at is null` y `new.deleted_at is not null`:
     - Exige `deleted_reason` no vacío.
     - Comprueba que no exista un préstamo con `status = 'active'` y saldo mayor que 0:
       ```sql
       select 1
       from public.loans l
       left join lateral (
         select coalesce(sum(p.amount), 0) as paid
         from public.payments p
         where p.loan_id = l.id and p.status = 'active'
       ) s on true
       where l.owner_id = old.owner_id
         and l.person_id = old.id
         and l.status = 'active'
         and (l.amount + l.interest_amount - s.paid) > 0
       limit 1;
       ```
     - Fija `deleted_at = now()` e `is_active = false`.
   - Si `old.deleted_at is not null` y `new.deleted_at is null`, rechaza la restauración (PA-03).
   - Si se cambia `is_active` sin cambiar `deleted_at`, el `CHECK` de consistencia lo rechaza.
5. **Índice de listado:**
   ```sql
   create index if not exists people_list_idx
     on public.people (owner_id, last_name, first_name)
     where deleted_at is null;
   ```
6. **Permisos:** sin cambios respecto a la migración 012. No se añade política `DELETE`.

> Los `CHECK` se declaran `not valid` y se validan al final para no bloquear la migración si el proyecto de desarrollo ya tuviera filas; en un proyecto vacío se validan sin incidencias.

### Migración 014 — `20261109000014_014_people_phone_digits.sql`

Corrección derivada del QA (QA-01). La 013 validaba longitud y caracteres del teléfono, pero aceptaba valores como `+1 2345` con solo 5 dígitos. La 014 reemplaza `people_phone_format` como `not valid`, añade la comprobación `length(regexp_replace(btrim(phone), '[^0-9]', '', 'g')) >= 6` y la valida al final. No reescribe datos ni modifica las migraciones anteriores.

### Pruebas pgTAP — `supabase/tests/people.sql`

Cubren, como mínimo, CP-01, CP-03 a CP-15 y CP-21 a CP-25:

- Alta con y sin documento.
- Unicidad del documento, incluido tipo nulo.
- Reutilización del documento tras la baja.
- Baja permitida, bloqueada por saldo y bloqueada con préstamo vigente.
- Baja de una persona cuyos préstamos están saldados o anulados.
- Baja sin motivo.
- Inmutabilidad de la persona dada de baja.
- Restauración rechazada.
- Formatos inválidos de email, teléfono (incluido un teléfono con menos de 6 dígitos) y documento.
- Inconsistencia entre `is_active` y `deleted_at`.
- `DELETE` sin privilegios.
- Aislamiento por usuario.

Se ejecutan contra el proyecto de desarrollo con `psql` o pegando el archivo completo en el SQL Editor (no usa metacomandos de `psql`). No se usan datos reales. El archivo tiene `plan(34)`.

### Tipos

Tras aplicar la migración, regenerar los tipos de Supabase si el proyecto usa `database.types.ts`. Si no existe todavía, la spec deja el tipo manual `Person` alineado con el esquema y anota la deuda de generación automática.

## Cambios en frontend (componentes, servicios, rutas)

### Modelo — `person.model.ts`

```ts
export interface Person {
  id: string;
  first_name: string;
  last_name: string;
  document_type_id: string | null;
  document_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  deleted_at: string | null;
  deleted_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonInput {
  first_name: string;
  last_name: string;
  document_type_id: string | null;
  document_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

export interface PersonFilters {
  search: string;
  status: 'active' | 'inactive' | 'all';
  page: number;
  pageSize: number;
}
```

### Servicio — `people.service.ts`

- `list(filters): Promise<{ rows: Person[]; total: number }>`:
  - `from('people').select(..., { count: 'exact' })`.
  - Filtro por estado: `deleted_at is null`, `deleted_at is not null` o sin filtro.
  - Búsqueda con `.or()` sobre `first_name`, `last_name`, `document_number` y `phone`.
  - El texto se sanea: se recortan espacios y se eliminan caracteres que rompen la sintaxis de PostgREST (`,`, `(`, `)`, `*`).
  - Orden `last_name`, `first_name`; rango según página.
- `getById(id)`: detalle completo.
- `create(input)`: normaliza cadenas vacías a `null` y recorta espacios.
- `update(id, input)`: misma normalización.
- `deactivate(id, reason)`: actualiza `deleted_at`, `is_active = false` y `deleted_reason` con el motivo.
- `listDocumentTypes()`: lee `catalogs` con `type = 'document_type'`, `is_active = true` y orden por `sort_order`.
- Traducción de errores:
  - `23505` en el índice de documento → "Ya existe una persona con ese documento."
  - `23514` por formato → mensaje del campo correspondiente, sin repetir el valor introducido.
  - Error de RN-15 → mensaje de la base de datos, ya redactado sin datos sensibles.
  - Resto → "No se pudo guardar la persona. Inténtalo de nuevo."

### Componentes

| Archivo | Responsabilidad |
|---|---|
| `people.component.ts` | Estado del listado, búsqueda con retardo, filtros, paginación, apertura de diálogos y toasts |
| `person-form-dialog.component.ts` | Formulario reactivo tipado para alta y edición |
| `person-detail-dialog.component.ts` | Vista de lectura y acciones |
| `person-deactivate-dialog.component.ts` | Confirmación y motivo de baja |

- Estado con señales: `rows`, `total`, `loading`, `error`, `filters`, `selectedPerson`.
- `p-table` en modo servidor (`[lazy]="true"`, `[totalRecords]`, `(onLazyLoad)`).
- Formulario reactivo tipado con `FormGroup` y `FormControl`; sin `any`.
- Se reutiliza el formulario para alta y edición; el título y el botón cambian según el modo.
- Validadores del formulario alineados con los `CHECK`: email, teléfono (6 a 20 caracteres y al menos 6 dígitos), DNI de 8 dígitos, tipo obligatorio si hay número y motivo de baja obligatorio.
- El listado ordena por `last_name`, `first_name` e `id` como desempate estable de la paginación.
- Las mutaciones comprueban que la fila afectada exista; si RLS o una baja previa la ocultan, se muestra un error en lugar de un éxito falso.
- El diálogo de alta/edición no se puede cerrar mientras guarda y enfoca el primer campo inválido al enviar.
- La fecha de baja se muestra con `DatePipe` y el locale `es-PE`, sin formatos escritos a mano.
- PrimeNG se configura con traducciones al español para etiquetas ARIA y textos internos.
- Los diálogos usan `p-dialog`, `p-inputtext`, `p-select`, `p-textarea`, `p-button` y `p-toast`.
- No se recalculan saldos ni estados financieros.

### Rutas

Se mantiene `/people` con carga diferida. No se añade una ruta de detalle en esta spec; el detalle se muestra en diálogo. La spec 003 podrá enlazar desde cada persona a sus préstamos.

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| El cliente puede intentar `UPDATE` directo de `deleted_at` saltándose la interfaz | El trigger de la base de datos aplica RN-15 sin importar el origen de la escritura. |
| Diferencias entre `is_active` y `deleted_at` | El `CHECK` de consistencia y el trigger mantienen `is_active = (deleted_at is null)`; los filtros usan `deleted_at`. |
| Documento sensible en logs o mensajes | Los errores se redactan sin el número; no se usa `console.log` con filas de `people`. |
| Búsqueda con caracteres especiales rompe PostgREST | Saneamiento del texto antes de construir `.or()`. |
| Personas dadas de baja siguen referenciadas por préstamos | No hay borrado físico; el detalle del préstamo seguirá mostrando a la persona. |
| Pruebas pgTAP inexistentes hasta ahora | Se crea `supabase/tests/people.sql` y se documenta su ejecución en `supabase/README.md`. |
| Regeneración de tipos no disponible | Se usa un tipo manual alineado y se anota la deuda. |
