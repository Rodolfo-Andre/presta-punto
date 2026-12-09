# Web — PrestaPunto

Aplicación Angular 22 con Tailwind CSS 4 y PrimeNG 22. Consume Supabase como backend.

## Requisitos

- Node.js compatible con Angular 22 (verificado con v26.13.1).
- Proyecto de Supabase de desarrollo con las migraciones de `../supabase/migrations/` aplicadas.
- Chrome para Karma y Chromium de Playwright para la suite e2e.

## Configuración

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia `src/environments/environment.example.ts` a `src/environments/environment.ts` y completa la URL, la clave pública de Supabase y la licencia Community de PrimeUI. No se versionan credenciales reales.

3. Para la suite e2e, instala el navegador y crea el dotenv externo:

   ```bash
   npx playwright install chromium
   ```

   El archivo real es `%USERPROFILE%\.config\prestapunto\.env.qa`; la plantilla está en `../.env.qa.example`.

## Estructura

```
src/app/
├── core/          # auth, forms, layout, supabase, theme y utils
├── features/      # catalogs, loans, login, payments, people, reports
└── shared/        # components y forms reutilizables
```

Cada feature agrupa `components/`, `models/`, `services/` y `validators/`; añade `utils/` y `testing/` solo cuando tiene archivos.

## Comandos

| Comando | Uso |
|---|---|
| `npm start` | Servidor de desarrollo en `http://localhost:4200/` |
| `npm run build` | Compilación de producción en `dist/web` |
| `npm run watch` | Compilación en modo desarrollo con watch |
| `npm test -- --watch=false --browsers=ChromeHeadless` | Pruebas unitarias con Karma/Jasmine |
| `npm run test:coverage` | Pruebas unitarias con cobertura en `coverage/` |
| `npm run test:e2e` | Suite Playwright Test de `e2e/` |
| `npm run test:e2e:ui` | Playwright en modo UI |
| `npm run lint` | Lint de Angular, TypeScript y plantillas |
| `npm run format:check` | Comprueba el formato con Prettier |
| `npm run format` | Aplica el formato con Prettier |

## Calidad

- Unitarias: `npm run test:coverage`.
- Regresión de interfaz: `npm run test:e2e` (requiere sesión y el seed de `supabase/seed/qa_seed.sql`).
- Análisis estático: `node ../scripts/sonar.mjs` desde `web/` o `node scripts/sonar.mjs` desde la raíz (ver `../docs/QUALITY.md`).
- Casos CP y evidencias: `../docs/QA_AUTOMATION.md`.

La aplicación usa el locale `es-PE`, la zona horaria de negocio `America/Lima` y la identidad visual de `../docs/UI_GUIDELINES.md`.
