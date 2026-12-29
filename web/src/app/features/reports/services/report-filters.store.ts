import { computed, Injectable, signal } from '@angular/core';
import { DEFAULT_REPORT_FILTERS, ReportFilters } from '../models/report.model';

/**
 * Estado compartido de los filtros de reportes. El dashboard y el reporte lo
 * inyectan desde la raíz, de modo que al navegar entre ambos conservan la
 * moneda, las fechas, las personas, los beneficiarios y los estados elegidos.
 */
@Injectable({
  providedIn: 'root',
})
export class ReportFiltersStore {
  private readonly state = signal<ReportFilters>(cloneFilters(DEFAULT_REPORT_FILTERS));

  readonly filters = this.state.asReadonly();

  readonly hasFilters = computed<boolean>(() => {
    const filters = this.state();
    return (
      filters.from !== null ||
      filters.to !== null ||
      filters.personIds.length > 0 ||
      filters.beneficiaryIds.length > 0 ||
      filters.statuses.length > 0
    );
  });

  set(filters: ReportFilters): void {
    this.state.set(cloneFilters(filters));
  }

  setCurrency(currencyCode: string): void {
    this.state.update((filters) => ({ ...cloneFilters(filters), currencyCode }));
  }

  /** Vuelve a la cartera completa sin cambiar la moneda elegida. */
  clear(): void {
    this.state.update((filters) => ({
      ...cloneFilters(filters),
      from: null,
      to: null,
      personIds: [],
      beneficiaryIds: [],
      statuses: [],
    }));
  }
}

function cloneFilters(filters: ReportFilters): ReportFilters {
  return {
    ...filters,
    personIds: [...filters.personIds],
    beneficiaryIds: [...filters.beneficiaryIds],
    statuses: [...filters.statuses],
  };
}
