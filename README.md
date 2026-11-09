# PrestaPunto

Aplicación web para que un prestamista gestione personas (prestatarios), préstamos, pagos, intereses y reportes.

**Stack:** Angular, Tailwind CSS, PrimeNG, TypeScript, Supabase (PostgreSQL, Auth, RLS).
**Metodología:** Spec-Driven Development. Las especificaciones en `specs/` y los documentos en `docs/` son la fuente de verdad.

## Requisitos
- Node.js compatible con Angular 22 (v26.12.1 o superior; ver `docs/ARCHITECTURE.md`).
- Una cuenta de Supabase y un proyecto de **desarrollo** en la nube. No se usa Docker.
- Cliente `psql` (para ejecutar las pruebas de base de datos).

## Instalación y ejecución
1. `cd web && npm install`
2. Copiar `web/src/environments/environment.example.ts` a `web/src/environments/environment.ts` y completar los valores de Supabase y la clave Community de PrimeUI (nunca subir `environment.ts` al repo).
3. Aplicar las migraciones de `supabase/migrations/` al proyecto de desarrollo (SQL Editor o `npx supabase db push`).
4. `cd web && npm start` y abrir `http://localhost:4200`.
5. Calidad: `npm run build`, `npm run lint`, `npm run format:check` y `npm test -- --watch=false --browsers=ChromeHeadless`.

Para usar los MCP del proyecto, copiar `.agents/mcp_config.example.json` a `.agents/mcp_config.json` y reemplazar `TU_PROJECT_REF`. El archivo real está ignorado por git.

## Documentación
| Archivo | Contenido |
|---|---|
| `AGENTS.md` | Reglas para agentes de IA y flujo de trabajo |
| `docs/PROJECT_CONTEXT.md` | Objetivo, alcance, decisiones aprobadas y estado |
| `docs/BUSINESS_RULES.md` | Reglas de negocio, cálculos y glosario español-inglés |
| `docs/DATA_MODEL.md` | Modelo de datos, vistas, funciones y RLS |
| `docs/UI_GUIDELINES.md` | Identidad visual y patrones de interfaz |
| `docs/ARCHITECTURE.md` | Arquitectura, stack, versiones y estructura |
| `docs/DEVELOPMENT_GUIDELINES.md` | Convenciones, flujo con Supabase, calidad, skills y MCP |
| `docs/SECURITY.md` | Políticas de seguridad |
| `docs/ROADMAP.md` | Funcionalidades planificadas y estado |
| `docs/CHANGELOG.md` | Historial de cambios |
| `docs/decisions/` | Decisiones de arquitectura (ADR) |
| `specs/` | Especificación de cada funcionalidad |
