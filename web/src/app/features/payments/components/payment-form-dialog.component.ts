import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePicker, DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { canCloseDialog, isControlInvalid } from '../../../shared/forms/dialog-state';
import { formatCurrency, parseDateOnly, startOfToday } from '../../loans/utils/loan-format';
import {
  requiredDate,
  requiredNumber,
  requiredTrimmed,
} from '../../loans/validators/loan-form.validators';
import { Loan } from '../../loans/models/loan.model';
import {
  PAYMENT_TYPE_CAPITAL,
  PAYMENT_TYPE_INTEREST,
  PaymentFormPrefill,
  PaymentTypeOption,
} from '../models/payment.model';
import {
  MAX_PAYMENT_AMOUNT,
  PaymentFormRawValue,
  paymentAmountValidator,
  paymentDateValidator,
  toPaymentInput,
} from '../validators/payment-form.validators';
import { PaymentsError, PaymentsService } from '../services/payments.service';

interface PaymentFormControls {
  amount: FormControl<number | null>;
  payment_date: FormControl<Date | null>;
  payment_type_id: FormControl<string | null>;
  notes: FormControl<string>;
}

@Component({
  selector: 'app-payment-form-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    InputNumberModule,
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
      styleClass="app-dialog-md"
      header="Registrar pago"
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="app-form-stack" novalidate>
        @if (formError()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ formError() }}
          </p-message>
        }

        <div class="app-card app-card-pad-sm text-sm space-y-1">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Préstamo</span>
            <span class="app-text font-medium text-right">{{ loan().person_full_name }}</span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Capital pendiente</span>
            <span class="app-text tabular-nums text-right">
              {{ formatCurrency(loan().capital_outstanding, loan().currency_code) }}
            </span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Interés pendiente</span>
            <span class="app-text tabular-nums text-right">
              {{ formatCurrency(loan().interest_outstanding, loan().currency_code) }}
            </span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Saldo pendiente</span>
            <span class="app-text font-semibold tabular-nums text-right">
              {{ formatCurrency(loan().balance, loan().currency_code) }}
            </span>
          </div>
        </div>

        <div class="app-form-grid">
          <div class="app-field app-span-2">
            <label for="payment_type" class="app-label">Tipo de pago</label>
            <p-select
              inputId="payment_type"
              formControlName="payment_type_id"
              [options]="paymentTypes()"
              optionLabel="name"
              optionValue="id"
              placeholder="Selecciona capital o interés"
              [fluid]="true"
              [invalid]="isInvalid('payment_type_id')"
              [attr.aria-invalid]="isInvalid('payment_type_id')"
              [attr.aria-describedby]="isInvalid('payment_type_id') ? 'payment_type-error' : null"
            />
            @if (isInvalid('payment_type_id')) {
              <small id="payment_type-error" class="app-error" aria-live="polite">
                El tipo de pago es obligatorio.
              </small>
            } @else if (isInterestSelected() && interestUnlimited()) {
              <small class="app-text-muted">
                Interés pendiente:
                {{ formatCurrency(loan().interest_outstanding, loan().currency_code) }}. Puedes
                adelantar cualquier monto: el exceso queda prepagado.
              </small>
            } @else if (selectedAvailable(); as available) {
              <small class="app-text-muted">
                Disponible: {{ formatCurrency(available, loan().currency_code) }}
              </small>
            }
          </div>

          <div class="app-field">
            <label for="payment_amount" class="app-label">
              Monto ({{ loan().currency_code ?? 'PEN' }})
            </label>
            <p-inputnumber
              inputId="payment_amount"
              formControlName="amount"
              mode="decimal"
              [min]="0"
              [minFractionDigits]="0"
              [maxFractionDigits]="2"
              [useGrouping]="false"
              [fluid]="true"
              [invalid]="isInvalid('amount')"
              [attr.aria-invalid]="isInvalid('amount')"
              [attr.aria-describedby]="isInvalid('amount') ? 'payment_amount-error' : null"
            />
            @if (isInvalid('amount')) {
              <small id="payment_amount-error" class="app-error" aria-live="polite">
                @if (form.controls.amount.hasError('required')) {
                  El monto es obligatorio.
                } @else if (form.controls.amount.hasError('amountPositive')) {
                  El monto debe ser mayor que 0.
                } @else if (form.controls.amount.hasError('amountAboveAvailable')) {
                  {{ amountAvailableError() }}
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

          <div class="app-field">
            <label for="payment_date" class="app-label">Fecha de pago</label>
            <p-datepicker
              #paymentDatePicker
              inputId="payment_date"
              formControlName="payment_date"
              dateFormat="dd/mm/yy"
              [minDate]="disbursementDate()"
              [maxDate]="today"
              [readonlyInput]="true"
              [showOnFocus]="false"
              [showIcon]="true"
              appendTo="body"
              (click)="openDateOnClick($event, paymentDatePicker)"
              [fluid]="true"
              [invalid]="isInvalid('payment_date')"
              [attr.aria-invalid]="isInvalid('payment_date')"
              [attr.aria-describedby]="isInvalid('payment_date') ? 'payment_date-error' : null"
            />
            @if (isInvalid('payment_date')) {
              <small id="payment_date-error" class="app-error" aria-live="polite">
                @if (form.controls.payment_date.hasError('required')) {
                  La fecha de pago es obligatoria.
                } @else if (form.controls.payment_date.hasError('dateBeforeDisbursement')) {
                  La fecha de pago no puede ser anterior al desembolso.
                } @else if (form.controls.payment_date.hasError('dateAfterToday')) {
                  La fecha de pago no puede ser futura.
                } @else {
                  Ingresa una fecha válida.
                }
              </small>
            }
          </div>

          <div class="app-field app-span-2">
            <label for="payment_notes" class="app-label">Notas</label>
            <textarea
              id="payment_notes"
              pTextarea
              formControlName="notes"
              rows="2"
              class="w-full"
              placeholder="Opcional"
            ></textarea>
          </div>
        </div>

        <p-message severity="info" styleClass="w-full">
          El pago se aplica solo al componente del tipo elegido: capital o interés. El saldo lo
          calcula la base de datos. Si adelantas interés, el exceso queda prepagado y se consume al
          iniciar los siguientes periodos.
        </p-message>

        <div class="app-actions">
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
            label="Registrar pago"
            icon="pi pi-check"
            [loading]="isSaving()"
            [disabled]="isSaving()"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class PaymentFormDialogComponent implements OnInit {
  private readonly paymentsService = inject(PaymentsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loan = input.required<Loan>();
  readonly prefill = input<PaymentFormPrefill | null>(null);
  readonly saved = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly paymentTypes = signal<PaymentTypeOption[]>([]);
  readonly selectedTypeCode = signal<string | null>(null);
  readonly formatCurrency = formatCurrency;
  readonly today = startOfToday();
  readonly disbursementDate = computed<Date | null>(() =>
    parseDateOnly(this.loan().disbursement_date),
  );
  readonly availability = computed<{ capital: number; interest: number }>(() => ({
    capital: Math.max(this.loan().capital_outstanding, 0),
    interest: Math.max(this.loan().interest_outstanding, 0),
  }));
  /** Con capital pendiente el interés adelantado no tiene tope: el exceso se prepaga (RN-07 v4). */
  readonly interestUnlimited = computed<boolean>(() => this.loan().capital_outstanding > 0);
  readonly isInterestSelected = computed<boolean>(
    () => this.selectedTypeCode() === PAYMENT_TYPE_INTEREST,
  );
  readonly selectedAvailable = computed<number | null>(() => {
    const code = this.selectedTypeCode();
    if (code === PAYMENT_TYPE_CAPITAL) {
      return this.availability().capital;
    }
    if (code === PAYMENT_TYPE_INTEREST) {
      return this.interestUnlimited() ? null : this.availability().interest;
    }
    return null;
  });
  readonly maxAvailable = computed<number>(() => {
    const available = this.availability();
    if (this.selectedTypeCode() === null) {
      return Math.max(available.capital, available.interest);
    }
    if (this.isInterestSelected() && this.interestUnlimited()) {
      return MAX_PAYMENT_AMOUNT;
    }
    return this.selectedAvailable() ?? 0;
  });

  form!: FormGroup<PaymentFormControls>;

  ngOnInit(): void {
    const loan = this.loan();
    const prefill = this.prefill();

    this.form = new FormGroup<PaymentFormControls>({
      amount: new FormControl<number | null>(prefill?.amount ?? null, {
        validators: [requiredNumber, paymentAmountValidator(this.maxAvailable())],
      }),
      payment_date: new FormControl<Date | null>(this.today, {
        validators: [
          requiredDate,
          paymentDateValidator(parseDateOnly(loan.disbursement_date), this.today),
        ],
      }),
      payment_type_id: new FormControl<string | null>(null, {
        validators: [requiredTrimmed],
      }),
      notes: new FormControl(prefill?.notes ?? '', { nonNullable: true }),
    });

    this.form.controls.payment_type_id.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        this.selectedTypeCode.set(this.typeCodeFor(id));
        const amount = this.form.controls.amount;
        amount.setValidators([requiredNumber, paymentAmountValidator(this.maxAvailable())]);
        amount.updateValueAndValidity({ emitEvent: false });
      });

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });

    void this.loadPaymentTypes();
  }

  isInvalid(field: keyof PaymentFormControls): boolean {
    return isControlInvalid(this.form.controls[field]);
  }

  /**
   * Abre el calendario al pulsar el campo. Se mantiene `showOnFocus` desactivado
   * para que tabular hasta la fecha no abra un overlay inesperado.
   */
  openDateOnClick(event: MouseEvent, picker: DatePicker): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) {
      return;
    }
    picker.showOverlay();
  }

  amountAvailableError(): string {
    if (this.selectedTypeCode() === PAYMENT_TYPE_INTEREST) {
      return 'El monto no puede superar el interés pendiente.';
    }
    if (this.selectedTypeCode() === PAYMENT_TYPE_CAPITAL) {
      return 'El monto no puede superar el capital pendiente.';
    }
    return 'El monto no puede superar el disponible del préstamo.';
  }

  onVisibleChange(value: boolean): void {
    if (canCloseDialog(value, this.isSaving())) {
      this.visible.set(value);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.formError.set(null);

    try {
      const input = toPaymentInput(this.form.getRawValue() as PaymentFormRawValue);
      await this.paymentsService.register(this.loan().id, input);
      this.saved.emit();
    } catch (error) {
      this.formError.set(
        error instanceof PaymentsError
          ? error.message
          : 'No se pudo registrar el pago. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  private typeCodeFor(id: string | null): string | null {
    return this.paymentTypes().find((type) => type.id === id)?.code ?? null;
  }

  private async loadPaymentTypes(): Promise<void> {
    try {
      const types = await this.paymentsService.listPaymentTypes();
      this.paymentTypes.set(types);
      this.applyPrefill(types);
    } catch (error) {
      this.formError.set(
        error instanceof PaymentsError ? error.message : 'No se pudieron cargar los tipos de pago.',
      );
    }
  }

  private applyPrefill(types: PaymentTypeOption[]): void {
    const prefill = this.prefill();
    if (!prefill) {
      return;
    }

    const type = types.find((option) => option.code === prefill.payment_type_code);
    if (!type) {
      this.formError.set(
        prefill.payment_type_code === PAYMENT_TYPE_INTEREST
          ? 'El tipo de pago de interés no está disponible.'
          : 'El tipo de pago seleccionado no está disponible.',
      );
      return;
    }

    this.form.controls.payment_type_id.setValue(type.id);
  }
}
