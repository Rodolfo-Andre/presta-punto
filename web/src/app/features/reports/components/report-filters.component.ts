import { Component, computed, effect, input, output, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { MultiSelectModule } from 'primeng/multiselect';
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
  ReportStatus,
} from '../models/report.model';

interface SelectOption<T> {
  label: string;
  value: T;
}

function sameSelection<T>(left: readonly T[], right: readonly T[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value));
}

/**
 * Filtros compartidos por el dashboard y el reporte. Es un componente de
 * presentación: recibe el estado y emite los cambios; la consulta la hacen las
 * pantallas.
 */
@Component({
  selector: 'app-report-filters',
  imports: [ReactiveFormsModule, ButtonModule, DatePickerModule, MultiSelectModule, SelectModule],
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
            [fluid]="true"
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
            [fluid]="true"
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
            [fluid]="true"
          />
        </div>

        <div class="app-field">
          <label id="reports-person-label" for="reports-person" class="app-label">Persona</label>
          <p-multiselect
            formControlName="person"
            inputId="reports-person"
            ariaLabelledBy="reports-person-label"
            [options]="personOptions()"
            optionLabel="label"
            optionValue="value"
            placeholder="Todas"
            display="chip"
            [filter]="true"
            filterBy="label"
            [disabled]="loading()"
            [fluid]="true"
          />
        </div>

        <div class="app-field">
          <label id="reports-beneficiary-label" for="reports-beneficiary" class="app-label">
            Beneficiario
          </label>
          <p-multiselect
            formControlName="beneficiary"
            inputId="reports-beneficiary"
            ariaLabelledBy="reports-beneficiary-label"
            [options]="beneficiaryOptions()"
            optionLabel="label"
            optionValue="value"
            placeholder="Todos"
            display="chip"
            [filter]="true"
            filterBy="label"
            [disabled]="loading()"
            [fluid]="true"
          />
        </div>

        <div class="app-field">
          <label id="reports-status-label" for="reports-status" class="app-label">Estado</label>
          <p-multiselect
            formControlName="status"
            inputId="reports-status"
            ariaLabelledBy="reports-status-label"
            [options]="statusOptions"
            optionLabel="label"
            optionValue="value"
            placeholder="Todos"
            display="chip"
            [disabled]="loading()"
            [fluid]="true"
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

  readonly filtersChange = output<ReportFilters>();
  readonly retryPeople = output<void>();

  readonly today = startOfToday();

  readonly currencyControl = new FormControl<string>('', { nonNullable: true });
  readonly personControl = new FormControl<string[]>([], { nonNullable: true });
  readonly beneficiaryControl = new FormControl<string[]>([], { nonNullable: true });
  readonly statusControl = new FormControl<ReportStatus[]>([], { nonNullable: true });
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

  readonly statusOptions: SelectOption<ReportStatus>[] = [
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

  readonly personOptions = computed<SelectOption<string>[]>(() =>
    this.people().map((person) => ({
      label: personLabel(person),
      value: person.id,
    })),
  );

  readonly beneficiaryOptions = computed<SelectOption<string>[]>(() => [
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
      filters.personIds.length > 0 ||
      filters.beneficiaryIds.length > 0 ||
      filters.statuses.length > 0
    );
  });

  constructor() {
    effect(() => {
      const filters = this.filters();

      untracked(() => {
        if (this.currencyControl.value !== filters.currencyCode) {
          this.currencyControl.setValue(filters.currencyCode, { emitEvent: false });
        }
        if (!sameSelection(this.personControl.value, filters.personIds)) {
          this.personControl.setValue([...filters.personIds], { emitEvent: false });
        }
        if (!sameSelection(this.beneficiaryControl.value, filters.beneficiaryIds)) {
          this.beneficiaryControl.setValue([...filters.beneficiaryIds], { emitEvent: false });
        }
        if (!sameSelection(this.statusControl.value, filters.statuses)) {
          this.statusControl.setValue([...filters.statuses], { emitEvent: false });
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
    this.personControl.setValue([], { emitEvent: false });
    this.beneficiaryControl.setValue([], { emitEvent: false });
    this.statusControl.setValue([], { emitEvent: false });
    this.fromControl.setValue(null, { emitEvent: false });
    this.toControl.setValue(null, { emitEvent: false });
    this.emitFilters();
  }

  private emitFilters(): void {
    this.filtersChange.emit({
      currencyCode: this.currencyControl.value,
      from: toDateOnly(this.fromControl.value),
      to: toDateOnly(this.toControl.value),
      personIds: [...this.personControl.value],
      beneficiaryIds: [...this.beneficiaryControl.value],
      statuses: [...this.statusControl.value],
    });
  }
}
