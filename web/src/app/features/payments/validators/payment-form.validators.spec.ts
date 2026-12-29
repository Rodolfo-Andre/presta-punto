import { FormControl } from '@angular/forms';
import {
  changedPaymentDateValidator,
  paymentAmountValidator,
  paymentDateValidator,
  toPaymentInput,
} from './payment-form.validators';

describe('paymentAmountValidator', () => {
  const validate = (value: number | null, available = 100) =>
    paymentAmountValidator(available)(new FormControl(value));

  it('acepta un monto mayor que 0 y hasta el disponible del tipo', () => {
    expect(validate(50)).toBeNull();
    expect(validate(40, 40)).toBeNull();
  });

  it('acepta un pago igual al disponible', () => {
    expect(validate(100)).toBeNull();
    expect(validate(40, 40)).toBeNull();
  });

  it('rechaza el monto 0 y los negativos', () => {
    expect(validate(0)).toEqual({ amountPositive: true });
    expect(validate(-10)).toEqual({ amountPositive: true });
  });

  it('rechaza un monto mayor al capital pendiente', () => {
    expect(validate(100.01)).toEqual({ amountAboveAvailable: true });
  });

  it('rechaza un monto mayor al interés pendiente', () => {
    expect(validate(40.01, 40)).toEqual({ amountAboveAvailable: true });
  });

  it('rechaza más de 2 decimales', () => {
    expect(validate(10.123)).toEqual({ amountDecimals: true });
  });

  it('deja el vacío al validador de obligatorio', () => {
    expect(validate(null)).toBeNull();
  });
});

describe('paymentDateValidator', () => {
  const disbursement = new Date(2026, 10, 10);
  const today = new Date(2026, 11, 2);
  const validate = (value: Date | null) =>
    paymentDateValidator(disbursement, today)(new FormControl(value));

  it('acepta la fecha de desembolso y las anteriores a hoy', () => {
    expect(validate(new Date(2026, 10, 10))).toBeNull();
    expect(validate(new Date(2026, 11, 1))).toBeNull();
    expect(validate(new Date(2026, 11, 2))).toBeNull();
  });

  it('rechaza fechas futuras (RN-38)', () => {
    expect(validate(new Date(2026, 11, 3))).toEqual({ dateAfterToday: true });
    expect(validate(new Date(2030, 0, 1))).toEqual({ dateAfterToday: true });
  });

  it('rechaza una fecha anterior al desembolso', () => {
    expect(validate(new Date(2026, 10, 9))).toEqual({ dateBeforeDisbursement: true });
  });

  it('deja el vacío al validador de obligatorio', () => {
    expect(validate(null)).toBeNull();
  });
});

describe('changedPaymentDateValidator', () => {
  const validate = (value: Date | null, current: Date | null = new Date(2026, 11, 2)) =>
    changedPaymentDateValidator(current)(new FormControl(value));

  it('acepta una fecha distinta a la actual', () => {
    expect(validate(new Date(2026, 11, 1))).toBeNull();
    expect(validate(new Date(2026, 10, 20))).toBeNull();
  });

  it('rechaza la misma fecha actual', () => {
    expect(validate(new Date(2026, 11, 2))).toEqual({ samePaymentDate: true });
  });

  it('deja el vacío a los validadores de obligatorio y de rango', () => {
    expect(validate(null)).toBeNull();
    expect(validate(new Date(2026, 11, 2), null)).toBeNull();
  });
});

describe('toPaymentInput', () => {
  it('recorta las notas, convierte el vacío en null y conserva el tipo', () => {
    expect(
      toPaymentInput({
        amount: 50,
        payment_date: new Date(2026, 11, 2),
        payment_type_id: 'tipo-capital',
        notes: '  Nota  ',
      }),
    ).toEqual({
      amount: 50,
      payment_date: '2026-12-02',
      payment_type_id: 'tipo-capital',
      notes: 'Nota',
    });

    expect(
      toPaymentInput({
        amount: 50,
        payment_date: new Date(2026, 11, 2),
        payment_type_id: 'tipo-interes',
        notes: '   ',
      }),
    ).toEqual({
      amount: 50,
      payment_date: '2026-12-02',
      payment_type_id: 'tipo-interes',
      notes: null,
    });
  });
});
