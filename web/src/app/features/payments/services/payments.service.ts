import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { PaymentInput, PaymentMovement } from '../models/payment.model';

const MOVEMENT_COLUMNS = [
  'movement_id',
  'loan_id',
  'movement_type',
  'movement_date',
  'amount',
  'notes',
  'void_reason',
  'payment_status',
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
  const notes = value?.trim() ?? '';
  return notes.length > 0 ? notes : null;
}

/** Traduce errores técnicos a mensajes claros, sin detalles internos ni datos sensibles. */
export function translatePaymentsError(error: PostgrestError): string {
  if (error.code === '23514') {
    return 'Los datos del pago no son válidos. Revisa los campos.';
  }

  if (error.code === '22003') {
    return 'El monto está fuera del rango permitido.';
  }

  if (error.code === '42501') {
    return 'No tienes permiso para realizar esta acción.';
  }

  if (error.code === 'P0001') {
    const message = error.message;

    if (message.includes('motivo de anulación')) {
      return 'El motivo de anulación es obligatorio.';
    }
    if (message.includes('ya se encuentra anulado') || message.includes('ya anulado')) {
      return 'El pago ya está anulado.';
    }
    if (message.includes('superar el saldo pendiente')) {
      return 'El monto no puede superar el saldo pendiente.';
    }
    if (message.includes('mayor a 0')) {
      return 'El monto debe ser mayor que 0.';
    }
    if (message.includes('RN-08')) {
      return 'El préstamo no está disponible para recibir pagos.';
    }
    if (message.includes('RN-11')) {
      return 'La fecha de pago no puede ser anterior al desembolso.';
    }
    if (message.includes('fecha de pago es obligatoria')) {
      return 'La fecha de pago es obligatoria.';
    }
    if (message.includes('Pago no encontrado')) {
      return 'El pago no existe o no tienes permiso para verlo.';
    }
    if (message.includes('Préstamo no encontrado')) {
      return 'El préstamo no existe o no tienes permiso para verlo.';
    }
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
      p_notes: normalizePaymentNotes(input.notes),
    });

    if (error) {
      throw new PaymentsError(translatePaymentsError(error));
    }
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
