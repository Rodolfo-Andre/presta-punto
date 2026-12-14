# Spec 013: Textos de interfaz sin códigos de regla

**Estado:** Hecha (2026-12-14)

---

## Descripción del requerimiento

La interfaz muestra referencias internas como `(RN-13)` o `(RN-41)` en textos de ayuda y mensajes de error. Esas referencias no aportan valor al usuario y deben desaparecer de todo lo que se renderiza. Se conservan en la documentación, los comentarios del código y las descripciones de las pruebas.

## Objetivo

Dejar la interfaz libre de códigos `RN-XX` sin perder la trazabilidad interna de las reglas de negocio.

## Alcance

### Incluye

- Quitar `RN-XX` de plantillas, textos de ayuda y mensajes de error mostrados.
- Sanear cualquier mensaje de error que provenga del backend antes de mostrarlo.
- Ajustar pruebas unitarias y e2e que comparan textos con `RN-XX`.

### No incluye

- Cambiar los mensajes `raise exception` del backend ni las migraciones.
- Quitar `RN-XX` de `docs/`, `specs/`, comentarios de código o nombres de pruebas.
- Cambiar la semántica de las reglas.

## Requerimientos funcionales

| ID | Requerimiento |
|---|---|
| RF-01 | Ningún texto renderizado en la aplicación contiene `RN-XX`, ni en ayuda, ni en errores, ni en toasts. |
| RF-02 | Los mensajes de error del backend que lleguen como respaldo se sanean antes de mostrarse. |
| RF-03 | Los mensajes conservan su contenido útil; solo se retira la referencia entre paréntesis. |
| RF-04 | Las pruebas que comparan mensajes se actualizan al texto sin referencia. |

## Diseño técnico

- Agregar `stripRuleReferences(message: string): string` en `web/src/app/core/utils/postgrest-error.ts`; elimina `(RN-XX)`, `RN-XX` y espacios sobrantes.
- Aplicarlo al final de `matchErrorMessage` y en los traductores de `loans.service.ts`, `payments.service.ts`, `people.service.ts`, `catalogs.service.ts` y `reports.service.ts`.
- Quitar las referencias de las plantillas de `loan-form-dialog.component.ts` y de cualquier otro componente con texto visible.
- No tocar los `raise exception` de `supabase/migrations/` ni los comentarios.

## Criterios de aceptación

1. **Dado** un error de la base de datos con `(RN-07)`, **cuando** se muestra en la interfaz, **entonces** el texto no contiene `RN-` y conserva la explicación.
2. **Dado** el formulario de préstamo, **cuando** se revisan sus ayudas, **entonces** no aparece ninguna referencia `RN-XX`.
3. **Dado** el formulario de pago, **cuando** se revisa, **entonces** no aparece ninguna referencia `RN-XX`.
4. **Dado** el repositorio, **cuando** se busca `RN-` en `web/src`, **entonces** solo aparece en comentarios y pruebas, no en cadenas renderizadas.
5. **Dado** la regresión, **entonces** unitarias, e2e, `lint` y `build` pasan.

## Casos de prueba

| Archivo | Casos |
|---|---|
| `web/src/app/core/utils/postgrest-error.spec.ts` | Saneo de `(RN-XX)`, `RN-XX`, mensajes sin referencia y mensajes vacíos |
| `web/src/app/features/**/*.spec.ts` | Mensajes traducidos sin `RN-XX` |
| `web/e2e/loans.spec.ts`, `web/e2e/payments.spec.ts` | Textos de ayuda y error sin `RN-XX` |

## Preguntas abiertas

Ninguna. Decisión del 2026-12-14: se limpia solo la interfaz; backend, documentación y comentarios conservan las referencias.
