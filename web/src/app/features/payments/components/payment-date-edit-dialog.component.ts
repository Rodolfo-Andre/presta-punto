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
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { canCloseDialog, isControlInvalid } from '../../../shared/forms/dialog-state';
import {
  formatCurrency,
  formatDateOnly,
  parseDateOnly,
  startOfToday,
  toDateOnly,
} from '../../loans/utils/loan-format';
import { requiredDate, requiredTrimmed } from '../../loans/validators/loan-form.validators';
import { Loan, LoanInterestPeriod } from '../../loans/models/loan.model';
import { PaymentMovement } from '../models/payment.model';
import {
  changedPaymentDateValidator,
  paymentDateValidator,
} from '../validators/payment-form.validators';
import { PaymentsError, PaymentsService } from '../services/payments.service';

interface PaymentDateEditControls {
  payment_date: FormControl<Date | null>;
  reason: FormControl<string>;
}

/**
 * Diálogo modal para corregir la fecha de un pago de interés con motivo
 * obligatorio y auditoría. El servidor valida las reglas de negocio; aquí solo
 * se validan los campos del formulario (RN-09 v2, RN-62).
 */
@Component({
  selector: 'app-payment-date-edit-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    DatePickerModule,
    DialogModule,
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
      styleClass="app-dialog-sm"
      header="Editar fecha de pago"
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="app-form-stack" novalidate>
        <div class="app-card app-card-pad-sm text-sm space-y-1">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Tipo de pago</span>
            <span class="app-text font-medium text-right">
              {{ payment().payment_type_name ?? '—' }}
            </span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Monto</span>
            <span class="app-text tabular-nums text-right">
              {{ formatCurrency(payment().amount ?? 0, loan().currency_code) }}
            </span>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="app-text-muted">Fecha de pago actual</span>
            <span class="app-text tabular-nums text-right">
              {{ formatDateOnly(payment().movement_date) }}
            </span>
          </div>
        </div>

        @if (affectedPeriods().length > 1) {
          <p-message severity="info" styleClass="w-full" aria-live="polite">
            Este pago cubre {{ affectedPeriods().length }} periodos
            @if (affectedRange(); as range) {
              ({{ range }})
            }
            . El cambio de fecha afectará a todos los periodos cubiertos por ese pago.
          </p-message>
        } @else if (period(); as selected) {
          <p class="text-xs app-text-muted">
            Periodo: {{ formatDateOnly(selected.period_start) }} –
            {{ formatDateOnly(selected.period_end) }}
          </p>
        }

        <div class="app-field">
          <label for="payment_new_date" class="app-label">Nueva fecha de pago</label>
          <p-datepicker
            #newDatePicker
            inputId="payment_new_date"
            formControlName="payment_date"
            dateFormat="dd/mm/yy"
            [minDate]="disbursementDate()"
            [maxDate]="today"
            [readonlyInput]="true"
            [showOnFocus]="false"
            [showIcon]="true"
            appendTo="body"
            (click)="openDateOnClick($event, newDatePicker)"
            [fluid]="true"
            [invalid]="isInvalid('payment_date')"
            [attr.aria-invalid]="isInvalid('payment_date')"
            [attr.aria-describedby]="isInvalid('payment_date') ? 'payment_new_date-error' : null"
          />
          @if (isInvalid('payment_date')) {
            <small id="payment_new_date-error" class="app-error" aria-live="polite">
              @if (form.controls.payment_date.hasError('required')) {
                La fecha de pago es obligatoria.
              } @else if (form.controls.payment_date.hasError('dateBeforeDisbursement')) {
                La fecha de pago no puede ser anterior al desembolso.
              } @else if (form.controls.payment_date.hasError('dateAfterToday')) {
                La fecha de pago no puede ser futura.
              } @else if (form.controls.payment_date.hasError('samePaymentDate')) {
                La nueva fecha debe ser diferente a la actual.
              } @else {
                Ingresa una fecha válida.
              }
            </small>
          }
        </div>

        <div class="app-field">
          <label for="payment_date_reason" class="app-label">Motivo</label>
          <textarea
            id="payment_date_reason"
            pTextarea
            formControlName="reason"
            rows="3"
            class="w-full"
            placeholder="Explica por qué se corrige la fecha del pago"
            [invalid]="isInvalid('reason')"
            [attr.aria-invalid]="isInvalid('reason')"
            [attr.aria-describedby]="isInvalid('reason') ? 'payment_date_reason-error' : null"
          ></textarea>
          @if (isInvalid('reason')) {
            <small id="payment_date_reason-error" class="app-error" aria-live="polite">
              El motivo es obligatorio.
            </small>
          }
        </div>

        @if (formError()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ formError() }}
          </p-message>
        }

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
            label="Guardar cambios"
            icon="pi pi-check"
            [loading]="isSaving()"
            [disabled]="isSaving()"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class PaymentDateEditDialogComponent implements OnInit {
  private readonly paymentsService = inject(PaymentsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loan = input.required<Loan>();
  readonly period = input.required<LoanInterestPeriod>();
  readonly payment = input.required<PaymentMovement>();
  readonly affectedPeriods = input.required<LoanInterestPeriod[]>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly today = startOfToday();
  readonly disbursementDate = computed<Date | null>(() =>
    parseDateOnly(this.loan().disbursement_date),
  );
  readonly affectedRange = computed<string | null>(() => {
    const periods = this.affectedPeriods();
    if (periods.length <= 1) {
      return null;
    }

    const sorted = [...periods].sort((left, right) => left.period_index - right.period_index);
    return `${formatDateOnly(sorted[0].period_start)} al ${formatDateOnly(sorted[sorted.length - 1].period_end)}`;
  });

  form!: FormGroup<PaymentDateEditControls>;

  ngOnInit(): void {
    const loan = this.loan();
    const currentDate = parseDateOnly(this.payment().movement_date);

    this.form = new FormGroup<PaymentDateEditControls>({
      payment_date: new FormControl<Date | null>(null, {
        validators: [
          requiredDate,
          paymentDateValidator(parseDateOnly(loan.disbursement_date), this.today),
          changedPaymentDateValidator(currentDate),
        ],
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

  isInvalid(field: keyof PaymentDateEditControls): boolean {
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
      const value = this.form.getRawValue();
      await this.paymentsService.updateDate(this.payment().movement_id, {
        payment_date: toDateOnly(value.payment_date) ?? '',
        reason: value.reason.trim(),
      });
      this.saved.emit();
    } catch (error) {
      this.formError.set(
        error instanceof PaymentsError
          ? error.message
          : 'No se pudo actualizar la fecha de pago. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
