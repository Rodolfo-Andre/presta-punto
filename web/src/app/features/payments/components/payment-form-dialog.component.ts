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
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { canCloseDialog, isControlInvalid } from '../../../shared/forms/dialog-state';
import { formatCurrency, parseDateOnly, startOfToday } from '../../loans/utils/loan-format';
import { requiredDate, requiredNumber } from '../../loans/validators/loan-form.validators';
import { Loan } from '../../loans/models/loan.model';
import {
  PaymentFormRawValue,
  paymentAmountValidator,
  paymentDateValidator,
  toPaymentInput,
} from '../validators/payment-form.validators';
import { PaymentsError, PaymentsService } from '../services/payments.service';

interface PaymentFormControls {
  amount: FormControl<number | null>;
  payment_date: FormControl<Date | null>;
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
          <div class="app-field">
            <label for="payment_amount" class="app-label">
              Monto ({{ loan().currency_code ?? 'PEN' }})
            </label>
            <p-inputnumber
              inputId="payment_amount"
              formControlName="amount"
              mode="decimal"
              [min]="0"
              [max]="loan().balance"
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
                } @else if (form.controls.amount.hasError('amountAboveBalance')) {
                  El monto no puede superar el saldo pendiente.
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
              inputId="payment_date"
              formControlName="payment_date"
              dateFormat="dd/mm/yy"
              [minDate]="disbursementDate()"
              [maxDate]="today"
              [readonlyInput]="true"
              [showOnFocus]="false"
              [showIcon]="true"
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
          El pago se aplica primero al interés pendiente y luego al capital. El saldo lo calcula la
          base de datos.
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
  readonly saved = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly formatCurrency = formatCurrency;
  readonly today = startOfToday();
  readonly disbursementDate = computed<Date | null>(() =>
    parseDateOnly(this.loan().disbursement_date),
  );

  form!: FormGroup<PaymentFormControls>;

  ngOnInit(): void {
    const loan = this.loan();

    this.form = new FormGroup<PaymentFormControls>({
      amount: new FormControl<number | null>(null, {
        validators: [requiredNumber, paymentAmountValidator(loan.balance)],
      }),
      payment_date: new FormControl<Date | null>(this.today, {
        validators: [
          requiredDate,
          paymentDateValidator(parseDateOnly(loan.disbursement_date), this.today),
        ],
      }),
      notes: new FormControl('', { nonNullable: true }),
    });

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });
  }

  isInvalid(field: keyof PaymentFormControls): boolean {
    return isControlInvalid(this.form.controls[field]);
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
}
