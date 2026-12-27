import { DecimalPipe } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import {
  LOAN_STATUS_DISPLAY,
  LoanStatusDisplay,
  dueSoonLabel,
  formatCurrency,
  formatDateOnly,
} from '../../loans/utils/loan-format';
import { emptyPageFallback, resolveLazyPage } from '../../../core/utils/pagination';
import { ReportFiltersComponent } from './report-filters.component';
import { ReportPageBase } from './report-page.base';
import { BeneficiaryReportRow, ReportFilters, ReportLoan } from '../models/report.model';
import { ReportsError } from '../services/reports.service';

@Component({
  selector: 'app-reports',
  imports: [
    DecimalPipe,
    RouterLink,
    ButtonModule,
    MessageModule,
    SkeletonModule,
    TableModule,
    TagModule,
    ReportFiltersComponent,
  ],
  template: `
    <div class="app-page-stack">
      <header class="app-page-header">
        <div>
          <h1 class="app-page-title">Reportes</h1>
          <p class="app-page-subtitle">Detalle de los préstamos que alimentan los indicadores.</p>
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
      } @else if (error()) {
        <section class="app-card app-alert" role="alert">
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">{{ error() }}</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="load()" />
        </section>
      } @else if (loading() && rows().length === 0) {
        <span class="sr-only">Cargando reporte…</span>
        <div class="app-card app-card-pad space-y-3">
          @for (item of skeletonRows; track $index) {
            <p-skeleton height="1.5rem" />
          }
        </div>
      } @else if (rows().length === 0) {
        <section class="app-card app-empty">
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
        <div class="app-table-card">
          <div class="app-table-scroll">
            <p-table
              [value]="rows()"
              [lazy]="true"
              [lazyLoadOnInit]="false"
              [paginator]="total() > 0"
              [rows]="pageSize()"
              [first]="first()"
              [totalRecords]="total()"
              [rowsPerPageOptions]="[10, 20, 50]"
              paginatorDropdownAppendTo="body"
              [showCurrentPageReport]="true"
              currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords}"
              [loading]="loading()"
              [rowHover]="true"
              dataKey="id"
              [tableStyle]="{ 'min-width': '72rem' }"
              (onLazyLoad)="onLazyLoad($event)"
            >
              <ng-template #header>
                <tr>
                  <th scope="col" class="text-left">Persona</th>
                  <th scope="col" class="text-right">Monto</th>
                  <th scope="col" class="text-right hidden lg:table-cell">Interés acumulado</th>
                  <th scope="col" class="text-right hidden xl:table-cell">Interés pendiente</th>
                  <th scope="col" class="text-right hidden xl:table-cell">Interés prepagado</th>
                  <th scope="col" class="text-right hidden md:table-cell">Total a pagar</th>
                  <th scope="col" class="text-right hidden xl:table-cell">Pagado</th>
                  <th scope="col" class="text-right">Saldo</th>
                  <th scope="col" class="text-left">Estado</th>
                  <th scope="col" class="text-left hidden lg:table-cell">Desembolso</th>
                  <th scope="col" class="text-left hidden xl:table-cell">Próximo cierre</th>
                </tr>
              </ng-template>

              <ng-template #body let-row>
                <tr>
                  <td class="font-medium app-text whitespace-nowrap">{{ row.person_full_name }}</td>
                  <td class="text-right tabular-nums whitespace-nowrap">
                    {{ formatCurrency(row.amount, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap hidden lg:table-cell">
                    {{ formatCurrency(row.interest_accrued, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                    {{ formatCurrency(row.interest_outstanding, row.currency_code) }}
                  </td>
                  <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                    {{ formatCurrency(row.interest_prepaid, row.currency_code) }}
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
                    <div class="flex flex-col items-start gap-2">
                      <p-tag
                        [severity]="statusOf(row).severity"
                        [value]="statusOf(row).label"
                        [icon]="statusOf(row).icon"
                      />
                      @if (dueSoonLabel(row.days_to_due, row.interest_outstanding); as label) {
                        <p-tag severity="info" [value]="label" icon="pi pi-bell" />
                      }
                    </div>
                  </td>
                  <td class="whitespace-nowrap hidden lg:table-cell">
                    {{ formatDateOnly(row.disbursement_date) }}
                  </td>
                  <td class="whitespace-nowrap hidden xl:table-cell">
                    {{ formatDateOnly(row.next_due_date) }}
                  </td>
                </tr>
              </ng-template>
            </p-table>
          </div>
        </div>

        <section class="app-card app-card-pad space-y-3" aria-labelledby="beneficiaries-title">
          <h2 id="beneficiaries-title" class="app-section-title">Por beneficiario</h2>

          @if (beneficiariesError()) {
            <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
              <p-message severity="error" styleClass="w-full">{{ beneficiariesError() }}</p-message>
              <p-button
                label="Reintentar"
                icon="pi pi-refresh"
                severity="secondary"
                [outlined]="true"
                (onClick)="loadBeneficiaries()"
              />
            </div>
          } @else if (beneficiariesLoading() && beneficiaryRows().length === 0) {
            <div class="space-y-2" aria-hidden="true">
              @for (item of skeletonRows; track $index) {
                <p-skeleton height="1.5rem" />
              }
            </div>
          } @else if (beneficiaryRows().length === 0) {
            <p class="app-text-muted">No hay beneficiarios con esos filtros.</p>
          } @else {
            <div class="app-table-scroll">
              <p-table
                [value]="beneficiaryRows()"
                [lazy]="true"
                [lazyLoadOnInit]="false"
                [paginator]="beneficiaryTotal() > 0"
                [rows]="beneficiaryPageSize()"
                [first]="beneficiaryFirst()"
                [totalRecords]="beneficiaryTotal()"
                [rowsPerPageOptions]="[10, 20, 50]"
                paginatorDropdownAppendTo="body"
                [showCurrentPageReport]="true"
                currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords}"
                [loading]="beneficiariesLoading()"
                [rowHover]="true"
                dataKey="beneficiary_id"
                [tableStyle]="{ 'min-width': '68rem' }"
                (onLazyLoad)="onBeneficiaryLazyLoad($event)"
              >
                <ng-template #header>
                  <tr>
                    <th scope="col" class="text-left">Beneficiario</th>
                    <th scope="col" class="text-left hidden lg:table-cell">Préstamo</th>
                    <th scope="col" class="text-right">Monto</th>
                    <th scope="col" class="text-right hidden xl:table-cell">% capital</th>
                    <th scope="col" class="text-right hidden md:table-cell">Interés acumulado</th>
                    <th scope="col" class="text-right hidden xl:table-cell">Interés pendiente</th>
                    <th scope="col" class="text-right hidden xl:table-cell">Interés recuperado</th>
                    <th scope="col" class="text-right hidden xl:table-cell">Interés prepagado</th>
                    <th scope="col" class="text-right hidden lg:table-cell">Capital pendiente</th>
                    <th scope="col" class="text-right">Saldo</th>
                    <th scope="col" class="text-left">Estado</th>
                    <th scope="col" class="text-left hidden xl:table-cell">Próximo cierre</th>
                  </tr>
                </ng-template>

                <ng-template #body let-row>
                  <tr>
                    <td class="font-medium app-text whitespace-nowrap">
                      {{ row.person_full_name }}
                      @if (row.is_implicit) {
                        <p-tag
                          class="ml-2"
                          severity="secondary"
                          value="Aporte propio"
                          icon="pi pi-wallet"
                        />
                      }
                    </td>
                    <td class="hidden lg:table-cell whitespace-nowrap">
                      {{ row.loan_person_full_name }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap">
                      {{ formatCurrency(row.amount, row.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                      {{ row.share | number: '1.0-2' }} %
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden md:table-cell">
                      {{ formatCurrency(row.interest_accrued, row.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                      {{ formatCurrency(row.interest_outstanding, row.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                      {{ formatCurrency(row.interest_recovered, row.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                      {{ formatCurrency(row.interest_prepaid, row.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden lg:table-cell">
                      {{ formatCurrency(row.capital_outstanding, row.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap font-semibold app-text">
                      {{ formatCurrency(row.balance, row.currency_code) }}
                    </td>
                    <td class="whitespace-nowrap">
                      <div class="flex flex-col items-start gap-2">
                        <p-tag
                          [severity]="statusOf(row).severity"
                          [value]="statusOf(row).label"
                          [icon]="statusOf(row).icon"
                        />
                        @if (dueSoonLabel(row.days_to_due, row.interest_outstanding); as label) {
                          <p-tag severity="info" [value]="label" icon="pi pi-bell" />
                        }
                      </div>
                    </td>
                    <td class="whitespace-nowrap hidden xl:table-cell">
                      {{ formatDateOnly(row.next_due_date) }}
                    </td>
                  </tr>
                </ng-template>
              </p-table>
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class ReportsComponent extends ReportPageBase {
  readonly rows = signal<ReportLoan[]>([]);
  readonly total = signal<number>(0);
  readonly page = signal<number>(1);
  readonly pageSize = signal<number>(10);

  readonly first = computed<number>(() => (this.page() - 1) * this.pageSize());
  readonly skeletonRows = [0, 1, 2, 3, 4];

  private beneficiarySequence = 0;

  readonly beneficiaryRows = signal<BeneficiaryReportRow[]>([]);
  readonly beneficiaryTotal = signal<number>(0);
  readonly beneficiaryPage = signal<number>(1);
  readonly beneficiaryPageSize = signal<number>(10);
  readonly beneficiariesLoading = signal<boolean>(false);
  readonly beneficiariesError = signal<string | null>(null);
  readonly beneficiaryFirst = computed<number>(
    () => (this.beneficiaryPage() - 1) * this.beneficiaryPageSize(),
  );

  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly dueSoonLabel = dueSoonLabel;

  override async init(): Promise<void> {
    await super.init();
    void this.loadBeneficiaries();
  }

  override async load(): Promise<void> {
    const filters = this.store.filters();
    if (!filters.currencyCode) {
      this.rows.set([]);
      this.total.set(0);
      this.error.set(null);
      this.loading.set(false);
      return;
    }

    const sequence = this.beginLoad();

    try {
      const result = await this.reportsService.list(filters, this.page(), this.pageSize());
      if (this.isStale(sequence)) {
        return;
      }

      this.rows.set(result.rows);
      this.total.set(result.total);

      const target = emptyPageFallback(
        result.rows.length,
        result.total,
        this.page(),
        this.pageSize(),
      );
      if (target !== null) {
        this.page.set(target);
        void this.load();
        return;
      }
    } catch (error) {
      if (this.isStale(sequence)) {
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
      this.finishLoad(sequence);
    }
  }

  async loadBeneficiaries(): Promise<void> {
    const filters = this.store.filters();
    const sequence = ++this.beneficiarySequence;

    if (!filters.currencyCode) {
      this.beneficiaryRows.set([]);
      this.beneficiaryTotal.set(0);
      this.beneficiariesError.set(null);
      this.beneficiariesLoading.set(false);
      return;
    }

    this.beneficiariesLoading.set(true);
    this.beneficiariesError.set(null);

    try {
      const result = await this.reportsService.listBeneficiaries(
        filters,
        this.beneficiaryPage(),
        this.beneficiaryPageSize(),
      );
      if (sequence !== this.beneficiarySequence) {
        return;
      }

      this.beneficiaryRows.set(result.rows);
      this.beneficiaryTotal.set(result.total);

      const target = emptyPageFallback(
        result.rows.length,
        result.total,
        this.beneficiaryPage(),
        this.beneficiaryPageSize(),
      );
      if (target !== null) {
        this.beneficiaryPage.set(target);
        void this.loadBeneficiaries();
      }
    } catch (error) {
      if (sequence !== this.beneficiarySequence) {
        return;
      }
      this.beneficiaryRows.set([]);
      this.beneficiaryTotal.set(0);
      this.beneficiariesError.set(
        error instanceof ReportsError
          ? error.message
          : 'No se pudo cargar el reporte por beneficiario.',
      );
    } finally {
      if (sequence === this.beneficiarySequence) {
        this.beneficiariesLoading.set(false);
      }
    }
  }

  onBeneficiaryLazyLoad(event: TableLazyLoadEvent): void {
    const next = resolveLazyPage(event, this.beneficiaryPage(), this.beneficiaryPageSize());
    if (!next) {
      return;
    }

    this.beneficiaryPage.set(next.page);
    this.beneficiaryPageSize.set(next.pageSize);
    void this.loadBeneficiaries();
  }

  override onFiltersChange(filters: ReportFilters): void {
    this.store.set(filters);
    this.page.set(1);
    this.beneficiaryPage.set(1);
    void this.load();
    void this.loadBeneficiaries();
  }

  override clearFilters(): void {
    this.store.clear();
    this.page.set(1);
    this.beneficiaryPage.set(1);
    void this.load();
    void this.loadBeneficiaries();
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const next = resolveLazyPage(event, this.page(), this.pageSize());
    if (!next) {
      return;
    }

    this.page.set(next.page);
    this.pageSize.set(next.pageSize);
    void this.load();
  }

  statusOf(row: ReportLoan): LoanStatusDisplay {
    return LOAN_STATUS_DISPLAY[row.financial_status];
  }
}
