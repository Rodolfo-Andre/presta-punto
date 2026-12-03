# ADR 0009: Automatización de QA con Playwright
**Estado:** Aceptada

**Contexto:** Los casos CP-31 a CP-36 de la spec 003 son de ejecución manual y no existe una suite de regresión de interfaz. El MCP de Playwright ya está disponible en el entorno local, pero no tiene motor de aserciones, reintentos ni reportes. Automatizar no es una funcionalidad de usuario, así que no se gobierna con una spec funcional.

**Decisión:**
- Dos capas: **MCP de Playwright** para QA agéntica y exploratoria (runbook por CP) y **Playwright Test** para la suite determinista de regresión (fase posterior, solo local por ahora).
- La automatización se documenta en este ADR y en `docs/QA_AUTOMATION.md`; no se crea carpeta en `specs/`.
- Credenciales de QA en un dotenv **fuera del workspace** (`%USERPROFILE%\.config\prestapunto\.env.qa`), cargado con `--secrets`; se versiona `.env.qa.example` con placeholders y `.env.qa` queda ignorado como defensa en profundidad. El agente escribe el **nombre** de la variable y el MCP sustituye el valor.
- Evidencias (capturas, consola, red) en `.playwright-mcp/`, ignorado en git.
- Selectores: ids y roles existentes. No se añaden `data-testid` mientras los actuales sean estables.
- Datos de QA permanentes en el proyecto de desarrollo, con prefijo «QA ·» para distinguirlos.
- `browser_run_code_unsafe` se autoriza solo para interceptar y restaurar la red en CP-33; no para escribir datos ni ejecutar lógica de negocio.
- Versión del MCP fijada en `0.0.85` (publicada el 2026-11-09), conforme a `docs/SECURITY.md`.

**Consecuencias:** Ambas capas están implementadas: el runbook del MCP ejecutó CP-31 a CP-36 con evidencias y Playwright Test los repite en `web/e2e/` con aserciones, `setup` de sesión y reporte HTML. La suite es de solo lectura, usa un único worker y carga las credenciales del mismo dotenv externo mediante `playwright.config.ts`; los datos de QA aparecerán en el dashboard y los reportes de la spec 005 hasta que exista un script de limpieza. La automatización de fechas exige operar el calendario de PrimeNG porque los campos son de solo lectura.
