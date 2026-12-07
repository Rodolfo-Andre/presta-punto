import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { PersonInput } from '../models/person.model';

export const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
export const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{5,19}$/;
export const PHONE_MIN_DIGITS = 6;
export const EMAIL_MAX_LENGTH = 254;

function stringValue(control: AbstractControl | null): string {
  return typeof control?.value === 'string' ? control.value.trim() : '';
}

/** Obligatorio, ignorando los espacios al inicio y al final. */
export const requiredTrimmed: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  stringValue(control).length > 0 ? null : { required: true };

/** Valida el formato solo cuando hay un valor; los campos opcionales vacíos son válidos. */
export function optionalPattern(pattern: RegExp, errorKey: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = stringValue(control);
    if (value.length === 0) {
      return null;
    }
    return pattern.test(value) ? null : { [errorKey]: true };
  };
}

/** Longitud máxima sobre el valor ya recortado, solo cuando hay contenido. */
export function optionalMaxLength(max: number, errorKey: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = stringValue(control);
    if (value.length === 0 || value.length <= max) {
      return null;
    }
    return { [errorKey]: true };
  };
}

/** Teléfono opcional: formato permitido y al menos 6 dígitos (RN-18). */
export function phoneValidator(control: AbstractControl | null): ValidationErrors | null {
  const value = stringValue(control);
  if (value.length === 0) {
    return null;
  }

  const digits = value.replace(/\D/g, '').length;
  return PHONE_PATTERN.test(value) && digits >= PHONE_MIN_DIGITS ? null : { phone: true };
}

export interface DocumentTypeMetadata {
  length?: number;
  numeric?: boolean;
}

export interface DocumentValidationType {
  metadata: DocumentTypeMetadata;
}

/**
 * Valida el número con la longitud y la numericidad del tipo seleccionado
 * (RN-16). Sin tipo, el error lo comunica `documentPairValidator`.
 */
export function documentNumberValidator(
  getType: () => DocumentValidationType | null,
): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = stringValue(control);
    if (value.length === 0) {
      return null;
    }

    const type = getType();
    if (!type) {
      return null;
    }

    const length = typeof type.metadata.length === 'number' ? type.metadata.length : 8;
    const numeric = type.metadata.numeric !== false;

    if (value.length !== length) {
      return { documentLength: { length } };
    }

    if (numeric && !/^[0-9]+$/.test(value)) {
      return { documentNumeric: true };
    }

    return null;
  };
}

/** Si hay número de documento, el tipo es obligatorio (PA-07). */
export function documentPairValidator(control: AbstractControl): ValidationErrors | null {
  const number = stringValue(control.get('document_number'));
  const type = stringValue(control.get('document_type_id'));

  if (number.length === 0) {
    return null;
  }

  return type.length > 0 ? null : { documentTypeRequired: true };
}

export interface PersonFormRawValue {
  first_name: string;
  last_name: string;
  document_type_id: string | null;
  document_number: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

/** Convierte el formulario al contrato de la base de datos. */
export function toPersonInput(value: PersonFormRawValue): PersonInput {
  const clean = (raw: string): string | null => {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  return {
    first_name: value.first_name.trim(),
    last_name: value.last_name.trim(),
    document_type_id: value.document_type_id,
    document_number: clean(value.document_number),
    phone: clean(value.phone),
    email: clean(value.email),
    address: clean(value.address),
    notes: clean(value.notes),
  };
}
