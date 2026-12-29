import type { LoanAlert, LoanFinancialStatus } from '../../loans/models/loan.model';

/** Estados que se pueden filtrar en el dashboard y el reporte. */
export type ReportStatus = 'current' | 'overdue' | 'paid';

/** Filtros compartidos por dashboard y reportes (selección múltiple, RN-59). */
export interface ReportFilters {
  currencyCode: string;
  from: string | null;
  to: string | null;
  personIds: string[];
  beneficiaryIds: string[];
  statuses: ReportStatus[];
}

/** Resumen de cartera que calcula `get_report_summary` en la base de datos. */
export interface ReportSummary {
  total_lent: number;
  total_recovered: number;
  interest_generated: number;
  interest_recovered: number;
  interest_pending: number;
  interest_prepaid: number;
  pending_balance: number;
  current_count: number;
  overdue_count: number;
  paid_count: number;
  loan_count: number;
}

/** Fila de `v_report_loans`. */
export interface ReportLoan {
  id: string;
  person_id: string;
  person_full_name: string;
  amount: number;
  interest_accrued: number;
  interest_paid: number;
  interest_refunded: number;
  interest_recovered: number;
  interest_prepaid: number;
  interest_outstanding: number;
  total_due: number;
  paid_amount: number;
  balance: number;
  disbursement_date: string;
  due_date: string | null;
  next_due_date: string | null;
  days_to_due: number | null;
  overdue_days: number;
  financial_status: LoanFinancialStatus;
  currency_id: string;
  currency_code: string;
  currency_name: string | null;
  created_at: string;
}

export interface ReportPage {
  rows: ReportLoan[];
  total: number;
}

/** Alias de las alertas que consume el dashboard. */
export type ReportAlert = LoanAlert;

/** Fila de `v_report_beneficiaries` (spec 010). */
export interface BeneficiaryReportRow {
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
  loan_person_id: string;
  loan_person_full_name: string;
  currency_id: string;
  currency_code: string;
  currency_name: string | null;
  disbursement_date: string;
  due_date: string | null;
  next_due_date: string | null;
  days_to_due: number | null;
  overdue_days: number;
  financial_status: LoanFinancialStatus;
}

export interface BeneficiaryReportPage {
  rows: BeneficiaryReportRow[];
  total: number;
}

/** Moneda con datos, desde `v_report_currencies`. */
export interface ReportCurrency {
  currency_id: string;
  currency_code: string;
  currency_name: string | null;
}

/** Persona para el filtro del reporte. */
export interface ReportPerson {
  id: string;
  first_name: string;
  last_name: string;
  document_number: string | null;
}

/** Valor del filtro «Beneficiario» para el prestamista implícito. */
export const OWNER_BENEFICIARY_ID = 'owner';

export const EMPTY_REPORT_SUMMARY: ReportSummary = {
  total_lent: 0,
  total_recovered: 0,
  interest_generated: 0,
  interest_recovered: 0,
  interest_pending: 0,
  interest_prepaid: 0,
  pending_balance: 0,
  current_count: 0,
  overdue_count: 0,
  paid_count: 0,
  loan_count: 0,
};

export const DEFAULT_REPORT_FILTERS: ReportFilters = {
  currencyCode: '',
  from: null,
  to: null,
  personIds: [],
  beneficiaryIds: [],
  statuses: [],
};
