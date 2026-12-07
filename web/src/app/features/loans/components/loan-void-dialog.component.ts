import { Component, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { formatCurrency } from '../utils/loan-format';
import { Loan } from '../models/loan.model';
import { requiredTrimmed } from '../validators/loan-form.validators';
import { LoansError, LoansService } from '../services/loans.service';

@Component({
  selector: 'app-loan-void-dialog',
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
      styleClass="app-dialog-sm"
      header="Anular préstamo"
    >
      <div class="app-form-stack">
        <p class="text-sm app-text">
          Vas a anular el préstamo de
          <strong>{{ loan().person_full_name }}</strong> por
          <strong>{{ formatCurrency(loan().amount, loan().currency_code) }}</strong
          >. El préstamo conservará su historial y no se borrará.
        </p>

        @if (errorMessage()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ errorMessage() }}
          </p-message>
        }

        <div class="app-field">
          <label for="void_reason" class="app-label">
            Motivo de la anulación
          </label>
          <textarea
            id="void_reason"
            pTextarea
            [formControl]="reason"
            rows="3"
            class="w-full"
            placeholder="Explica por qué se anula el préstamo"
            [invalid]="isReasonInvalid()"
            [attr.aria-invalid]="isReasonInvalid()"
            [attr.aria-describedby]="isReasonInvalid() ? 'void_reason-error' : null"
          ></textarea>
          @if (isReasonInvalid()) {
            <small id="void_reason-error" class="app-error" aria-live="polite">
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
            label="Anular préstamo"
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
export class LoanVoidDialogComponent {
  private readonly loansService = inject(LoansService);

  readonly loan = input.required<Loan>();
  readonly voided = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly formatCurrency = formatCurrency;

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
      await this.loansService.void(this.loan().id, this.reason.value);
      this.voided.emit();
    } catch (error) {
      this.errorMessage.set(
        error instanceof LoansError
          ? error.message
          : 'No se pudo anular el préstamo. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
