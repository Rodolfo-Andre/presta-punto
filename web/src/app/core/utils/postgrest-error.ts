export type ErrorMessageRule = readonly [needle: string, message: string];

/** Mensaje común cuando RLS o los permisos impiden la operación. */
export const PERMISSION_ERROR_MESSAGE = 'No tienes permiso para realizar esta acción.';

/**
 * Devuelve el mensaje de la primera regla cuyo fragmento aparece en el error.
 * Las reglas se evalúan en orden para que las más específicas vayan primero.
 */
export function matchErrorMessage(
  message: string,
  rules: readonly ErrorMessageRule[],
  fallback: string,
): string {
  const rule = rules.find(([needle]) => message.includes(needle));
  return rule ? rule[1] : fallback;
}
