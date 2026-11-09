# Plan 001: Auth Base

## Enfoque técnico

La implementación se divide en dos bloques paralelos que se coordinan al final:

1. **Backend (agente `backend-supabase`):** migraciones SQL en `supabase/migrations/` que crean el esquema, el RLS, las funciones y el seed. Se aplican con `psql` contra el proyecto de Supabase en la nube.
2. **Frontend (agente `frontend`):** scaffolding del workspace Angular y los componentes base. No depende del backend para su estructura inicial, pero sí necesita las variables de entorno de Supabase (URL y anon key).

Los bloques son independientes hasta la prueba de integración (CP-01 a CP-10).

---

## Cambios en base de datos (migraciones, RLS, funciones)

Todas las migraciones van en `supabase/migrations/` con el prefijo de timestamp `YYYYMMDDHHMMSS`.

### Migración 001 — Función utilitaria `today()`

```sql
-- Función que devuelve la fecha actual en la zona horaria de negocio (America/Lima).
-- Se crea antes que cualquier tabla porque v_loan_balances la referencia.
create or replace function today()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone 'America/Lima')::date;
$$;
```

### Migración 002 — Tabla `catalogs`

Columnas, restricciones y política RLS según `docs/DATA_MODEL.md` sección 3.1 y sección 8.

Restricciones clave:
- `unique nulls not distinct (type, code, owner_id)`
- `unique (id, type)` — usada en FK compuestas de otras tablas.
- RLS: lectura `owner_id is null or owner_id = (select auth.uid())`; escritura solo filas propias con `is_system = false`.

### Migración 003 — Tabla `people`

Columnas y restricciones según `docs/DATA_MODEL.md` sección 3.2.

Restricciones clave:
- Único parcial de documento (RN-16), declarado como índice porque una constraint no admite `WHERE`:
  ```sql
  create unique index people_document_unique
    on people (owner_id, document_type_id, document_number)
    nulls not distinct
    where document_number is not null and deleted_at is null;
  ```
  `nulls not distinct` es obligatorio: sin él, dos personas con `document_type_id` nulo y el mismo número no colisionan. El predicado `document_number is not null` permite varias personas sin documento.
- FK compuesta: `(document_type_id, document_type_catalog_type) → catalogs(id, type)` con `document_type_catalog_type text not null default 'document_type' check (document_type_catalog_type = 'document_type')`.
- RLS: `owner_id = (select auth.uid())` para lectura y escritura; sin `DELETE` (baja lógica, RN-15).

### Migración 004 — Tabla `loans`

Columnas y restricciones según `docs/DATA_MODEL.md` sección 3.3.

Restricciones clave:
- `interest_amount` como columna generada: `generated always as (round(amount * interest_rate / 100, 2)) stored`.
- `check (due_date >= disbursement_date)`.
- `check (interest_type = 'fixed')`.
- `check (amount > 0)`.
- `check (interest_rate between 0 and 100)`.
- FK compuesta para `currency_id` (tipo `currency`) y `payment_modality_id` (tipo `payment_modality`).
- RLS: `owner_id = (select auth.uid())` para lectura y escritura; sin `DELETE` (anulación vía `void_loan`, RN-14).

### Migración 005 — Tabla `payments` y trigger de protección

Columnas según `docs/DATA_MODEL.md` sección 3.4.

Incluye:
- Trigger `trg_payments_no_edit` que rechaza cualquier `UPDATE` que modifique columnas distintas a `status`, `void_reason` y `voided_at`.
- `REVOKE INSERT, UPDATE, DELETE ON payments FROM authenticated` (RN-10).
- RLS: lectura `owner_id = (select auth.uid())`; escritura solo vía funciones RPC.

### Migración 006 — Índices

Según `docs/DATA_MODEL.md` sección 9:
- `create index on people (owner_id)`.
- Unique parcial ya creado en migración 003.
- `create index on loans (owner_id, person_id)`.
- `create index on loans (owner_id, due_date) where status = 'active'`.
- `create index on payments (loan_id) where status = 'active'`.
- `create index on catalogs (type, is_active, sort_order)`.

### Migración 007 — Vista `v_loan_balances`

SQL exacto de `docs/DATA_MODEL.md` sección 5, con `security_invoker = true`.

### Migración 008 — Vista `v_loan_movements`

SQL de `docs/DATA_MODEL.md` sección 6.

### Migración 009 — Funciones RPC (firma completa)

Crear `register_payment`, `void_payment` y `void_loan` como `security definer` con `search_path = ''` y comprobación explícita de `auth.uid()`. La implementación completa de la lógica de negocio va en las specs 003 y 004; aquí se establece la firma y el control de acceso base.

### Migración 010 — Seed de catálogos de sistema

> **Nota:** PA-01 y PA-02 están resueltas (solo PEN y solo DNI). El seed inserta exactamente 4 registros.

Inserta los registros con `is_system = true`, `owner_id = null`:

| type | code | name | sort_order | metadata |
|---|---|---|---|---|
| currency | PEN | Sol peruano | 1 | `{"symbol": "S/"}` |
| payment_modality | free_payment | Pago libre | 1 | `{}` |
| payment_modality | single_payment | Pago único | 2 | `{}` |
| document_type | DNI | DNI | 1 | `{}` |

---

## Cambios en frontend (componentes, servicios, rutas)

### Paso 1 — Scaffolding con Angular CLI

```
ng new web --routing=false --style=css --standalone --strict
```

Configuración posterior:
- Instalar `@supabase/supabase-js`, `primeng@22.1.4` (versión comunitaria open source sin requerimiento de licencia comercial LTS), `primeicons`, `tailwindcss`, `tailwindcss-primeui`.
- Configurar análisis estático con `angular-eslint` (`npm run lint`) y formato con `prettier` (`npm run format`).
- Configurar `styles.css` con el orden de capas: `@layer theme, base, primeng, components, utilities` (`primeng` antes de `components` y `utilities`).
- Registrar preset Aura con color primario azul en `app.config.ts`.
- Agregar fuentes Inter autoalojadas en `public/fonts/` y referenciarlas en `styles.css`.
- Registrar `LOCALE_ID` como `es-PE` en `app.config.ts`.
- Añadir `lang="es"` en `index.html`.
- Añadir `environment.ts` a `.gitignore`; versionar `environment.production.ts` con placeholders.

### Paso 2 — SupabaseService

Archivo: `src/app/core/supabase/supabase.service.ts`

- `@Injectable({ providedIn: 'root' })`.
- Crea el cliente con `createClient(environment.supabaseUrl, environment.supabaseAnonKey)`.
- Expone el cliente como propiedad pública `client`.

### Paso 3 — AuthService

Archivo: `src/app/core/auth/auth.service.ts`

- `session = signal<Session | null>(null)`
- `isAuthenticated = computed(() => this.session() !== null)`
- En la construcción: llama a `supabase.client.auth.getSession()` y suscribe a `onAuthStateChange`.
- `signIn(email, password)`: llama a `signInWithPassword`; en error retorna el mensaje.
- `signOut()`: llama a `signOut` y navega a `/login`.

### Paso 4 — AuthGuard

Archivo: `src/app/core/auth/auth.guard.ts`

- `CanActivateFn` que usa `inject(AuthService).isAuthenticated()`.
- Si es `false`, usa `inject(Router).createUrlTree(['/login'])`.

### Paso 5 — Rutas (`app.routes.ts`)

```typescript
export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: AppLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'loans', loadComponent: () => import('./features/loans/loans.component').then(m => m.LoansComponent) },
      { path: 'people', loadComponent: () => import('./features/people/people.component').then(m => m.PeopleComponent) },
      { path: 'reports', loadComponent: () => import('./features/reports/reports.component').then(m => m.ReportsComponent) },
      { path: 'catalogs', loadComponent: () => import('./features/catalogs/catalogs.component').then(m => m.CatalogsComponent) },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
```

### Paso 6 — Layout components

- `AppLayoutComponent`: flex container, llama a `AppSidebarComponent` y `AppTopbarComponent`.
- `AppSidebarComponent`: lista de ítems de navegación con `RouterLink` y `RouterLinkActive`.
- `AppTopbarComponent`: muestra email del usuario, botón "Cerrar sesión", y botón hamburguesa en móvil.

### Paso 7 — LoginComponent

- Formulario reactivo tipado con campos `email` (required, email) y `password` (required).
- Signal `isLoading = signal(false)` y `errorMessage = signal<string | null>(null)`.
- En submit: deshabilitar botón, llamar a `AuthService.signIn`, manejar error.

### Paso 8 — Componentes placeholder

Componentes mínimos en cada feature que solo renderizan el título de la sección.

---

## Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| Ampliar monedas o tipos de documento sin decisión previa | El seed se limita a PEN y DNI (PA-01/PA-02); cualquier alta nueva requiere decisión del usuario y migración. |
| `environment.ts` subido accidentalmente al repo | Verificar `.gitignore` antes del primer commit. |
| Versión de Angular y PrimeNG incompatibles | Fijar versiones en `package.json` siguiendo la matriz de compatibilidad de PrimeNG. |
| Sesión no inicializada al navegar a ruta protegida en primer load | Usar `provideAppInitializer` para esperar `getSession()` antes de que el router evalúe el guard. |
