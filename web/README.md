# Web — PrestaPunto

Aplicación Angular 22 con Tailwind CSS y PrimeNG. Consume Supabase como backend.

## Requisitos

- Node.js y npm.
- Proyecto de Supabase de desarrollo con las migraciones de `../supabase/migrations/` aplicadas.

## Configuración

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia `src/environments/environment.example.ts` a `src/environments/environment.ts` y completa la URL y la clave pública del proyecto de Supabase. No se versionan credenciales reales.

## Comandos

| Comando | Uso |
|---|---|
| `npm start` | Servidor de desarrollo en `http://localhost:4200/` |
| `npm run build` | Compilación de producción en `dist/web` |
| `npm test -- --watch=false --browsers=ChromeHeadless` | Pruebas unitarias con Karma |
| `npm run lint` | Lint de Angular, TypeScript y plantillas |
| `npm run format:check` | Comprueba el formato con Prettier |
| `npm run format` | Aplica el formato con Prettier |

La aplicación usa el locale `es-PE`, la zona horaria de negocio `America/Lima` y la identidad visual de `../docs/UI_GUIDELINES.md`.
