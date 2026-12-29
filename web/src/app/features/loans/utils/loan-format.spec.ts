import {
  dueSoonLabel,
  formatCurrency,
  formatDateOnly,
  formatDateTime,
  formatInterestTerms,
} from './loan-format';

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

describe('dueSoonLabel', () => {
  it('devuelve null sin interés pendiente aunque el cierre esté próximo', () => {
    expect(dueSoonLabel(5, 0)).toBeNull();
    expect(dueSoonLabel(0, 0)).toBeNull();
  });

  it('devuelve null sin próximo cierre o fuera de los 7 días', () => {
    expect(dueSoonLabel(null, 10)).toBeNull();
    expect(dueSoonLabel(-1, 10)).toBeNull();
    expect(dueSoonLabel(8, 10)).toBeNull();
  });

  it('muestra el aviso con interés pendiente', () => {
    expect(dueSoonLabel(5, 10)).toBe('Vence en 5 d');
    expect(dueSoonLabel(0, 10)).toBe('Vence hoy');
  });
});

describe('formatDateTime', () => {
  it('formatea el timestamp en America/Lima como dd/MM/yyyy HH:mm', () => {
    expect(formatDateTime('2026-12-27T15:30:00Z')).toBe('27/12/2026 10:30');
  });

  it('muestra un guion con valor vacío o inválido', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('no-es-fecha')).toBe('—');
  });
});

describe('formatDateOnly', () => {
  it('formatea fechas YYYY-MM-DD sin hora y muestra guion si faltan', () => {
    expect(formatDateOnly('2026-11-01')).toContain('2026');
    expect(formatDateOnly(null)).toBe('—');
  });
});
