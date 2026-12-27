import { Component, computed, effect, input, output, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { distinctUntilChanged } from 'rxjs';
import {
  parseDateOnly,
  personLabel,
  startOfToday,
  toDateOnly,
} from '../../loans/utils/loan-format';
import {
  OWNER_BENEFICIARY_ID,
  ReportCurrency,
  ReportFilters,
  ReportPerson,
  ReportStatusFilter,
} from '../models/report.model';

interface SelectOption<T> {
  label: string;
  value: T;
}

/**
 * Filtros compartidos por el dashboard y el reporte. Es un componente de
 * presentación: recibe el estado y emite los cambios; la consulta la hacen las
 * pantallas.
 */
@Component({
  selector: 'app-report-filters',
  imports: [ReactiveFormsModule, ButtonModule, DatePickerModule, SelectModule],
  template: `
    <form
      [formGroup]="form"
      class="app-card app-card-pad app-toolbar"
      aria-label="Filtros de reportes"
      (ngSubmit)="$event.preventDefault()"
    >
      <div class="app-filter-grid">
        <div class="app-field">
          <label for="reports-currency" class="app-label">Moneda</label>
          <p-select
            formControlName="currency"
            inputId="reports-currency"
            [options]="currencyOptions()"
            optionLabel="label"
            optionValue="value"
            [disabled]="loading()"
            class="w-full"
          />
        </div>

        <div class="app-field">
          <label for="reports-from" class="app-label">Desembolso desde</label>
          <p-datepicker
            formControlName="from"
            inputId="reports-from"
            dateFormat="dd/mm/yy"
            [showIcon]="true"
            [maxDate]="today"
            appendTo="body"
            [disabled]="loading()"
            class="w-full"
          />
        </div>

        <div class="app-field">
          <label for="reports-to" class="app-label">Desembolso hasta</label>
          <p-datepicker
            formControlName="to"
            inputId="reports-to"
            dateFormat="dd/mm/yy"
            [showIcon]="true"
            [maxDate]="today"
            appendTo="body"
            [disabled]="loading()"
            class="w-full"
          />
        </div>

        <div class="app-field">
          <label for="reports-person" class="app-label">Persona</label>
          <p-select
            formControlName="person"
            inputId="reports-person"
            [options]="personOptions()"
            optionLabel="label"
            optionValue="value"
            [filter]="true"
            filterBy="label"
            [disabled]="loading()"
            class="w-full"
          />
        </div>

        @if (showBeneficiary()) {
          <div class="app-field">
            <label for="reports-beneficiary" class="app-label">Beneficiario</label>
            <p-select
              formControlName="beneficiary"
              inputId="reports-beneficiary"
              [options]="beneficiaryOptions()"
              optionLabel="label"
              optionValue="value"
              [filter]="true"
              filterBy="label"
              [disabled]="loading()"
              class="w-full"
            />
          </div>
        }

        <div class="app-field">
          <label for="reports-status" class="app-label">Estado</label>
          <p-select
            formControlName="status"
            inputId="reports-status"
            [options]="statusOptions"
            optionLabel="label"
            optionValue="value"
            [disabled]="loading()"
            class="w-full"
          />
        </div>
      </div>

      <div class="app-summary-row">
        @if (peopleError()) {
          <p class="app-error">
            No se pudieron cargar las personas.
            <button type="button" class="underline font-medium" (click)="retryPeople.emit()">
              Reintentar
            </button>
          </p>
        } @else {
          <span></span>
        }

        <p-button
          type="button"
          label="Limpiar filtros"
          icon="pi pi-filter-slash"
          severity="secondary"
          [text]="true"
          [disabled]="loading() || !hasFilters()"
          (onClick)="clear()"
        />
      </div>
    </form>
  `,
})
export class ReportFiltersComponent {
  readonly filters = input.required<ReportFilters>();
  readonly currencies = input.required<ReportCurrency[]>();
  readonly people = input.required<ReportPerson[]>();
  readonly loading = input<boolean>(false);
  readonly peopleError = input<boolean>(false);
  /** El dashboard no filtra por beneficiario: sus tarjetas son totales del préstamo. */
  readonly showBeneficiary = input<boolean>(true);

  readonly filtersChange = output<ReportFilters>();
  readonly retryPeople = output<void>();

  readonly today = startOfToday();

  readonly currencyControl = new FormControl<string>('', { nonNullable: true });
  readonly personControl = new FormControl<string>('', { nonNullable: true });
  readonly beneficiaryControl = new FormControl<string>('', { nonNullable: true });
  readonly statusControl = new FormControl<ReportStatusFilter>('all', { nonNullable: true });
  readonly fromControl = new FormControl<Date | null>(null);
  readonly toControl = new FormControl<Date | null>(null);

  readonly form = new FormGroup({
    currency: this.currencyControl,
    from: this.fromControl,
    to: this.toControl,
    person: this.personControl,
    beneficiary: this.beneficiaryControl,
    status: this.statusControl,
  });

  readonly statusOptions: SelectOption<ReportStatusFilter>[] = [
    { label: 'Todos', value: 'all' },
    { label: 'Vigentes', value: 'current' },
    { label: 'Vencidos', value: 'overdue' },
    { label: 'Cancelados', value: 'paid' },
  ];

  readonly currencyOptions = computed<SelectOption<string>[]>(() =>
    this.currencies().map((currency) => ({
      label: currency.currency_name
        ? `${currency.currency_code} — ${currency.currency_name}`
        : currency.currency_code,
      value: currency.currency_code,
    })),
  );

  readonly personOptions = computed<SelectOption<string>[]>(() => [
    { label: 'Todas', value: '' },
    ...this.people().map((person) => ({
      label: personLabel(person),
      value: person.id,
    })),
  ]);

  readonly beneficiaryOptions = computed<SelectOption<string>[]>(() => [
    { label: 'Todos', value: '' },
    { label: 'Prestamista', value: OWNER_BENEFICIARY_ID },
    ...this.people().map((person) => ({
      label: personLabel(person),
      value: person.id,
    })),
  ]);

  readonly hasFilters = computed<boolean>(() => {
    const filters = this.filters();
    return (
      filters.from !== null ||
      filters.to !== null ||
      filters.personId !== null ||
      filters.beneficiaryId !== null ||
      filters.status !== 'all'
    );
  });

  constructor() {
    effect(() => {
      const filters = this.filters();

      untracked(() => {
        if (this.currencyControl.value !== filters.currencyCode) {
          this.currencyControl.setValue(filters.currencyCode, { emitEvent: false });
        }
        if (this.personControl.value !== (filters.personId ?? '')) {
          this.personControl.setValue(filters.personId ?? '', { emitEvent: false });
        }
        if (this.beneficiaryControl.value !== (filters.beneficiaryId ?? '')) {
          this.beneficiaryControl.setValue(filters.beneficiaryId ?? '', { emitEvent: false });
        }
        if (this.statusControl.value !== filters.status) {
          this.statusControl.setValue(filters.status, { emitEvent: false });
        }
        if (toDateOnly(this.fromControl.value) !== filters.from) {
          this.fromControl.setValue(parseDateOnly(filters.from), { emitEvent: false });
        }
        if (toDateOnly(this.toControl.value) !== filters.to) {
          this.toControl.setValue(parseDateOnly(filters.to), { emitEvent: false });
        }
      });
    });

    this.currencyControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.emitFilters());

    this.personControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.emitFilters());

    this.beneficiaryControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.emitFilters());

    this.statusControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.emitFilters());

    this.fromControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        if (value && this.toControl.value && this.toControl.value < value) {
          this.toControl.setValue(null, { emitEvent: false });
        }
        this.emitFilters();
      });

    this.toControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.emitFilters());
  }

  clear(): void {
    this.personControl.setValue('', { emitEvent: false });
    this.beneficiaryControl.setValue('', { emitEvent: false });
    this.statusControl.setValue('all', { emitEvent: false });
    this.fromControl.setValue(null, { emitEvent: false });
    this.toControl.setValue(null, { emitEvent: false });
    this.emitFilters();
  }

  private emitFilters(): void {
    this.filtersChange.emit({
      currencyCode: this.currencyControl.value,
      from: toDateOnly(this.fromControl.value),
      to: toDateOnly(this.toControl.value),
      personId: this.personControl.value.length > 0 ? this.personControl.value : null,
      beneficiaryId:
        this.beneficiaryControl.value.length > 0 ? this.beneficiaryControl.value : null,
      status: this.statusControl.value,
    });
  }
}
