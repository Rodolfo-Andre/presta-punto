import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import {
  INTEREST_PERIOD_STATUS_DISPLAY,
  LOAN_STATUS_DISPLAY,
  dueSoonLabel,
  formatCurrency,
  formatDateOnly,
  formatDateTime,
  formatInterestTerms,
  formatTimestampDate,
} from '../utils/loan-format';
import { Loan, LoanBeneficiary, LoanInterestPeriod } from '../models/loan.model';
import { LoansService } from '../services/loans.service';
import { PaymentDateEditDialogComponent } from '../../payments/components/payment-date-edit-dialog.component';
import {
  PAYMENT_MOVEMENT_DISPLAY,
  movementStatusDisplay,
  movementTrackKey,
} from '../../payments/utils/payment-format';
import { InterestRefundDialogComponent } from '../../payments/components/interest-refund-dialog.component';
import { InterestRefundVoidDialogComponent } from '../../payments/components/interest-refund-void-dialog.component';
import { PaymentFormDialogComponent } from '../../payments/components/payment-form-dialog.component';
import { PaymentVoidDialogComponent } from '../../payments/components/payment-void-dialog.component';
import {
  PAYMENT_TYPE_INTEREST,
  PaymentFormPrefill,
  PaymentMovement,
} from '../../payments/models/payment.model';
import { PaymentsError, PaymentsService } from '../../payments/services/payments.service';

interface PaymentDateEditContext {
  period: LoanInterestPeriod;
  payment: PaymentMovement;
  affectedPeriods: LoanInterestPeriod[];
}

@Component({
  selector: 'app-loan-detail-dialog',
  imports: [
    DecimalPipe,
    ButtonModule,
    DialogModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    InterestRefundDialogComponent,
    InterestRefundVoidDialogComponent,
    PaymentDateEditDialogComponent,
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
      [closeOnEscape]="
        !paymentFormVisible() &&
        !voidPayment() &&
        !refundFormVisible() &&
        !voidRefund() &&
        !paymentDateEdit()
      "
      styleClass="app-dialog-xl"
      header="Detalle del préstamo"
    >
      <div class="app-detail-stack">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h3 class="app-section-title">{{ loan().person_full_name }}</h3>
          <p-tag [severity]="status().severity" [value]="status().label" [icon]="status().icon" />
        </div>

        @if (loan().overdue_days > 0 && loan().interest_outstanding > 0) {
          <p-message severity="error" styleClass="w-full" aria-live="polite">
            Vencido hace {{ loan().overdue_days }} días. Interés pendiente:
            {{ formatCurrency(loan().interest_outstanding, loan().currency_code) }}.
          </p-message>
        } @else if (dueSoonLabel(loan().days_to_due, loan().interest_outstanding); as label) {
          <p-message severity="info" styleClass="w-full" aria-live="polite">
            {{ label }}. Próximo cierre: {{ formatDateOnly(loan().next_due_date) }}. Interés del
            periodo: {{ formatCurrency(loan().interest_accrued, loan().currency_code) }}.
          </p-message>
        }

        <div class="grid grid-cols-2 gap-3">
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Capital</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().amount, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Tasa mensual</p>
            <p class="app-stat-value-sm text-right">
              {{
                formatInterestTerms(
                  loan().interest_rate,
                  loan().fixed_interest_amount,
                  loan().currency_code
                )
              }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Interés acumulado</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().interest_accrued, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Interés pagado</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().interest_paid, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Interés pendiente</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().interest_outstanding, loan().currency_code) }}
            </p>
          </div>
          <div class="app-card app-card-pad-sm">
            <p class="app-stat-label">Capital pendiente</p>
            <p class="app-stat-value-sm text-right">
              {{ formatCurrency(loan().capital_outstanding, loan().currency_code) }}
            </p>
          </div>
          @if (loan().interest_prepaid > 0) {
            <div
              class="col-span-2 app-card app-card-pad-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p class="app-stat-label">Interés prepagado</p>
                <p class="app-stat-value-sm text-right">
                  {{ formatCurrency(loan().interest_prepaid, loan().currency_code) }}
                </p>
                <p class="text-xs app-text-muted">Se consume al iniciar los siguientes periodos.</p>
              </div>
              @if (canRefund()) {
                <p-button
                  label="Devolver prepagado"
                  icon="pi pi-replay"
                  severity="secondary"
                  [outlined]="true"
                  (onClick)="openRefundForm()"
                />
              }
            </div>
          }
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

        <div class="app-divider space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="app-heading">Beneficiarios</h4>
            <p-button
              icon="pi pi-refresh"
              severity="secondary"
              [text]="true"
              aria-label="Recargar beneficiarios"
              [loading]="beneficiariesLoading()"
              (onClick)="loadBeneficiaries()"
            />
          </div>

          @if (beneficiariesLoading()) {
            <div class="space-y-2" aria-hidden="true">
              @for (row of [1, 2]; track row) {
                <p-skeleton height="2.5rem" />
              }
            </div>
          } @else if (beneficiariesError()) {
            <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
              <p-message severity="error" styleClass="w-full">{{ beneficiariesError() }}</p-message>
              <p-button
                label="Reintentar"
                icon="pi pi-refresh"
                severity="secondary"
                [outlined]="true"
                (onClick)="loadBeneficiaries()"
              />
            </div>
          } @else if (beneficiaries().length === 0) {
            <p-message severity="info" styleClass="w-full">Sin beneficiarios.</p-message>
          } @else {
            <div class="app-table-scroll">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left app-text-muted">
                    <th scope="col" class="py-2 pr-3 font-medium">Persona</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Monto</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">% capital</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Interés acumulado</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Interés pagado</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Capital pendiente</th>
                    <th scope="col" class="py-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (beneficiary of beneficiaries(); track beneficiary.beneficiary_id) {
                    <tr class="app-border border-t">
                      <td class="py-2 pr-3 whitespace-nowrap font-medium app-text">
                        {{ beneficiary.person_full_name }}
                        @if (beneficiary.is_implicit) {
                          <p-tag
                            class="ml-2"
                            severity="secondary"
                            value="Aporte propio"
                            icon="pi pi-wallet"
                          />
                        }
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(beneficiary.amount, loan().currency_code) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ beneficiary.share | number: '1.0-2' }} %
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(beneficiary.interest_accrued, loan().currency_code) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(beneficiary.interest_paid, loan().currency_code) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(beneficiary.capital_outstanding, loan().currency_code) }}
                      </td>
                      <td class="py-2 text-right tabular-nums font-semibold app-text">
                        {{ formatCurrency(beneficiary.balance, loan().currency_code) }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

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
            <h4 class="app-heading">Cronograma de intereses</h4>
            <p-button
              icon="pi pi-refresh"
              severity="secondary"
              [text]="true"
              aria-label="Recargar cronograma"
              [loading]="periodsLoading()"
              (onClick)="loadPeriods()"
            />
          </div>

          @if (periodsLoading()) {
            <div class="space-y-2" aria-hidden="true">
              @for (row of [1, 2, 3]; track row) {
                <p-skeleton height="2.5rem" />
              }
            </div>
          } @else if (periodsError()) {
            <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
              <p-message severity="error" styleClass="w-full">{{ periodsError() }}</p-message>
              <p-button
                label="Reintentar"
                icon="pi pi-refresh"
                severity="secondary"
                [outlined]="true"
                (onClick)="loadPeriods()"
              />
            </div>
          } @else if (periods().length === 0) {
            <p-message severity="info" styleClass="w-full">
              Todavía no hay intereses devengados.
            </p-message>
          } @else {
            <div class="app-table-scroll">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left app-text-muted">
                    <th scope="col" class="py-2 pr-3 font-medium">Periodo</th>
                    <th scope="col" class="py-2 pr-3 font-medium">Días</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Interés</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Pagado</th>
                    <th scope="col" class="py-2 pr-3 text-right font-medium">Pendiente</th>
                    <th scope="col" class="py-2 pr-3 text-left font-medium">Estado</th>
                    <th scope="col" class="py-2 pr-3 text-left font-medium">Fecha de Pago</th>
                    <th scope="col" class="py-2 text-right font-medium">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  @for (period of periods(); track period.period_index) {
                    @let periodStatus = periodStatusOf(period);
                    <tr class="app-border border-t">
                      <td class="py-2 pr-3 whitespace-nowrap">
                        {{ formatDateOnly(period.period_start) }} –
                        {{ formatDateOnly(period.period_end) }}
                      </td>
                      <td class="py-2 pr-3 tabular-nums">{{ period.days }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(period.interest, loan().currency_code) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums">
                        {{ formatCurrency(period.interest_paid, loan().currency_code) }}
                      </td>
                      <td class="py-2 pr-3 text-right tabular-nums font-medium">
                        {{ formatCurrency(period.interest_outstanding, loan().currency_code) }}
                      </td>
                      <td class="py-2 pr-3">
                        <p-tag
                          [severity]="periodStatus.severity"
                          [value]="periodStatus.label"
                          [icon]="periodStatus.icon"
                        />
                      </td>
                      <td class="py-2 pr-3 whitespace-nowrap tabular-nums">
                        {{ formatDateOnly(period.payment_date) }}
                      </td>
                      <td class="py-2 pl-3 text-right">
                        <div class="flex flex-wrap items-center justify-end gap-2">
                          @if (period.period_index === quickPaymentPeriodIndex()) {
                            <p-button
                              label="Pagar interés"
                              icon="pi pi-money-bill"
                              size="small"
                              styleClass="app-touch-mobile"
                              [ariaLabel]="quickPaymentLabel(period)"
                              (onClick)="openQuickPayment(period)"
                            />
                          }
                          @if (canEditPaymentDate(period)) {
                            <p-button
                              label="Editar fecha de pago"
                              icon="pi pi-calendar"
                              size="small"
                              severity="secondary"
                              [outlined]="true"
                              styleClass="app-touch-mobile"
                              [ariaLabel]="editPaymentDateLabel(period)"
                              (onClick)="openEditPaymentDate(period)"
                            />
                          }
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>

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
                  @if (movement.movement_type === 'payment_date_changed') {
                    <div class="min-w-0 space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="inline-flex items-center gap-1.5 text-sm font-medium app-text">
                          <i [class]="movementDisplay(movement).icon" aria-hidden="true"></i>
                          {{ movementDisplay(movement).label }}
                        </span>
                        @if (movement.payment_type_name) {
                          <p-tag severity="info" [value]="movement.payment_type_name" />
                        }
                      </div>
                      <p class="text-xs app-text">
                        <span class="app-text-muted">Fecha de pago:</span>
                        {{ formatDateOnly(movement.previous_payment_date) }} →
                        {{ formatDateOnly(movement.new_payment_date) }}
                      </p>
                      <p class="text-xs app-text">
                        <span class="app-text-muted">Motivo:</span> {{ display(movement.notes) }}
                      </p>
                      <p class="text-xs app-text">
                        <span class="app-text-muted">Usuario:</span>
                        {{ display(movement.changed_by_email) }}
                      </p>
                      <p class="app-stat-label">{{ formatDateTime(movement.created_at) }}</p>
                    </div>
                  } @else {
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
                        @if (movement.payment_type_name) {
                          <p-tag severity="info" [value]="movement.payment_type_name" />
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
                        {{ formatCurrency(movement.amount ?? 0, loan().currency_code) }}
                      </p>
                      @if (canVoid(movement)) {
                        <p-button
                          label="Anular pago"
                          icon="pi pi-ban"
                          severity="danger"
                          [text]="true"
                          (onClick)="openVoid(movement)"
                        />
                      } @else if (canVoidRefund(movement)) {
                        <p-button
                          label="Anular devolución"
                          icon="pi pi-ban"
                          severity="danger"
                          [text]="true"
                          (onClick)="openVoidRefund(movement)"
                        />
                      }
                    </div>
                  }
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
          @if (isVoided()) {
            <p-button
              label="Eliminar"
              icon="pi pi-trash"
              severity="danger"
              (onClick)="deleteRequested.emit(loan())"
            />
          } @else {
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
        [prefill]="quickPaymentPrefill()"
        (saved)="onPaymentSaved()"
        (closed)="onPaymentFormClosed()"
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

    @if (refundFormVisible()) {
      <app-interest-refund-dialog
        [loan]="loan()"
        (saved)="onRefundSaved()"
        (closed)="refundFormVisible.set(false)"
      />
    }

    @if (voidRefund(); as refund) {
      <app-interest-refund-void-dialog
        [loan]="loan()"
        [refund]="refund"
        (voided)="onRefundVoided()"
        (closed)="voidRefund.set(null)"
      />
    }

    @if (paymentDateEdit(); as edit) {
      <app-payment-date-edit-dialog
        [loan]="loan()"
        [period]="edit.period"
        [payment]="edit.payment"
        [affectedPeriods]="edit.affectedPeriods"
        (saved)="onPaymentDateChanged()"
        (closed)="paymentDateEdit.set(null)"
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
  readonly deleteRequested = output<Loan>();
  readonly loanUpdated = output<Loan>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly movements = signal<PaymentMovement[]>([]);
  readonly historyLoading = signal<boolean>(true);
  readonly historyError = signal<string | null>(null);
  readonly periods = signal<LoanInterestPeriod[]>([]);
  readonly periodsLoading = signal<boolean>(true);
  readonly periodsError = signal<string | null>(null);
  readonly beneficiaries = signal<LoanBeneficiary[]>([]);
  readonly beneficiariesLoading = signal<boolean>(true);
  readonly beneficiariesError = signal<string | null>(null);
  readonly paymentFormVisible = signal<boolean>(false);
  readonly voidPayment = signal<PaymentMovement | null>(null);
  readonly refundFormVisible = signal<boolean>(false);
  readonly voidRefund = signal<PaymentMovement | null>(null);
  readonly quickPaymentPeriod = signal<LoanInterestPeriod | null>(null);
  readonly paymentDateEdit = signal<PaymentDateEditContext | null>(null);

  readonly dueSoonLabel = dueSoonLabel;
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;
  readonly formatDateTime = formatDateTime;
  readonly formatInterestTerms = formatInterestTerms;
  readonly formatTimestampDate = formatTimestampDate;
  readonly periodStatusOf = (period: LoanInterestPeriod) =>
    INTEREST_PERIOD_STATUS_DISPLAY[period.status];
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
  readonly canRefund = computed<boolean>(
    () =>
      this.loan().status === 'active' &&
      this.loan().interest_prepaid > 0 &&
      this.loan().capital_outstanding <= 0,
  );
  /** Índice del primer periodo con interés pendiente en un préstamo activo (RN-56). */
  readonly quickPaymentPeriodIndex = computed<number | null>(() => {
    if (this.loan().status !== 'active') {
      return null;
    }

    const period = this.periods().find((item) => item.interest_outstanding > 0);
    return period ? period.period_index : null;
  });
  /** Valores iniciales para reutilizar «Registrar pago» desde el pago rápido (RN-56). */
  readonly quickPaymentPrefill = computed<PaymentFormPrefill | null>(() => {
    const period = this.quickPaymentPeriod();
    if (!period) {
      return null;
    }

    return {
      payment_type_code: PAYMENT_TYPE_INTEREST,
      amount: period.interest_outstanding,
      notes: `Pago de interés del periodo ${period.period_index}`,
    };
  });
  readonly status = computed(() => LOAN_STATUS_DISPLAY[this.loan().financial_status]);

  ngOnInit(): void {
    void this.loadMovements();
    void this.loadPeriods();
    void this.loadBeneficiaries();
  }

  display(value: string | null): string {
    return value && value.trim().length > 0 ? value : '—';
  }

  canVoid(movement: PaymentMovement): boolean {
    return movement.movement_type === 'payment' && movement.payment_status === 'active';
  }

  canVoidRefund(movement: PaymentMovement): boolean {
    return movement.movement_type === 'interest_refund' && movement.payment_status === 'active';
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

  async loadBeneficiaries(): Promise<void> {
    this.beneficiariesLoading.set(true);
    this.beneficiariesError.set(null);

    try {
      this.beneficiaries.set(await this.loansService.listBeneficiaries(this.loan().id));
    } catch (error) {
      this.beneficiaries.set([]);
      this.beneficiariesError.set(
        error instanceof Error
          ? error.message
          : 'No se pudieron cargar los beneficiarios. Inténtalo de nuevo.',
      );
    } finally {
      this.beneficiariesLoading.set(false);
    }
  }

  async loadPeriods(): Promise<void> {
    this.periodsLoading.set(true);
    this.periodsError.set(null);

    try {
      this.periods.set(await this.loansService.listInterestPeriods(this.loan().id));
    } catch (error) {
      this.periods.set([]);
      this.periodsError.set(
        error instanceof Error
          ? error.message
          : 'No se pudo cargar el cronograma de intereses. Inténtalo de nuevo.',
      );
    } finally {
      this.periodsLoading.set(false);
    }
  }

  openPaymentForm(): void {
    if (this.canRegisterPayment()) {
      this.quickPaymentPeriod.set(null);
      this.paymentFormVisible.set(true);
    }
  }

  openVoid(movement: PaymentMovement): void {
    this.voidPayment.set(movement);
  }

  openRefundForm(): void {
    if (this.canRefund()) {
      this.refundFormVisible.set(true);
    }
  }

  openVoidRefund(movement: PaymentMovement): void {
    this.voidRefund.set(movement);
  }

  quickPaymentLabel(period: LoanInterestPeriod): string {
    return `Pagar interés del periodo del ${formatDateOnly(period.period_start)} al ${formatDateOnly(period.period_end)}`;
  }

  openQuickPayment(period: LoanInterestPeriod): void {
    if (period.interest_outstanding > 0 && this.quickPaymentPeriodIndex() === period.period_index) {
      this.quickPaymentPeriod.set(period);
      this.paymentFormVisible.set(true);
    }
  }

  canEditPaymentDate(period: LoanInterestPeriod): boolean {
    return period.payment_id !== null && !this.isVoided();
  }

  editPaymentDateLabel(period: LoanInterestPeriod): string {
    return `Editar fecha de pago del periodo del ${formatDateOnly(period.period_start)} al ${formatDateOnly(period.period_end)}`;
  }

  async openEditPaymentDate(period: LoanInterestPeriod): Promise<void> {
    if (!this.canEditPaymentDate(period) || !period.payment_id) {
      return;
    }

    const paymentId = period.payment_id;

    try {
      const payment = await this.paymentsService.getPaymentSummary(paymentId);
      const affectedPeriods = this.periods().filter((item) => item.payment_id === paymentId);
      this.paymentDateEdit.set({
        period,
        payment,
        affectedPeriods: affectedPeriods.length > 0 ? affectedPeriods : [period],
      });
    } catch (error) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo abrir la edición',
        detail: error instanceof PaymentsError ? error.message : 'No se pudo cargar el pago.',
      });
    }
  }

  async onPaymentDateChanged(): Promise<void> {
    this.paymentDateEdit.set(null);
    await this.afterPaymentChange(
      'Fecha de pago actualizada',
      'La fecha del pago se actualizó correctamente.',
    );
  }

  onPaymentFormClosed(): void {
    this.paymentFormVisible.set(false);
    this.quickPaymentPeriod.set(null);
  }

  async onPaymentSaved(): Promise<void> {
    this.onPaymentFormClosed();
    await this.afterPaymentChange('Pago registrado', 'El pago se registró correctamente.');
  }

  async onPaymentVoided(): Promise<void> {
    this.voidPayment.set(null);
    await this.afterPaymentChange(
      'Pago anulado',
      'El pago quedó anulado y se conserva en el historial.',
    );
  }

  async onRefundSaved(): Promise<void> {
    this.refundFormVisible.set(false);
    await this.afterPaymentChange(
      'Devolución registrada',
      'La devolución se registró correctamente.',
    );
  }

  async onRefundVoided(): Promise<void> {
    this.voidRefund.set(null);
    await this.afterPaymentChange(
      'Devolución anulada',
      'La devolución quedó anulada y el prepagado vuelve a estar disponible.',
    );
  }

  private async afterPaymentChange(summary: string, detail: string): Promise<void> {
    const loanId = this.loan().id;
    const movements = this.loadMovements();
    const periods = this.loadPeriods();
    const beneficiaries = this.loadBeneficiaries();
    let updated: Loan | null = null;

    try {
      updated = await this.loansService.getById(loanId);
    } catch {
      updated = null;
    }

    await Promise.all([movements, periods, beneficiaries]);

    if (updated) {
      this.loanUpdated.emit(updated);
    }

    this.messageService.add({ severity: 'success', summary, detail });
  }
}
