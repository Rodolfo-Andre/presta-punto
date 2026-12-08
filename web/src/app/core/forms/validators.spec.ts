import { FormControl } from '@angular/forms';
import {
  dateValue,
  hasMaxTwoDecimals,
  numberValue,
  requiredDate,
  requiredNumber,
  requiredTrimmed,
  stringValue,
} from './validators';

describe('stringValue', () => {
  it('recorta el texto del control', () => {
    expect(stringValue(new FormControl('  hola  '))).toBe('hola');
  });

  it('devuelve una cadena vacía para valores que no son texto', () => {
    expect(stringValue(new FormControl(12))).toBe('');
    expect(stringValue(null)).toBe('');
  });
});

describe('requiredTrimmed', () => {
  it('rechaza un texto vacío o solo con espacios', () => {
    expect(requiredTrimmed(new FormControl('   '))).toEqual({ required: true });
  });

  it('acepta un texto con contenido', () => {
    expect(requiredTrimmed(new FormControl(' Motivo '))).toBeNull();
  });
});

describe('numberValue', () => {
  it('devuelve el número del control', () => {
    expect(numberValue(new FormControl<number | null>(12.5))).toBe(12.5);
    expect(numberValue(new FormControl('12.5'))).toBe(12.5);
  });

  it('devuelve null para valores vacíos o no numéricos', () => {
    expect(numberValue(new FormControl<number | null>(null))).toBeNull();
    expect(numberValue(new FormControl(undefined))).toBeNull();
    expect(numberValue(new FormControl(''))).toBeNull();
    expect(numberValue(new FormControl('abc'))).toBeNull();
    expect(numberValue(new FormControl(Number.POSITIVE_INFINITY))).toBeNull();
    expect(numberValue(null)).toBeNull();
  });
});

describe('hasMaxTwoDecimals', () => {
  it('acepta enteros y hasta dos decimales', () => {
    expect(hasMaxTwoDecimals(10)).toBeTrue();
    expect(hasMaxTwoDecimals(10.5)).toBeTrue();
    expect(hasMaxTwoDecimals(10.25)).toBeTrue();
  });

  it('rechaza más de dos decimales', () => {
    expect(hasMaxTwoDecimals(10.123)).toBeFalse();
    expect(hasMaxTwoDecimals(-3.333)).toBeFalse();
  });
});

describe('dateValue', () => {
  it('devuelve la fecha a medianoche local', () => {
    const result = dateValue(new FormControl(new Date(2026, 5, 10, 18, 30)));

    expect(result?.getTime()).toBe(new Date(2026, 5, 10).getTime());
  });

  it('devuelve null para fechas inválidas o que no son fechas', () => {
    expect(dateValue(new FormControl(new Date('no-es-fecha')))).toBeNull();
    expect(dateValue(new FormControl('2026-06-10'))).toBeNull();
    expect(dateValue(new FormControl(null))).toBeNull();
    expect(dateValue(null)).toBeNull();
  });
});

describe('requiredNumber', () => {
  it('rechaza los valores nulos de PrimeNG', () => {
    expect(requiredNumber(new FormControl<number | null>(null))).toEqual({ required: true });
  });

  it('acepta el cero', () => {
    expect(requiredNumber(new FormControl<number | null>(0))).toBeNull();
  });
});

describe('requiredDate', () => {
  it('rechaza una fecha vacía', () => {
    expect(requiredDate(new FormControl<Date | null>(null))).toEqual({ required: true });
  });

  it('acepta una fecha válida', () => {
    expect(requiredDate(new FormControl<Date | null>(new Date(2026, 0, 1)))).toBeNull();
  });
});
