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
import { TextareaModule } from 'primeng/textarea';
import { canCloseDialog, isControlInvalid } from '../../../shared/forms/dialog-state';
import {
  formatCurrency,
  parseDateOnly,
  startOfToday,
  toDateOnly,
} from '../../loans/utils/loan-format';
import {
  requiredDate,
  requiredNumber,
  requiredTrimmed,
} from '../../loans/validators/loan-form.validators';
import { Loan } from '../../loans/models/loan.model';
import {
  paymentAmountValidator,
  paymentDateValidator,
} from '../validators/payment-form.validators';
import { PaymentsError, PaymentsService } from '../services/payments.service';

interface InterestRefundFormControls {
  amount: FormControl<number | null>;
  refund_date: FormControl<Date | null>;
  reason: FormControl<string>;
}

/** Devuelve interés prepagado cuando el capital pendiente ya es cero (RN-53). */
@Component({
  selector: 'app-interest-refund-dialog',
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
      header="Devolver interés prepagado"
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
            <span class="app-text-muted">Interés prepagado</span>
            <span class="app-text font-semibold tabular-nums text-right">
              {{ formatCurrency(loan().interest_prepaid, loan().currency_code) }}
            </span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Capital pendiente</span>
            <span class="app-text tabular-nums text-right">
              {{ formatCurrency(loan().capital_outstanding, loan().currency_code) }}
            </span>
          </div>
        </div>

        <div class="app-form-grid">
          <div class="app-field">
            <label for="refund_amount" class="app-label">
              Monto ({{ loan().currency_code ?? 'PEN' }})
            </label>
            <p-inputnumber
              inputId="refund_amount"
              formControlName="amount"
              mode="decimal"
              [min]="0"
              [minFractionDigits]="0"
              [maxFractionDigits]="2"
              [useGrouping]="false"
              [fluid]="true"
              [invalid]="isInvalid('amount')"
              [attr.aria-invalid]="isInvalid('amount')"
              [attr.aria-describedby]="isInvalid('amount') ? 'refund_amount-error' : null"
            />
            @if (isInvalid('amount')) {
              <small id="refund_amount-error" class="app-error" aria-live="polite">
                @if (form.controls.amount.hasError('required')) {
                  El monto es obligatorio.
                } @else if (form.controls.amount.hasError('amountPositive')) {
                  El monto debe ser mayor que 0.
                } @else if (form.controls.amount.hasError('amountAboveAvailable')) {
                  El monto no puede superar el interés prepagado.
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
            <label for="refund_date" class="app-label">Fecha de devolución</label>
            <p-datepicker
              #refundDatePicker
              inputId="refund_date"
              formControlName="refund_date"
              dateFormat="dd/mm/yy"
              [minDate]="disbursementDate()"
              [maxDate]="today"
              [readonlyInput]="true"
              [showOnFocus]="false"
              [showIcon]="true"
              appendTo="body"
              (click)="openDateOnClick($event, refundDatePicker)"
              [fluid]="true"
              [invalid]="isInvalid('refund_date')"
              [attr.aria-invalid]="isInvalid('refund_date')"
              [attr.aria-describedby]="isInvalid('refund_date') ? 'refund_date-error' : null"
            />
            @if (isInvalid('refund_date')) {
              <small id="refund_date-error" class="app-error" aria-live="polite">
                @if (form.controls.refund_date.hasError('required')) {
                  La fecha de devolución es obligatoria.
                } @else if (form.controls.refund_date.hasError('dateBeforeDisbursement')) {
                  La fecha de devolución no puede ser anterior al desembolso.
                } @else if (form.controls.refund_date.hasError('dateAfterToday')) {
                  La fecha de devolución no puede ser futura.
                } @else {
                  Ingresa una fecha válida.
                }
              </small>
            }
          </div>

          <div class="app-field app-span-2">
            <label for="refund_reason" class="app-label">Motivo de la devolución</label>
            <textarea
              id="refund_reason"
              pTextarea
              formControlName="reason"
              rows="3"
              class="w-full"
              placeholder="Explica por qué se devuelve el interés prepagado"
              [invalid]="isInvalid('reason')"
              [attr.aria-invalid]="isInvalid('reason')"
              [attr.aria-describedby]="isInvalid('reason') ? 'refund_reason-error' : null"
            ></textarea>
            @if (isInvalid('reason')) {
              <small id="refund_reason-error" class="app-error" aria-live="polite">
                El motivo es obligatorio.
              </small>
            }
          </div>
        </div>

        <p-message severity="info" styleClass="w-full">
          La devolución reduce el interés recuperado y queda registrada con fecha y motivo. Si
          necesitas corregirla, se anula con un motivo.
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
            label="Devolver"
            icon="pi pi-replay"
            [loading]="isSaving()"
            [disabled]="isSaving()"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class InterestRefundDialogComponent implements OnInit {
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

  form!: FormGroup<InterestRefundFormControls>;

  ngOnInit(): void {
    const loan = this.loan();

    this.form = new FormGroup<InterestRefundFormControls>({
      amount: new FormControl<number | null>(null, {
        validators: [requiredNumber, paymentAmountValidator(Math.max(loan.interest_prepaid, 0))],
      }),
      refund_date: new FormControl<Date | null>(this.today, {
        validators: [requiredDate, paymentDateValidator(this.disbursementDate(), this.today)],
      }),
      reason: new FormControl('', {
        nonNullable: true,
        validators: [requiredTrimmed],
      }),
    });

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });
  }

  isInvalid(field: keyof InterestRefundFormControls): boolean {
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
      const raw = this.form.getRawValue();
      await this.paymentsService.registerInterestRefund(this.loan().id, {
        amount: raw.amount ?? 0,
        refund_date: toDateOnly(raw.refund_date) ?? '',
        reason: raw.reason.trim(),
      });
      this.saved.emit();
    } catch (error) {
      this.formError.set(
        error instanceof PaymentsError
          ? error.message
          : 'No se pudo registrar la devolución. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
