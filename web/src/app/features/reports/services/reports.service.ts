import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { pageRange } from '../../../core/utils/pagination';
import { matchErrorMessage } from '../../../core/utils/postgrest-error';
import type { ErrorMessageRule } from '../../../core/utils/postgrest-error';
import {
  EMPTY_REPORT_SUMMARY,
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
  'interest_amount',
  'total_due',
  'paid_amount',
  'balance',
  'interest_recovered',
  'disbursement_date',
  'due_date',
  'financial_status',
  'currency_id',
  'currency_code',
  'currency_name',
].join(',');

export class ReportsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportsError';
  }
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
      p_person_id: filters.personId,
      p_status: filters.status,
    });

    if (error) {
      throw new ReportsError(translateReportsError(error));
    }

    const rows = (data ?? []) as unknown as ReportSummary[];
    return rows[0] ?? { ...EMPTY_REPORT_SUMMARY };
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
    if (filters.personId) {
      query = query.eq('person_id', filters.personId);
    }
    if (filters.status !== 'all') {
      query = query.eq('financial_status', filters.status);
    }

    const { from, to } = reportRange(page, pageSize);
    const { data, error, count } = await query
      .order('disbursement_date', { ascending: false })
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
}
