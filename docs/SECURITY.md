# Seguridad — PrestaPunto

## Autenticación
- Supabase Auth con correo y contraseña.
- Un solo usuario: se recomienda **desactivar el registro público** en Supabase y crear la cuenta del prestamista manualmente.
- Opcional: activar MFA.

## Autorización
- RLS en todas las tablas; política base `owner_id = (select auth.uid())`.
- Catálogos del sistema: lectura solo para usuarios autenticados (`authenticated`); `anon` no tiene acceso a datos.
- `payments` solo se escribe mediante funciones RPC; se retira el permiso directo de `INSERT`, `UPDATE` y `DELETE`.

## Claves y secretos
- En el frontend solo van la URL y la clave pública del proyecto.
- La clave de servicio (secret) nunca se usa en el frontend ni se sube al repo.
- La clave de licencia Community de PrimeNG 22 no contiene datos sensibles, pero no se publica: vive en `environment.ts` (ignorado) y en producción se inyecta desde la configuración del despliegue.
- `.env` y `.env.*` están en `.gitignore`; no se versiona ningún archivo de entorno.
- El token personal de Supabase y la contraseña de la base de datos son secretos: solo en variables de sesión o en la configuración global de agy.
- Credenciales de la QA automatizada: viven en un dotenv fuera del workspace (`%USERPROFILE%\.config\prestapunto\.env.qa`), nunca en el repo, en prompts, en logs ni en capturas. Se versiona `.env.qa.example` sin valores.
- Tokens de SonarQube Cloud (`SONAR_TOKEN` de organización y `SONAR_API_TOKEN` personal) viven en ese mismo dotenv externo; su valor nunca se escribe en el repo, en la conversación ni en la salida de los comandos.

## MCP y herramientas de IA
- La configuración local de MCP (`.agents/mcp_config.json`) está ignorada y **nunca** contiene tokens ni claves. Se versiona `.agents/mcp_config.example.json` con placeholders.
- El MCP de Supabase solo en configuración global, de solo lectura y apuntando únicamente al proyecto de desarrollo; nunca a producción.
- Los paquetes MCP se ejecutan con tus permisos: versiones fijas, con al menos 14 días de publicadas, y actualización deliberada.
- El MCP de Playwright (`0.0.85`, `--headless`) lee las credenciales de QA con `--secrets`; el agente escribe el nombre de la variable, no el valor. Sus evidencias van a `.playwright-mcp/`, ignorado en git, y pueden contener datos personales: no se comparten ni se conservan más de lo necesario. `browser_run_code_unsafe` se limita a interceptar red en CP-33.
- El token personal tiene alcance de cuenta; rotarlo ante cualquier sospecha.
- La skill `web-design-guidelines` descarga sus reglas de internet en cada ejecución; revisar su origen si cambia.

## Datos sensibles
- El documento de identidad es opcional, está protegido por RLS y no se escribe en logs ni mensajes de error.
- Mensajes de error al usuario sin detalles internos de la base de datos.

## Integridad financiera
- Validaciones en la base de datos; las del frontend son solo de experiencia de usuario.
- Pagos y préstamos no se borran: se anulan con motivo y quedan registrados.
- Registro de pagos con bloqueo de fila para evitar pagos simultáneos que excedan el saldo.

## Dependencias y operación
- `npm audit` en cada cambio de dependencias; los riesgos SCA y su estado se revisan en SonarQube Cloud (`docs/QUALITY.md`).
- Actualizaciones dentro del rango de `package.json`; no usar `npm audit fix --force` (introduce majors fuera de rango). Verificar siempre `build`, `lint` y `test:coverage`.
- Mantener Angular en una versión con soporte de seguridad.
- Copias de seguridad: definir la política (pendiente).
