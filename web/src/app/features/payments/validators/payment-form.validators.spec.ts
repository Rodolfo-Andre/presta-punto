import { FormControl } from '@angular/forms';
import {
  isFuturePaymentDate,
  paymentAmountValidator,
  paymentDateValidator,
  toPaymentInput,
} from './payment-form.validators';

describe('paymentAmountValidator', () => {
  const validate = (value: number | null, balance = 100) =>
    paymentAmountValidator(balance)(new FormControl(value));

  it('acepta un monto mayor que 0 y hasta el saldo', () => {
    expect(validate(50)).toBeNull();
  });

  it('acepta un pago igual al saldo', () => {
    expect(validate(100)).toBeNull();
  });

  it('rechaza el monto 0 y los negativos', () => {
    expect(validate(0)).toEqual({ amountPositive: true });
    expect(validate(-10)).toEqual({ amountPositive: true });
  });

  it('rechaza un monto mayor al saldo pendiente', () => {
    expect(validate(100.01)).toEqual({ amountAboveBalance: true });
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
  const validate = (value: Date | null) =>
    paymentDateValidator(disbursement)(new FormControl(value));

  it('acepta la fecha de desembolso y las posteriores', () => {
    expect(validate(new Date(2026, 10, 10))).toBeNull();
    expect(validate(new Date(2026, 11, 1))).toBeNull();
  });

  it('acepta fechas futuras (PA-01)', () => {
    expect(validate(new Date(2030, 0, 1))).toBeNull();
  });

  it('rechaza una fecha anterior al desembolso', () => {
    expect(validate(new Date(2026, 10, 9))).toEqual({ dateBeforeDisbursement: true });
  });

  it('deja el vacío al validador de obligatorio', () => {
    expect(validate(null)).toBeNull();
  });
});

describe('isFuturePaymentDate', () => {
  const today = new Date(2026, 11, 2);

  it('marca solo las fechas posteriores a hoy', () => {
    expect(isFuturePaymentDate(new Date(2026, 11, 3), today)).toBeTrue();
    expect(isFuturePaymentDate(new Date(2026, 11, 2), today)).toBeFalse();
    expect(isFuturePaymentDate(new Date(2026, 11, 1), today)).toBeFalse();
    expect(isFuturePaymentDate(null, today)).toBeFalse();
  });
});

describe('toPaymentInput', () => {
  it('recorta las notas y convierte el vacío en null', () => {
    expect(
      toPaymentInput({ amount: 50, payment_date: new Date(2026, 11, 2), notes: '  Nota  ' }),
    ).toEqual({ amount: 50, payment_date: '2026-12-02', notes: 'Nota' });

    expect(
      toPaymentInput({ amount: 50, payment_date: new Date(2026, 11, 2), notes: '   ' }),
    ).toEqual({ amount: 50, payment_date: '2026-12-02', notes: null });
  });
});
