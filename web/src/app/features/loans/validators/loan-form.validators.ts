import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { startOfDay, toDateOnly } from '../utils/loan-format';
import { LoanInput } from '../models/loan.model';

/** Límites de la columna `numeric(14,2)` y de la tasa `numeric(5,2)` (PA-12). */
export const MAX_LOAN_AMOUNT = 999_999_999_999.99;
export const MAX_INTEREST_RATE = 100;
export const MAX_DECIMALS = 2;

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

/** Obligatorio para textos, ignorando los espacios al inicio y al final. */
export const requiredTrimmed: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : { required: true };
};

/** Obligatorio para los controles numéricos de PrimeNG, que usan `null` al vaciarse. */
export const requiredNumber: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  numberValue(control) === null ? { required: true } : null;

/** Monto mayor que 0, hasta 2 decimales y dentro de `numeric(14,2)`. */
export const amountValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = numberValue(control);
  if (value === null) {
    return null;
  }
  if (value <= 0) {
    return { amountPositive: true };
  }
  if (value > MAX_LOAN_AMOUNT) {
    return { amountMax: true };
  }
  if (!hasMaxTwoDecimals(value)) {
    return { amountDecimals: true };
  }
  return null;
};

/** Tasa entre 0 y 100, hasta 2 decimales. La tasa 0 es válida (RN-05). */
export const interestRateValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = numberValue(control);
  if (value === null) {
    return null;
  }
  if (value < 0 || value > MAX_INTEREST_RATE) {
    return { interestRateRange: true };
  }
  if (!hasMaxTwoDecimals(value)) {
    return { interestRateDecimals: true };
  }
  return null;
};

/** Fecha obligatoria y válida. */
export const requiredDate: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  dateValue(control) === null ? { required: true } : null;

export interface LoanDatesOptions {
  today: Date;
  latestPaymentDate: Date | null;
  initialDueDate: Date | null;
}

/**
 * Valida RN-12, RN-19 y RN-21 sobre las fechas del formulario.
 * `latestPaymentDate` es la fecha del último pago vigente del préstamo editado.
 * RN-21 solo se aplica cuando la fecha límite cambia: un préstamo cuyo pago
 * quedó posterior al vencimiento sigue siendo válido.
 */
export function loanDatesValidator(options: LoanDatesOptions): ValidatorFn {
  const today = startOfDay(options.today);
  const latestPayment = options.latestPaymentDate ? startOfDay(options.latestPaymentDate) : null;
  const initialDue = options.initialDueDate ? startOfDay(options.initialDueDate) : null;

  return (control: AbstractControl): ValidationErrors | null => {
    const disbursement = dateValue(control.get('disbursement_date'));
    const due = dateValue(control.get('due_date'));
    const errors: ValidationErrors = {};
    const dueChanged =
      due !== null && (initialDue === null || due.getTime() !== initialDue.getTime());

    if (disbursement && disbursement > today) {
      errors['disbursementInFuture'] = true;
    }
    if (disbursement && due && due < disbursement) {
      errors['dueBeforeDisbursement'] = true;
    }
    if (latestPayment && due && dueChanged && due < latestPayment) {
      errors['dueBeforePayment'] = true;
    }

    return Object.keys(errors).length > 0 ? errors : null;
  };
}

export interface LoanFormRawValue {
  person_id: string | null;
  amount: number | null;
  currency_id: string | null;
  interest_rate: number | null;
  disbursement_date: Date | null;
  due_date: Date | null;
  payment_modality_id: string | null;
  description: string;
}

/** Convierte el formulario al contrato de la base de datos. */
export function toLoanInput(value: LoanFormRawValue): LoanInput {
  const description = value.description.trim();

  return {
    person_id: value.person_id ?? '',
    amount: value.amount ?? 0,
    currency_id: value.currency_id ?? '',
    interest_rate: value.interest_rate ?? 0,
    disbursement_date: toDateOnly(value.disbursement_date) ?? '',
    due_date: toDateOnly(value.due_date) ?? '',
    payment_modality_id: value.payment_modality_id ?? '',
    description: description.length > 0 ? description : null,
  };
}
