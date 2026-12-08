import { Directive, inject, OnInit, signal } from '@angular/core';
import { ReportCurrency, ReportFilters, ReportPerson } from '../models/report.model';
import { ReportFiltersStore } from '../services/report-filters.store';
import { ReportsService } from '../services/reports.service';

/**
 * Estado y carga compartidos por el dashboard y el reporte. Las pantallas
 * aportan su propia consulta en `load()` y, si lo necesitan, ajustan la página.
 */
@Directive()
export abstract class ReportPageBase implements OnInit {
  protected readonly reportsService = inject(ReportsService);
  protected readonly store = inject(ReportFiltersStore);

  private loadSequence = 0;

  readonly filters = this.store.filters;
  readonly isFiltering = this.store.hasFilters;

  readonly currencies = signal<ReportCurrency[]>([]);
  readonly people = signal<ReportPerson[]>([]);

  readonly loading = signal<boolean>(true);
  readonly loadingFilters = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly filtersError = signal<boolean>(false);
  readonly peopleError = signal<boolean>(false);

  ngOnInit(): void {
    void this.init();
  }

  async init(): Promise<void> {
    this.loadingFilters.set(true);
    this.filtersError.set(false);

    try {
      const currencies = await this.reportsService.listCurrencies();
      this.currencies.set(currencies);

      const current = this.store.filters().currencyCode;
      if (!currencies.some((currency) => currency.currency_code === current)) {
        this.store.setCurrency(currencies[0]?.currency_code ?? '');
      }
    } catch {
      this.currencies.set([]);
      this.filtersError.set(true);
      this.loadingFilters.set(false);
      return;
    }

    this.loadingFilters.set(false);
    void this.loadPeople();
    void this.load();
  }

  async loadPeople(): Promise<void> {
    this.peopleError.set(false);

    try {
      this.people.set(await this.reportsService.listPeople());
    } catch {
      this.people.set([]);
      this.peopleError.set(true);
    }
  }

  onFiltersChange(filters: ReportFilters): void {
    this.store.set(filters);
    void this.load();
  }

  clearFilters(): void {
    this.store.clear();
    void this.load();
  }

  protected abstract load(): Promise<void>;

  /** Marca el inicio de una carga y devuelve el número de secuencia. */
  protected beginLoad(): number {
    this.loading.set(true);
    this.error.set(null);
    return ++this.loadSequence;
  }

  /** Indica si otra carga posterior dejó obsoleta la respuesta actual. */
  protected isStale(sequence: number): boolean {
    return sequence !== this.loadSequence;
  }

  protected finishLoad(sequence: number): void {
    if (!this.isStale(sequence)) {
      this.loading.set(false);
    }
  }
}
