import { formatCurrency, formatInterestTerms } from './loan-format';

describe('formatCurrency', () => {
  it('formatea en soles con dos decimales por defecto', () => {
    const result = formatCurrency(1234.5);

    expect(result).toContain('S/');
    expect(result).toContain('1,234.50');
  });

  it('usa el código ISO recibido', () => {
    const result = formatCurrency(1234.5, 'USD');

    expect(result).toContain('1,234.50');
    expect(result).not.toContain('S/');
  });

  it('cae a PEN cuando el código no tiene el formato ISO 4217', () => {
    expect(formatCurrency(10, 'us')).toContain('S/');
    expect(formatCurrency(10, 'us')).toContain('10.00');
    expect(formatCurrency(10, null)).toContain('S/');
  });

  it('muestra el código y el importe de una moneda poco habitual', () => {
    const result = formatCurrency(10, 'QZX');

    expect(result).toContain('QZX');
    expect(result).toContain('10.00');
  });
});

describe('formatInterestTerms', () => {
  it('muestra la tasa porcentual con el símbolo %', () => {
    expect(formatInterestTerms(10, null)).toBe('10 %');
  });

  it('muestra el monto fijo en la moneda del préstamo', () => {
    const result = formatInterestTerms(null, 60, 'PEN');

    expect(result).toContain('60.00');
    expect(result).toContain('fijo');
  });

  it('muestra un guion cuando no hay valor', () => {
    expect(formatInterestTerms(null, null)).toBe('—');
  });
});
