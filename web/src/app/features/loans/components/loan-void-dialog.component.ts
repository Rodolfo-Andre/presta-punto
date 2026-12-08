import { Component, inject, input, output } from '@angular/core';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog.component';
import { ReasonDialogBase } from '../../../shared/forms/reason-dialog.base';
import { formatCurrency } from '../utils/loan-format';
import { Loan } from '../models/loan.model';
import { LoansError, LoansService } from '../services/loans.service';

@Component({
  selector: 'app-loan-void-dialog',
  imports: [ReasonDialogComponent],
  template: `
    <app-reason-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (hidden)="closed.emit()"
      header="Anular préstamo"
      confirmLabel="Anular préstamo"
      confirmIcon="pi pi-ban"
      [saving]="isSaving()"
      [errorMessage]="errorMessage()"
      [control]="reason"
      fieldId="void_reason"
      fieldLabel="Motivo de la anulación"
      placeholder="Explica por qué se anula el préstamo"
      [invalid]="isReasonInvalid()"
      (confirmed)="onSubmit()"
    >
      <p class="text-sm app-text">
        Vas a anular el préstamo de
        <strong>{{ loan().person_full_name }}</strong> por
        <strong>{{ formatCurrency(loan().amount, loan().currency_code) }}</strong
        >. El préstamo conservará su historial y no se borrará.
      </p>
    </app-reason-dialog>
  `,
})
export class LoanVoidDialogComponent extends ReasonDialogBase {
  private readonly loansService = inject(LoansService);

  readonly loan = input.required<Loan>();
  readonly voided = output<void>();
  readonly closed = output<void>();
  readonly formatCurrency = formatCurrency;

  protected async submit(reason: string): Promise<void> {
    await this.loansService.void(this.loan().id, reason);
  }

  protected onSuccess(): void {
    this.voided.emit();
  }

  protected resolveError(error: unknown): string {
    return error instanceof LoansError
      ? error.message
      : 'No se pudo anular el préstamo. Inténtalo de nuevo.';
  }
}
