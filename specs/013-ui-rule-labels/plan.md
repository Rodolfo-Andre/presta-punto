# Plan 013: Textos de interfaz sin códigos de regla

**Spec:** `specs/013-ui-rule-labels/spec.md`
**Estado:** Hecha (2026-12-14)

---

## 1. Utilidad de saneo

En `web/src/app/core/utils/postgrest-error.ts`:

```ts
const RULE_REFERENCE = /\s*\(?\bRN-\d+\b\)?/gi;

export function stripRuleReferences(message: string): string {
  return message
    .replace(RULE_REFERENCE, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}
```

- `matchErrorMessage` devuelve `stripRuleReferences(rule?.[1] ?? fallback)`.
- Los servicios que no usan `matchErrorMessage` aplican la función al mensaje final.

## 2. Inventario

| Archivo | Cambio |
|---|---|
| `core/utils/postgrest-error.ts` | Función y saneo en `matchErrorMessage` |
| `features/loans/services/loans.service.ts` | Mensajes de las reglas sin `RN-XX`; saneo final |
| `features/payments/services/payments.service.ts` | Igual |
| `features/people/services/people.service.ts` | Igual |
| `features/catalogs/services/catalogs.service.ts` | Igual |
| `features/reports/services/reports.service.ts` | Igual |
| `features/loans/components/loan-form-dialog.component.ts` | Quitar `(RN-XX)` de ayudas y avisos |
| `web/e2e/**` | Ajustar textos esperados |

## 3. Pruebas

- Nueva `postgrest-error.spec.ts`: `(RN-13)`, `RN-13`, paréntesis con espacio, mensaje sin referencia y mensaje vacío.
- Actualizar expectativas de `loans.service.spec.ts`, `payments.service.spec.ts`, `people.service.spec.ts` y `catalogs.service.spec.ts`.
- Ajustar CP-41 y los e2e que verifican textos de ayuda.
- Verificación manual: `Select-String` sobre plantillas y servicios para confirmar que no quedan cadenas renderizadas con `RN-`.

## 4. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un mensaje genérico pierde contexto al sanear | Solo se quita la referencia, no el texto |
| Un `RN-` legítimo dentro de una palabra | La expresión exige límites de palabra y el formato `RN-\d+` |
| Pruebas que comparan cadenas exactas | Se actualizan en el mismo cambio |

## 5. Orden de implementación

1. Utilidad y pruebas.
2. Servicios.
3. Plantillas.
4. e2e y verificación de textos.
5. Documentación y veredicto.
