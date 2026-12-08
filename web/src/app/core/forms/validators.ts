import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { startOfDay } from '../utils/date';

/** Texto recortado de un control; cadena vacía si no contiene texto. */
export function stringValue(control: AbstractControl | null): string {
  return typeof control?.value === 'string' ? control.value.trim() : '';
}

/** Obligatorio para textos, ignorando los espacios al inicio y al final. */
export const requiredTrimmed: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  stringValue(control).length > 0 ? null : { required: true };

/** Número de un control; `null` si está vacío o no es un número finito. */
export function numberValue(control: AbstractControl | null): number | null {
  const value = control?.value;
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/** Comprueba que el número no tenga más de dos decimales. */
export function hasMaxTwoDecimals(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

/** Fecha local a medianoche; `null` si el control no contiene una fecha válida. */
export function dateValue(control: AbstractControl | null): Date | null {
  const value = control?.value;
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    return null;
  }

  return startOfDay(value);
}

/** Obligatorio para los controles numéricos de PrimeNG, que usan `null` al vaciarse. */
export const requiredNumber: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  numberValue(control) === null ? { required: true } : null;

/** Fecha obligatoria y válida. */
export const requiredDate: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  dateValue(control) === null ? { required: true } : null;
