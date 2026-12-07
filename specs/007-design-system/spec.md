# Spec 007: Sistema de diseño, estructura y modo oscuro

**Estado:** Hecha (aprobada el 2026-12-06, cerrada el 2026-12-06)

## Descripción del requerimiento

La interfaz funciona y cumple las reglas de negocio, pero su identidad visual sigue siendo genérica y la guía de interfaz fija un color primario azul y un único modo claro. El usuario pide una identidad propia de «sistema de préstamos» (confianza, claridad y solidez financiera), tokens centralizados, una estructura de carpetas por feature más mantenible y un modo claro/oscuro persistente.

## Objetivo

Convertir la guía de interfaz aprobada en un sistema de diseño implementado en código, sin cambiar reglas de negocio ni funcionalidades existentes.

## Alcance

1. **Rediseño visual:** color primario verde con escala 50–950, colores semánticos, tipografía, radios, sombras, espaciado y estados financieros; personalización de PrimeNG; revisión de todas las pantallas.
2. **Estructura de features:** separar componentes, servicios, modelos y validadores sin cambiar lógica.
3. **Modo claro/oscuro:** preferencia del sistema, control visible, persistencia y ausencia de parpadeo inicial.

## Decisiones

| # | Decisión |
|---|---|
| D-01 | El verde es el color primario de marca; los estados conservan sus colores semánticos (información, peligro, éxito y neutro). |
| D-02 | Los colores, la tipografía, los radios, las sombras y el espaciado se declaran una sola vez en tokens; los componentes no usan valores sueltos. |
| D-03 | El tema de PrimeNG se define en un preset propio que extiende Aura y consume los tokens de la aplicación. |
| D-04 | La guía `docs/UI_GUIDELINES.md` se actualiza antes que el código y sigue siendo la autoridad visual. |
| D-05 | El modo oscuro usa la clase `.app-dark` en el documento, con `prefers-color-scheme` como valor inicial y `localStorage` para persistir. |
| D-06 | La reestructuración de carpetas es un refactor puro: no cambia lógica, nombres de clases ni comportamiento. |

## Contradicciones resueltas

La guía anterior fijaba azul y solo modo claro. Esta spec, aprobada por el usuario, sustituye esas dos decisiones por el verde de marca y el modo claro/oscuro. El resto de la guía (tipografía Inter, densidad, patrones, accesibilidad y microcopy) se mantiene.

## Criterios de aceptación

- Todas las pantallas usan los tokens; el verde aparece en navegación, botones principales y acentos.
- No hay colores, fuentes, radios, sombras ni espaciados sueltos en componentes.
- Contraste AA en ambos modos, estados con texto e icono y foco visible.
- `build`, `lint` y las pruebas existentes pasan después de cada tarea.
- La guía de interfaz y la arquitectura quedan actualizadas.

## Preguntas abiertas

Ninguna.
