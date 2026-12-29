import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { pageRange } from '../../../core/utils/pagination';
import { matchErrorMessage } from '../../../core/utils/postgrest-error';
import type { ErrorMessageRule } from '../../../core/utils/postgrest-error';
import {
  BeneficiaryReportPage,
  BeneficiaryReportRow,
  EMPTY_REPORT_SUMMARY,
  OWNER_BENEFICIARY_ID,
  ReportAlert,
  ReportCurrency,
  ReportFilters,
  ReportLoan,
  ReportPage,
  ReportPerson,
  ReportSummary,
} from '../models/report.model';

const REPORT_COLUMNS = [
  'id',
  'person_id',
  'person_full_name',
  'amount',
  'interest_accrued',
  'interest_paid',
  'interest_refunded',
  'interest_recovered',
  'interest_prepaid',
  'interest_outstanding',
  'total_due',
  'paid_amount',
  'balance',
  'disbursement_date',
  'due_date',
  'next_due_date',
  'days_to_due',
  'overdue_days',
  'financial_status',
  'currency_id',
  'currency_code',
  'currency_name',
  'created_at',
].join(',');

const BENEFICIARY_COLUMNS = [
  'beneficiary_id',
  'loan_id',
  'person_id',
  'person_full_name',
  'amount',
  'share',
  'interest_accrued',
  'interest_paid',
  'interest_refunded',
  'interest_recovered',
  'interest_prepaid',
  'interest_outstanding',
  'capital_outstanding',
  'paid_amount',
  'balance',
  'is_implicit',
  'loan_person_id',
  'loan_person_full_name',
  'currency_id',
  'currency_code',
  'currency_name',
  'disbursement_date',
  'due_date',
  'next_due_date',
  'days_to_due',
  'overdue_days',
  'financial_status',
].join(',');

export class ReportsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportsError';
  }
}

interface BeneficiaryQuery<T> {
  eq(column: string, value: string | boolean): T;
  gte(column: string, value: string): T;
  lte(column: string, value: string): T;
  in(column: string, values: readonly string[]): T;
  or(filters: string): T;
}

function uniqueValues(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))];
}

/** Aplica a `v_report_beneficiaries` los filtros comunes con OR interno y AND entre filtros. */
function applyBeneficiaryFilters<T extends BeneficiaryQuery<T>>(
  query: T,
  filters: ReportFilters,
): T {
  let result = query.eq('currency_code', filters.currencyCode);

  if (filters.from) {
    result = result.gte('disbursement_date', filters.from);
  }
  if (filters.to) {
    result = result.lte('disbursement_date', filters.to);
  }

  const personIds = uniqueValues(filters.personIds);
  if (personIds.length > 0) {
    result = result.in('loan_person_id', personIds);
  }

  const beneficiaryIds = uniqueValues(filters.beneficiaryIds);
  const ownerSelected = beneficiaryIds.includes(OWNER_BENEFICIARY_ID);
  const beneficiaryPeople = beneficiaryIds.filter((id) => id !== OWNER_BENEFICIARY_ID);
  if (ownerSelected && beneficiaryPeople.length > 0) {
    result = result.or(`is_implicit.eq.true,person_id.in.(${beneficiaryPeople.join(',')})`);
  } else if (ownerSelected) {
    result = result.eq('is_implicit', true);
  } else if (beneficiaryPeople.length > 0) {
    result = result.in('person_id', beneficiaryPeople);
  }

  const statuses = uniqueValues(filters.statuses);
  if (statuses.length > 0) {
    result = result.in('financial_status', statuses);
  }

  return result;
}

/** Rango de filas de PostgREST para una página de 1 en adelante. */
export function reportRange(page: number, pageSize: number): { from: number; to: number } {
  return pageRange(page, pageSize);
}

const REPORT_BUSINESS_RULES: readonly ErrorMessageRule[] = [
  ['moneda', 'Selecciona una moneda para ver el resumen.'],
  ['Estado financiero', 'El estado seleccionado no es válido.'],
];

/** Traduce los errores de la RPC y de las vistas a mensajes claros. */
export function translateReportsError(error: PostgrestError): string {
  if (error.code === 'P0001') {
    return matchErrorMessage(
      error.message,
      REPORT_BUSINESS_RULES,
      'No se pudieron cargar los reportes. Inténtalo de nuevo.',
    );
  }

  if (error.code === '42501') {
    return 'No tienes permiso para ver los reportes.';
  }

  return 'No se pudieron cargar los reportes. Inténtalo de nuevo.';
}

@Injectable({
  providedIn: 'root',
})
export class ReportsService {
  private readonly supabase = inject(SupabaseService);

  async listCurrencies(): Promise<ReportCurrency[]> {
    const { data, error } = await this.supabase.client
      .from('v_report_currencies')
      .select('currency_id,currency_code,currency_name')
      .order('currency_code', { ascending: true });

    if (error) {
      throw new ReportsError('No se pudieron cargar las monedas.');
    }

    return (data ?? []) as unknown as ReportCurrency[];
  }

  async listPeople(): Promise<ReportPerson[]> {
    const { data, error } = await this.supabase.client
      .from('people')
      .select('id, first_name, last_name, document_number')
      .is('deleted_at', null)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .order('id', { ascending: true });

    if (error) {
      throw new ReportsError('No se pudieron cargar las personas.');
    }

    return (data ?? []) as unknown as ReportPerson[];
  }

  /** Resumen de cartera calculado por `get_report_summary` en la base de datos. */
  async summary(filters: ReportFilters): Promise<ReportSummary> {
    if (!filters.currencyCode) {
      throw new ReportsError('Selecciona una moneda para ver el resumen.');
    }

    const { data, error } = await this.supabase.client.rpc('get_report_summary', {
      p_currency_code: filters.currencyCode,
      p_from: filters.from,
      p_to: filters.to,
      p_person_ids: [...filters.personIds],
      p_statuses: [...filters.statuses],
    });

    if (error) {
      throw new ReportsError(translateReportsError(error));
    }

    const rows = (data ?? []) as unknown as ReportSummary[];
    return rows[0] ?? { ...EMPTY_REPORT_SUMMARY };
  }

  /** Alertas de vencimiento para el dashboard, desde `v_loan_alerts`. */
  async listAlerts(currencyCode: string): Promise<ReportAlert[]> {
    if (!currencyCode) {
      return [];
    }

    const { data, error } = await this.supabase.client
      .from('v_loan_alerts')
      .select(
        'loan_id, person_id, person_full_name, currency_code, alert_type, alert_date, days, interest_outstanding, period_interest, balance',
      )
      .eq('currency_code', currencyCode)
      .order('alert_date', { ascending: true })
      .order('loan_id', { ascending: true });

    if (error) {
      throw new ReportsError('No se pudieron cargar los próximos cobros.');
    }

    return (data ?? []) as unknown as ReportAlert[];
  }

  /** Página del reporte desde `v_report_loans`; los cálculos vienen de la vista. */
  async list(filters: ReportFilters, page: number, pageSize: number): Promise<ReportPage> {
    if (!filters.currencyCode) {
      throw new ReportsError('Selecciona una moneda para ver el reporte.');
    }

    let query = this.supabase.client
      .from('v_report_loans')
      .select(REPORT_COLUMNS, { count: 'exact' })
      .eq('currency_code', filters.currencyCode);

    if (filters.from) {
      query = query.gte('disbursement_date', filters.from);
    }
    if (filters.to) {
      query = query.lte('disbursement_date', filters.to);
    }
    const personIds = uniqueValues(filters.personIds);
    if (personIds.length > 0) {
      query = query.in('person_id', personIds);
    }
    const statuses = uniqueValues(filters.statuses);
    if (statuses.length > 0) {
      query = query.in('financial_status', statuses);
    }

    const { from, to } = reportRange(page, pageSize);
    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new ReportsError('No se pudo cargar el reporte.');
    }

    return {
      rows: (data ?? []) as unknown as ReportLoan[],
      total: count ?? 0,
    };
  }

  /** Página del reporte por beneficiario desde `v_report_beneficiaries`. */
  async listBeneficiaries(
    filters: ReportFilters,
    page: number,
    pageSize: number,
  ): Promise<BeneficiaryReportPage> {
    if (!filters.currencyCode) {
      throw new ReportsError('Selecciona una moneda para ver el reporte.');
    }

    const baseQuery = this.supabase.client
      .from('v_report_beneficiaries')
      .select(BENEFICIARY_COLUMNS, { count: 'exact' });
    const query = applyBeneficiaryFilters(baseQuery, filters);

    const { from, to } = reportRange(page, pageSize);
    const { data, error, count } = await query
      .order('balance', { ascending: false })
      .order('beneficiary_id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new ReportsError('No se pudo cargar el reporte por beneficiario.');
    }

    return {
      rows: (data ?? []) as unknown as BeneficiaryReportRow[],
      total: count ?? 0,
    };
  }

  /** Mayores saldos por beneficiario para el dashboard (RF-03, RF-04). */
  async listBeneficiaryPortfolio(
    filters: ReportFilters,
    limit = 5,
  ): Promise<BeneficiaryReportRow[]> {
    if (!filters.currencyCode) {
      return [];
    }

    const baseQuery = this.supabase.client
      .from('v_report_beneficiaries')
      .select(BENEFICIARY_COLUMNS);
    const query = applyBeneficiaryFilters(baseQuery, filters);

    const { data, error } = await query
      .order('balance', { ascending: false })
      .order('beneficiary_id', { ascending: true })
      .limit(limit);

    if (error) {
      throw new ReportsError('No se pudo cargar la cartera por beneficiario.');
    }

    return (data ?? []) as unknown as BeneficiaryReportRow[];
  }
}
