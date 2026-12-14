export type ErrorMessageRule = readonly [needle: string, message: string];

/** Mensaje común cuando RLS o los permisos impiden la operación. */
export const PERMISSION_ERROR_MESSAGE = 'No tienes permiso para realizar esta acción.';

/** Referencia interna a una regla de negocio: `RN-13` o `(RN-13)`. */
const RULE_REFERENCE = /\s*\(?\bRN-\d+\b\)?/gi;

/**
 * Quita las referencias `RN-XX` de un mensaje antes de mostrarlo. Las reglas
 * siguen documentadas en `docs/` y en los comentarios del código (spec 013).
 */
export function stripRuleReferences(message: string): string {
  return message
    .replace(RULE_REFERENCE, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}

/**
 * Devuelve el mensaje de la primera regla cuyo fragmento aparece en el error.
 * Las reglas se evalúan en orden para que las más específicas vayan primero.
 * El mensaje devuelto nunca muestra referencias `RN-XX`.
 */
export function matchErrorMessage(
  message: string,
  rules: readonly ErrorMessageRule[],
  fallback: string,
): string {
  const rule = rules.find(([needle]) => message.includes(needle));
  return stripRuleReferences(rule ? rule[1] : fallback);
}
