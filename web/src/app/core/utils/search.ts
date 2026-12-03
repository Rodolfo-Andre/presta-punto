/**
 * Limpia el texto de búsqueda para que no rompa la sintaxis de PostgREST.
 * Los comodines de `ilike` se eliminan para que el usuario no altere el patrón.
 */
export function sanitizeSearch(raw: string): string {
  return raw
    .trim()
    .replace(/[,()*%_\\"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}
