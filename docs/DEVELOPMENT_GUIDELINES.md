# Guía de desarrollo — PrestaPunto

## Nombres e idioma
| Ámbito | Convención |
|---|---|
| Tablas, columnas, vistas y funciones SQL | Inglés, `snake_case` |
| Archivos, carpetas, clases, variables y código | Inglés (`kebab-case` en archivos Angular, sufijos estándar) |
| Comentarios de código | Español |
| Documentación (`docs/`, `specs/`) | Español; los nombres de archivo en inglés |
| Textos de la interfaz | Español |
| Migraciones | `YYYYMMDDHHMMSS_description.sql` |
| Ramas | `feat/NNN-spec-name` |
| Commits | Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`) |

El glosario español-inglés está en `docs/BUSINESS_RULES.md`, sección 2.

## TypeScript y Angular
- `strict: true`; sin `any` (usar `unknown` y acotar).
- Modelos e interfaces centralizados; tipos de base de datos generados desde Supabase.
- Componentes standalone, pequeños y con una sola responsabilidad.
- Estado con signals; lógica de acceso a datos solo en servicios.
- Todo componente de datos maneja los estados de carga, error y vacío.
- Formularios reactivos tipados; las validaciones son ayuda de usuario, no seguridad.
- TypeScript fijado en 6.0.x (ver `docs/ARCHITECTURE.md`).

## Interfaz
Todo lo visual (tema, colores, formato de datos, patrones y accesibilidad) se define en `docs/UI_GUIDELINES.md`.

Zona horaria de negocio: `America/Lima`. Locale: `es-PE` (ADR 0008).

## SQL
- Cambios solo con migraciones versionadas; no editar migraciones ya aplicadas.
- RLS activada en toda tabla nueva.
- Restricciones (`CHECK`, claves foráneas, únicos) en la base de datos.
- Funciones de escritura: `security definer`, `search_path` fijo y comprobación de `auth.uid()`.

## Flujo con Supabase en la nube (sin Docker)
| Tarea | Comando |
|---|---|
| Autenticar el CLI | `npx supabase login` (con tu token personal) |
| Vincular el proyecto de desarrollo | `npx supabase link --project-ref <ref>` |
| Crear migración | `npx supabase migration new <description>` |
| Revisar antes de aplicar | `npx supabase db push --dry-run` |
| Aplicar migraciones | `npx supabase db push` |
| Generar tipos para Angular | `npx supabase gen types typescript --project-id <ref>` |
| Ejecutar pruebas de base de datos | Definir `SUPABASE_DB_URL` en la sesión y ejecutar `psql "$SUPABASE_DB_URL" -f supabase/tests/<file>.sql` |

**No usar** `supabase start`, `db reset`, `db diff`, `db pull` ni `test db`: requieren Docker (el ejecutor de pruebas del CLI corre `pg_prove` en un contenedor). Las pruebas pgTAP se escriben igual, dentro de `begin; ... rollback;`, y se ejecutan con `psql`. Hay que habilitar la extensión pgTAP en el proyecto de desarrollo y tener `psql` instalado.

Nada se aplica a producción sin aprobación del usuario.

## Herramientas de calidad
| Herramienta | Uso |
|---|---|
| ESLint con angular-eslint | Análisis estático del frontend |
| Prettier | Formato |
| Pruebas unitarias de Angular | Con el ejecutor que traiga el CLI de la versión elegida |
| pgTAP con `psql` | RLS, restricciones y funciones financieras |
| Playwright MCP | Ejecutar los CP de interfaz y adjuntar evidencias (ver `docs/QA_AUTOMATION.md`) |
| Playwright Test | Regresión e2e: préstamos, pagos, reportes y catálogos (`web/e2e/`) |
| `npm audit` | Revisión puntual de dependencias; los riesgos SCA se gestionan en SonarQube Cloud |
| SonarQube Cloud | Análisis estático, cobertura, duplicación y dependency risks bajo demanda (ver `docs/QUALITY.md`) |

Actualizar dependencias sin cambiar de major: `npm update <paquete>` dentro del rango de
`package.json` y verificar `build`, `lint` y `test:coverage`. No usar
`npm audit fix --force`: introduce majors fuera de rango y no distingue el alcance de
desarrollo. Los riesgos que no se pueden cerrar se documentan en `docs/QUALITY.md`.

## Skills y MCP
| Skill | La usa | Para |
|---|---|---|
| `angular-developer` | `frontend` | Código y arquitectura de Angular |
| `frontend-design` | `frontend` | Composición y textos, dentro de `UI_GUIDELINES.md` |
| `supabase-postgres-best-practices` | `backend-supabase` | Esquema, RLS, bloqueos y seguridad |
| `web-design-guidelines` | `reviewer` | Auditoría de interfaz (descarga las reglas al ejecutarse) |

| MCP | Versión fijada | Dónde se configura |
|---|---|---|
| context7 | 4.4.4 | `.agents/mcp_config.json` (local, ignorado) |
| primeng | 22.1.4 | `.agents/mcp_config.json` (local, ignorado) |
| angular-cli | 22.2.4 | `.agents/mcp_config.json` (local, ignorado) |
| supabase | (remoto) | **Solo configuración global de agy** |
| playwright | 0.0.85 | `.opencode/opencode.json` (local, ignorado) |

Reglas para los MCP:
- Las versiones se fijan y se eligen con al menos 14 días de publicadas; se actualizan de forma deliberada.
- `.agents/mcp_config.json` está ignorado y nunca contiene tokens ni claves. Se versiona `.agents/mcp_config.example.json` con placeholders; copiarlo y reemplazar `TU_PROJECT_REF`.
- El MCP de Supabase usa un token personal (PAT) que se crea en el panel de Supabase, en la configuración de la cuenta. Va solo en la configuración global de agy, con `project_ref` del proyecto de desarrollo, `read_only=true` y `features=database,docs`. Ejemplo: `agy mcp add --header "Authorization: Bearer <TOKEN>" supabase "https://mcp.supabase.com/mcp?project_ref=<DEV_REF>&read_only=true&features=database,docs"`. Comprobar con `/mcp` que la entrada quedó en el archivo global y no en el del proyecto.
- El token tiene alcance de cuenta: rotarlo si hay sospecha de filtración. Si no se necesita, usar OAuth.

## Pruebas obligatorias en lo financiero
Pago igual al saldo, pago mayor al saldo, tasa 0, anulación de pago, préstamo vencido, cancelación por saldo 0 y aislamiento entre usuarios por RLS.

## Definición de terminado
1. Criterios de aceptación de la spec cumplidos y probados.
2. Pruebas pasando.
3. Revisión del agente `reviewer` aprobada.
4. Spec, `tasks.md`, `docs/ROADMAP.md` y `docs/CHANGELOG.md` actualizados.
5. Sin errores conocidos ni secretos en el repo.

## Comandos de la aplicación
Desde `web/`: `npm start`, `npm run build`, `npm run lint`, `npm run format:check`,
`npm run test:coverage` y `npm run test:e2e`. El detalle y los requisitos están en
`web/README.md`; las pruebas de base de datos y la concurrencia, en `supabase/README.md`.
