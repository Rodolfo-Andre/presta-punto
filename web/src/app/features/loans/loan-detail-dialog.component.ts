import { Component, computed, input, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TagModule } from 'primeng/tag';
import {
  LOAN_STATUS_DISPLAY,
  formatCurrency,
  formatDateOnly,
  formatRate,
  formatTimestampDate,
} from './loan-format';
import { Loan } from './loan.model';

@Component({
  selector: 'app-loan-detail-dialog',
  imports: [ButtonModule, DialogModule, TagModule],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      (onHide)="closed.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [style]="{ width: '42rem', maxWidth: 'calc(100vw - 2rem)' }"
      header="Detalle del préstamo"
    >
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h3 class="text-lg font-semibold app-text">{{ loan().person_full_name }}</h3>
          <p-tag [severity]="status().severity" [value]="status().label" [icon]="status().icon" />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="app-surface border app-border rounded-md p-3">
            <p class="text-xs app-text-muted">Monto</p>
            <p class="text-sm font-medium app-text tabular-nums text-right">
              {{ formatCurrency(loan().amount, loan().currency_code) }}
            </p>
          </div>
          <div class="app-surface border app-border rounded-md p-3">
            <p class="text-xs app-text-muted">Interés</p>
            <p class="text-sm font-medium app-text tabular-nums text-right">
              {{ formatCurrency(loan().interest_amount, loan().currency_code) }}
            </p>
          </div>
          <div class="app-surface border app-border rounded-md p-3">
            <p class="text-xs app-text-muted">Total a pagar</p>
            <p class="text-sm font-medium app-text tabular-nums text-right">
              {{ formatCurrency(loan().total_due, loan().currency_code) }}
            </p>
          </div>
          <div class="app-surface border app-border rounded-md p-3">
            <p class="text-xs app-text-muted">Pagado</p>
            <p class="text-sm font-medium app-text tabular-nums text-right">
              {{ formatCurrency(loan().paid_amount, loan().currency_code) }}
            </p>
          </div>
          <div
            class="col-span-2 app-surface border-2 app-border rounded-md p-3 flex flex-wrap items-baseline justify-between gap-2"
          >
            <p class="text-sm font-medium app-text">Saldo pendiente</p>
            <p class="text-xl font-semibold app-text tabular-nums text-right">
              {{ formatCurrency(loan().balance, loan().currency_code) }}
            </p>
          </div>
        </div>

        <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt class="app-text-muted">Persona</dt>
            <dd class="app-text">{{ loan().person_full_name }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Moneda</dt>
            <dd class="app-text">
              {{ loan().currency_code ?? 'PEN' }} — {{ loan().currency_name ?? 'Sol peruano' }}
            </dd>
          </div>
          <div>
            <dt class="app-text-muted">Tasa de interés</dt>
            <dd class="app-text tabular-nums">{{ formatRate(loan().interest_rate) }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Modalidad de pago</dt>
            <dd class="app-text">{{ display(loan().payment_modality_name) }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Fecha de desembolso</dt>
            <dd class="app-text">{{ formatDateOnly(loan().disbursement_date) }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Fecha de vencimiento</dt>
            <dd class="app-text">{{ formatDateOnly(loan().due_date) }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="app-text-muted">Descripción</dt>
            <dd class="app-text whitespace-pre-line">{{ display(loan().description) }}</dd>
          </div>
        </dl>

        @if (isVoided()) {
          <div class="border-t app-border pt-4 space-y-2 text-sm">
            <h4 class="font-medium app-text">Anulación</h4>
            <p class="app-text">
              <span class="app-text-muted">Fecha de anulación:</span>
              {{ formatTimestampDate(loan().voided_at) }}
            </p>
            <p class="app-text">
              <span class="app-text-muted">Motivo:</span>
              {{ display(loan().void_reason) }}
            </p>
          </div>
        }
      </div>

      <ng-template #footer>
        <div class="flex flex-wrap items-center justify-end gap-2">
          @if (!isVoided() && hasActivePayments()) {
            <p class="text-xs app-text-muted mr-auto">
              Tiene pagos vigentes; anula primero los pagos.
            </p>
          }
          <p-button
            label="Cerrar"
            severity="secondary"
            [text]="true"
            (onClick)="visible.set(false)"
          />
          @if (!isVoided()) {
            <p-button
              label="Editar"
              icon="pi pi-pencil"
              severity="secondary"
              [outlined]="true"
              (onClick)="edit.emit(loan())"
            />
            <p-button
              label="Anular"
              icon="pi pi-ban"
              severity="danger"
              [disabled]="hasActivePayments()"
              (onClick)="voidRequested.emit(loan())"
            />
          }
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class LoanDetailDialogComponent {
  readonly loan = input.required<Loan>();
  readonly edit = output<Loan>();
  readonly voidRequested = output<Loan>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly formatRate = formatRate;
  readonly formatTimestampDate = formatTimestampDate;

  readonly isVoided = computed<boolean>(() => this.loan().status === 'voided');
  readonly hasActivePayments = computed<boolean>(() => this.loan().active_payments_count > 0);
  readonly status = computed(() => LOAN_STATUS_DISPLAY[this.loan().financial_status]);

  display(value: string | null): string {
    return value && value.trim().length > 0 ? value : '—';
  }
}
