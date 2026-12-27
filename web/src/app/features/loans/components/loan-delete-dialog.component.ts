import { Component, inject, input, output } from '@angular/core';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog.component';
import { ReasonDialogBase } from '../../../shared/forms/reason-dialog.base';
import { formatCurrency } from '../utils/loan-format';
import { Loan } from '../models/loan.model';
import { LoansError, LoansService } from '../services/loans.service';

/** Confirmación de la eliminación lógica de un préstamo anulado (RN-57). */
@Component({
  selector: 'app-loan-delete-dialog',
  imports: [ReasonDialogComponent],
  template: `
    <app-reason-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (hidden)="closed.emit()"
      header="Eliminar préstamo"
      styleClass="app-dialog-xs"
      confirmLabel="Eliminar"
      confirmIcon="pi pi-trash"
      [saving]="isSaving()"
      [errorMessage]="errorMessage()"
      [control]="reason"
      fieldId="delete_loan_reason"
      fieldLabel="Motivo de eliminación"
      placeholder="Explica por qué se elimina el préstamo"
      [invalid]="isReasonInvalid()"
      (confirmed)="onSubmit()"
    >
      <p class="text-sm app-text">
        Vas a eliminar el préstamo de
        <strong>{{ loan().person_full_name }}</strong> por
        <strong>{{ formatCurrency(loan().amount, loan().currency_code) }}</strong
        >. Dejará de aparecer en el listado; su historial se conservará.
      </p>
    </app-reason-dialog>
  `,
})
export class LoanDeleteDialogComponent extends ReasonDialogBase {
  private readonly loansService = inject(LoansService);

  readonly loan = input.required<Loan>();
  readonly deleted = output<void>();
  readonly closed = output<void>();
  readonly formatCurrency = formatCurrency;

  protected async submit(reason: string): Promise<void> {
    await this.loansService.softDelete(this.loan().id, reason);
  }

  protected onSuccess(): void {
    this.deleted.emit();
  }

  protected resolveError(error: unknown): string {
    return error instanceof LoansError
      ? error.message
      : 'No se pudo eliminar el préstamo. Inténtalo de nuevo.';
  }
}
