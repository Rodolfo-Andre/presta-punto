# ADR 0007: Supabase en la nube, sin Docker
**Estado:** Aceptada

**Contexto:** El usuario no quiere usar Docker y prefiere trabajar con Supabase en la nube.
**Decisión:** Se trabaja contra un proyecto de desarrollo en Supabase Cloud. Migraciones con `supabase migration new` y `supabase db push`; tipos con `supabase gen types`. Se descartan los comandos que requieren Docker (`start`, `db reset`, `db diff`, `db pull`, `test db`). Las pruebas pgTAP se ejecutan con `psql` contra el proyecto de desarrollo, dentro de transacciones con `rollback`. El MCP de Supabase es de solo lectura, con token personal solo en la configuración global de agy.
**Consecuencias:** No hay entorno local desechable: cuidar que las pruebas siempre usen `rollback`, usar solo el proyecto de desarrollo y definir aparte el proyecto de producción. Requiere `psql` y habilitar la extensión pgTAP.
