import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { formatCurrency } from '../loans/loan-format';
import {
  buildBarOptions,
  buildDoughnutOptions,
  buildRecoveredChart,
  buildStatusChart,
  readChartPalette,
} from './report-chart';
import { ReportFiltersComponent } from './report-filters.component';
import { ReportFiltersStore } from './report-filters.store';
import {
  EMPTY_REPORT_SUMMARY,
  ReportCurrency,
  ReportFilters,
  ReportPerson,
  ReportSummary,
} from './report.model';
import { ReportsError, ReportsService } from './reports.service';

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    ButtonModule,
    ChartModule,
    SkeletonModule,
    TagModule,
    ReportFiltersComponent,
  ],
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight app-text">Dashboard</h1>
          <p class="app-text-muted text-sm">
            Resumen de la cartera{{ currencyCode() ? ' en ' + currencyCode() : '' }}.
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
      } @else if (loading()) {
        <span class="sr-only">Cargando indicadores…</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          @for (item of skeletonCards; track $index) {
            <p-skeleton height="6.5rem" borderRadius="6px" />
          }
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <p-skeleton height="22rem" borderRadius="6px" />
          <p-skeleton height="22rem" borderRadius="6px" />
        </div>
      } @else if (error()) {
        <section
          class="app-surface border app-border rounded-md p-6 flex flex-col items-center gap-3 text-center"
          role="alert"
        >
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">{{ error() }}</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="load()" />
        </section>
      } @else if (!hasData()) {
        <section
          class="app-surface border app-border rounded-md p-8 flex flex-col items-center gap-3 text-center"
        >
          <i class="pi pi-chart-pie text-3xl app-text-muted" aria-hidden="true"></i>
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
        <section
          aria-label="Indicadores de cartera"
          class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3"
        >
          <article class="app-surface border app-border rounded-md p-4">
            <p class="text-xs font-medium uppercase tracking-wide app-text-muted">Total prestado</p>
            <p class="mt-1 text-xl font-semibold app-text tabular-nums">
              {{ formatCurrency(data().total_lent, currencyCode()) }}
            </p>
          </article>

          <article class="app-surface border app-border rounded-md p-4">
            <p class="text-xs font-medium uppercase tracking-wide app-text-muted">
              Total recuperado
            </p>
            <p class="mt-1 text-xl font-semibold app-text tabular-nums">
              {{ formatCurrency(data().total_recovered, currencyCode()) }}
            </p>
          </article>

          <article class="app-surface border app-border rounded-md p-4">
            <p class="text-xs font-medium uppercase tracking-wide app-text-muted">
              Intereses generados
            </p>
            <p class="mt-1 text-xl font-semibold app-text tabular-nums">
              {{ formatCurrency(data().interest_generated, currencyCode()) }}
            </p>
          </article>

          <article class="app-surface border app-border rounded-md p-4">
            <p class="text-xs font-medium uppercase tracking-wide app-text-muted">
              Intereses recuperados
            </p>
            <p class="mt-1 text-xl font-semibold app-text tabular-nums">
              {{ formatCurrency(data().interest_recovered, currencyCode()) }}
            </p>
          </article>

          <article
            class="app-surface border app-border border-l-4 rounded-md p-4"
            style="border-left-color: var(--p-primary-color)"
          >
            <p class="text-xs font-medium uppercase tracking-wide app-text-muted">
              Saldo pendiente
            </p>
            <p class="mt-1 text-xl font-semibold app-text tabular-nums">
              {{ formatCurrency(data().pending_balance, currencyCode()) }}
            </p>
          </article>
        </section>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <section
            class="app-surface border app-border rounded-md p-4 space-y-3"
            aria-labelledby="chart-status-title"
          >
            <h2 id="chart-status-title" class="text-base font-semibold app-text">
              Préstamos por estado
            </h2>
            <div class="h-64">
              <p-chart
                type="doughnut"
                [data]="statusChart()"
                [options]="doughnutOptions"
                ariaLabel="Préstamos por estado: vigentes, vencidos y cancelados"
              />
            </div>
            <ul class="space-y-1 text-sm" aria-label="Resumen de préstamos por estado">
              <li class="flex items-center justify-between gap-2">
                <span class="flex items-center gap-2">
                  <p-tag severity="info" value="Vigentes" />
                  <span class="app-text-muted">Vigentes</span>
                </span>
                <span class="font-medium app-text tabular-nums">{{ data().current_count }}</span>
              </li>
              <li class="flex items-center justify-between gap-2">
                <span class="flex items-center gap-2">
                  <p-tag severity="danger" value="Vencidos" />
                  <span class="app-text-muted">Vencidos</span>
                </span>
                <span class="font-medium app-text tabular-nums">{{ data().overdue_count }}</span>
              </li>
              <li class="flex items-center justify-between gap-2">
                <span class="flex items-center gap-2">
                  <p-tag severity="success" value="Cancelados" />
                  <span class="app-text-muted">Cancelados</span>
                </span>
                <span class="font-medium app-text tabular-nums">{{ data().paid_count }}</span>
              </li>
            </ul>
          </section>

          <section
            class="app-surface border app-border rounded-md p-4 space-y-3"
            aria-labelledby="chart-recovered-title"
          >
            <h2 id="chart-recovered-title" class="text-base font-semibold app-text">
              Recuperado frente a pendiente
            </h2>
            <div class="h-64">
              <p-chart
                type="bar"
                [data]="recoveredChart()"
                [options]="barOptions"
                ariaLabel="Importe recuperado frente al saldo pendiente"
              />
            </div>
            <ul class="space-y-1 text-sm" aria-label="Resumen de recuperado y pendiente">
              <li class="flex items-center justify-between gap-2">
                <span class="app-text-muted">Recuperado</span>
                <span class="font-medium app-text tabular-nums">
                  {{ formatCurrency(data().total_recovered, currencyCode()) }}
                </span>
              </li>
              <li class="flex items-center justify-between gap-2">
                <span class="app-text-muted">Pendiente</span>
                <span class="font-medium app-text tabular-nums">
                  {{ formatCurrency(data().pending_balance, currencyCode()) }}
                </span>
              </li>
            </ul>
          </section>
        </div>
      }
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  private readonly reportsService = inject(ReportsService);
  private readonly store = inject(ReportFiltersStore);

  private readonly palette = readChartPalette();
  private loadSequence = 0;

  readonly filters = this.store.filters;
  readonly isFiltering = this.store.hasFilters;
  readonly currencyCode = computed<string>(() => this.store.filters().currencyCode);

  readonly currencies = signal<ReportCurrency[]>([]);
  readonly people = signal<ReportPerson[]>([]);
  readonly summary = signal<ReportSummary | null>(null);

  readonly loading = signal<boolean>(true);
  readonly loadingFilters = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly filtersError = signal<boolean>(false);
  readonly peopleError = signal<boolean>(false);

  readonly data = computed<ReportSummary>(() => this.summary() ?? EMPTY_REPORT_SUMMARY);
  readonly hasData = computed<boolean>(() => this.data().loan_count > 0);

  readonly statusChart = computed(() => buildStatusChart(this.data(), this.palette));
  readonly recoveredChart = computed(() => buildRecoveredChart(this.data(), this.palette));
  readonly doughnutOptions = buildDoughnutOptions(this.palette);
  readonly barOptions = buildBarOptions(this.palette);

  readonly skeletonCards = [0, 1, 2, 3, 4];
  readonly formatCurrency = formatCurrency;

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
      this.summary.set({ ...EMPTY_REPORT_SUMMARY });
      this.error.set(null);
      this.loading.set(false);
      return;
    }

    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.error.set(null);

    try {
      const summary = await this.reportsService.summary(filters);
      if (sequence !== this.loadSequence) {
        return;
      }
      this.summary.set(summary);
    } catch (error) {
      if (sequence !== this.loadSequence) {
        return;
      }
      this.summary.set({ ...EMPTY_REPORT_SUMMARY });
      this.error.set(
        error instanceof ReportsError
          ? error.message
          : 'No se pudo cargar el resumen. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      if (sequence === this.loadSequence) {
        this.loading.set(false);
      }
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
}
