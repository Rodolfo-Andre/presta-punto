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

  it('guarda la moneda y el resto de filtros', () => {
    store.setCurrency('PEN');
    store.set({
      currencyCode: 'PEN',
      from: '2026-11-01',
      to: null,
      personId: 'persona-1',
      beneficiaryId: null,
      status: 'overdue',
    });

    expect(store.filters().currencyCode).toBe('PEN');
    expect(store.hasFilters()).toBeTrue();
  });

  it('limpiar filtros conserva la moneda elegida', () => {
    store.set({
      currencyCode: 'USDX',
      from: '2026-11-01',
      to: '2026-11-30',
      personId: 'persona-1',
      beneficiaryId: null,
      status: 'paid',
    });

    store.clear();

    expect(store.filters()).toEqual({
      currencyCode: 'USDX',
      from: null,
      to: null,
      personId: null,
      beneficiaryId: null,
      status: 'all',
    });
    expect(store.hasFilters()).toBeFalse();
  });

  it('considera filtros activos cuando hay fechas, persona o estado', () => {
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', from: '2026-11-01' });
    expect(store.hasFilters()).toBeTrue();

    store.clear();
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', status: 'current' });
    expect(store.hasFilters()).toBeTrue();

    store.clear();
    store.set({ ...DEFAULT_REPORT_FILTERS, currencyCode: 'PEN', personId: 'persona-1' });
    expect(store.hasFilters()).toBeTrue();
  });
});
