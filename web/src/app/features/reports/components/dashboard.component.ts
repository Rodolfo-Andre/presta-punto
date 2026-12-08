import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { formatCurrency } from '../../loans/utils/loan-format';
import {
  buildBarOptions,
  buildDoughnutOptions,
  buildRecoveredChart,
  buildStatusChart,
  readChartPalette,
} from '../utils/report-chart';
import { ReportFiltersComponent } from './report-filters.component';
import { ReportPageBase } from './report-page.base';
import { ThemeService } from '../../../core/theme/theme.service';
import { EMPTY_REPORT_SUMMARY, ReportSummary } from '../models/report.model';
import { ReportsError } from '../services/reports.service';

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
    <div class="app-page-stack">
      <header class="app-page-header">
        <div>
          <h1 class="app-page-title">Dashboard</h1>
          <p class="app-page-subtitle">
            Resumen de la cartera{{ currencyCode() ? ' en ' + currencyCode() : '' }}.
          </p>
        </div>
      </header>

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
        <section class="app-card app-alert" role="alert">
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">No se pudieron cargar las monedas del reporte.</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="init()" />
        </section>
      } @else if (loading()) {
        <span class="sr-only">Cargando indicadores…</span>
        <div class="app-stat-grid">
          @for (item of skeletonCards; track $index) {
            <p-skeleton height="6.5rem" borderRadius="6px" />
          }
        </div>
        <div class="app-chart-grid">
          <p-skeleton height="22rem" borderRadius="6px" />
          <p-skeleton height="22rem" borderRadius="6px" />
        </div>
      } @else if (error()) {
        <section class="app-card app-alert" role="alert">
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">{{ error() }}</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="load()" />
        </section>
      } @else if (!hasData()) {
        <section class="app-card app-empty">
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
        <section aria-label="Indicadores de cartera" class="app-stat-grid">
          <article class="app-stat-card">
            <p class="app-stat-label">Total prestado</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().total_lent, currencyCode()) }}
            </p>
          </article>

          <article class="app-stat-card">
            <p class="app-stat-label">Total recuperado</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().total_recovered, currencyCode()) }}
            </p>
          </article>

          <article class="app-stat-card">
            <p class="app-stat-label">Intereses generados</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().interest_generated, currencyCode()) }}
            </p>
          </article>

          <article class="app-stat-card">
            <p class="app-stat-label">Intereses recuperados</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().interest_recovered, currencyCode()) }}
            </p>
          </article>

          <article class="app-stat-card app-card-accent">
            <p class="app-stat-label">Saldo pendiente</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().pending_balance, currencyCode()) }}
            </p>
          </article>
        </section>

        <div class="app-chart-grid">
          <section class="app-chart-card" aria-labelledby="chart-status-title">
            <h2 id="chart-status-title" class="app-section-title">Préstamos por estado</h2>
            <div class="h-64">
              <p-chart
                type="doughnut"
                [data]="statusChart()"
                [options]="doughnutOptions()"
                ariaLabel="Préstamos por estado: vigentes, vencidos y cancelados"
              />
            </div>
            <ul class="space-y-1 text-sm" aria-label="Resumen de préstamos por estado">
              <li class="app-summary-row">
                <span class="flex items-center gap-2">
                  <p-tag severity="info" value="Vigentes" />
                  <span class="app-text-muted">Vigentes</span>
                </span>
                <span class="font-medium app-text tabular-nums">{{ data().current_count }}</span>
              </li>
              <li class="app-summary-row">
                <span class="flex items-center gap-2">
                  <p-tag severity="danger" value="Vencidos" />
                  <span class="app-text-muted">Vencidos</span>
                </span>
                <span class="font-medium app-text tabular-nums">{{ data().overdue_count }}</span>
              </li>
              <li class="app-summary-row">
                <span class="flex items-center gap-2">
                  <p-tag severity="success" value="Cancelados" />
                  <span class="app-text-muted">Cancelados</span>
                </span>
                <span class="font-medium app-text tabular-nums">{{ data().paid_count }}</span>
              </li>
            </ul>
          </section>

          <section class="app-chart-card" aria-labelledby="chart-recovered-title">
            <h2 id="chart-recovered-title" class="app-section-title">
              Recuperado frente a pendiente
            </h2>
            <div class="h-64">
              <p-chart
                type="bar"
                [data]="recoveredChart()"
                [options]="barOptions()"
                ariaLabel="Importe recuperado frente al saldo pendiente"
              />
            </div>
            <ul class="space-y-1 text-sm" aria-label="Resumen de recuperado y pendiente">
              <li class="app-summary-row">
                <span class="app-text-muted">Recuperado</span>
                <span class="font-medium app-text tabular-nums">
                  {{ formatCurrency(data().total_recovered, currencyCode()) }}
                </span>
              </li>
              <li class="app-summary-row">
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
export class DashboardComponent extends ReportPageBase {
  private readonly themeService = inject(ThemeService);

  private readonly palette = computed(() => {
    // Depende del modo para volver a leer los tokens cuando cambia el tema.
    this.themeService.theme();
    return readChartPalette();
  });

  readonly currencyCode = computed<string>(() => this.store.filters().currencyCode);
  readonly summary = signal<ReportSummary | null>(null);

  readonly data = computed<ReportSummary>(() => this.summary() ?? EMPTY_REPORT_SUMMARY);
  readonly hasData = computed<boolean>(() => this.data().loan_count > 0);

  readonly statusChart = computed(() => buildStatusChart(this.data(), this.palette()));
  readonly recoveredChart = computed(() => buildRecoveredChart(this.data(), this.palette()));
  readonly doughnutOptions = computed(() => buildDoughnutOptions(this.palette()));
  readonly barOptions = computed(() => buildBarOptions(this.palette()));

  readonly skeletonCards = [0, 1, 2, 3, 4];
  readonly formatCurrency = formatCurrency;

  override async load(): Promise<void> {
    const filters = this.store.filters();
    if (!filters.currencyCode) {
      this.summary.set({ ...EMPTY_REPORT_SUMMARY });
      this.error.set(null);
      this.loading.set(false);
      return;
    }

    const sequence = this.beginLoad();

    try {
      const summary = await this.reportsService.summary(filters);
      if (this.isStale(sequence)) {
        return;
      }
      this.summary.set(summary);
    } catch (error) {
      if (this.isStale(sequence)) {
        return;
      }
      this.summary.set({ ...EMPTY_REPORT_SUMMARY });
      this.error.set(
        error instanceof ReportsError
          ? error.message
          : 'No se pudo cargar el resumen. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      this.finishLoad(sequence);
    }
  }
}
