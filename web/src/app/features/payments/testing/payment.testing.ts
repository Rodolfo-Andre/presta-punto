import { Loan } from '../../loans/models/loan.model';
import { PaymentMovement } from '../models/payment.model';

export function makeLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 'prestamo-1',
    person_id: 'persona-1',
    person_full_name: 'Ana Torres',
    amount: 100,
    interest_type_id: 'percentage',
    interest_type_catalog_type: 'interest_type',
    interest_type_code: 'percentage',
    interest_type_name: 'Porcentaje',
    interest_rate: 0,
    fixed_interest_amount: null,
    capital_outstanding: 100,
    interest_accrued: 0,
    interest_paid: 0,
    interest_outstanding: 0,
    total_due: 100,
    paid_amount: 0,
    balance: 100,
    interest_recovered: 0,
    principal_recovered: 0,
    next_due_date: null,
    days_to_due: null,
    overdue_days: 0,
    overdue_since: null,
    disbursement_date: '2026-11-01',
    due_date: '2026-12-01',
    description: null,
    status: 'active',
    financial_status: 'current',
    currency_id: 'pen',
    currency_code: 'PEN',
    currency_name: 'Sol peruano',
    payment_modality_id: 'libre',
    payment_modality_code: 'free_payment',
    payment_modality_name: 'Pago libre',
    active_payments_count: 0,
    latest_active_payment_date: null,
    void_reason: null,
    voided_at: null,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

export function makeMovement(overrides: Partial<PaymentMovement> = {}): PaymentMovement {
  return {
    movement_id: 'pago-1',
    loan_id: 'prestamo-1',
    movement_type: 'payment',
    movement_date: '2026-12-01',
    amount: 50,
    notes: null,
    void_reason: null,
    payment_status: 'active',
    created_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}
