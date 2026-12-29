import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReportFilters, ReportPerson } from '../models/report.model';
import { ReportFiltersStore } from '../services/report-filters.store';
import { ReportsService } from '../services/reports.service';
import { ReportPageBase } from './report-page.base';

const CURRENCIES = [
  { currency_id: 'cur-pen', currency_code: 'PEN', currency_name: 'Sol' },
  { currency_id: 'cur-usd', currency_code: 'USD', currency_name: 'Dólar' },
];

const PEOPLE: ReportPerson[] = [
  { id: 'per-1', first_name: 'Ana', last_name: 'Pérez', document_number: '12345678' },
];

@Component({ template: '' })
class TestReportPage extends ReportPageBase {
  loads = 0;

  protected async load(): Promise<void> {
    this.loads += 1;
  }

  stale(sequence: number): boolean {
    return this.isStale(sequence);
  }

  start(): number {
    return this.beginLoad();
  }
}

describe('ReportPageBase', () => {
  let fixture: ComponentFixture<TestReportPage>;
  let page: TestReportPage;
  let store: ReportFiltersStore;
  let listCurrencies: jasmine.Spy;
  let listPeople: jasmine.Spy;

  beforeEach(async () => {
    listCurrencies = jasmine.createSpy('listCurrencies').and.resolveTo(CURRENCIES);
    listPeople = jasmine.createSpy('listPeople').and.resolveTo(PEOPLE);

    await TestBed.configureTestingModule({
      imports: [TestReportPage],
      providers: [
        ReportFiltersStore,
        {
          provide: ReportsService,
          useValue: { listCurrencies, listPeople },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestReportPage);
    page = fixture.componentInstance;
    store = TestBed.inject(ReportFiltersStore);
  });

  it('carga monedas y personas, y arranca la consulta', async () => {
    await page.init();

    expect(page.currencies()).toEqual(CURRENCIES);
    expect(page.people()).toEqual(PEOPLE);
    expect(page.loads).toBe(1);
    expect(page.loadingFilters()).toBeFalse();
    expect(store.filters().currencyCode).toBe('PEN');
  });

  it('conserva la moneda elegida si sigue disponible', async () => {
    store.setCurrency('USD');

    await page.init();

    expect(store.filters().currencyCode).toBe('USD');
  });

  it('marca el error de filtros si fallan las monedas', async () => {
    listCurrencies.and.rejectWith(new Error('sin conexión'));

    await page.init();

    expect(page.currencies()).toEqual([]);
    expect(page.filtersError()).toBeTrue();
    expect(page.loadingFilters()).toBeFalse();
    expect(page.loads).toBe(0);
  });

  it('marca el error de personas sin romper la consulta', async () => {
    listPeople.and.rejectWith(new Error('sin conexión'));

    await page.init();
    await fixture.whenStable();

    expect(page.people()).toEqual([]);
    expect(page.peopleError()).toBeTrue();
    expect(page.loads).toBe(1);
  });

  it('actualiza el store y vuelve a cargar al cambiar los filtros', async () => {
    await page.init();
    const filters: ReportFilters = {
      currencyCode: 'PEN',
      from: '2026-01-01',
      to: null,
      personIds: ['per-1'],
      beneficiaryIds: [],
      statuses: ['current'],
    };

    page.onFiltersChange(filters);
    await fixture.whenStable();

    expect(store.filters()).toEqual(filters);
    expect(page.isFiltering()).toBeTrue();
    expect(page.loads).toBe(2);
  });

  it('limpia los filtros y recarga manteniendo la moneda', async () => {
    await page.init();
    store.set({
      currencyCode: 'USD',
      from: '2026-01-01',
      to: '2026-02-01',
      personIds: ['per-1'],
      beneficiaryIds: [],
      statuses: ['overdue'],
    });

    page.clearFilters();
    await fixture.whenStable();

    expect(store.filters().currencyCode).toBe('USD');
    expect(page.isFiltering()).toBeFalse();
    expect(page.loads).toBe(2);
  });

  it('reinicia la carga con beginLoad', () => {
    page.loading.set(false);
    page.error.set('anterior');

    const sequence = page.start();

    expect(page.loading()).toBeTrue();
    expect(page.error()).toBeNull();
    expect(sequence).toBe(1);
  });

  it('considera obsoleta una carga anterior', () => {
    const first = page.start();
    const second = page.start();

    expect(page.stale(first)).toBeTrue();
    expect(page.stale(second)).toBeFalse();
  });
});
