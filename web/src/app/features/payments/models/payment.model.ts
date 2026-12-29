export type PaymentStatus = 'active' | 'voided';

export type PaymentMovementType =
  | 'disbursement'
  | 'payment'
  | 'payment_voided'
  | 'loan_voided'
  | 'interest_refund'
  | 'interest_refund_voided'
  | 'payment_date_changed';

/** Códigos del catálogo de sistema `payment_type` (RN-47). */
export const PAYMENT_TYPE_CAPITAL = 'capital';
export const PAYMENT_TYPE_INTEREST = 'interest';

export type PaymentTypeCode = typeof PAYMENT_TYPE_CAPITAL | typeof PAYMENT_TYPE_INTEREST;

export interface PaymentTypeOption {
  id: string;
  code: PaymentTypeCode;
  name: string;
}

export interface Payment {
  id: string;
  loan_id: string;
  amount: number;
  payment_date: string;
  payment_type_id: string;
  payment_type_name: string;
  notes: string | null;
  status: PaymentStatus;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
}

export interface PaymentInput {
  amount: number;
  payment_date: string;
  payment_type_id: string;
  notes: string | null;
}

/** Valores iniciales para abrir «Registrar pago» precargado (RN-56). */
export interface PaymentFormPrefill {
  payment_type_code: PaymentTypeCode;
  amount: number;
  notes: string;
}

/** Devolución de interés prepagado registrada por `loan_refunds` (spec 015). */
export interface InterestRefund {
  id: string;
  loan_id: string;
  amount: number;
  refund_date: string;
  reason: string;
  status: PaymentStatus;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
}

export interface InterestRefundInput {
  amount: number;
  refund_date: string;
  reason: string;
}

/** Movimiento del historial unificado de `v_loan_movements`. */
export interface PaymentMovement {
  movement_id: string;
  loan_id: string;
  movement_type: PaymentMovementType;
  movement_date: string;
  amount: number | null;
  notes: string | null;
  void_reason: string | null;
  payment_status: PaymentStatus | null;
  payment_type_id: string | null;
  payment_type_name: string | null;
  created_at: string;
  previous_payment_date: string | null;
  new_payment_date: string | null;
  changed_by_email: string | null;
}

/** Datos para la corrección auditada de la fecha de un pago de interés (RN-62). */
export interface PaymentDateChangeInput {
  payment_date: string;
  reason: string;
}
