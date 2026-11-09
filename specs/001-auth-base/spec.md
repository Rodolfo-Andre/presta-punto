# Spec 001: Auth Base

**Estado:** Hecha

---

## Descripción del requerimiento

Esta spec cubre la base técnica completa sobre la que se construye el resto del MVP: el proyecto Angular con su estructura de carpetas, la integración con Supabase Auth (email/contraseña), el layout principal de la aplicación (menú lateral, cabecera, rutas), la protección de rutas con guard, el esquema inicial de la base de datos con RLS habilitado en todas las tablas de negocio, la función utilitaria `today()`, y el seed de los catálogos de sistema requeridos por las demás specs.

## Objetivo

Tener un entorno funcional, autenticado y con la capa de datos base lista para que las specs 002 en adelante puedan implementarse sin bloquearse por infraestructura.

## Alcance

### Incluye

- Scaffolding del workspace Angular (`web/`) con la configuración de PrimeNG (preset Aura), Tailwind CSS 4, `tailwindcss-primeui`, tipografía Inter autoalojada y `LOCALE_ID` en `es-PE`.
- Configuración de entorno Angular (`environment.ts`) con las variables de Supabase (`supabaseUrl`, `supabaseAnonKey`). El archivo de entorno **no se sube al repositorio**.
- Servicio `SupabaseService` que encapsula el cliente de Supabase.
- Servicio `AuthService` con login, logout y sesión reactiva (signal).
- Guard `authGuard` que redirige a `/login` si no hay sesión activa.
- Layout principal: menú lateral (Dashboard, Préstamos, Personas, Reportes, Catálogos), cabecera con nombre de usuario y botón de cierre de sesión, y `<router-outlet>` para el contenido.
- Pantalla de login con formulario email/contraseña.
- Esquema inicial de la base de datos: tablas `catalogs`, `people`, `loans` y `payments`, con todas sus restricciones, índices y columna `owner_id`.
- RLS habilitado en las cuatro tablas de negocio con las políticas descritas en `docs/DATA_MODEL.md`, sección 8.
- Función `today()` en la base de datos.
- Seed de catálogos de sistema: 4 registros — moneda `PEN`, modalidades `free_payment` y `single_payment`, y tipo de documento `DNI` (PA-01 y PA-02).
- Claves foráneas compuestas para validar el tipo de catálogo (sección 4 de `docs/DATA_MODEL.md`).
- Vista `v_loan_balances` y vista `v_loan_movements` (definidas; sin contenido útil hasta la spec 003).
- Funciones RPC `register_payment`, `void_payment` y `void_loan` (firma completa y validaciones de permisos; lógica de negocio completa en las specs 003 y 004).
- Trigger en `payments` que impide modificar campos fuera de los de anulación (RN-09).
- `REVOKE INSERT, UPDATE, DELETE ON payments FROM authenticated` (RN-10).
- Placeholders de las rutas `dashboard`, `loans`, `people`, `reports`, `catalogs` (componentes vacíos que solo muestran el título).

### No incluye

- Gestión de personas (spec 002).
- Gestión de préstamos (spec 003).
- Registro de pagos (spec 004).
- Dashboard e indicadores (spec 005).
- Recuperación de contraseña / restablecimiento vía email.
- Registro de nuevos usuarios desde la aplicación (el prestamista se crea manualmente en Supabase).
- Modo oscuro.
- Pruebas automatizadas con pgTAP. Esta spec no incluye archivos de prueba: CP-11 a CP-20 se verifican manualmente en el SQL Editor de Supabase. Las pruebas pgTAP se incorporan a partir de la spec 002, junto con sus migraciones (la extensión queda habilitada como pre-requisito P-02).

## Pre-requisitos (antes de iniciar la implementación)

Los siguientes pasos son manuales y deben estar completados antes de que cualquier agente comience a implementar:

| # | Acción | Responsable |
|---|---|---|
| P-01 | Crear el proyecto de desarrollo en Supabase y obtener `Project URL` y `anon key`. | Usuario |
| P-02 | Habilitar la extensión pgTAP en el proyecto de Supabase. | Usuario (dashboard de Supabase → Extensions) |
| P-03 | Instalar `psql` en la máquina de desarrollo y verificar conectividad con el proyecto. | Usuario |
| P-04 | Confirmar las monedas iniciales del catálogo: **solo PEN** (PA-01). | Usuario |
| P-05 | Confirmar los tipos de documento del catálogo: **solo DNI** (PA-02). | Usuario |
| P-06 | Añadir `environment.ts` a `.gitignore`; versionar `environment.production.ts` con placeholders (sin secretos). | Usuario / agente frontend |

## Reglas de negocio

| Referencia | Aplicación en esta spec |
|---|---|
| RN-05 | Los tipos `numeric(14,2)` y `numeric(5,2)` se usan en la definición de las tablas. |
| RN-06 | La tabla `catalogs` incluye el registro de moneda PEN (PA-01); cada préstamo tendrá una sola moneda. |
| RN-09 | El trigger que impide editar pagos fuera de los campos de anulación se define en esta spec. |
| RN-10 | Los permisos de escritura directa sobre `payments` se retiran en esta spec (`REVOKE INSERT, UPDATE, DELETE ON payments FROM authenticated`). |
| RN-15 | La columna `deleted_at` se define en `people` en esta spec. |
| RN-16 | El unique parcial de documento de identidad se define en esta spec. |
| RN-17 | La función `today()` usa `America/Lima` como zona horaria de negocio. |

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | El prestamista puede iniciar sesión con email y contraseña. |
| RF-02 | La sesión se mantiene activa al recargar la página (sesión persistente de Supabase). |
| RF-03 | Cualquier ruta protegida redirige a `/login` si no hay sesión activa. |
| RF-04 | Desde la cabecera, el prestamista puede cerrar sesión; se redirige a `/login`. |
| RF-05 | El menú lateral muestra: Dashboard, Préstamos, Personas, Reportes y Catálogos. |
| RF-06 | En móvil, el menú lateral es colapsable mediante un botón hamburguesa en la cabecera. |
| RF-07 | El esquema de base de datos contiene las cuatro tablas de negocio con sus restricciones e índices. |
| RF-08 | RLS está habilitado en `catalogs`, `people`, `loans` y `payments` con las políticas correctas. |
| RF-09 | El seed de catálogos de sistema está insertado con `is_system = true` y `owner_id = null`. |
| RF-10 | La función `today()` devuelve la fecha actual en zona horaria `America/Lima` como tipo `date`. |

## Requerimientos no funcionales

| ID | Requerimiento |
|---|---|
| RNF-01 | TypeScript estricto (`strict: true`); sin uso de `any`. |
| RNF-02 | Standalone components; sin NgModules. `standalone: true` no se declara explícitamente (es el default en Angular v20+). |
| RNF-03 | Lazy loading en todas las rutas de funcionalidad. |
| RNF-04 | Tailwind CSS 4 con `tailwindcss-primeui`; orden de capas CSS: `theme, base, primeng, components, utilities`. `primeng` va antes de `components` y `utilities` para que las utilidades de Tailwind sobrescriban sin `!important`. |
| RNF-05 | PrimeNG preset Aura; color primario azul; tipografía Inter autoalojada. |
| RNF-06 | `LOCALE_ID` registrado en `es-PE`; `lang="es"` en el documento HTML. |
| RNF-07 | Las variables de Supabase no se escriben en el repositorio; `environment.ts` está en `.gitignore`. |
| RNF-08 | Contraste mínimo AA (4,5:1 texto normal, 3:1 componentes). Foco visible. Navegación por teclado operativa en la pantalla de login y en el menú. |
| RNF-09 | Ningún secreto en el repo. |
| RNF-10 | Las migraciones de base de datos son archivos SQL versionados en `supabase/migrations/`. |
| RNF-11 | Se usa `inject()` en lugar de inyección por constructor en todos los servicios y componentes. |
| RNF-12 | Se usan signals para estado local (`signal`, `computed`, `linkedSignal`); no se usa `mutate`. |
| RNF-13 | Control flow nativo (`@if`, `@for`, `@switch`); sin `*ngIf`, `*ngFor` ni `CommonModule`. |
| RNF-14 | Análisis estático y formato configurados con `angular-eslint` y `prettier`. |

## Modelo de datos involucrado

Todas las tablas de `docs/DATA_MODEL.md`: `catalogs`, `people`, `loans`, `payments`.
Vistas: `v_loan_balances`, `v_loan_movements`.
Función utilitaria: `today()`.
Funciones RPC (firma): `register_payment`, `void_payment`, `void_loan`.

## Diseño técnico

### Estructura del workspace Angular

```
web/
  src/
    app/
      core/
        auth/
          auth.service.ts
          auth.guard.ts
        supabase/
          supabase.service.ts
        layout/
          app-layout.component.ts
          app-sidebar.component.ts
          app-topbar.component.ts
      features/
        login/
          login.component.ts
        dashboard/
          dashboard.component.ts        ← placeholder
        loans/
          loans.component.ts            ← placeholder
        people/
          people.component.ts           ← placeholder
        reports/
          reports.component.ts          ← placeholder
        catalogs/
          catalogs.component.ts         ← placeholder
      app.routes.ts
      app.config.ts
    environments/
      environment.ts                    ← en .gitignore (valores reales)
      environment.production.ts         ← versionado con placeholders
    public/
      fonts/
        Inter-*/                        ← fuentes autoalojadas
    index.html
    styles.css
```

### Supabase Auth

- El cliente Supabase se crea una sola vez en `SupabaseService` con `createClient(url, anonKey)`.
- `AuthService` expone:
  - `session` — signal con el objeto de sesión actual (o `null`).
  - `isAuthenticated` — computed signal derivado de `session`.
  - `signIn(email, password)` — llama a `auth.signInWithPassword`; retorna el error si falla.
  - `signOut()` — llama a `auth.signOut`; redirige a `/login`.
- El guard `authGuard` usa `inject(AuthService).isAuthenticated()` como `CanActivateFn`.
- La sesión se inicializa con `auth.getSession()` en el `provideAppInitializer` de `app.config.ts`, y se suscribe a `auth.onAuthStateChange` para mantener la señal actualizada.

### Rutas

```
/login            → LoginComponent (pública)
/                 → AppLayoutComponent (protegida con authGuard)
  dashboard       → DashboardComponent (lazy, placeholder)
  loans           → LoansComponent (lazy, placeholder)
  people          → PeopleComponent (lazy, placeholder)
  reports         → ReportsComponent (lazy, placeholder)
  catalogs        → CatalogsComponent (lazy, placeholder)
```

La ruta raíz `/` redirige a `/dashboard` si hay sesión. La ruta `/login` redirige a `/dashboard` si ya hay sesión activa.

### Layout

- `AppLayoutComponent`: contenedor flex, `AppSidebarComponent` a la izquierda, `AppTopbarComponent` arriba, `<router-outlet>` en el área de contenido.
- En móvil (`< md` de Tailwind) el sidebar se oculta por defecto y se abre con una señal de visibilidad (`menuVisible = signal(false)`).
- El menú lateral muestra los cinco ítems con íconos de PrimeIcons y etiquetas en español.
- La cabecera muestra el email del usuario (desde `AuthService.session`) y el botón "Cerrar sesión".
- Ningún color ni tipografía sueltos en los componentes; solo tokens del tema.

### Pantalla de login

- Formulario centrado verticalmente; nombre/logotipo de la app en la parte superior.
- Campos: **Correo electrónico** (`email`) y **Contraseña** (`password`), ambos obligatorios.
- Botón **Iniciar sesión**: se deshabilita y muestra spinner (`[loading]`) mientras se procesa.
- Error genérico debajo del formulario en lenguaje claro (sin mensajes de Supabase ni detalles técnicos).
- Componentes PrimeNG: `p-inputtext`, `p-password` (sin medidor de fortaleza), `p-button`.
- Formularios reactivos tipados (`FormGroup`, `FormControl` con `Validators`).

## Interfaz

### Pantalla de login

Sigue `docs/UI_GUIDELINES.md` sección 3 (tokens) y sección 4 (estructura de pantalla):

- Fondo: color de superficie del tema (sin imagen ni degradado).
- Tarjeta centrada de ancho máximo 400 px, con padding del tema y radio de bordes del preset.
- **Estado cargando:** botón deshabilitado con `[loading]="true"`.
- **Estado error:** mensaje en texto de peligro debajo del formulario; sin toast.
- **Estado vacío:** N/A (formulario siempre visible).
- Foco visible en todos los campos; orden de tabulación: email → contraseña → botón.
- `aria-label` en el campo de contraseña; errores de validación anunciados con `aria-live`.

### Layout principal

- Escritorio: sidebar fijo a la izquierda (ancho fijo), topbar en la parte superior, contenido con ancho máximo.
- Móvil (< 768 px): topbar con botón hamburguesa; sidebar se superpone al contenido cuando está abierto.
- Ítem activo del menú: se resalta con el color primario del tema.
- El botón "Cerrar sesión" lleva ícono de salida y texto.
- **Estado cargando:** la inicialización (`provideAppInitializer`) bloquea el render hasta resolver `getSession()`; no se muestra skeleton del menú.

## Criterios de aceptación

### CA-01: Login exitoso
**Dado** que el prestamista está en `/login` con credenciales válidas,
**Cuando** introduce email y contraseña correctos y pulsa "Iniciar sesión",
**Entonces** es redirigido a `/dashboard` y el layout principal es visible.

### CA-02: Login fallido
**Dado** que el prestamista está en `/login`,
**Cuando** introduce credenciales incorrectas y pulsa "Iniciar sesión",
**Entonces** permanece en `/login` y se muestra un mensaje de error claro (sin detalles técnicos).

### CA-03: Guard de ruta
**Dado** que el prestamista no tiene sesión activa,
**Cuando** intenta acceder a cualquier ruta protegida (ej. `/loans`),
**Entonces** es redirigido a `/login`.

### CA-04: Sesión persistente
**Dado** que el prestamista ha iniciado sesión,
**Cuando** recarga la página,
**Entonces** permanece autenticado y no es redirigido a `/login`.

### CA-05: Cierre de sesión
**Dado** que el prestamista está autenticado y en cualquier pantalla del layout,
**Cuando** pulsa "Cerrar sesión" en la cabecera,
**Entonces** la sesión se destruye y es redirigido a `/login`.

### CA-06: Menú móvil
**Dado** que la aplicación se muestra en un viewport móvil (< 768 px),
**Cuando** el prestamista pulsa el botón hamburguesa,
**Entonces** el menú lateral se abre; al pulsarlo de nuevo, se cierra.

### CA-07: RLS — solo los datos propios son visibles
**Dado** que existe más de un usuario en Supabase Auth,
**Cuando** cada uno consulta `catalogs`, `people`, `loans` o `payments`,
**Entonces** solo ve los registros con `owner_id = auth.uid()` (y los catálogos de sistema con `owner_id IS NULL`).

### CA-08: Seed de catálogos
**Dado** que las migraciones se han aplicado,
**Cuando** se consulta `SELECT * FROM catalogs WHERE is_system = true`,
**Entonces** devuelve exactamente 4 registros: PEN (currency), free_payment, single_payment (payment_modality), DNI (document_type).

### CA-09: Función today()
**Dado** que la función `today()` existe en la base de datos,
**Cuando** se ejecuta `SELECT today()` en Supabase SQL Editor,
**Entonces** devuelve la fecha actual en zona horaria `America/Lima` como tipo `date`.

### CA-10: No escritura directa en payments
**Dado** que un usuario autenticado intenta hacer `INSERT` directo en `payments`,
**Cuando** ejecuta la instrucción SQL directamente,
**Entonces** la operación falla con error de permisos.

### CA-11: Trigger en payments
**Dado** que existe un registro en `payments`,
**Cuando** se intenta actualizar el campo `amount` directamente,
**Entonces** el trigger lo rechaza; solo se permiten actualizaciones en los campos de anulación.

### CA-12: FK compuesta de catálogo
**Dado** que la tabla `loans` tiene FK compuesta para `currency_id`,
**Cuando** se intenta insertar un préstamo con `currency_id` apuntando a un catálogo de tipo `payment_modality`,
**Entonces** la inserción falla con error de clave foránea.

## Casos de prueba

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| CP-01 | Login con email y contraseña válidos | E2E / manual | Redirección a `/dashboard` |
| CP-02 | Login con contraseña incorrecta | E2E / manual | Mensaje de error visible; sin redirección |
| CP-03 | Login con email vacío | E2E / manual | Validación de formulario; sin llamada a Supabase |
| CP-04 | Login con contraseña vacía | E2E / manual | Validación de formulario; sin llamada a Supabase |
| CP-05 | Acceso a `/loans` sin sesión | E2E / manual | Redirección a `/login` |
| CP-06 | Recarga de página con sesión activa | E2E / manual | Permanece en la ruta actual |
| CP-07 | Cierre de sesión | E2E / manual | Sesión destruida, redirige a `/login` |
| CP-08 | Menú hamburguesa en viewport 375 px | E2E / manual | Menú se abre y cierra correctamente |
| CP-09 | Ítem activo del menú | E2E / manual | El ítem correspondiente a la ruta actual está resaltado |
| CP-10 | `/login` con sesión activa | E2E / manual | Redirige a `/dashboard` |
| CP-11 | Aislamiento: `SELECT * FROM people` sin sesión (anon key) | SQL | Error de permisos (42501); no se expone ninguna fila |
| CP-12 | Seed: `SELECT count(*) FROM catalogs WHERE is_system = true` | SQL | Devuelve 4 (PEN, free_payment, single_payment, DNI) |
| CP-13 | `today()` devuelve fecha correcta en Lima | SQL | Fecha actual en `America/Lima` |
| CP-14 | INSERT directo en `payments` como `authenticated` | SQL | Error de permisos |
| CP-15 | Trigger en `payments`: intento de editar `amount` | SQL | Error; solo se permiten campos de anulación |
| CP-16 | FK compuesta: `currency_id` apuntando a tipo incorrecto | SQL | Falla la inserción |
| CP-17 | Contraste del formulario de login | Manual (inspector) | ≥ 4,5:1 en texto normal |
| CP-18 | Navegación por teclado en login y menú | Manual | Todos los controles son alcanzables con Tab; foco visible |
| CP-19 | Unique parcial: mismo documento para dos personas del mismo usuario | SQL | Falla con error de unicidad |
| CP-20 | CHECK `due_date >= disbursement_date` | SQL | Falla al insertar un préstamo con due_date anterior |

## Preguntas abiertas

_Todas las preguntas han sido resueltas por el usuario. No quedan decisiones pendientes._

| ID | Pregunta | Decisión |
|---|---|---|
| PA-01 | ¿Cuáles monedas van en el seed? | **Solo PEN** (Sol peruano). USD queda fuera del MVP. |
| PA-02 | ¿Cuáles tipos de documento van en el seed? | **Solo DNI**. CE, RUC y PASSPORT quedan fuera del MVP. |
| PA-03 | ¿Qué se muestra como nombre del usuario en la cabecera? | **El email completo** (sin tabla `profiles`). |
| PA-04 | ¿Logotipo o solo texto en login y cabecera? | **Solo el texto "PrestaPunto"**; sin logotipo por ahora. |
| PA-05 | ¿Recuperación de contraseña vía email entra en el MVP? | **No**; se excluye del MVP. |
