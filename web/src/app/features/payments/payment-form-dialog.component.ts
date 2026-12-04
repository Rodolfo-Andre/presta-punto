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
import { formatCurrency, parseDateOnly, startOfToday } from '../loans/loan-format';
import { requiredDate, requiredNumber } from '../loans/loan-form.validators';
import { Loan } from '../loans/loan.model';
import {
  PaymentFormRawValue,
  isFuturePaymentDate,
  paymentAmountValidator,
  paymentDateValidator,
  toPaymentInput,
} from './payment-form.validators';
import { PaymentsError, PaymentsService } from './payments.service';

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
      [style]="{ width: '34rem', maxWidth: 'calc(100vw - 2rem)' }"
      header="Registrar pago"
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4" novalidate>
        @if (formError()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ formError() }}
          </p-message>
        }

        <div class="app-surface border app-border rounded-md p-3 text-sm space-y-1">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Préstamo</span>
            <span class="app-text font-medium text-right">{{ loan().person_full_name }}</span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Saldo pendiente</span>
            <span class="app-text font-semibold tabular-nums text-right">
              {{ formatCurrency(loan().balance, loan().currency_code) }}
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="flex flex-col gap-1.5">
            <label for="payment_amount" class="text-sm font-medium app-text">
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
              <small id="payment_amount-error" class="app-danger text-xs" aria-live="polite">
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

          <div class="flex flex-col gap-1.5">
            <label for="payment_date" class="text-sm font-medium app-text">Fecha de pago</label>
            <p-datepicker
              inputId="payment_date"
              formControlName="payment_date"
              dateFormat="dd/mm/yy"
              [minDate]="disbursementDate()"
              [readonlyInput]="true"
              [showOnFocus]="false"
              [showIcon]="true"
              [fluid]="true"
              [invalid]="isInvalid('payment_date')"
              [attr.aria-invalid]="isInvalid('payment_date')"
              [attr.aria-describedby]="isInvalid('payment_date') ? 'payment_date-error' : null"
            />
            @if (isInvalid('payment_date')) {
              <small id="payment_date-error" class="app-danger text-xs" aria-live="polite">
                @if (form.controls.payment_date.hasError('required')) {
                  La fecha de pago es obligatoria.
                } @else if (form.controls.payment_date.hasError('dateBeforeDisbursement')) {
                  La fecha de pago no puede ser anterior al desembolso.
                } @else {
                  Ingresa una fecha válida.
                }
              </small>
            }
          </div>

          <div class="flex flex-col gap-1.5 sm:col-span-2">
            <label for="payment_notes" class="text-sm font-medium app-text">Notas</label>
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

        @if (isFutureDate()) {
          <p-message severity="info" styleClass="w-full">
            La fecha es posterior a hoy. El saldo se reducirá al registrar el pago.
          </p-message>
        }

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
  readonly isFutureDate = signal<boolean>(false);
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
        validators: [requiredDate, paymentDateValidator(parseDateOnly(loan.disbursement_date))],
      }),
      notes: new FormControl('', { nonNullable: true }),
    });

    this.form.controls.payment_date.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        this.isFutureDate.set(isFuturePaymentDate(value, this.today));
      });

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });
  }

  isInvalid(field: keyof PaymentFormControls): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.dirty || control.touched);
  }

  onVisibleChange(value: boolean): void {
    if (!value && this.isSaving()) {
      return;
    }
    this.visible.set(value);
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
