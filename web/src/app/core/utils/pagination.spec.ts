import { emptyPageFallback, lastPage, pageRange, resolveLazyPage } from './pagination';

describe('pageRange', () => {
  it('traduce la página de 1 en adelante a un rango de PostgREST', () => {
    expect(pageRange(1, 10)).toEqual({ from: 0, to: 9 });
    expect(pageRange(3, 25)).toEqual({ from: 50, to: 74 });
  });

  it('normaliza páginas y tamaños inválidos', () => {
    expect(pageRange(0, 0)).toEqual({ from: 0, to: 0 });
    expect(pageRange(-2, -5)).toEqual({ from: 0, to: 0 });
    expect(pageRange(2.9, 10.8)).toEqual({ from: 10, to: 19 });
  });
});

describe('lastPage', () => {
  it('calcula la última página del total', () => {
    expect(lastPage(25, 10)).toBe(3);
    expect(lastPage(20, 10)).toBe(2);
  });

  it('nunca devuelve menos de la primera página', () => {
    expect(lastPage(0, 10)).toBe(1);
    expect(lastPage(5, 0)).toBe(5);
  });
});

describe('emptyPageFallback', () => {
  it('devuelve la última página válida cuando la actual quedó vacía', () => {
    expect(emptyPageFallback(0, 5, 3, 10)).toBe(1);
  });

  it('no cambia de página si hay filas o no hay registros', () => {
    expect(emptyPageFallback(4, 50, 2, 10)).toBeNull();
    expect(emptyPageFallback(0, 0, 2, 10)).toBeNull();
  });

  it('no retrocede si la página actual sigue siendo válida', () => {
    expect(emptyPageFallback(0, 30, 2, 10)).toBeNull();
  });
});

describe('resolveLazyPage', () => {
  it('devuelve la página indicada por el evento', () => {
    expect(resolveLazyPage({ first: 20, rows: 10 }, 1, 10)).toEqual({ page: 3, pageSize: 10 });
  });

  it('ignora los reinicios estructurales de la tabla', () => {
    expect(resolveLazyPage({ first: 0, rows: 0 }, 1, 10)).toBeNull();
    expect(resolveLazyPage({ first: null, rows: null }, 1, 10)).toBeNull();
  });

  it('no cambia nada si la página y el tamaño coinciden', () => {
    expect(resolveLazyPage({ first: 20, rows: 10 }, 3, 10)).toBeNull();
  });

  it('usa el tamaño actual cuando el evento no lo indica', () => {
    expect(resolveLazyPage({ first: 0, rows: null }, 2, 10)).toEqual({
      page: 1,
      pageSize: 10,
    });
  });
});
