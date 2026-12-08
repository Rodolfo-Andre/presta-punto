import { TestBed } from '@angular/core/testing';
import {
  EMPTY_REPORT_SUMMARY,
  ReportCurrency,
  ReportPerson,
  ReportSummary,
} from '../models/report.model';
import { ReportFiltersStore } from '../services/report-filters.store';
import { ReportsError, ReportsService } from '../services/reports.service';
import { DashboardComponent } from './dashboard.component';

const CURRENCIES: ReportCurrency[] = [
  { currency_id: 'cur-pen', currency_code: 'PEN', currency_name: 'Sol' },
  { currency_id: 'cur-usd', currency_code: 'USD', currency_name: 'Dólar' },
];

const PEOPLE: ReportPerson[] = [
  { id: 'per-1', first_name: 'Ana', last_name: 'Pérez', document_number: null },
];

const SUMMARY: ReportSummary = {
  ...EMPTY_REPORT_SUMMARY,
  total_lent: 1000,
  total_recovered: 400,
  pending_balance: 600,
  current_count: 1,
  overdue_count: 1,
  paid_count: 0,
  loan_count: 2,
};

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

describe('DashboardComponent', () => {
  let component: DashboardComponent;
  let store: ReportFiltersStore;
  let listCurrencies: jasmine.Spy;
  let listPeople: jasmine.Spy;
  let summarySpy: jasmine.Spy;

  beforeEach(async () => {
    listCurrencies = jasmine.createSpy('listCurrencies').and.resolveTo(CURRENCIES);
    listPeople = jasmine.createSpy('listPeople').and.resolveTo(PEOPLE);
    summarySpy = jasmine.createSpy('summary').and.resolveTo(SUMMARY);

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        ReportFiltersStore,
        {
          provide: ReportsService,
          useValue: { listCurrencies, listPeople, summary: summarySpy },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    store = TestBed.inject(ReportFiltersStore);
  });

  it('carga monedas, personas y el resumen al iniciar', async () => {
    await component.init();
    await flush();

    expect(component.currencies()).toEqual(CURRENCIES);
    expect(component.people()).toEqual(PEOPLE);
    expect(component.currencyCode()).toBe('PEN');
    expect(summarySpy).toHaveBeenCalledWith(store.filters());
    expect(component.summary()).toEqual(SUMMARY);
    expect(component.loading()).toBeFalse();
    expect(component.loadingFilters()).toBeFalse();
  });

  it('no consulta el resumen si no hay monedas', async () => {
    listCurrencies.and.resolveTo([]);

    await component.init();
    await flush();

    expect(component.currencyCode()).toBe('');
    expect(summarySpy).not.toHaveBeenCalled();
    expect(component.summary()).toEqual(EMPTY_REPORT_SUMMARY);
    expect(component.loading()).toBeFalse();
  });

  it('muestra el mensaje del servicio cuando el resumen falla', async () => {
    store.setCurrency('PEN');
    summarySpy.and.rejectWith(new ReportsError('No se pudo cargar el resumen.'));

    await component.load();

    expect(component.error()).toBe('No se pudo cargar el resumen.');
    expect(component.summary()).toEqual(EMPTY_REPORT_SUMMARY);
    expect(component.loading()).toBeFalse();
  });

  it('usa un mensaje genérico ante un error inesperado', async () => {
    store.setCurrency('PEN');
    summarySpy.and.rejectWith(new Error('boom'));

    await component.load();

    expect(component.error()).toContain('Revisa tu conexión');
  });

  it('deriva los gráficos del resumen de la cartera', () => {
    component.summary.set(SUMMARY);

    expect(component.hasData()).toBeTrue();
    expect(component.data().loan_count).toBe(2);
    expect(component.statusChart().datasets?.[0]?.data).toEqual([1, 1, 0]);
    expect(component.recoveredChart().datasets?.[0]?.data).toEqual([400, 600]);
    expect(component.doughnutOptions()).toBeTruthy();
    expect(component.barOptions()).toBeTruthy();
  });

  it('no tiene datos cuando el resumen está vacío', () => {
    component.summary.set(null);

    expect(component.hasData()).toBeFalse();
    expect(component.data()).toEqual(EMPTY_REPORT_SUMMARY);
  });
});
