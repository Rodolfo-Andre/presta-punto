import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { matchErrorMessage, PERMISSION_ERROR_MESSAGE } from '../../../core/utils/postgrest-error';
import type { ErrorMessageRule } from '../../../core/utils/postgrest-error';
import { trimToNull } from '../../../core/utils/text';
import {
  InterestRefundInput,
  PaymentInput,
  PaymentMovement,
  PaymentTypeOption,
} from '../models/payment.model';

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
  ['motivo de la devolución', 'El motivo de la devolución es obligatorio.'],
  ['ya se encuentra anulado', 'El pago ya está anulado.'],
  ['ya anulado', 'El pago ya está anulado.'],
  ['devolución ya se encuentra anulada', 'La devolución ya está anulada.'],
  ['tipo de pago válido', 'Selecciona un tipo de pago válido.'],
  ['supera el interés pendiente', 'El monto no puede superar el interés pendiente.'],
  ['supera el capital pendiente', 'El monto no puede superar el capital pendiente.'],
  ['superar el saldo pendiente', 'El monto no puede superar el saldo pendiente.'],
  ['mayor a 0', 'El monto debe ser mayor que 0.'],
  ['monto de la devolución debe ser mayor', 'El monto de la devolución debe ser mayor que 0.'],
  ['fecha de devolución es obligatoria', 'La fecha de devolución es obligatoria.'],
  [
    'fecha de devolución no puede ser anterior',
    'La fecha de devolución no puede ser anterior al desembolso.',
  ],
  ['fecha de devolución no puede ser futura', 'La fecha de devolución no puede ser futura.'],
  [
    'se puede devolver interés prepagado',
    'Solo se puede devolver el interés prepagado cuando no hay capital pendiente.',
  ],
  ['supera el interés prepagado vigente', 'El monto no puede superar el interés prepagado.'],
  [
    'devoluciones de interés prepagado vigentes',
    'No se puede anular el pago porque hay devoluciones de interés prepagado vigentes. Anula primero las devoluciones.',
  ],
  [
    'devoluciones vigentes',
    'No se puede anular el préstamo porque tiene devoluciones de interés prepagado vigentes.',
  ],
  ['RN-08', 'El préstamo no está disponible para recibir pagos.'],
  ['No autenticado', 'Inicia sesión para continuar.'],
  ['RN-11', 'La fecha de pago no puede ser anterior al desembolso.'],
  ['fecha de pago es obligatoria', 'La fecha de pago es obligatoria.'],
  ['Pago no encontrado', 'El pago no existe o no tienes permiso para verlo.'],
  ['Devolución no encontrada', 'La devolución no existe o no tienes permiso para verla.'],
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

  /** Historial completo del préstamo ordenado por timestamp de la acción (spec 016). */
  async listMovements(loanId: string): Promise<PaymentMovement[]> {
    const { data, error } = await this.supabase.client
      .from('v_loan_movements')
      .select(MOVEMENT_COLUMNS)
      .eq('loan_id', loanId)
      .order('created_at', { ascending: false })
      .order('movement_date', { ascending: false })
      .order('movement_type', { ascending: true })
      .order('movement_id', { ascending: true });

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

  /** Devuelve interés prepagado cuando el capital pendiente es cero (RN-53). */
  async registerInterestRefund(loanId: string, input: InterestRefundInput): Promise<void> {
    const reason = input.reason.trim();
    if (reason.length === 0) {
      throw new PaymentsError('El motivo de la devolución es obligatorio.');
    }

    const { error } = await this.supabase.client.rpc('register_interest_refund', {
      p_loan_id: loanId,
      p_amount: input.amount,
      p_refund_date: input.refund_date,
      p_reason: reason,
    });

    if (error) {
      throw new PaymentsError(translatePaymentsError(error));
    }
  }

  /** Anula una devolución de prepagado conservando el registro y el motivo (RN-54). */
  async voidInterestRefund(refundId: string, reason: string): Promise<void> {
    const cleanReason = reason.trim();
    if (cleanReason.length === 0) {
      throw new PaymentsError('El motivo de anulación es obligatorio.');
    }

    const { error } = await this.supabase.client.rpc('void_interest_refund', {
      p_refund_id: refundId,
      p_reason: cleanReason,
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
