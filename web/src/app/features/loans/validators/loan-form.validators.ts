import { AbstractControl, FormArray, ValidationErrors, ValidatorFn } from '@angular/forms';
import {
  dateValue,
  hasMaxTwoDecimals,
  numberValue,
  requiredDate,
  requiredNumber,
  requiredTrimmed,
} from '../../../core/forms/validators';
import { startOfDay, toDateOnly } from '../utils/loan-format';
import { LoanInput } from '../models/loan.model';

export { requiredDate, requiredNumber, requiredTrimmed };

/** Límites de la columna `numeric(14,2)` y de la tasa `numeric(5,2)` (PA-12). */
export const MAX_LOAN_AMOUNT = 999_999_999_999.99;
export const MAX_INTEREST_RATE = 100;
export const MAX_DECIMALS = 2;

/** Códigos del catálogo de sistema `interest_type` (RN-25). */
export const INTEREST_TYPE_PERCENTAGE = 'percentage';
export const INTEREST_TYPE_FIXED_AMOUNT = 'fixed_amount';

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

/** Interés fijo en la moneda del préstamo: mayor que 0 y dentro de `numeric(14,2)`. */
export const fixedInterestValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = numberValue(control);
  if (value === null) {
    return null;
  }
  if (value <= 0) {
    return { fixedInterestPositive: true };
  }
  if (value > MAX_LOAN_AMOUNT) {
    return { fixedInterestMax: true };
  }
  if (!hasMaxTwoDecimals(value)) {
    return { fixedInterestDecimals: true };
  }
  return null;
};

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
 * Sin fecha límite (RN-12 v2) la regla no aplica.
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

export interface LoanBeneficiaryRawValue {
  person_id: string | null;
  amount: number | null;
}

export interface LoanFormRawValue {
  person_id: string | null;
  amount: number | null;
  currency_id: string | null;
  interest_type_id: string | null;
  interest_rate: number | null;
  fixed_interest_amount: number | null;
  disbursement_date: Date | null;
  due_date: Date | null;
  payment_modality_id: string | null;
  description: string;
  beneficiaries: LoanBeneficiaryRawValue[];
}

/** Tolerancia de céntimo para comparar la suma con el capital. */
const TOTAL_TOLERANCE = 0.005;

/**
 * Valida la sección de beneficiarios (RN-41 v2, RN-42 v2): es opcional; si hay
 * filas, exige personas y montos completos, sin personas repetidas, sin el
 * deudor y con suma igual al capital. Se aplica al grupo del formulario porque
 * depende del control `person_id` y de `amount`.
 */
export function beneficiariesValidator(group: AbstractControl): ValidationErrors | null {
  const array = group.get('beneficiaries');
  if (!(array instanceof FormArray)) {
    return null;
  }

  const rows = array.controls;
  if (rows.length === 0) {
    return null;
  }

  const debtorId = group.get('person_id')?.getRawValue() as string | null;
  const people = new Set<string>();
  let total = 0;

  for (const row of rows) {
    const personId = row.get('person_id')?.value as string | null;
    const amount = numberValue(row.get('amount'));

    if (!personId || amount === null) {
      return { beneficiariesIncomplete: true };
    }
    if (amount <= 0 || !hasMaxTwoDecimals(amount)) {
      return { beneficiariesIncomplete: true };
    }
    if (debtorId && personId === debtorId) {
      return { beneficiariesDebtor: true };
    }
    if (people.has(personId)) {
      return { beneficiariesDuplicate: true };
    }

    people.add(personId);
    total += amount;
  }

  const capital = numberValue(group.get('amount'));
  if (capital !== null && Math.abs(total - capital) > TOTAL_TOLERANCE) {
    return { beneficiariesMismatch: true };
  }

  return null;
}

/**
 * Convierte el formulario al contrato de la base de datos. Solo envía el valor
 * del interés que corresponde al tipo elegido: el otro queda nulo (RN-25).
 * La fecha de vencimiento es opcional (RN-12 v2).
 */
export function toLoanInput(value: LoanFormRawValue, isFixed: boolean): LoanInput {
  const description = value.description.trim();

  return {
    person_id: value.person_id ?? '',
    amount: value.amount ?? 0,
    currency_id: value.currency_id ?? '',
    interest_type_id: value.interest_type_id ?? '',
    interest_rate: isFixed ? null : (value.interest_rate ?? null),
    fixed_interest_amount: isFixed ? (value.fixed_interest_amount ?? null) : null,
    disbursement_date: toDateOnly(value.disbursement_date) ?? '',
    due_date: toDateOnly(value.due_date),
    payment_modality_id: value.payment_modality_id ?? '',
    description: description.length > 0 ? description : null,
    beneficiaries: value.beneficiaries.map((beneficiary) => ({
      person_id: beneficiary.person_id ?? '',
      amount: beneficiary.amount ?? 0,
    })),
  };
}
