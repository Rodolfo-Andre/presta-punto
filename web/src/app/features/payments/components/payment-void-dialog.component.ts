import { Component, computed, inject, input, output } from '@angular/core';
import { MessageModule } from 'primeng/message';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog.component';
import { ReasonDialogBase } from '../../../shared/forms/reason-dialog.base';
import { formatCurrency, formatDateOnly } from '../../loans/utils/loan-format';
import { Loan } from '../../loans/models/loan.model';
import { PaymentMovement } from '../models/payment.model';
import { PaymentsError, PaymentsService } from '../services/payments.service';

@Component({
  selector: 'app-payment-void-dialog',
  imports: [MessageModule, ReasonDialogComponent],
  template: `
    <app-reason-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (hidden)="closed.emit()"
      header="Anular pago"
      confirmLabel="Anular pago"
      confirmIcon="pi pi-ban"
      [saving]="isSaving()"
      [errorMessage]="errorMessage()"
      [control]="reason"
      fieldId="void_payment_reason"
      fieldLabel="Motivo de la anulación"
      placeholder="Explica por qué se anula el pago"
      [invalid]="isReasonInvalid()"
      (confirmed)="onSubmit()"
    >
      <p class="text-sm app-text">
        El pago se conservará en el historial con estado «Anulado» y no se borrará. Esta acción no
        se puede revertir: si hace falta corregirla, se registra un pago nuevo.
      </p>

      <dl after-error class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt class="app-text-muted">Monto</dt>
          <dd class="app-text font-medium tabular-nums text-right">
            {{ formatCurrency(payment().amount ?? 0, loan().currency_code) }}
          </dd>
        </div>
        <div>
          <dt class="app-text-muted">Fecha de pago</dt>
          <dd class="app-text text-right">{{ formatDateOnly(payment().movement_date) }}</dd>
        </div>
      </dl>

      @if (isLoanPaid()) {
        <p-message after-error severity="warn" styleClass="w-full">
          Este préstamo está cancelado. Al anular el pago volverá a quedar vigente o vencido según
          la fecha límite y el saldo.
        </p-message>
      }
    </app-reason-dialog>
  `,
})
export class PaymentVoidDialogComponent extends ReasonDialogBase {
  private readonly paymentsService = inject(PaymentsService);

  readonly payment = input.required<PaymentMovement>();
  readonly loan = input.required<Loan>();
  readonly voided = output<void>();
  readonly closed = output<void>();
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly isLoanPaid = computed<boolean>(() => this.loan().financial_status === 'paid');

  protected async submit(reason: string): Promise<void> {
    await this.paymentsService.void(this.payment().movement_id, reason);
  }

  protected onSuccess(): void {
    this.voided.emit();
  }

  protected resolveError(error: unknown): string {
    return error instanceof PaymentsError
      ? error.message
      : 'No se pudo anular el pago. Inténtalo de nuevo.';
  }
}
