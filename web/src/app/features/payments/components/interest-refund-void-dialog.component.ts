import { Component, inject, input, output } from '@angular/core';
import { MessageModule } from 'primeng/message';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog.component';
import { ReasonDialogBase } from '../../../shared/forms/reason-dialog.base';
import { formatCurrency, formatDateOnly } from '../../loans/utils/loan-format';
import { Loan } from '../../loans/models/loan.model';
import { PaymentMovement } from '../models/payment.model';
import { PaymentsError, PaymentsService } from '../services/payments.service';

/** Anula una devolución de prepagado conservando el registro y el motivo (RN-54). */
@Component({
  selector: 'app-interest-refund-void-dialog',
  imports: [MessageModule, ReasonDialogComponent],
  template: `
    <app-reason-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (hidden)="closed.emit()"
      header="Anular devolución"
      confirmLabel="Anular devolución"
      confirmIcon="pi pi-ban"
      [saving]="isSaving()"
      [errorMessage]="errorMessage()"
      [control]="reason"
      fieldId="void_refund_reason"
      fieldLabel="Motivo de la anulación"
      placeholder="Explica por qué se anula la devolución"
      [invalid]="isReasonInvalid()"
      (confirmed)="onSubmit()"
    >
      <p class="text-sm app-text">
        La devolución se conservará en el historial con estado «Anulado» y no se borrará. El
        prepagado vuelve a quedar disponible para el préstamo.
      </p>

      <dl after-error class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt class="app-text-muted">Monto</dt>
          <dd class="app-text font-medium tabular-nums text-right">
            {{ formatCurrency(refund().amount ?? 0, loan().currency_code) }}
          </dd>
        </div>
        <div>
          <dt class="app-text-muted">Fecha de devolución</dt>
          <dd class="app-text text-right">{{ formatDateOnly(refund().movement_date) }}</dd>
        </div>
      </dl>
    </app-reason-dialog>
  `,
})
export class InterestRefundVoidDialogComponent extends ReasonDialogBase {
  private readonly paymentsService = inject(PaymentsService);

  readonly refund = input.required<PaymentMovement>();
  readonly loan = input.required<Loan>();
  readonly voided = output<void>();
  readonly closed = output<void>();
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;

  protected async submit(reason: string): Promise<void> {
    await this.paymentsService.voidInterestRefund(this.refund().movement_id, reason);
  }

  protected onSuccess(): void {
    this.voided.emit();
  }

  protected resolveError(error: unknown): string {
    return error instanceof PaymentsError
      ? error.message
      : 'No se pudo anular la devolución. Inténtalo de nuevo.';
  }
}
