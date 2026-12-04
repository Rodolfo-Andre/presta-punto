import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { formatCurrency, formatDateOnly } from '../loans/loan-format';
import { requiredTrimmed } from '../loans/loan-form.validators';
import { Loan } from '../loans/loan.model';
import { PaymentMovement } from './payment.model';
import { PaymentsError, PaymentsService } from './payments.service';

@Component({
  selector: 'app-payment-void-dialog',
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, MessageModule, TextareaModule],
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
      [style]="{ width: '32rem', maxWidth: 'calc(100vw - 2rem)' }"
      header="Anular pago"
    >
      <div class="space-y-4">
        <p class="text-sm app-text">
          El pago se conservará en el historial con estado «Anulado» y no se borrará. Esta acción no
          se puede revertir: si hace falta corregirla, se registra un pago nuevo.
        </p>

        @if (errorMessage()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ errorMessage() }}
          </p-message>
        }

        <dl class="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt class="app-text-muted">Monto</dt>
            <dd class="app-text font-medium tabular-nums text-right">
              {{ formatCurrency(payment().amount, loan().currency_code) }}
            </dd>
          </div>
          <div>
            <dt class="app-text-muted">Fecha de pago</dt>
            <dd class="app-text text-right">{{ formatDateOnly(payment().movement_date) }}</dd>
          </div>
        </dl>

        @if (isLoanPaid()) {
          <p-message severity="warn" styleClass="w-full">
            Este préstamo está cancelado. Al anular el pago volverá a quedar vigente o vencido según
            la fecha límite y el saldo.
          </p-message>
        }

        <div class="flex flex-col gap-1.5">
          <label for="void_payment_reason" class="text-sm font-medium app-text">
            Motivo de la anulación
          </label>
          <textarea
            id="void_payment_reason"
            pTextarea
            [formControl]="reason"
            rows="3"
            class="w-full"
            placeholder="Explica por qué se anula el pago"
            [invalid]="isReasonInvalid()"
            [attr.aria-invalid]="isReasonInvalid()"
            [attr.aria-describedby]="isReasonInvalid() ? 'void_payment_reason-error' : null"
          ></textarea>
          @if (isReasonInvalid()) {
            <small id="void_payment_reason-error" class="app-danger text-xs" aria-live="polite">
              El motivo es obligatorio.
            </small>
          }
        </div>
      </div>

      <ng-template #footer>
        <div class="flex justify-end gap-2">
          <p-button
            label="Cancelar"
            severity="secondary"
            [outlined]="true"
            [disabled]="isSaving()"
            (onClick)="onVisibleChange(false)"
          />
          <p-button
            label="Anular pago"
            icon="pi pi-ban"
            severity="danger"
            [loading]="isSaving()"
            [disabled]="isSaving()"
            (onClick)="onSubmit()"
          />
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class PaymentVoidDialogComponent {
  private readonly paymentsService = inject(PaymentsService);

  readonly payment = input.required<PaymentMovement>();
  readonly loan = input.required<Loan>();
  readonly voided = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly isLoanPaid = computed<boolean>(() => this.loan().financial_status === 'paid');

  readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [requiredTrimmed],
  });

  constructor() {
    this.reason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.errorMessage()) {
        this.errorMessage.set(null);
      }
    });
  }

  isReasonInvalid(): boolean {
    return this.reason.invalid && (this.reason.dirty || this.reason.touched);
  }

  onVisibleChange(value: boolean): void {
    if (!value && this.isSaving()) {
      return;
    }
    this.visible.set(value);
  }

  async onSubmit(): Promise<void> {
    if (this.reason.invalid) {
      this.reason.markAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);

    try {
      await this.paymentsService.void(this.payment().movement_id, this.reason.value);
      this.voided.emit();
    } catch (error) {
      this.errorMessage.set(
        error instanceof PaymentsError
          ? error.message
          : 'No se pudo anular el pago. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
