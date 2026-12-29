import type { PaymentMovement, PaymentMovementType, PaymentStatus } from '../models/payment.model';

export interface PaymentStatusDisplay {
  label: string;
  severity: 'success' | 'secondary';
  icon: string;
}

export interface PaymentMovementDisplay {
  label: string;
  icon: string;
}

/** Etiqueta e icono de cada tipo de movimiento del historial. */
export const PAYMENT_MOVEMENT_DISPLAY: Record<PaymentMovementType, PaymentMovementDisplay> = {
  disbursement: { label: 'Desembolso', icon: 'pi pi-wallet' },
  payment: { label: 'Pago', icon: 'pi pi-arrow-down' },
  payment_voided: { label: 'Anulación de pago', icon: 'pi pi-ban' },
  loan_voided: { label: 'Anulación del préstamo', icon: 'pi pi-ban' },
  interest_refund: { label: 'Devolución de interés prepagado', icon: 'pi pi-replay' },
  interest_refund_voided: { label: 'Anulación de devolución', icon: 'pi pi-ban' },
  payment_date_changed: { label: 'Cambio de fecha de pago', icon: 'pi pi-calendar' },
};

/** Etiqueta, color e icono del estado de un pago (docs/UI_GUIDELINES.md). */
export const PAYMENT_STATUS_DISPLAY: Record<PaymentStatus, PaymentStatusDisplay> = {
  active: { label: 'Vigente', severity: 'success', icon: 'pi pi-check-circle' },
  voided: { label: 'Anulado', severity: 'secondary', icon: 'pi pi-ban' },
};

/** Estado visible de un movimiento; desembolso y auditoría de fecha no tienen estado. */
export function movementStatusDisplay(movement: PaymentMovement): PaymentStatusDisplay | null {
  if (
    movement.movement_type === 'disbursement' ||
    movement.movement_type === 'payment_date_changed'
  ) {
    return null;
  }

  if (
    (movement.movement_type === 'payment' || movement.movement_type === 'interest_refund') &&
    movement.payment_status
  ) {
    return PAYMENT_STATUS_DISPLAY[movement.payment_status];
  }

  return PAYMENT_STATUS_DISPLAY.voided;
}

/** Clave estable para `@for` del historial. */
export function movementTrackKey(movement: PaymentMovement): string {
  return `${movement.movement_type}:${movement.movement_id}:${movement.created_at}`;
}
