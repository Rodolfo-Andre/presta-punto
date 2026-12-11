export type LoanStatus = 'active' | 'voided';

export type LoanFinancialStatus = 'current' | 'overdue' | 'paid' | 'voided';

export type LoanFinancialStatusFilter = LoanFinancialStatus | 'all';

export type LoanSortField =
  'person_full_name' | 'amount' | 'balance' | 'disbursement_date' | 'due_date' | 'financial_status';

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
  interest_amount: number;
  total_due: number;
  paid_amount: number;
  balance: number;
  interest_recovered: number;
  principal_recovered: number;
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
