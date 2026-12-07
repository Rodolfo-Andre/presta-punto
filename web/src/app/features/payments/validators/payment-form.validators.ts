import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { startOfDay, toDateOnly } from '../../loans/utils/loan-format';
import { PaymentInput } from '../models/payment.model';

/** Límite de la columna `numeric(14,2)`. */
export const MAX_PAYMENT_AMOUNT = 999_999_999_999.99;

function numberValue(control: AbstractControl | null): number | null {
  const value = control?.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function hasMaxTwoDecimals(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

function dateValue(control: AbstractControl | null): Date | null {
  const value = control?.value;
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    return null;
  }

  return startOfDay(value);
}

/** Monto mayor que 0, hasta el saldo pendiente y con un máximo de 2 decimales. */
export function paymentAmountValidator(maxBalance: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = numberValue(control);
    if (value === null) {
      return null;
    }
    if (value <= 0) {
      return { amountPositive: true };
    }
    if (value > MAX_PAYMENT_AMOUNT) {
      return { amountMax: true };
    }
    if (value > maxBalance) {
      return { amountAboveBalance: true };
    }
    if (!hasMaxTwoDecimals(value)) {
      return { amountDecimals: true };
    }
    return null;
  };
}

/**
 * RN-11: la fecha de pago no puede ser anterior al desembolso.
 * No hay cota superior: las fechas futuras se permiten (PA-01).
 */
export function paymentDateValidator(disbursementDate: Date | null): ValidatorFn {
  const disbursement = disbursementDate ? startOfDay(disbursementDate) : null;

  return (control: AbstractControl): ValidationErrors | null => {
    const value = dateValue(control);
    if (value === null || disbursement === null) {
      return null;
    }

    return value < disbursement ? { dateBeforeDisbursement: true } : null;
  };
}

/** Indica si la fecha elegida es posterior a hoy; activa el aviso informativo. */
export function isFuturePaymentDate(value: Date | null, today: Date): boolean {
  const date = value ? startOfDay(value) : null;
  return date !== null && date > startOfDay(today);
}

export interface PaymentFormRawValue {
  amount: number | null;
  payment_date: Date | null;
  notes: string;
}

/** Convierte el formulario al contrato de la RPC `register_payment`. */
export function toPaymentInput(value: PaymentFormRawValue): PaymentInput {
  const notes = value.notes.trim();

  return {
    amount: value.amount ?? 0,
    payment_date: toDateOnly(value.payment_date) ?? '',
    notes: notes.length > 0 ? notes : null,
  };
}
