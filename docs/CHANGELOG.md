# Changelog

Formato basado en Keep a Changelog.

## [Sin publicar]
### Agregado
- Documentación base: contexto, arquitectura, reglas de negocio, modelo de datos, guía de desarrollo, seguridad y roadmap.
- `docs/UI_GUIDELINES.md` y su integración en `AGENTS.md`, agentes, plantilla de spec y guías.
- Configuración de agentes para `agy`, skills y MCP (`.agents/`).
- ADR 0001 a 0008.
- Glosario español-inglés en `docs/BUSINESS_RULES.md`.
- Spec 001 (`auth-base`) implementada y aprobada: Angular + Supabase Auth, layout, RLS base, migraciones 001 a 012 y pruebas unitarias iniciales.
- Spec 002 (`people`) implementada y aprobada: migraciones 013 y 014, pantalla de personas con búsqueda, filtros, paginación y diálogos, validadores alineados con la base de datos y pruebas pgTAP/unitarias.

### Cambiado
- Nombres de tablas, columnas, funciones, archivos y código a inglés (ADR 0006); `docs/DATA_MODEL.md` reescrito.
- Flujo de base de datos sin Docker, con Supabase en la nube (ADR 0007).
- Versiones del stack verificadas en npm el 8 de noviembre de 2026 (ver `docs/ARCHITECTURE.md`).
- Stack actualizado a Angular 22.2.5 / CLI 22.2.6, PrimeNG 22.1.4, CDK 22.2.6, TypeScript 6.0.3, zone.js 0.15.1, angular-eslint 22.6.0 y typescript-eslint 8.72.1.
- Migración de Angular 20 a 22 en dos pasos (20 → 21 → 22); componentes sin `ChangeDetectionStrategy` explícita porque Angular 22 usa `OnPush` por defecto.
- `p-message` adaptado a la proyección de contenido de PrimeNG 22 (el input `text` ya no existe).
- Presupuesto de bundle inicial ajustado de 1 MB a 1.2 MB por el tamaño base de Angular 22 y PrimeNG 22.
- Licencia Community de PrimeUI configurada en `providePrimeNG({ license })` mediante `environment.primeuiLicense`; válida hasta el 9 de noviembre de 2027.
- Configuración local de MCP y de OpenCode excluida del repo; se versiona `.agents/mcp_config.example.json` con placeholders.
- Eliminado `.env.example`: el frontend usa `environment.ts` y las credenciales del CLI viven en variables de sesión o en la configuración global.
- MCP con versiones fijas; el MCP de Supabase pasa a configuración global.
- `frontend-design` queda subordinada a la guía de interfaz.
- `specs/_plantilla` renombrada a `specs/_template`.
- Zona horaria `America/Lima` y locale `es-PE` definidos (D19, ADR 0008).

### Corregido
- Documentación alineada con el veredicto del reviewer y con las decisiones PA-01 (solo PEN) y PA-02 (solo DNI): seed de 4 registros en la spec 001, RLS sin borrado físico en `people` y `loans`, y único parcial de documento con `NULLS NOT DISTINCT` (RN-16). Además, CP-11 refleja el error de permisos 42501 para `anon`, `SECURITY.md` restringe los catálogos del sistema a `authenticated` y el orden de capas CSS queda en `theme, base, primeng, components, utilities`.
- QA de la spec 002: teléfono con al menos 6 dígitos en base de datos y formulario, mutaciones que verifican filas afectadas, foco al primer error, cierre bloqueado durante el guardado, fecha con locale `es-PE`, orden estable de paginación y traducciones de PrimeNG al español.
