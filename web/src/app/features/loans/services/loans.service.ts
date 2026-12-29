import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { pageRange } from '../../../core/utils/pagination';
import { matchErrorMessage, PERMISSION_ERROR_MESSAGE } from '../../../core/utils/postgrest-error';
import type { ErrorMessageRule } from '../../../core/utils/postgrest-error';
import { sanitizeSearch } from '../../../core/utils/search';
import { trimToNull } from '../../../core/utils/text';
import {
  CatalogOption,
  Loan,
  LoanBeneficiary,
  LoanBeneficiaryInput,
  LoanFilters,
  LoanInput,
  LoanInterestPeriod,
  LoanPage,
  LoanPerson,
  LoanSortField,
} from '../models/loan.model';

const LOAN_COLUMNS = [
  'id',
  'person_id',
  'person_full_name',
  'amount',
  'interest_type_id',
  'interest_type_catalog_type',
  'interest_type_code',
  'interest_type_name',
  'interest_rate',
  'fixed_interest_amount',
  'capital_outstanding',
  'interest_accrued',
  'interest_paid',
  'interest_refunded',
  'interest_recovered',
  'interest_prepaid',
  'interest_outstanding',
  'total_due',
  'paid_amount',
  'balance',
  'next_due_date',
  'days_to_due',
  'overdue_days',
  'overdue_since',
  'principal_recovered',
  'disbursement_date',
  'due_date',
  'description',
  'status',
  'financial_status',
  'currency_id',
  'currency_code',
  'currency_name',
  'payment_modality_id',
  'payment_modality_code',
  'payment_modality_name',
  'active_payments_count',
  'latest_active_payment_date',
  'void_reason',
  'voided_at',
  'created_at',
  'updated_at',
].join(',');

const LOAN_SORT_FIELDS = new Set<LoanSortField>([
  'person_full_name',
  'amount',
  'balance',
  'disbursement_date',
  'due_date',
  'financial_status',
  'created_at',
]);

export class LoansError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoansError';
  }
}

/** Patrón de búsqueda de PostgREST sobre el nombre completo y el documento. */
export function buildLoanSearch(raw: string): string | null {
  const search = sanitizeSearch(raw);
  if (search.length === 0) {
    return null;
  }

  return `person_full_name.ilike.%${search}%,document_number.ilike.%${search}%`;
}

/** Rango de filas de PostgREST para una página de 1 en adelante. */
export function loanRange(page: number, pageSize: number): { from: number; to: number } {
  return pageRange(page, pageSize);
}

/** Normaliza el reparto de beneficiarios antes de enviarlo a la RPC. */
export function normalizeBeneficiaries(
  beneficiaries: readonly LoanBeneficiaryInput[],
): LoanBeneficiaryInput[] {
  return beneficiaries.map((beneficiary) => ({
    person_id: beneficiary.person_id,
    amount: beneficiary.amount,
  }));
}

/** Normaliza el alta completa del préstamo. */
export function normalizeLoanInput(input: LoanInput): LoanInput {
  return {
    ...input,
    description: trimToNull(input.description),
    beneficiaries: normalizeBeneficiaries(input.beneficiaries),
  };
}

const LOAN_CHECK_RULES: readonly ErrorMessageRule[] = [
  ['loans_amount_check', 'El monto debe ser mayor que 0.'],
  ['loans_interest_rate_check', 'La tasa debe estar entre 0 y 100.'],
  ['loans_fixed_interest_amount_check', 'El interés fijo debe ser mayor que 0.'],
  ['loans_interest_values_check', 'Indica exactamente un valor de interés: tasa o monto fijo.'],
  ['loans_due_date_check', 'La fecha límite no puede ser anterior a la fecha de desembolso.'],
  ['loans_void_check', 'El estado de anulación del préstamo no es válido.'],
];

const LOAN_BUSINESS_RULES: readonly ErrorMessageRule[] = [
  [
    'La moneda',
    'La moneda o la modalidad seleccionada ya no está disponible. Recarga e inténtalo de nuevo.',
  ],
  [
    'La modalidad de pago',
    'La moneda o la modalidad seleccionada ya no está disponible. Recarga e inténtalo de nuevo.',
  ],
  [
    'tipo de interés',
    'El tipo de interés seleccionado ya no está disponible. Recarga e inténtalo de nuevo.',
  ],
  [
    'RN-13',
    'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso.',
  ],
  ['motivo de anulación', 'El motivo de anulación es obligatorio.'],
  ['motivo de eliminación', 'El motivo de eliminación es obligatorio.'],
  ['Solo se puede eliminar un préstamo anulado', 'Solo se puede eliminar un préstamo anulado.'],
  ['ya se encuentra eliminado', 'El préstamo ya fue eliminado.'],
  ['eliminado no puede modificarse', 'Un préstamo eliminado no se puede modificar ni restaurar.'],
  ['eliminarse sin modificar', 'Un préstamo solo se puede eliminar sin modificar sus demás datos.'],
  ['RN-14', 'No se puede anular: el préstamo tiene pagos vigentes.'],
  ['RN-19', 'La fecha de desembolso no puede ser futura.'],
  ['RN-20', 'La persona de un préstamo no se puede cambiar.'],
  ['RN-21', 'La fecha límite no puede ser anterior a la fecha de un pago vigente.'],
  ['RN-25', 'El valor del interés no corresponde al tipo elegido.'],
  [
    'deudor no puede ser beneficiario',
    'El deudor no puede ser beneficiario de su propio préstamo.',
  ],
  ['suma de los beneficiarios', 'La suma de los beneficiarios debe ser igual al capital.'],
  ['repetir una persona', 'No se puede repetir una persona como beneficiario.'],
  ['persona beneficiaria', 'La persona beneficiaria no está disponible.'],
  ['beneficiarios', 'Con pagos vigentes no se pueden modificar los beneficiarios.'],
  ['dada de baja', 'La persona está dada de baja y no puede recibir préstamos.'],
  ['anulado', 'El préstamo está anulado y no se puede modificar.'],
  ['no encontrado', 'El préstamo no existe o no tienes permiso para verlo.'],
];

/** Traduce errores técnicos a mensajes claros, sin detalles internos ni documentos. */
export function translateLoansError(error: PostgrestError): string {
  if (error.code === '23514') {
    return matchErrorMessage(
      error.message,
      LOAN_CHECK_RULES,
      'Los datos del préstamo no son válidos. Revisa los campos.',
    );
  }

  if (error.code === '23503') {
    return 'La persona o el catálogo seleccionado no es válido.';
  }

  if (error.code === '22003') {
    return 'El monto o la tasa están fuera del rango permitido.';
  }

  if (error.code === 'P0001') {
    return matchErrorMessage(
      error.message,
      LOAN_BUSINESS_RULES,
      'No se pudo guardar el préstamo. Inténtalo de nuevo.',
    );
  }

  if (error.code === '42501') {
    return PERMISSION_ERROR_MESSAGE;
  }

  return 'No se pudo guardar el préstamo. Inténtalo de nuevo.';
}

@Injectable({
  providedIn: 'root',
})
export class LoansService {
  private readonly supabase = inject(SupabaseService);

  async list(filters: LoanFilters): Promise<LoanPage> {
    let query = this.supabase.client
      .from('v_loans_overview')
      .select(LOAN_COLUMNS, { count: 'exact' });

    if (filters.financialStatuses.length > 0) {
      query = query.in('financial_status', filters.financialStatuses);
    }
    if (filters.personIds.length > 0) {
      query = query.in('person_id', filters.personIds);
    }
    if (filters.disbursementFrom) {
      query = query.gte('disbursement_date', filters.disbursementFrom);
    }
    if (filters.disbursementTo) {
      query = query.lte('disbursement_date', filters.disbursementTo);
    }

    const search = buildLoanSearch(filters.search);
    if (search) {
      query = query.or(search);
    }

    const sortField = LOAN_SORT_FIELDS.has(filters.sortField) ? filters.sortField : 'created_at';
    const { from, to } = loanRange(filters.page, filters.pageSize);

    const { data, error, count } = await query
      .order(sortField, { ascending: filters.sortOrder === 'asc', nullsFirst: false })
      .order('id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new LoansError('No se pudieron cargar los préstamos.');
    }

    return {
      rows: (data ?? []) as unknown as Loan[],
      total: count ?? 0,
    };
  }

  async getById(id: string): Promise<Loan | null> {
    const { data, error } = await this.supabase.client
      .from('v_loans_overview')
      .select(LOAN_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      throw new LoansError('No se pudo cargar el préstamo.');
    }

    return (data as unknown as Loan | null) ?? null;
  }

  /** Cronograma mensual derivado por la base de datos (spec 009). */
  async listInterestPeriods(loanId: string): Promise<LoanInterestPeriod[]> {
    const { data, error } = await this.supabase.client
      .from('v_loan_interest_periods')
      .select(
        'loan_id, period_index, period_start, period_end, base_capital, days, interest, interest_paid, interest_outstanding, status, payment_id, payment_date',
      )
      .eq('loan_id', loanId)
      .order('period_index', { ascending: true });

    if (error) {
      throw new LoansError('No se pudo cargar el cronograma de intereses.');
    }

    return (data ?? []) as unknown as LoanInterestPeriod[];
  }

  /** Reparto del préstamo derivado por la base de datos (spec 010). */
  async listBeneficiaries(loanId: string): Promise<LoanBeneficiary[]> {
    const { data, error } = await this.supabase.client
      .from('v_loan_beneficiary_balances')
      .select(
        'beneficiary_id, loan_id, person_id, person_full_name, amount, share, interest_accrued, interest_paid, interest_refunded, interest_recovered, interest_prepaid, interest_outstanding, capital_outstanding, paid_amount, balance, is_implicit',
      )
      .eq('loan_id', loanId)
      .order('amount', { ascending: false })
      .order('beneficiary_id', { ascending: true });

    if (error) {
      throw new LoansError('No se pudieron cargar los beneficiarios.');
    }

    return (data ?? []) as unknown as LoanBeneficiary[];
  }

  async create(input: LoanInput): Promise<void> {
    const normalized = normalizeLoanInput(input);
    const { error } = await this.supabase.client.rpc('create_loan', {
      p_person_id: normalized.person_id,
      p_amount: normalized.amount,
      p_currency_id: normalized.currency_id,
      p_interest_type_id: normalized.interest_type_id,
      p_interest_rate: normalized.interest_rate,
      p_fixed_interest_amount: normalized.fixed_interest_amount,
      p_disbursement_date: normalized.disbursement_date,
      p_due_date: normalized.due_date,
      p_payment_modality_id: normalized.payment_modality_id,
      p_description: normalized.description,
      p_beneficiaries: normalized.beneficiaries,
    });

    if (error) {
      throw new LoansError(translateLoansError(error));
    }
  }

  async update(id: string, input: LoanInput): Promise<void> {
    const normalized = normalizeLoanInput(input);
    const { error } = await this.supabase.client.rpc('update_loan', {
      p_loan_id: id,
      p_amount: normalized.amount,
      p_currency_id: normalized.currency_id,
      p_interest_type_id: normalized.interest_type_id,
      p_interest_rate: normalized.interest_rate,
      p_fixed_interest_amount: normalized.fixed_interest_amount,
      p_disbursement_date: normalized.disbursement_date,
      p_due_date: normalized.due_date,
      p_payment_modality_id: normalized.payment_modality_id,
      p_description: normalized.description,
      p_beneficiaries: normalized.beneficiaries,
    });

    if (error) {
      throw new LoansError(translateLoansError(error));
    }
  }

  async void(id: string, reason: string): Promise<void> {
    const cleanReason = reason.trim();
    if (cleanReason.length === 0) {
      throw new LoansError('El motivo de anulación es obligatorio.');
    }

    const { error } = await this.supabase.client.rpc('void_loan', {
      p_loan_id: id,
      p_reason: cleanReason,
    });

    if (error) {
      throw new LoansError(translateLoansError(error));
    }
  }

  /** Elimina lógicamente un préstamo anulado con motivo obligatorio (RN-57). */
  async softDelete(id: string, reason: string): Promise<void> {
    const cleanReason = reason.trim();
    if (cleanReason.length === 0) {
      throw new LoansError('El motivo de eliminación es obligatorio.');
    }

    const { error } = await this.supabase.client.rpc('soft_delete_loan', {
      p_loan_id: id,
      p_reason: cleanReason,
    });

    if (error) {
      throw new LoansError(translateLoansError(error));
    }
  }

  async listPeople(): Promise<LoanPerson[]> {
    const { data, error } = await this.supabase.client
      .from('people')
      .select('id, first_name, last_name, document_number')
      .is('deleted_at', null)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .order('id', { ascending: true });

    if (error) {
      throw new LoansError('No se pudieron cargar las personas.');
    }

    return (data ?? []) as unknown as LoanPerson[];
  }

  async listCurrencies(): Promise<CatalogOption[]> {
    return this.listCatalogs('currency');
  }

  async listPaymentModalities(): Promise<CatalogOption[]> {
    return this.listCatalogs('payment_modality');
  }

  async listInterestTypes(): Promise<CatalogOption[]> {
    return this.listCatalogs('interest_type');
  }

  private async listCatalogs(
    type: 'currency' | 'payment_modality' | 'interest_type',
  ): Promise<CatalogOption[]> {
    const { data, error } = await this.supabase.client
      .from('catalogs')
      .select('id, code, name')
      .eq('type', type)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) {
      throw new LoansError(
        type === 'currency'
          ? 'No se pudo cargar la moneda.'
          : type === 'interest_type'
            ? 'No se pudieron cargar los tipos de interés.'
            : 'No se pudieron cargar las modalidades de pago.',
      );
    }

    return (data ?? []) as unknown as CatalogOption[];
  }
}
