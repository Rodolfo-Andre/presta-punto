# Plan 007: Sistema de diseño, estructura y modo oscuro

## Enfoque técnico

Se trabaja en tres bloques independientes, en el orden pedido. Cada bloque termina con `lint`, `build` y las pruebas existentes en verde.

### Bloque 1 — Rediseño visual

| Capa | Archivo | Contenido |
|---|---|---|
| Tokens de aplicación | `web/src/styles.css` | Variables `--app-*` de canvas, paneles, texto, estados, tipografía, espaciado, radios y sombras; clases semánticas (`app-card`, `app-page-header`, `app-table-wrap`, etc.). |
| Tailwind | `web/src/styles.css` (`@theme inline`) | Mapeo de tokens a utilidades (`text-*`, `rounded-*`, `shadow-*`, colores de estado). |
| PrimeNG | `web/src/app/core/theme/presta-punto-preset.ts` | Preset que extiende Aura: paleta verde, semánticos, superficies, formularios, botones, tablas, diálogos, tags, mensajes, menús y toasts. |
| Configuración | `web/src/app/app.config.ts` | Usa el preset propio en `providePrimeNG`. |

Los componentes existentes se ajustan para usar las clases semánticas y la escala de espaciado. No se cambia lógica ni textos.

### Bloque 2 — Estructura de features

Estructura objetivo por feature, solo con carpetas que tengan archivos:

```
features/<name>/
  components/   # componentes de pantalla y diálogos
  services/     # acceso a datos y stores
  models/       # interfaces y tipos
  validators/   # validadores de formularios
```

Se actualizan imports y `docs/ARCHITECTURE.md`.

### Bloque 3 — Modo claro/oscuro

- Tokens con valores para ambos modos.
- `darkModeSelector: '.app-dark'` en PrimeNG y variante `dark` de Tailwind.
- `ThemeService` con señal, detección del sistema, persistencia y control en la cabecera.
- Script mínimo en `index.html` para aplicar el tema antes del primer render.

## Verificación

| Comprobación | Comando |
|---|---|
| Tipos y plantillas | `npm run build` |
| Estilo | `npm run lint` |
| Unitarias | `npm test -- --watch=false` |
| E2E (cuando aplique) | `npm run test:e2e` |

Además, revisión visual en escritorio y móvil y comprobación de contraste en ambos modos.

## Riesgos

- Cambiar la escala de radios afecta a todos los `rounded-*`; se revisa pantalla por pantalla.
- El preset debe mantener los tokens de Aura no sobrescritos para no romper componentes no personalizados.
- La reestructuración de carpetas puede dejar imports obsoletos; se compila después de cada feature.
