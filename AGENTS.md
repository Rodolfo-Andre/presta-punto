# PrestaPunto — Instrucciones para agentes

## Proyecto
Aplicación web para que un prestamista gestione personas (prestatarios), préstamos, pagos y reportes.
Frontend: Angular + Tailwind CSS + PrimeNG + TypeScript. Backend: Supabase en la nube (PostgreSQL, Auth, RLS).
Metodología: Spec-Driven Development (SDD). Las especificaciones son la fuente de verdad.

## Leer antes de trabajar
- `docs/BUSINESS_RULES.md`: reglas de negocio, cálculos y glosario español-inglés.
- `docs/DATA_MODEL.md`: tablas, vistas, funciones y RLS.
- `docs/UI_GUIDELINES.md`: identidad visual y patrones de interfaz.
- `docs/ARCHITECTURE.md`: stack, versiones y estructura del repositorio.
- `docs/QUALITY.md`: SonarQube Cloud, cobertura, duplicación y dependency risks.
- `docs/QA_AUTOMATION.md`: casos CP, Playwright MCP y regresión e2e.
- `specs/NNN-name/`: `spec.md` (qué y por qué), `plan.md` (cómo), `tasks.md` (tareas y estado).
- `docs/ROADMAP.md`: prioridades y estado general.

## Reglas de trabajo
1. Primero especificar, después implementar. Sin spec en estado "Aprobada" no se escribe código de la funcionalidad.
2. Ante una contradicción, ambigüedad o decisión pendiente: detenerse, anotarla en la sección "Preguntas abiertas" de la spec y preguntar al usuario. No asumir reglas de negocio.
3. La lógica financiera vive en la base de datos (vistas y funciones RPC). El frontend nunca recalcula saldos ni estados.
4. Pagos y préstamos no se borran físicamente: los pagos y préstamos activos se anulan con motivo; los préstamos anulados pueden eliminarse lógicamente (`deleted_at`) con motivo obligatorio.
5. RLS en todas las tablas. Ningún secreto en el repo. No registrar documentos de identidad en logs ni errores.
6. Los cambios de base de datos se hacen solo con migraciones versionadas en `supabase/migrations/`.
7. TypeScript estricto, sin `any`. Modelos centralizados y tipos generados desde Supabase.
8. No modificar funcionalidades existentes sin evaluar su impacto.
9. Una tarea está terminada solo con: pruebas pasando, revisión aprobada y spec y ROADMAP actualizados.
10. Ser conciso: tablas y listas antes que prosa, sin duplicar información entre archivos.
11. La interfaz sigue `docs/UI_GUIDELINES.md`, que manda sobre cualquier skill de diseño. No se cambian paleta, tipografía ni patrones sin actualizarla antes. Si hace falta un valor de interfaz no definido, detenerse y preguntar.
12. Nombres en inglés: tablas, columnas, funciones, archivos, carpetas, variables y código. Comentarios de código, documentación y textos de la interfaz en español. El glosario está en `docs/BUSINESS_RULES.md` (sección 2).
13. Entorno: Supabase en la nube (proyecto de desarrollo). No se usa Docker ni Supabase local. Nada se aplica a producción sin aprobación del usuario.
14. MCP y secretos: el MCP de Supabase es de solo lectura y apunta solo al proyecto de desarrollo. Ningún token ni clave se escribe en el repo. `.agents/mcp_config.json` está ignorado; se versiona `.agents/mcp_config.example.json` con placeholders.

## Estados de una spec
Borrador → Aprobada (la aprueba el usuario) → En implementación → Hecha.

## Flujo y delegación
La sesión principal actúa como orquestador. Delega solo cuando la tarea es acotada y encaja en el límite de un agente.
Orden: `spec-architect` → aprobación del usuario → `backend-supabase` → `frontend` → `qa` → `reviewer`.
Los agentes se comunican por archivos: el estado vive en `specs/*/tasks.md`. Nadie sobrescribe archivos de otro agente.

| Agente | Puede escribir en | No puede |
|---|---|---|
| `spec-architect` | `docs/`, `specs/` | Código de la aplicación |
| `backend-supabase` | `supabase/` | `web/` |
| `frontend` | `web/` | `supabase/` |
| `qa` | Archivos de prueba | Código de producción |
| `reviewer` | Nada (solo lectura) | Modificar archivos |
