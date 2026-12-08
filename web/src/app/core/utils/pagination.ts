export interface PageRange {
  from: number;
  to: number;
}

export interface LazyLoadEventLike {
  first?: number | null;
  rows?: number | null;
}

export interface PageSelection {
  page: number;
  pageSize: number;
}

/** Rango de filas de PostgREST para una página de 1 en adelante. */
export function pageRange(page: number, pageSize: number): PageRange {
  const safePage = Math.max(1, Math.trunc(page));
  const safeSize = Math.max(1, Math.trunc(pageSize));
  const from = (safePage - 1) * safeSize;

  return { from, to: from + safeSize - 1 };
}

/** Última página válida para un total de filas. */
export function lastPage(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

/**
 * Página a la que hay que volver cuando la actual quedó vacía porque se borró
 * su último registro; `null` si la página sigue siendo válida.
 */
export function emptyPageFallback(
  rows: number,
  total: number,
  page: number,
  pageSize: number,
): number | null {
  if (rows > 0 || total === 0) {
    return null;
  }

  const target = lastPage(total, pageSize);
  return target < page ? target : null;
}

/**
 * Traduce el evento de paginación de PrimeNG a página y tamaño.
 * Devuelve `null` si el evento no cambia la página actual.
 */
export function resolveLazyPage(
  event: LazyLoadEventLike,
  currentPage: number,
  currentPageSize: number,
): PageSelection | null {
  const rows = event.rows ?? currentPageSize;
  const first = event.first ?? 0;

  if (rows <= 0) {
    return null;
  }

  const page = Math.floor(first / rows) + 1;
  return page === currentPage && rows === currentPageSize ? null : { page, pageSize: rows };
}
