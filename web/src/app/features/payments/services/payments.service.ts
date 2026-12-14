import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { matchErrorMessage, PERMISSION_ERROR_MESSAGE } from '../../../core/utils/postgrest-error';
import type { ErrorMessageRule } from '../../../core/utils/postgrest-error';
import { trimToNull } from '../../../core/utils/text';
import { PaymentInput, PaymentMovement, PaymentTypeOption } from '../models/payment.model';

const MOVEMENT_COLUMNS = [
  'movement_id',
  'loan_id',
  'movement_type',
  'movement_date',
  'amount',
  'notes',
  'void_reason',
  'payment_status',
  'payment_type_id',
  'payment_type_name',
  'created_at',
].join(',');

export class PaymentsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentsError';
  }
}

/** Recorta las notas y convierte el vacío en `null` (RF-17). */
export function normalizePaymentNotes(value: string | null | undefined): string | null {
  return trimToNull(value);
}

const PAYMENT_BUSINESS_RULES: readonly ErrorMessageRule[] = [
  ['motivo de anulación', 'El motivo de anulación es obligatorio.'],
  ['ya se encuentra anulado', 'El pago ya está anulado.'],
  ['ya anulado', 'El pago ya está anulado.'],
  ['tipo de pago válido', 'Selecciona un tipo de pago válido.'],
  ['supera el interés pendiente', 'El monto no puede superar el interés pendiente.'],
  ['supera el capital pendiente', 'El monto no puede superar el capital pendiente.'],
  ['superar el saldo pendiente', 'El monto no puede superar el saldo pendiente.'],
  ['mayor a 0', 'El monto debe ser mayor que 0.'],
  ['RN-08', 'El préstamo no está disponible para recibir pagos.'],
  ['RN-11', 'La fecha de pago no puede ser anterior al desembolso.'],
  ['fecha de pago es obligatoria', 'La fecha de pago es obligatoria.'],
  ['Pago no encontrado', 'El pago no existe o no tienes permiso para verlo.'],
  ['Préstamo no encontrado', 'El préstamo no existe o no tienes permiso para verlo.'],
];

/** Traduce errores técnicos a mensajes claros, sin detalles internos ni datos sensibles. */
export function translatePaymentsError(error: PostgrestError): string {
  if (error.code === '23514') {
    return 'Los datos del pago no son válidos. Revisa los campos.';
  }

  if (error.code === '22003') {
    return 'El monto está fuera del rango permitido.';
  }

  if (error.code === '42501') {
    return PERMISSION_ERROR_MESSAGE;
  }

  if (error.code === 'P0001') {
    return matchErrorMessage(
      error.message,
      PAYMENT_BUSINESS_RULES,
      'No se pudo completar la operación. Inténtalo de nuevo.',
    );
  }

  return 'No se pudo completar la operación. Inténtalo de nuevo.';
}

@Injectable({
  providedIn: 'root',
})
export class PaymentsService {
  private readonly supabase = inject(SupabaseService);

  /** Historial completo del préstamo, del más reciente al más antiguo (PA-03). */
  async listMovements(loanId: string): Promise<PaymentMovement[]> {
    const { data, error } = await this.supabase.client
      .from('v_loan_movements')
      .select(MOVEMENT_COLUMNS)
      .eq('loan_id', loanId)
      .order('movement_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('movement_type', { ascending: true });

    if (error) {
      throw new PaymentsError('No se pudo cargar el historial de movimientos.');
    }

    return (data ?? []) as unknown as PaymentMovement[];
  }

  async register(loanId: string, input: PaymentInput): Promise<void> {
    const { error } = await this.supabase.client.rpc('register_payment', {
      p_loan_id: loanId,
      p_amount: input.amount,
      p_payment_date: input.payment_date,
      p_payment_type_id: input.payment_type_id,
      p_notes: normalizePaymentNotes(input.notes),
    });

    if (error) {
      throw new PaymentsError(translatePaymentsError(error));
    }
  }

  /** Tipos de pago activos del catálogo de sistema (RN-47). */
  async listPaymentTypes(): Promise<PaymentTypeOption[]> {
    const { data, error } = await this.supabase.client
      .from('catalogs')
      .select('id, code, name')
      .eq('type', 'payment_type')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) {
      throw new PaymentsError('No se pudieron cargar los tipos de pago.');
    }

    return (data ?? []) as unknown as PaymentTypeOption[];
  }

  async void(paymentId: string, reason: string): Promise<void> {
    const cleanReason = reason.trim();
    if (cleanReason.length === 0) {
      throw new PaymentsError('El motivo de anulación es obligatorio.');
    }

    const { error } = await this.supabase.client.rpc('void_payment', {
      p_payment_id: paymentId,
      p_reason: cleanReason,
    });

    if (error) {
      throw new PaymentsError(translatePaymentsError(error));
    }
  }
}
