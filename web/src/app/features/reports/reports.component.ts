import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import {
  LOAN_STATUS_DISPLAY,
  LoanStatusDisplay,
  formatCurrency,
  formatDateOnly,
} from '../loans/loan-format';
import { ReportFiltersComponent } from './report-filters.component';
import { ReportFiltersStore } from './report-filters.store';
import { ReportCurrency, ReportFilters, ReportLoan, ReportPerson } from './report.model';
import { ReportsError, ReportsService } from './reports.service';

@Component({
  selector: 'app-reports',
  imports: [
    RouterLink,
    ButtonModule,
    SkeletonModule,
    TableModule,
    TagModule,
    ReportFiltersComponent,
  ],
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight app-text">Reportes</h1>
          <p class="app-text-muted text-sm">
            Detalle de los préstamos que alimentan los indicadores.
          </p>
        </div>
      </div>

      <app-report-filters
        [filters]="filters()"
        [currencies]="currencies()"
        [people]="people()"
        [loading]="loadingFilters()"
        [peopleError]="peopleError()"
        (filtersChange)="onFiltersChange($event)"
        (retryPeople)="loadPeople()"
      />

      @if (filtersError()) {
        <section
          class="app-surface border app-border rounded-md p-6 flex flex-col items-center gap-3 text-center"
          role="alert"
        >
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">No se pudieron cargar las monedas del reporte.</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="init()" />
        </section>
      } @else if (error()) {
        <section
          class="app-surface border app-border rounded-md p-6 flex flex-col items-center gap-3 text-center"
          role="alert"
        >
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">{{ error() }}</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="load()" />
        </section>
      } @else if (loading() && rows().length === 0) {
        <span class="sr-only">Cargando reporte…</span>
        <div class="app-surface border app-border rounded-md p-4 space-y-3">
          @for (item of skeletonRows; track $index) {
            <p-skeleton height="1.5rem" />
          }
        </div>
      } @else if (rows().length === 0) {
        <section
          class="app-surface border app-border rounded-md p-8 flex flex-col items-center gap-3 text-center"
        >
          <i class="pi pi-table text-3xl app-text-muted" aria-hidden="true"></i>
          <p class="app-text">
            {{
              isFiltering()
                ? 'No hay préstamos con esos filtros.'
                : 'Aún no hay préstamos registrados.'
            }}
          </p>
          @if (isFiltering()) {
            <p-button
              label="Limpiar filtros"
              icon="pi pi-filter-slash"
              severity="secondary"
              (onClick)="clearFilters()"
            />
          } @else {
            <a routerLink="/loans" class="underline font-medium app-text">
              Registrar el primer préstamo
            </a>
          }
        </section>
      } @else {
        <div class="app-surface border app-border rounded-md overflow-hidden">
          <div class="overflow-x-auto">
            <p-table
              [value]="rows()"
              [lazy]="true"
              [lazyLoadOnInit]="false"
              [paginator]="total() > 0"
              [rows]="pageSize()"
              [first]="first()"
              [totalRecords]="total()"
              [rowsPerPageOptions]="[10, 20, 50]"
              [showCurrentPageReport]="true"
              currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords}"
              [loading]="loading()"
              [rowHover]="true"
              dataKey="id"
              [tableStyle]="{ 'min-width': '56rem' }"
              (onLazyLoad)="onLazyLoad($event)"
            >
              <ng-template #header>
                <tr>
                  <th scope="col" class="text-left">Persona</th>
                  <th scope="col" class="text-right">Monto</th>
                  <th scope="col" class="text-right hidden lg:table-cell">Interés</th>
                  <th scope="col" class="text-right hidden md:table-cell">Total a pagar</th>
                  <th scope="col" class="text-right hidden xl:table-cell">Pagado</th>
                  <th scope="col" class="text-right">Saldo</th>
                  <th scope="col" class="text-left">Estado</th>
                  <th scope="col" class="text-left hidden lg:table-cell">Desembolso</th>
                  <th scope="col" class="text-left hidden xl:table-cell">Vencimiento</th>
                </tr>
              </ng-template>

              <ng-template #body let-row>
                <tr>
                  <td class="font-medium app-text whitespace-nowrap">{{ row.person_full_name }}</td>
                  <td class="text-right tabular-nums whitespace-nowrap">
                    {{ formatCurrency(row.amount, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap hidden lg:table-cell">
                    {{ formatCurrency(row.interest_amount, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap hidden md:table-cell">
                    {{ formatCurrency(row.total_due, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                    {{ formatCurrency(row.paid_amount, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap font-semibold app-text">
                    {{ formatCurrency(row.balance, row.currency_code) }}
                  </td>
                  <td class="whitespace-nowrap">
                    <p-tag
                      [severity]="statusOf(row).severity"
                      [value]="statusOf(row).label"
                      [icon]="statusOf(row).icon"
                    />
                  </td>
                  <td class="whitespace-nowrap hidden lg:table-cell">
                    {{ formatDateOnly(row.disbursement_date) }}
                  </td>
                  <td class="whitespace-nowrap hidden xl:table-cell">
                    {{ formatDateOnly(row.due_date) }}
                  </td>
                </tr>
              </ng-template>
            </p-table>
          </div>
        </div>
      }
    </div>
  `,
})
export class ReportsComponent implements OnInit {
  private readonly reportsService = inject(ReportsService);
  private readonly store = inject(ReportFiltersStore);

  private loadSequence = 0;

  readonly filters = this.store.filters;
  readonly isFiltering = this.store.hasFilters;

  readonly currencies = signal<ReportCurrency[]>([]);
  readonly people = signal<ReportPerson[]>([]);
  readonly rows = signal<ReportLoan[]>([]);
  readonly total = signal<number>(0);
  readonly page = signal<number>(1);
  readonly pageSize = signal<number>(10);

  readonly loading = signal<boolean>(true);
  readonly loadingFilters = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly filtersError = signal<boolean>(false);
  readonly peopleError = signal<boolean>(false);

  readonly first = computed<number>(() => (this.page() - 1) * this.pageSize());
  readonly skeletonRows = [0, 1, 2, 3, 4];

  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;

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

  async load(): Promise<void> {
    const filters = this.store.filters();
    if (!filters.currencyCode) {
      this.rows.set([]);
      this.total.set(0);
      this.error.set(null);
      this.loading.set(false);
      return;
    }

    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.error.set(null);

    try {
      const result = await this.reportsService.list(filters, this.page(), this.pageSize());
      if (sequence !== this.loadSequence) {
        return;
      }

      this.rows.set(result.rows);
      this.total.set(result.total);

      if (result.rows.length === 0 && result.total > 0) {
        const lastPage = Math.max(1, Math.ceil(result.total / this.pageSize()));
        if (lastPage < this.page()) {
          this.page.set(lastPage);
          void this.load();
          return;
        }
      }
    } catch (error) {
      if (sequence !== this.loadSequence) {
        return;
      }
      this.rows.set([]);
      this.total.set(0);
      this.error.set(
        error instanceof ReportsError
          ? error.message
          : 'No se pudo cargar el reporte. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      if (sequence === this.loadSequence) {
        this.loading.set(false);
      }
    }
  }

  onFiltersChange(filters: ReportFilters): void {
    this.store.set(filters);
    this.page.set(1);
    void this.load();
  }

  clearFilters(): void {
    this.store.clear();
    this.page.set(1);
    void this.load();
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.pageSize();
    const first = event.first ?? 0;

    if (rows <= 0) {
      return;
    }

    const page = Math.floor(first / rows) + 1;
    if (page === this.page() && rows === this.pageSize()) {
      return;
    }

    this.page.set(page);
    this.pageSize.set(rows);
    void this.load();
  }

  statusOf(row: ReportLoan): LoanStatusDisplay {
    return LOAN_STATUS_DISPLAY[row.financial_status];
  }
}
