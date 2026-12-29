import { TestBed } from '@angular/core/testing';
import { ReportFiltersStore } from './report-filters.store';
import { DEFAULT_REPORT_FILTERS } from '../models/report.model';

describe('ReportFiltersStore', () => {
  let store: ReportFiltersStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [ReportFiltersStore] });
    store = TestBed.inject(ReportFiltersStore);
  });

  it('arranca sin filtros y sin moneda', () => {
    expect(store.filters()).toEqual(DEFAULT_REPORT_FILTERS);
    expect(store.hasFilters()).toBeFalse();
  });

  it('guarda la moneda y el resto de filtros con arreglos', () => {
    store.setCurrency('PEN');
    store.set({
      currencyCode: 'PEN',
      from: '2026-11-01',
      to: null,
      personIds: ['persona-1'],
      beneficiaryIds: [],
      statuses: ['overdue'],
    });

    expect(store.filters().currencyCode).toBe('PEN');
    expect(store.hasFilters()).toBeTrue();
  });

  it('clona los arreglos al guardar para evitar mutaciones externas', () => {
    const personIds = ['persona-1'];
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', personIds });

    personIds.push('persona-2');

    expect(store.filters().personIds).toEqual(['persona-1']);
  });

  it('limpiar filtros conserva la moneda elegida', () => {
    store.set({
      currencyCode: 'USDX',
      from: '2026-11-01',
      to: '2026-11-30',
      personIds: ['persona-1'],
      beneficiaryIds: ['beneficiario-1'],
      statuses: ['paid'],
    });

    store.clear();

    expect(store.filters()).toEqual({
      currencyCode: 'USDX',
      from: null,
      to: null,
      personIds: [],
      beneficiaryIds: [],
      statuses: [],
    });
    expect(store.hasFilters()).toBeFalse();
  });

  it('considera filtros activos cuando hay fechas, personas, beneficiarios o estados', () => {
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', from: '2026-11-01' });
    expect(store.hasFilters()).toBeTrue();

    store.clear();
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', statuses: ['current'] });
    expect(store.hasFilters()).toBeTrue();

    store.clear();
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', personIds: ['persona-1'] });
    expect(store.hasFilters()).toBeTrue();

    store.clear();
    store.set({
      ...DEFAULT_REPORT_FILTERS,
      currencyCode: 'PEN',
      beneficiaryIds: ['beneficiario-1'],
    });
    expect(store.hasFilters()).toBeTrue();
  });
});
