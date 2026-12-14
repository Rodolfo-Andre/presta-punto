import { FormArray, FormControl, FormGroup } from '@angular/forms';
import {
  MAX_INTEREST_RATE,
  MAX_LOAN_AMOUNT,
  amountValidator,
  beneficiariesValidator,
  fixedInterestValidator,
  interestRateValidator,
  loanDatesValidator,
  requiredDate,
  requiredNumber,
  requiredTrimmed,
  toLoanInput,
} from './loan-form.validators';

function beneficiariesGroup(
  amount: number | null,
  rows: { person_id: string | null; amount: number | null }[],
  debtorId: string | null = null,
) {
  return new FormGroup({
    person_id: new FormControl<string | null>(debtorId),
    amount: new FormControl<number | null>(amount),
    beneficiaries: new FormArray(
      rows.map(
        (row) =>
          new FormGroup({
            person_id: new FormControl<string | null>(row.person_id),
            amount: new FormControl<number | null>(row.amount),
          }),
      ),
    ),
  });
}

function datesGroup(disbursement: Date | null, due: Date | null) {
  return new FormGroup({
    disbursement_date: new FormControl<Date | null>(disbursement),
    due_date: new FormControl<Date | null>(due),
  });
}

describe('requiredTrimmed', () => {
  it('rechaza un texto vacío o solo con espacios', () => {
    expect(requiredTrimmed(new FormControl('   '))).toEqual({ required: true });
  });

  it('acepta un texto con contenido', () => {
    expect(requiredTrimmed(new FormControl(' Motivo '))).toBeNull();
  });
});

describe('requiredNumber', () => {
  it('rechaza los valores nulos de PrimeNG', () => {
    expect(requiredNumber(new FormControl<number | null>(null))).toEqual({
      required: true,
    });
  });

  it('acepta el cero porque la tasa 0 es válida', () => {
    expect(requiredNumber(new FormControl<number | null>(0))).toBeNull();
  });
});

describe('amountValidator', () => {
  it('rechaza montos menores o iguales que 0', () => {
    expect(amountValidator(new FormControl<number | null>(0))).toEqual({
      amountPositive: true,
    });
    expect(amountValidator(new FormControl<number | null>(-10))).toEqual({
      amountPositive: true,
    });
  });

  it('rechaza montos por encima de numeric(14,2)', () => {
    expect(amountValidator(new FormControl<number | null>(MAX_LOAN_AMOUNT + 0.01))).toEqual({
      amountMax: true,
    });
  });

  it('rechaza más de 2 decimales', () => {
    expect(amountValidator(new FormControl<number | null>(100.123))).toEqual({
      amountDecimals: true,
    });
  });

  it('acepta un monto válido con 2 decimales', () => {
    expect(amountValidator(new FormControl<number | null>(1000.5))).toBeNull();
    expect(amountValidator(new FormControl<number | null>(MAX_LOAN_AMOUNT))).toBeNull();
  });

  it('no valida un campo vacío: lo hace requiredNumber', () => {
    expect(amountValidator(new FormControl<number | null>(null))).toBeNull();
  });
});

describe('interestRateValidator', () => {
  it('acepta la tasa 0 y la tasa 100', () => {
    expect(interestRateValidator(new FormControl<number | null>(0))).toBeNull();
    expect(interestRateValidator(new FormControl<number | null>(MAX_INTEREST_RATE))).toBeNull();
  });

  it('rechaza tasas fuera de 0 a 100', () => {
    expect(interestRateValidator(new FormControl<number | null>(-0.01))).toEqual({
      interestRateRange: true,
    });
    expect(interestRateValidator(new FormControl<number | null>(100.01))).toEqual({
      interestRateRange: true,
    });
  });

  it('rechaza más de 2 decimales', () => {
    expect(interestRateValidator(new FormControl<number | null>(10.123))).toEqual({
      interestRateDecimals: true,
    });
  });

  it('acepta una tasa válida con 2 decimales', () => {
    expect(interestRateValidator(new FormControl<number | null>(10.25))).toBeNull();
  });
});

describe('fixedInterestValidator', () => {
  it('rechaza un interés fijo menor o igual que 0', () => {
    expect(fixedInterestValidator(new FormControl<number | null>(0))).toEqual({
      fixedInterestPositive: true,
    });
  });

  it('rechaza más de 2 decimales y valores fuera de numeric(14,2)', () => {
    expect(fixedInterestValidator(new FormControl<number | null>(60.123))).toEqual({
      fixedInterestDecimals: true,
    });
    expect(fixedInterestValidator(new FormControl<number | null>(MAX_LOAN_AMOUNT + 0.01))).toEqual({
      fixedInterestMax: true,
    });
  });

  it('acepta un interés fijo válido y no valida el vacío', () => {
    expect(fixedInterestValidator(new FormControl<number | null>(60))).toBeNull();
    expect(fixedInterestValidator(new FormControl<number | null>(null))).toBeNull();
  });
});

describe('requiredDate', () => {
  it('rechaza una fecha vacía o inválida', () => {
    expect(requiredDate(new FormControl<Date | null>(null))).toEqual({ required: true });
    expect(requiredDate(new FormControl<Date | null>(new Date(Number.NaN)))).toEqual({
      required: true,
    });
  });

  it('acepta una fecha válida', () => {
    expect(requiredDate(new FormControl<Date | null>(new Date(2026, 10, 26)))).toBeNull();
  });
});

describe('loanDatesValidator', () => {
  const today = new Date(2026, 10, 26);

  it('rechaza un desembolso futuro (RN-19)', () => {
    const validator = loanDatesValidator({
      today,
      latestPaymentDate: null,
      initialDueDate: null,
    });

    expect(validator(datesGroup(new Date(2026, 10, 27), new Date(2026, 10, 30)))).toEqual({
      disbursementInFuture: true,
    });
  });

  it('rechaza una fecha límite anterior al desembolso (RN-12)', () => {
    const validator = loanDatesValidator({
      today,
      latestPaymentDate: null,
      initialDueDate: null,
    });

    expect(validator(datesGroup(new Date(2026, 10, 20), new Date(2026, 10, 19)))).toEqual({
      dueBeforeDisbursement: true,
    });
  });

  it('rechaza una fecha límite nueva anterior a un pago vigente (RN-21)', () => {
    const validator = loanDatesValidator({
      today,
      latestPaymentDate: new Date(2026, 10, 20),
      initialDueDate: new Date(2026, 10, 15),
    });

    expect(validator(datesGroup(new Date(2026, 10, 10), new Date(2026, 10, 18)))).toEqual({
      dueBeforePayment: true,
    });
  });

  it('permite conservar una fecha límite anterior a un pago ya existente', () => {
    const validator = loanDatesValidator({
      today,
      latestPaymentDate: new Date(2026, 10, 20),
      initialDueDate: new Date(2026, 10, 15),
    });

    expect(validator(datesGroup(new Date(2026, 10, 10), new Date(2026, 10, 15)))).toBeNull();
  });

  it('permite una fecha límite nueva posterior al pago vigente', () => {
    const validator = loanDatesValidator({
      today,
      latestPaymentDate: new Date(2026, 10, 20),
      initialDueDate: new Date(2026, 10, 15),
    });

    expect(validator(datesGroup(new Date(2026, 10, 10), new Date(2026, 10, 21)))).toBeNull();
  });

  it('acepta fechas válidas', () => {
    const validator = loanDatesValidator({
      today,
      latestPaymentDate: null,
      initialDueDate: null,
    });

    expect(validator(datesGroup(new Date(2026, 10, 26), new Date(2026, 10, 26)))).toBeNull();
  });
});

describe('beneficiariesValidator', () => {
  it('acepta un reparto que suma exactamente el capital (RN-41)', () => {
    const group = beneficiariesGroup(1000, [
      { person_id: 'ana', amount: 600 },
      { person_id: 'beto', amount: 400 },
    ]);

    expect(beneficiariesValidator(group)).toBeNull();
  });

  it('acepta un préstamo sin beneficiarios (RN-41 v2)', () => {
    expect(beneficiariesValidator(beneficiariesGroup(1000, []))).toBeNull();
  });

  it('rechaza al deudor como beneficiario (RN-42 v2)', () => {
    const group = beneficiariesGroup(
      1000,
      [
        { person_id: 'ana', amount: 500 },
        { person_id: 'beto', amount: 500 },
      ],
      'ana',
    );

    expect(beneficiariesValidator(group)).toEqual({ beneficiariesDebtor: true });
  });

  it('rechaza filas incompletas o con monto no positivo', () => {
    expect(
      beneficiariesValidator(beneficiariesGroup(1000, [{ person_id: null, amount: 1000 }])),
    ).toEqual({ beneficiariesIncomplete: true });

    expect(
      beneficiariesValidator(beneficiariesGroup(1000, [{ person_id: 'ana', amount: 0 }])),
    ).toEqual({ beneficiariesIncomplete: true });

    expect(
      beneficiariesValidator(beneficiariesGroup(1000, [{ person_id: 'ana', amount: null }])),
    ).toEqual({ beneficiariesIncomplete: true });
  });

  it('rechaza personas repetidas (RN-42)', () => {
    const group = beneficiariesGroup(1000, [
      { person_id: 'ana', amount: 500 },
      { person_id: 'ana', amount: 500 },
    ]);

    expect(beneficiariesValidator(group)).toEqual({ beneficiariesDuplicate: true });
  });

  it('rechaza un reparto que no coincide con el capital', () => {
    const group = beneficiariesGroup(1000, [
      { person_id: 'ana', amount: 600 },
      { person_id: 'beto', amount: 300 },
    ]);

    expect(beneficiariesValidator(group)).toEqual({ beneficiariesMismatch: true });
  });

  it('tolera una diferencia de medio céntimo por redondeo', () => {
    const group = beneficiariesGroup(1000, [
      { person_id: 'ana', amount: 333.34 },
      { person_id: 'beto', amount: 333.33 },
      { person_id: 'carla', amount: 333.33 },
    ]);

    expect(beneficiariesValidator(group)).toBeNull();
  });
});

describe('toLoanInput', () => {
  it('convierte las fechas a YYYY-MM-DD y normaliza la descripción', () => {
    const input = toLoanInput(
      {
        person_id: 'persona-1',
        amount: 1000,
        currency_id: 'pen',
        interest_type_id: 'percentage',
        interest_rate: 10,
        fixed_interest_amount: null,
        disbursement_date: new Date(2026, 10, 26),
        due_date: new Date(2026, 11, 26),
        payment_modality_id: 'libre',
        description: '  Préstamo personal  ',
        beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
      },
      false,
    );

    expect(input).toEqual({
      person_id: 'persona-1',
      amount: 1000,
      currency_id: 'pen',
      interest_type_id: 'percentage',
      interest_rate: 10,
      fixed_interest_amount: null,
      disbursement_date: '2026-11-26',
      due_date: '2026-12-26',
      payment_modality_id: 'libre',
      description: 'Préstamo personal',
      beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
    });
  });

  it('envía solo el valor del interés que corresponde al tipo (RN-25)', () => {
    const input = toLoanInput(
      {
        person_id: 'persona-1',
        amount: 1000,
        currency_id: 'pen',
        interest_type_id: 'fixed_amount',
        interest_rate: 10,
        fixed_interest_amount: 60,
        disbursement_date: new Date(2026, 10, 26),
        due_date: null,
        payment_modality_id: 'libre',
        description: '',
        beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
      },
      true,
    );

    expect(input.interest_rate).toBeNull();
    expect(input.fixed_interest_amount).toBe(60);
    expect(input.due_date).toBeNull();
  });

  it('convierte una descripción vacía en null', () => {
    const input = toLoanInput(
      {
        person_id: 'persona-1',
        amount: 1000,
        currency_id: 'pen',
        interest_type_id: 'percentage',
        interest_rate: 10,
        fixed_interest_amount: null,
        disbursement_date: new Date(2026, 10, 26),
        due_date: new Date(2026, 11, 26),
        payment_modality_id: 'libre',
        description: '   ',
        beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
      },
      false,
    );

    expect(input.description).toBeNull();
  });
});
