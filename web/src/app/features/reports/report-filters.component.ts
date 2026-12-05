import { Component, computed, effect, input, output, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { distinctUntilChanged } from 'rxjs';
import { parseDateOnly, personLabel, startOfToday, toDateOnly } from '../loans/loan-format';
import { ReportCurrency, ReportFilters, ReportPerson, ReportStatusFilter } from './report.model';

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
      class="app-surface border app-border rounded-md p-4 space-y-3"
      aria-label="Filtros de reportes"
      (ngSubmit)="$event.preventDefault()"
    >
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div class="flex flex-col gap-1.5">
          <label for="reports-currency" class="text-sm font-medium app-text">Moneda</label>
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

        <div class="flex flex-col gap-1.5">
          <label for="reports-from" class="text-sm font-medium app-text">Desembolso desde</label>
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

        <div class="flex flex-col gap-1.5">
          <label for="reports-to" class="text-sm font-medium app-text">Desembolso hasta</label>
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

        <div class="flex flex-col gap-1.5">
          <label for="reports-person" class="text-sm font-medium app-text">Persona</label>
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

        <div class="flex flex-col gap-1.5">
          <label for="reports-status" class="text-sm font-medium app-text">Estado</label>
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

      <div class="flex flex-wrap items-center justify-between gap-2">
        @if (peopleError()) {
          <p class="text-xs app-danger">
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
  readonly personControl = new FormControl<string>('', { nonNullable: true });
  readonly statusControl = new FormControl<ReportStatusFilter>('all', { nonNullable: true });
  readonly fromControl = new FormControl<Date | null>(null);
  readonly toControl = new FormControl<Date | null>(null);

  readonly form = new FormGroup({
    currency: this.currencyControl,
    from: this.fromControl,
    to: this.toControl,
    person: this.personControl,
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

  readonly hasFilters = computed<boolean>(() => {
    const filters = this.filters();
    return (
      filters.from !== null ||
      filters.to !== null ||
      filters.personId !== null ||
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
      status: this.statusControl.value,
    });
  }
}
