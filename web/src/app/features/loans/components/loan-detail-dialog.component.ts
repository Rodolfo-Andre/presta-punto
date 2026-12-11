import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  LOAN_STATUS_DISPLAY,
  formatCurrency,
  formatDateOnly,
  formatInterestTerms,
  formatTimestampDate,
} from '../utils/loan-format';
import { Loan } from '../models/loan.model';
import { LoansService } from '../services/loans.service';
import {
  PAYMENT_MOVEMENT_DISPLAY,
  movementStatusDisplay,
  movementTrackKey,
} from '../../payments/utils/payment-format';
import { PaymentFormDialogComponent } from '../../payments/components/payment-form-dialog.component';
import { PaymentVoidDialogComponent } from '../../payments/components/payment-void-dialog.component';
import { PaymentMovement } from '../../payments/models/payment.model';
import { PaymentsError, PaymentsService } from '../../payments/services/payments.service';

@Component({
  selector: 'app-loan-detail-dialog',
  imports: [
    ButtonModule,
    DialogModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    PaymentFormDialogComponent,
    PaymentVoidDialogComponent,
  ],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      (onHide)="closed.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closeOnEscape]="!paymentFormVisible() && !voidPayment()"
      styleClass="app-dialog-lg"
      header="Detalle del préstamo"
    >
      <div class="app-detail-stack">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h3 class="app-section-title">{{ loan().person_full_name }}</h3>
          <p-tag [severity]="status().severity" [value]="status().label" [icon]="status().icon" />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Monto</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().amount, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Interés</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().interest_amount, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Total a pagar</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().total_due, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Pagado</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().paid_amount, loan().currency_code) }}
            </p>
          </div>
          <div
            class="col-span-2 app-card app-card-pad-sm app-card-accent flex flex-wrap items-baseline justify-between gap-2"
          >
            <p class="app-label">Saldo pendiente</p>
            <p class="app-stat-value text-right">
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
            <dt class="app-text-muted">Tipo de interés</dt>
            <dd class="app-text">{{ display(loan().interest_type_name) }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Interés</dt>
            <dd class="app-text tabular-nums">
              {{
                formatInterestTerms(
                  loan().interest_rate,
                  loan().fixed_interest_amount,
                  loan().currency_code
                )
              }}
            </dd>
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
            <dt class="app-text-muted">Fecha límite</dt>
            <dd class="app-text">{{ formatDateOnly(loan().due_date) }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="app-text-muted">Descripción</dt>
            <dd class="app-text whitespace-pre-line">{{ display(loan().description) }}</dd>
          </div>
        </dl>

        @if (isVoided()) {
          <div class="app-divider space-y-2 text-sm">
            <h4 class="app-heading">Anulación</h4>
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

        <div class="app-divider space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="app-heading">Historial de movimientos</h4>
            <p-button
              icon="pi pi-refresh"
              severity="secondary"
              [text]="true"
              aria-label="Recargar historial"
              [loading]="historyLoading()"
              (onClick)="loadMovements()"
            />
          </div>

          @if (historyLoading()) {
            <div class="space-y-2" aria-hidden="true">
              @for (row of [1, 2, 3]; track row) {
                <p-skeleton height="3.25rem" />
              }
            </div>
          } @else if (historyError()) {
            <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
              <p-message severity="error" styleClass="w-full">{{ historyError() }}</p-message>
              <p-button
                label="Reintentar"
                icon="pi pi-refresh"
                severity="secondary"
                [outlined]="true"
                (onClick)="loadMovements()"
              />
            </div>
          } @else if (movements().length === 0) {
            <div class="flex flex-col gap-2">
              <p-message severity="info" styleClass="w-full">
                No se pudieron cargar los movimientos.
              </p-message>
              <p-button
                label="Reintentar"
                icon="pi pi-refresh"
                severity="secondary"
                [outlined]="true"
                (onClick)="loadMovements()"
              />
            </div>
          } @else {
            <ul class="divide-y app-border border app-border rounded-card">
              @for (movement of movements(); track movementTrackKey(movement)) {
                <li class="p-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="inline-flex items-center gap-1.5 text-sm font-medium app-text">
                        <i [class]="movementDisplay(movement).icon" aria-hidden="true"></i>
                        {{ movementDisplay(movement).label }}
                      </span>
                      @if (movementStatus(movement); as status) {
                        <p-tag
                          [severity]="status.severity"
                          [value]="status.label"
                          [icon]="status.icon"
                        />
                      }
                    </div>
                    <p class="app-stat-label">
                      {{ formatDateOnly(movement.movement_date) }}
                    </p>
                    @if (movement.void_reason) {
                      <p class="text-xs app-text">
                        <span class="app-text-muted">Motivo:</span> {{ movement.void_reason }}
                      </p>
                    } @else if (movement.notes) {
                      <p class="text-xs app-text">
                        <span class="app-text-muted">Detalle:</span> {{ movement.notes }}
                      </p>
                    } @else {
                      <p class="app-stat-label">—</p>
                    }
                  </div>
                  <div class="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <p class="app-stat-value-sm text-right">
                      {{ formatCurrency(movement.amount, loan().currency_code) }}
                    </p>
                    @if (canVoid(movement)) {
                      <p-button
                        label="Anular pago"
                        icon="pi pi-ban"
                        severity="danger"
                        [text]="true"
                        (onClick)="openVoid(movement)"
                      />
                    }
                  </div>
                </li>
              }
            </ul>
          }
        </div>
      </div>

      <ng-template #footer>
        <div class="flex flex-wrap items-center justify-end gap-2">
          @if (!isVoided()) {
            @if (isPaid()) {
              <p class="text-xs app-text-muted mr-auto">El préstamo ya está cancelado.</p>
            } @else if (hasActivePayments()) {
              <p class="text-xs app-text-muted mr-auto">
                Tiene pagos vigentes; anula primero los pagos.
              </p>
            }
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
            <p-button
              label="Registrar pago"
              icon="pi pi-plus"
              [disabled]="!canRegisterPayment()"
              (onClick)="openPaymentForm()"
            />
          }
        </div>
      </ng-template>
    </p-dialog>

    @if (paymentFormVisible()) {
      <app-payment-form-dialog
        [loan]="loan()"
        (saved)="onPaymentSaved()"
        (closed)="paymentFormVisible.set(false)"
      />
    }

    @if (voidPayment(); as movement) {
      <app-payment-void-dialog
        [loan]="loan()"
        [payment]="movement"
        (voided)="onPaymentVoided()"
        (closed)="voidPayment.set(null)"
      />
    }
  `,
})
export class LoanDetailDialogComponent implements OnInit {
  private readonly paymentsService = inject(PaymentsService);
  private readonly loansService = inject(LoansService);
  private readonly messageService = inject(MessageService);

  readonly loan = input.required<Loan>();
  readonly edit = output<Loan>();
  readonly voidRequested = output<Loan>();
  readonly loanUpdated = output<Loan>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly movements = signal<PaymentMovement[]>([]);
  readonly historyLoading = signal<boolean>(true);
  readonly historyError = signal<string | null>(null);
  readonly paymentFormVisible = signal<boolean>(false);
  readonly voidPayment = signal<PaymentMovement | null>(null);

  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly formatInterestTerms = formatInterestTerms;
  readonly formatTimestampDate = formatTimestampDate;
  readonly movementDisplay = (movement: PaymentMovement) =>
    PAYMENT_MOVEMENT_DISPLAY[movement.movement_type];
  readonly movementStatus = movementStatusDisplay;
  readonly movementTrackKey = movementTrackKey;

  readonly isVoided = computed<boolean>(() => this.loan().status === 'voided');
  readonly hasActivePayments = computed<boolean>(() => this.loan().active_payments_count > 0);
  readonly isPaid = computed<boolean>(() => this.loan().financial_status === 'paid');
  readonly canRegisterPayment = computed<boolean>(
    () => this.loan().status === 'active' && this.loan().balance > 0,
  );
  readonly status = computed(() => LOAN_STATUS_DISPLAY[this.loan().financial_status]);

  ngOnInit(): void {
    void this.loadMovements();
  }

  display(value: string | null): string {
    return value && value.trim().length > 0 ? value : '—';
  }

  canVoid(movement: PaymentMovement): boolean {
    return movement.movement_type === 'payment' && movement.payment_status === 'active';
  }

  async loadMovements(): Promise<void> {
    this.historyLoading.set(true);
    this.historyError.set(null);

    try {
      this.movements.set(await this.paymentsService.listMovements(this.loan().id));
    } catch (error) {
      this.movements.set([]);
      this.historyError.set(
        error instanceof PaymentsError
          ? error.message
          : 'No se pudo cargar el historial de movimientos. Inténtalo de nuevo.',
      );
    } finally {
      this.historyLoading.set(false);
    }
  }

  openPaymentForm(): void {
    if (this.canRegisterPayment()) {
      this.paymentFormVisible.set(true);
    }
  }

  openVoid(movement: PaymentMovement): void {
    this.voidPayment.set(movement);
  }

  async onPaymentSaved(): Promise<void> {
    this.paymentFormVisible.set(false);
    await this.afterPaymentChange('Pago registrado', 'El pago se registró correctamente.');
  }

  async onPaymentVoided(): Promise<void> {
    this.voidPayment.set(null);
    await this.afterPaymentChange(
      'Pago anulado',
      'El pago quedó anulado y se conserva en el historial.',
    );
  }

  private async afterPaymentChange(summary: string, detail: string): Promise<void> {
    const loanId = this.loan().id;
    const movements = this.loadMovements();
    let updated: Loan | null = null;

    try {
      updated = await this.loansService.getById(loanId);
    } catch {
      updated = null;
    }

    await movements;

    if (updated) {
      this.loanUpdated.emit(updated);
    }

    this.messageService.add({ severity: 'success', summary, detail });
  }
}
