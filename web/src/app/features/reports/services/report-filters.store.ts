import { computed, Injectable, signal } from '@angular/core';
import { DEFAULT_REPORT_FILTERS, ReportFilters } from '../models/report.model';

/**
 * Estado compartido de los filtros de reportes. El dashboard y el reporte lo
 * inyectan desde la raíz, de modo que al navegar entre ambos conservan la
 * moneda, las fechas, la persona y el estado elegidos.
 */
@Injectable({
  providedIn: 'root',
})
export class ReportFiltersStore {
  private readonly state = signal<ReportFilters>({ ...DEFAULT_REPORT_FILTERS });

  readonly filters = this.state.asReadonly();

  readonly hasFilters = computed<boolean>(() => {
    const filters = this.state();
    return (
      filters.from !== null ||
      filters.to !== null ||
      filters.personId !== null ||
      filters.beneficiaryId !== null ||
      filters.status !== 'all'
    );
  });

  set(filters: ReportFilters): void {
    this.state.set({ ...filters });
  }

  setCurrency(currencyCode: string): void {
    this.state.update((filters) => ({ ...filters, currencyCode }));
  }

  /** Vuelve a la cartera completa sin cambiar la moneda elegida. */
  clear(): void {
    this.state.update((filters) => ({
      ...filters,
      from: null,
      to: null,
      personId: null,
      beneficiaryId: null,
      status: 'all',
    }));
  }
}
