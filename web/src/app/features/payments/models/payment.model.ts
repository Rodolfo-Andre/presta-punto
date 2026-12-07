export type PaymentStatus = 'active' | 'voided';

export type PaymentMovementType = 'disbursement' | 'payment' | 'payment_voided' | 'loan_voided';

export interface Payment {
  id: string;
  loan_id: string;
  amount: number;
  payment_date: string;
  notes: string | null;
  status: PaymentStatus;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
}

export interface PaymentInput {
  amount: number;
  payment_date: string;
  notes: string | null;
}

/** Movimiento del historial unificado de `v_loan_movements`. */
export interface PaymentMovement {
  movement_id: string;
  loan_id: string;
  movement_type: PaymentMovementType;
  movement_date: string;
  amount: number;
  notes: string | null;
  void_reason: string | null;
  payment_status: PaymentStatus | null;
  created_at: string;
}
