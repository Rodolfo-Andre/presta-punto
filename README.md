# PrestaPunto

Aplicación web para que un prestamista gestione personas (prestatarios), préstamos, pagos, intereses y reportes.

**Stack:** Angular 22, Tailwind CSS 4, PrimeNG 22, TypeScript 6, Supabase (PostgreSQL, Auth, RLS).
**Metodología:** Spec-Driven Development. Las especificaciones en `specs/` y los documentos en `docs/` son la fuente de verdad.

## Estructura del repositorio

```
PrestaPunto/
├── AGENTS.md                     # Reglas para agentes de IA
├── README.md
├── .agents/                      # Subagentes, skills y ejemplo de MCP
│   ├── agents/
│   ├── skills/
│   └── mcp_config.example.json
├── docs/                         # Documentación y decisiones (ADR)
│   └── decisions/                # ADR 0001 a 0010
├── specs/                        # Una carpeta por funcionalidad
│   ├── _template/
│   └── 001-auth-base/ … 007-design-system/
├── supabase/
│   ├── migrations/               # Migraciones 001 a 019 (fuente de verdad del esquema)
│   ├── tests/                    # pgTAP: people, loans, payments, reports, catalogs
│   ├── seed/                     # Dataset destructivo de QA y limpieza de datos
│   └── README.md
├── scripts/sonar.mjs             # Análisis manual de SonarQube Cloud
├── sonar-project.properties
├── .env.qa.example               # Plantilla de credenciales externas de QA y Sonar
└── web/
    ├── e2e/                      # Playwright Test: auth, loans, payments, reports, catalogs
    ├── public/                   # Favicon y fuentes Inter
    ├── src/
    │   ├── environments/         # environment.example.ts (el real no se versiona)
    │   └── app/
    │       ├── core/             # auth, forms, layout, supabase, theme, utils
    │       ├── features/         # catalogs, loans, login, payments, people, reports
    │       └── shared/           # components y forms reutilizables
    ├── package.json
    ├── playwright.config.ts
    ├── karma.conf.js
    └── angular.json
```

No se versionan `environment.ts`, `.agents/mcp_config.json`, `.env`, `node_modules/`, `dist/`, `coverage/` ni los artefactos de Playwright.

## Requisitos

- Node.js compatible con Angular 22 (verificado con v26.13.1; Angular 22.3 acepta `^22.22.3 || ^24.15.0 || >=26.0.0`).
- Un proyecto de Supabase de **desarrollo** en la nube. No se usa Docker.
- Cliente `psql` y la extensión pgTAP habilitada (pruebas de base de datos).
- Chrome instalado (Karma) y Chromium de Playwright (`npx playwright install chromium`).

## Configuración

1. `cd web && npm install`.
2. Copiar `web/src/environments/environment.example.ts` a `web/src/environments/environment.ts` y completar la URL y la clave pública de Supabase y la licencia Community de PrimeUI. El archivo real no se versiona.
3. Aplicar en orden las migraciones de `supabase/migrations/` al proyecto de desarrollo (SQL Editor o `npx supabase db push`). El detalle está en `supabase/README.md`.
4. Para los MCP, copiar `.agents/mcp_config.example.json` a `.agents/mcp_config.json` y reemplazar `TU_PROJECT_REF`. El archivo real está ignorado por git.
5. Para QA y Sonar, crear `%USERPROFILE%\.config\prestapunto\.env.qa` a partir de `.env.qa.example`. Nunca se copia dentro del repositorio.

## Ejecución

```bash
cd web
npm start          # http://localhost:4200
npm run build      # dist/web
```

## Comandos de calidad

| Comando (en `web/`) | Uso |
|---|---|
| `npm run lint` | ESLint sobre TypeScript y plantillas |
| `npm run format:check` / `npm run format` | Comprueba o aplica Prettier |
| `npm test -- --watch=false --browsers=ChromeHeadless` | Pruebas unitarias con Karma/Jasmine |
| `npm run test:coverage` | Pruebas unitarias con cobertura (`coverage/lcov.info`) |
| `npm run test:e2e` | Playwright Test (requiere `.env.qa` y el seed de QA) |

Desde la raíz, `node scripts/sonar.mjs` ejecuta cobertura y publica el análisis en SonarQube Cloud (requiere `SONAR_TOKEN`; ver `docs/QUALITY.md`).

## Pruebas

- **Unitarias:** Karma/Jasmine; los specs viven junto al código (`*.spec.ts`).
- **Base de datos:** pgTAP en `supabase/tests/`, con `psql "$SUPABASE_DB_URL" -f supabase/tests/<archivo>.sql`.
- **Regresión de interfaz:** Playwright Test en `web/e2e/` (`auth.setup.ts`, `loans`, `payments`, `reports`, `catalogs`).
- **QA agéntica:** Playwright MCP, documentada en `docs/QA_AUTOMATION.md`.

## Documentación

| Archivo | Contenido |
|---|---|
| `AGENTS.md` | Reglas para agentes de IA y flujo de trabajo |
| `docs/PROJECT_CONTEXT.md` | Objetivo, alcance y decisiones aprobadas |
| `docs/BUSINESS_RULES.md` | Reglas de negocio, cálculos y glosario español-inglés |
| `docs/DATA_MODEL.md` | Tablas, vistas, funciones y RLS |
| `docs/UI_GUIDELINES.md` | Identidad visual, patrones y modo claro/oscuro |
| `docs/ARCHITECTURE.md` | Arquitectura, stack, versiones y estructura |
| `docs/DEVELOPMENT_GUIDELINES.md` | Convenciones, flujo con Supabase, calidad, skills y MCP |
| `docs/SECURITY.md` | Políticas de seguridad y manejo de secretos |
| `docs/ROADMAP.md` | Funcionalidades y estado |
| `docs/CHANGELOG.md` | Historial de cambios |
| `docs/QUALITY.md` | SonarQube Cloud, cobertura, duplicación y dependency risks |
| `docs/QA_AUTOMATION.md` | Casos CP con Playwright MCP y regresión |
| `docs/decisions/` | Decisiones de arquitectura (ADR 0001 a 0010) |
| `specs/` | Especificación, plan y tareas de cada funcionalidad |
| `supabase/README.md` | Migraciones, pruebas pgTAP, concurrencia y seed de QA |
| `web/README.md` | Configuración y comandos del frontend |

## Especificaciones

| Spec | Estado |
|---|---|
| `001-auth-base` | Hecha |
| `002-people` | Hecha |
| `003-loans` | Hecha |
| `004-payments` | Hecha |
| `005-reports-dashboard` | Hecha |
| `006-catalogs` | Hecha |
| `007-design-system` | Hecha |

`specs/_template/` contiene la plantilla de `spec.md`, `plan.md` y `tasks.md`.

## Seguridad

- Ningún secreto se versiona: `environment.ts`, `.agents/mcp_config.json` y el dotenv externo de QA/Sonar están ignorados.
- RLS activa en todas las tablas; `anon` no accede a datos.
- Pagos y préstamos no se borran: se anulan con motivo.
- No se registran documentos de identidad en logs ni en mensajes de error.
