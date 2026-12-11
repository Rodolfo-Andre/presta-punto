import type { LoanFinancialStatus } from '../../loans/models/loan.model';

/** Estados que se pueden filtrar en el dashboard y el reporte. */
export type ReportStatusFilter = 'all' | 'current' | 'overdue' | 'paid';

/** Filtros compartidos por dashboard y reportes. */
export interface ReportFilters {
  currencyCode: string;
  from: string | null;
  to: string | null;
  personId: string | null;
  status: ReportStatusFilter;
}

/** Resumen de cartera que calcula `get_report_summary` en la base de datos. */
export interface ReportSummary {
  total_lent: number;
  total_recovered: number;
  interest_generated: number;
  interest_recovered: number;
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
  interest_amount: number;
  total_due: number;
  paid_amount: number;
  balance: number;
  interest_recovered: number;
  disbursement_date: string;
  due_date: string | null;
  financial_status: LoanFinancialStatus;
  currency_id: string;
  currency_code: string;
  currency_name: string | null;
}

export interface ReportPage {
  rows: ReportLoan[];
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

export const EMPTY_REPORT_SUMMARY: ReportSummary = {
  total_lent: 0,
  total_recovered: 0,
  interest_generated: 0,
  interest_recovered: 0,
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
  personId: null,
  status: 'all',
};
