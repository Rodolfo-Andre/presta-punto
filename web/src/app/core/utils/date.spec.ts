import { startOfDay } from './date';

describe('startOfDay', () => {
  it('devuelve la misma fecha a medianoche local', () => {
    const result = startOfDay(new Date(2026, 4, 17, 15, 45, 30, 250));

    expect(result.getTime()).toBe(new Date(2026, 4, 17).getTime());
  });

  it('no modifica la fecha recibida', () => {
    const original = new Date(2026, 0, 2, 23, 59);
    const copy = new Date(original.getTime());

    startOfDay(original);

    expect(original.getTime()).toBe(copy.getTime());
  });
});
