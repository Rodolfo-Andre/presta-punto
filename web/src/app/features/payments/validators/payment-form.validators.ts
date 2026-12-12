import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { dateValue, hasMaxTwoDecimals, numberValue } from '../../../core/forms/validators';
import { startOfDay, toDateOnly } from '../../loans/utils/loan-format';
import { PaymentInput } from '../models/payment.model';

/** Límite de la columna `numeric(14,2)`. */
export const MAX_PAYMENT_AMOUNT = 999_999_999_999.99;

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
 * RN-11 y RN-38: la fecha de pago no puede ser anterior al desembolso ni
 * posterior a hoy (spec 009).
 */
export function paymentDateValidator(
  disbursementDate: Date | null,
  today: Date = startOfDay(new Date()),
): ValidatorFn {
  const disbursement = disbursementDate ? startOfDay(disbursementDate) : null;
  const limit = startOfDay(today);

  return (control: AbstractControl): ValidationErrors | null => {
    const value = dateValue(control);
    if (value === null) {
      return null;
    }

    if (disbursement !== null && value < disbursement) {
      return { dateBeforeDisbursement: true };
    }

    return value > limit ? { dateAfterToday: true } : null;
  };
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
