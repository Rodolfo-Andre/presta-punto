export type LoanStatus = 'active' | 'voided';

export type LoanFinancialStatus = 'current' | 'overdue' | 'paid' | 'voided';

export type LoanFinancialStatusFilter = LoanFinancialStatus | 'all';

export type LoanSortField =
  | 'person_full_name'
  | 'amount'
  | 'balance'
  | 'disbursement_date'
  | 'due_date'
  | 'financial_status'
  | 'created_at';

export type LoanSortOrder = 'asc' | 'desc';

export interface Loan {
  id: string;
  person_id: string;
  person_full_name: string;
  amount: number;
  interest_type_id: string;
  interest_type_catalog_type: string;
  interest_type_code: string | null;
  interest_type_name: string | null;
  interest_rate: number | null;
  fixed_interest_amount: number | null;
  capital_outstanding: number;
  interest_accrued: number;
  interest_paid: number;
  interest_refunded: number;
  interest_recovered: number;
  interest_prepaid: number;
  interest_outstanding: number;
  total_due: number;
  paid_amount: number;
  balance: number;
  principal_recovered: number;
  next_due_date: string | null;
  days_to_due: number | null;
  overdue_days: number;
  overdue_since: string | null;
  disbursement_date: string;
  due_date: string | null;
  description: string | null;
  status: LoanStatus;
  financial_status: LoanFinancialStatus;
  currency_id: string;
  currency_code: string | null;
  currency_name: string | null;
  payment_modality_id: string;
  payment_modality_code: string | null;
  payment_modality_name: string | null;
  active_payments_count: number;
  latest_active_payment_date: string | null;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoanInput {
  person_id: string;
  amount: number;
  currency_id: string;
  interest_type_id: string;
  interest_rate: number | null;
  fixed_interest_amount: number | null;
  disbursement_date: string;
  due_date: string | null;
  payment_modality_id: string;
  description: string | null;
  beneficiaries: LoanBeneficiaryInput[];
}

/** Fila del formulario de beneficiarios (spec 010). */
export interface LoanBeneficiaryInput {
  person_id: string;
  amount: number;
}

/** Aporte derivado por `v_loan_beneficiary_balances` (specs 010 y 014). */
export interface LoanBeneficiary {
  beneficiary_id: string;
  loan_id: string;
  person_id: string | null;
  person_full_name: string;
  amount: number;
  share: number;
  interest_accrued: number;
  interest_paid: number;
  interest_refunded: number;
  interest_recovered: number;
  interest_prepaid: number;
  interest_outstanding: number;
  capital_outstanding: number;
  paid_amount: number;
  balance: number;
  is_implicit: boolean;
}

export interface LoanFilters {
  search: string;
  financialStatus: LoanFinancialStatusFilter;
  personId: string | null;
  disbursementFrom: string | null;
  disbursementTo: string | null;
  page: number;
  pageSize: number;
  sortField: LoanSortField;
  sortOrder: LoanSortOrder;
}

export interface LoanPage {
  rows: Loan[];
  total: number;
}

export interface LoanPerson {
  id: string;
  first_name: string;
  last_name: string;
  document_number: string | null;
}

export interface CatalogOption {
  id: string;
  code: string;
  name: string;
}

export type LoanInterestPeriodStatus = 'pending' | 'paid' | 'due' | 'partial';

/** Periodo mensual derivado por `v_loan_interest_periods` (spec 009). */
export interface LoanInterestPeriod {
  loan_id: string;
  period_index: number;
  period_start: string;
  period_end: string;
  base_capital: number;
  days: number;
  interest: number;
  interest_paid: number;
  interest_outstanding: number;
  status: LoanInterestPeriodStatus;
}

/** Alerta de vencimiento derivada por `v_loan_alerts` (spec 009). */
export interface LoanAlert {
  loan_id: string;
  person_id: string;
  person_full_name: string;
  currency_code: string | null;
  alert_type: 'overdue' | 'due_soon';
  alert_date: string;
  days: number;
  interest_outstanding: number;
  period_interest: number;
  balance: number;
}
