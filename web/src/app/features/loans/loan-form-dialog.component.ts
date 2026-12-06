import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { parseDateOnly, personLabel, startOfToday } from './loan-format';
import { CatalogOption, Loan, LoanPerson } from './loan.model';
import {
  LoanFormRawValue,
  amountValidator,
  interestRateValidator,
  loanDatesValidator,
  requiredDate,
  requiredNumber,
  toLoanInput,
} from './loan-form.validators';
import { LoansError, LoansService } from './loans.service';

interface LoanFormControls {
  person_id: FormControl<string | null>;
  amount: FormControl<number | null>;
  currency_id: FormControl<string | null>;
  interest_rate: FormControl<number | null>;
  disbursement_date: FormControl<Date | null>;
  due_date: FormControl<Date | null>;
  payment_modality_id: FormControl<string | null>;
  description: FormControl<string>;
}

@Component({
  selector: 'app-loan-form-dialog',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TextareaModule,
  ],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (onHide)="closed.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closable]="!isSaving()"
      [closeOnEscape]="!isSaving()"
      [style]="{ width: '42rem', maxWidth: 'calc(100vw - 2rem)' }"
      [header]="title()"
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4" novalidate>
        @if (formError()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ formError() }}
          </p-message>
        }

        @if (optionsError()) {
          <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
            <p-message severity="error" styleClass="w-full">
              No se pudieron cargar las personas o los catálogos del préstamo.
            </p-message>
            <p-button
              type="button"
              label="Reintentar"
              icon="pi pi-refresh"
              severity="secondary"
              [outlined]="true"
              [loading]="loadingOptions()"
              (onClick)="loadOptions()"
            />
          </div>
        }

        @if (noPeople()) {
          <p-message severity="warn" styleClass="w-full">
            No hay personas activas.
            <a routerLink="/people" class="underline font-medium">Registra una persona</a>
            antes de crear un préstamo.
          </p-message>
        }

        @if (isLockedByPayments()) {
          <p-message severity="info" styleClass="w-full">
            Este préstamo tiene pagos vigentes: monto, tasa, moneda y fecha de desembolso no se
            pueden modificar (RN-13).
          </p-message>
        }

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="flex flex-col gap-1.5 md:col-span-2">
            <label for="person_id" class="text-sm font-medium app-text">Persona</label>
            @if (mode() === 'edit') {
              <input
                id="person_id"
                type="text"
                pInputText
                class="w-full"
                [value]="loan()?.person_full_name ?? ''"
                readonly
                aria-readonly="true"
              />
              <small class="app-text-muted text-xs">
                La persona no se puede cambiar en un préstamo existente (RN-20).
              </small>
            } @else {
              <p-select
                inputId="person_id"
                formControlName="person_id"
                [options]="personOptions()"
                optionLabel="label"
                optionValue="value"
                [filter]="true"
                filterBy="label"
                placeholder="Selecciona una persona"
                [loading]="loadingOptions()"
                [fluid]="true"
                [invalid]="isInvalid('person_id')"
                [attr.aria-invalid]="isInvalid('person_id')"
                [attr.aria-describedby]="isInvalid('person_id') ? 'person_id-error' : null"
              />
              @if (isInvalid('person_id')) {
                <small id="person_id-error" class="app-danger text-xs" aria-live="polite">
                  Selecciona una persona.
                </small>
              }
            }
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="amount" class="text-sm font-medium app-text">Monto</label>
            <p-inputnumber
              inputId="amount"
              formControlName="amount"
              mode="decimal"
              [minFractionDigits]="0"
              [maxFractionDigits]="2"
              [useGrouping]="false"
              [fluid]="true"
              [invalid]="isInvalid('amount')"
              [attr.aria-invalid]="isInvalid('amount')"
              [attr.aria-describedby]="isInvalid('amount') ? 'amount-error' : null"
            />
            @if (isInvalid('amount')) {
              <small id="amount-error" class="app-danger text-xs" aria-live="polite">
                @if (form.controls.amount.hasError('required')) {
                  El monto es obligatorio.
                } @else if (form.controls.amount.hasError('amountPositive')) {
                  El monto debe ser mayor que 0.
                } @else if (form.controls.amount.hasError('amountMax')) {
                  El monto no puede superar 999,999,999,999.99.
                } @else if (form.controls.amount.hasError('amountDecimals')) {
                  El monto admite hasta 2 decimales.
                } @else {
                  Ingresa un monto válido.
                }
              </small>
            }
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="currency_id" class="text-sm font-medium app-text">Moneda</label>
            <p-select
              inputId="currency_id"
              formControlName="currency_id"
              [options]="currencyOptions()"
              optionLabel="label"
              optionValue="value"
              placeholder="Selecciona la moneda"
              [loading]="loadingOptions()"
              [fluid]="true"
              [invalid]="isInvalid('currency_id')"
              [attr.aria-invalid]="isInvalid('currency_id')"
              [attr.aria-describedby]="isInvalid('currency_id') ? 'currency_id-error' : null"
            />
            @if (isInvalid('currency_id')) {
              <small id="currency_id-error" class="app-danger text-xs" aria-live="polite">
                Selecciona la moneda.
              </small>
            }
            <small class="app-text-muted text-xs">
              La moneda define el formato de los importes del préstamo.
            </small>
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="interest_rate" class="text-sm font-medium app-text">
              Tasa de interés
            </label>
            <p-inputnumber
              inputId="interest_rate"
              formControlName="interest_rate"
              mode="decimal"
              suffix=" %"
              [min]="0"
              [max]="100"
              [minFractionDigits]="0"
              [maxFractionDigits]="2"
              [useGrouping]="false"
              [fluid]="true"
              [invalid]="isInvalid('interest_rate')"
              [attr.aria-invalid]="isInvalid('interest_rate')"
              [attr.aria-describedby]="isInvalid('interest_rate') ? 'interest_rate-error' : null"
            />
            @if (isInvalid('interest_rate')) {
              <small id="interest_rate-error" class="app-danger text-xs" aria-live="polite">
                @if (form.controls.interest_rate.hasError('required')) {
                  La tasa es obligatoria.
                } @else if (form.controls.interest_rate.hasError('interestRateRange')) {
                  La tasa debe estar entre 0 y 100.
                } @else if (form.controls.interest_rate.hasError('interestRateDecimals')) {
                  La tasa admite hasta 2 decimales.
                } @else {
                  Ingresa una tasa válida.
                }
              </small>
            }
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="payment_modality_id" class="text-sm font-medium app-text">
              Modalidad de pago
            </label>
            <p-select
              inputId="payment_modality_id"
              formControlName="payment_modality_id"
              [options]="modalities()"
              optionLabel="name"
              optionValue="id"
              placeholder="Selecciona la modalidad"
              [loading]="loadingOptions()"
              [fluid]="true"
              [invalid]="isInvalid('payment_modality_id')"
              [attr.aria-invalid]="isInvalid('payment_modality_id')"
              [attr.aria-describedby]="
                isInvalid('payment_modality_id') ? 'payment_modality_id-error' : null
              "
            />
            @if (isInvalid('payment_modality_id')) {
              <small id="payment_modality_id-error" class="app-danger text-xs" aria-live="polite">
                Selecciona la modalidad de pago.
              </small>
            }
            <small class="app-text-muted text-xs">
              Es informativa: no altera el vencimiento ni los pagos (RN-23).
            </small>
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="disbursement_date" class="text-sm font-medium app-text">
              Fecha de desembolso
            </label>
            <p-datepicker
              inputId="disbursement_date"
              formControlName="disbursement_date"
              dateFormat="dd/mm/yy"
              [maxDate]="today"
              [readonlyInput]="true"
              [showIcon]="true"
              [fluid]="true"
              [invalid]="isInvalid('disbursement_date') || showDisbursementInFuture()"
              [attr.aria-invalid]="isInvalid('disbursement_date') || showDisbursementInFuture()"
              [attr.aria-describedby]="
                isInvalid('disbursement_date') || showDisbursementInFuture()
                  ? 'disbursement_date-error'
                  : null
              "
            />
            @if (isInvalid('disbursement_date')) {
              <small id="disbursement_date-error" class="app-danger text-xs" aria-live="polite">
                La fecha de desembolso es obligatoria.
              </small>
            } @else if (showDisbursementInFuture()) {
              <small id="disbursement_date-error" class="app-danger text-xs" aria-live="polite">
                La fecha de desembolso no puede ser futura.
              </small>
            }
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="due_date" class="text-sm font-medium app-text">
              Fecha de vencimiento
            </label>
            <p-datepicker
              inputId="due_date"
              formControlName="due_date"
              dateFormat="dd/mm/yy"
              [minDate]="dueDateMin()"
              [readonlyInput]="true"
              [showIcon]="true"
              [fluid]="true"
              [invalid]="
                isInvalid('due_date') || showDueBeforeDisbursement() || showDueBeforePayment()
              "
              [attr.aria-invalid]="
                isInvalid('due_date') || showDueBeforeDisbursement() || showDueBeforePayment()
              "
              [attr.aria-describedby]="
                isInvalid('due_date') || showDueBeforeDisbursement() || showDueBeforePayment()
                  ? 'due_date-error'
                  : null
              "
            />
            @if (isInvalid('due_date')) {
              <small id="due_date-error" class="app-danger text-xs" aria-live="polite">
                La fecha de vencimiento es obligatoria.
              </small>
            } @else if (showDueBeforeDisbursement()) {
              <small id="due_date-error" class="app-danger text-xs" aria-live="polite">
                La fecha de vencimiento no puede ser anterior a la fecha de desembolso.
              </small>
            } @else if (showDueBeforePayment()) {
              <small id="due_date-error" class="app-danger text-xs" aria-live="polite">
                La fecha de vencimiento no puede ser anterior a la fecha de un pago vigente.
              </small>
            }
          </div>

          <div class="flex flex-col gap-1.5 md:col-span-2">
            <label for="description" class="text-sm font-medium app-text">Descripción</label>
            <textarea
              id="description"
              pTextarea
              formControlName="description"
              rows="3"
              class="w-full"
              placeholder="Opcional"
            ></textarea>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <p-button
            type="button"
            label="Cancelar"
            severity="secondary"
            [outlined]="true"
            [disabled]="isSaving()"
            (onClick)="onVisibleChange(false)"
          />
          <p-button
            type="submit"
            [label]="mode() === 'edit' ? 'Guardar cambios' : 'Guardar'"
            icon="pi pi-check"
            [loading]="isSaving()"
            [disabled]="isSaving() || optionsError() || noPeople()"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class LoanFormDialogComponent implements OnInit {
  private readonly loansService = inject(LoansService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly loan = input<Loan | null>(null);
  readonly saved = output<'create' | 'edit'>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly optionsError = signal<boolean>(false);
  readonly loadingOptions = signal<boolean>(true);
  readonly people = signal<LoanPerson[]>([]);
  readonly currencies = signal<CatalogOption[]>([]);
  readonly modalities = signal<CatalogOption[]>([]);

  readonly today = startOfToday();
  readonly mode = computed<'create' | 'edit'>(() => (this.loan() ? 'edit' : 'create'));
  readonly title = computed(() => (this.loan() ? 'Editar préstamo' : 'Registrar préstamo'));
  readonly isLockedByPayments = computed<boolean>(
    () => (this.loan()?.active_payments_count ?? 0) > 0,
  );
  readonly noPeople = computed<boolean>(
    () =>
      !this.loan() && !this.loadingOptions() && !this.optionsError() && this.people().length === 0,
  );
  readonly personOptions = computed(() =>
    this.people().map((person) => ({ label: personLabel(person), value: person.id })),
  );
  readonly currencyOptions = computed(() =>
    this.currencies().map((currency) => ({
      label: `${currency.code} — ${currency.name}`,
      value: currency.id,
    })),
  );

  form!: FormGroup<LoanFormControls>;
  private latestPaymentDate: Date | null = null;
  private initialDueDate: Date | null = null;

  ngOnInit(): void {
    const loan = this.loan();
    this.latestPaymentDate = parseDateOnly(loan?.latest_active_payment_date ?? null);
    this.initialDueDate = parseDateOnly(loan?.due_date ?? null);

    this.form = new FormGroup<LoanFormControls>(
      {
        person_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        amount: new FormControl<number | null>(null, {
          validators: [requiredNumber, amountValidator],
        }),
        currency_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        interest_rate: new FormControl<number | null>(null, {
          validators: [requiredNumber, interestRateValidator],
        }),
        disbursement_date: new FormControl<Date | null>(null, {
          validators: [requiredDate],
        }),
        due_date: new FormControl<Date | null>(null, {
          validators: [requiredDate],
        }),
        payment_modality_id: new FormControl<string | null>(null, {
          validators: [Validators.required],
        }),
        description: new FormControl('', { nonNullable: true }),
      },
      {
        validators: [
          loanDatesValidator({
            today: this.today,
            latestPaymentDate: this.latestPaymentDate,
            initialDueDate: this.initialDueDate,
          }),
        ],
      },
    );

    if (loan) {
      this.form.patchValue({
        person_id: loan.person_id,
        amount: loan.amount,
        currency_id: loan.currency_id,
        interest_rate: loan.interest_rate,
        disbursement_date: parseDateOnly(loan.disbursement_date),
        due_date: parseDateOnly(loan.due_date),
        payment_modality_id: loan.payment_modality_id,
        description: loan.description ?? '',
      });
      this.form.controls.person_id.disable();

      if (loan.active_payments_count > 0) {
        this.form.controls.amount.disable();
        this.form.controls.interest_rate.disable();
        this.form.controls.currency_id.disable();
        this.form.controls.disbursement_date.disable();
      }
    }

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });

    void this.loadOptions();
  }

  async loadOptions(): Promise<void> {
    this.loadingOptions.set(true);
    this.optionsError.set(false);

    const [peopleResult, currenciesResult, modalitiesResult] = await Promise.allSettled([
      this.loansService.listPeople(),
      this.loansService.listCurrencies(),
      this.loansService.listPaymentModalities(),
    ]);

    if (peopleResult.status === 'fulfilled') {
      this.people.set(peopleResult.value);
    } else if (!this.loan()) {
      this.optionsError.set(true);
    }

    if (currenciesResult.status === 'fulfilled') {
      this.currencies.set(currenciesResult.value);

      if (!this.loan()) {
        const preferred =
          currenciesResult.value.find((currency) => currency.code === 'PEN') ??
          currenciesResult.value[0];

        if (preferred) {
          this.form.controls.currency_id.setValue(preferred.id);
        } else {
          this.optionsError.set(true);
        }
      }
    } else if (!this.loan()) {
      this.optionsError.set(true);
    }

    if (modalitiesResult.status === 'fulfilled') {
      this.modalities.set(modalitiesResult.value);
    } else {
      this.optionsError.set(true);
    }

    this.loadingOptions.set(false);
  }

  isInvalid(field: keyof LoanFormControls): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.dirty || control.touched);
  }

  showDisbursementInFuture(): boolean {
    return this.form.hasError('disbursementInFuture') && this.datesTouched();
  }

  showDueBeforeDisbursement(): boolean {
    return this.form.hasError('dueBeforeDisbursement') && this.datesTouched();
  }

  showDueBeforePayment(): boolean {
    return this.form.hasError('dueBeforePayment') && this.datesTouched();
  }

  dueDateMin(): Date | null {
    if (!this.form) {
      return this.latestPaymentDate;
    }

    const disbursement = this.form.controls.disbursement_date.value;
    if (!disbursement) {
      return this.latestPaymentDate;
    }
    if (!this.latestPaymentDate) {
      return disbursement;
    }

    return disbursement.getTime() >= this.latestPaymentDate.getTime()
      ? disbursement
      : this.latestPaymentDate;
  }

  onVisibleChange(value: boolean): void {
    if (!value && this.isSaving()) {
      return;
    }
    this.visible.set(value);
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid || this.optionsError() || this.noPeople()) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.isSaving.set(true);
    this.formError.set(null);

    try {
      const input = toLoanInput(this.form.getRawValue() as LoanFormRawValue);
      const loan = this.loan();

      if (loan) {
        await this.loansService.update(loan.id, input);
      } else {
        await this.loansService.create(input);
      }

      this.saved.emit(this.mode());
    } catch (error) {
      this.formError.set(
        error instanceof LoansError
          ? error.message
          : 'No se pudo guardar el préstamo. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  private datesTouched(): boolean {
    const disbursement = this.form.controls.disbursement_date;
    const due = this.form.controls.due_date;
    return disbursement.dirty || disbursement.touched || due.dirty || due.touched;
  }

  private focusFirstInvalid(): void {
    const fieldOrder: (keyof LoanFormControls)[] = [
      'person_id',
      'amount',
      'interest_rate',
      'disbursement_date',
      'due_date',
      'payment_modality_id',
      'description',
    ];

    // Se espera un ciclo para que los mensajes de error ya estén en el DOM.
    setTimeout(() => {
      let field = fieldOrder.find((name) => this.form.controls[name].invalid);

      if (!field) {
        if (this.form.hasError('disbursementInFuture')) {
          field = 'disbursement_date';
        } else if (
          this.form.hasError('dueBeforeDisbursement') ||
          this.form.hasError('dueBeforePayment')
        ) {
          field = 'due_date';
        }
      }

      if (!field) {
        return;
      }

      const element = this.host.nativeElement.querySelector<HTMLElement>(`#${field}`);
      if (!element) {
        return;
      }

      element.focus();
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
}
