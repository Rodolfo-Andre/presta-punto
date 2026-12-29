import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { formatCurrency, formatDateOnly } from '../../loans/utils/loan-format';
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
import {
  BeneficiaryReportRow,
  EMPTY_REPORT_SUMMARY,
  ReportAlert,
  ReportSummary,
} from '../models/report.model';
import { ReportsError } from '../services/reports.service';

@Component({
  selector: 'app-dashboard',
  imports: [
    DecimalPipe,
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

          <article class="app-stat-card">
            <p class="app-stat-label">Interés por cobrar</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().interest_pending, currencyCode()) }}
            </p>
          </article>

          <article class="app-stat-card">
            <p class="app-stat-label">Interés prepagado</p>
            <p class="app-stat-value">
              {{ formatCurrency(data().interest_prepaid, currencyCode()) }}
            </p>
          </article>

          <article class="app-stat-card">
            <p class="app-stat-label">Cobros por vencer</p>
            <p class="app-stat-value">{{ dueSoonCount() }}</p>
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

        <section class="app-card app-card-pad space-y-3" aria-labelledby="portfolio-title">
          <h2 id="portfolio-title" class="app-section-title">Cartera por beneficiario</h2>
          @if (portfolio().length === 0) {
            <p class="app-text-muted">
              {{
                isFiltering()
                  ? 'No hay saldos por beneficiario con esos filtros.'
                  : 'No hay saldos por beneficiario en esta moneda.'
              }}
            </p>
          } @else {
            <div class="app-table-scroll">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left app-text-muted">
                    <th scope="col" class="py-2 pr-3 font-medium">Beneficiario</th>
                    <th scope="col" class="py-2 pr-3 font-medium">Préstamo</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Monto</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">% capital</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Interés pendiente</th>
                    <th scope="col" class="py-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of portfolio(); track row.beneficiary_id) {
                    <tr class="app-border border-t">
                      <td class="py-2 pr-3 whitespace-nowrap font-medium app-text">
                        {{ row.person_full_name }}
                      </td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ row.loan_person_full_name }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(row.amount, currencyCode()) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ row.share | number: '1.0-2' }} %
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(row.interest_outstanding, currencyCode()) }}
                      </td>
                      <td class="py-2 text-right tabular-nums font-semibold app-text">
                        {{ formatCurrency(row.balance, currencyCode()) }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <section class="app-card app-card-pad space-y-3" aria-labelledby="upcoming-title">
          <h2 id="upcoming-title" class="app-section-title">Próximos cobros</h2>
          @if (alerts().length === 0) {
            <p class="app-text-muted">
              No hay cobros vencidos ni por vencer en los próximos 7 días.
            </p>
          } @else {
            <div class="app-table-scroll">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left app-text-muted">
                    <th scope="col" class="py-2 pr-3 font-medium">Persona</th>
                    <th scope="col" class="py-2 pr-3 font-medium">Alerta</th>
                    <th scope="col" class="py-2 pr-3 font-medium">Fecha</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Días</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Interés pendiente</th>
                    <th scope="col" class="py-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (alert of alerts(); track alert.loan_id) {
                    <tr class="app-border border-t">
                      <td class="py-2 pr-3 whitespace-nowrap">{{ alert.person_full_name }}</td>
                      <td class="py-2 pr-3">
                        <p-tag
                          [severity]="alertSeverity(alert)"
                          [value]="alertLabel(alert)"
                          [icon]="alertIcon(alert)"
                        />
                      </td>
                      <td class="py-2 pr-3 whitespace-nowrap">
                        {{ formatDateOnly(alert.alert_date) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ alert.days }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(alert.interest_outstanding, currencyCode()) }}
                      </td>
                      <td class="py-2 text-right tabular-nums font-medium">
                        {{ formatCurrency(alert.balance, currencyCode()) }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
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
  readonly alerts = signal<ReportAlert[]>([]);
  readonly portfolio = signal<BeneficiaryReportRow[]>([]);

  readonly data = computed<ReportSummary>(() => this.summary() ?? EMPTY_REPORT_SUMMARY);
  readonly hasData = computed<boolean>(() => this.data().loan_count > 0);
  readonly dueSoonCount = computed<number>(
    () => this.alerts().filter((alert) => alert.alert_type === 'due_soon').length,
  );

  readonly statusChart = computed(() => buildStatusChart(this.data(), this.palette()));
  readonly recoveredChart = computed(() => buildRecoveredChart(this.data(), this.palette()));
  readonly doughnutOptions = computed(() => buildDoughnutOptions(this.palette()));
  readonly barOptions = computed(() => buildBarOptions(this.palette()));

  readonly skeletonCards = [0, 1, 2, 3, 4, 5, 6, 7];
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;

  alertLabel(alert: ReportAlert): string {
    return alert.alert_type === 'overdue' ? 'Vencido' : 'Por vencer';
  }

  alertSeverity(alert: ReportAlert): 'danger' | 'info' {
    return alert.alert_type === 'overdue' ? 'danger' : 'info';
  }

  alertIcon(alert: ReportAlert): string {
    return alert.alert_type === 'overdue' ? 'pi pi-exclamation-triangle' : 'pi pi-bell';
  }

  override async load(): Promise<void> {
    const filters = this.store.filters();
    if (!filters.currencyCode) {
      this.summary.set({ ...EMPTY_REPORT_SUMMARY });
      this.alerts.set([]);
      this.portfolio.set([]);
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

      const [alertsResult, portfolioResult] = await Promise.allSettled([
        this.reportsService.listAlerts(filters.currencyCode),
        this.reportsService.listBeneficiaryPortfolio(filters, 5),
      ]);

      if (!this.isStale(sequence)) {
        this.alerts.set(alertsResult.status === 'fulfilled' ? alertsResult.value : []);
        this.portfolio.set(portfolioResult.status === 'fulfilled' ? portfolioResult.value : []);
      }
    } catch (error) {
      if (this.isStale(sequence)) {
        return;
      }
      this.summary.set({ ...EMPTY_REPORT_SUMMARY });
      this.alerts.set([]);
      this.portfolio.set([]);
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
