import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import {
  EMPTY_REPORT_SUMMARY,
  OWNER_BENEFICIARY_ID,
  ReportCurrency,
  ReportPerson,
  ReportSummary,
} from '../models/report.model';
import { ReportFiltersStore } from '../services/report-filters.store';
import { ReportsError, ReportsService } from '../services/reports.service';
import { DashboardComponent } from './dashboard.component';
import { ReportFiltersComponent } from './report-filters.component';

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
  let fixture: ComponentFixture<DashboardComponent>;
  let component: DashboardComponent;
  let store: ReportFiltersStore;
  let listCurrencies: jasmine.Spy;
  let listPeople: jasmine.Spy;
  let summarySpy: jasmine.Spy;
  let listAlerts: jasmine.Spy;
  let listBeneficiaryPortfolio: jasmine.Spy;

  beforeEach(async () => {
    listCurrencies = jasmine.createSpy('listCurrencies').and.resolveTo(CURRENCIES);
    listPeople = jasmine.createSpy('listPeople').and.resolveTo(PEOPLE);
    summarySpy = jasmine.createSpy('summary').and.resolveTo(SUMMARY);
    listAlerts = jasmine.createSpy('listAlerts').and.resolveTo([
      {
        loan_id: 'prestamo-1',
        person_id: 'per-1',
        person_full_name: 'Ana Pérez',
        currency_code: 'PEN',
        alert_type: 'due_soon',
        alert_date: '2026-12-05',
        days: 3,
        interest_outstanding: 10,
        period_interest: 10,
        balance: 110,
      },
    ]);
    listBeneficiaryPortfolio = jasmine.createSpy('listBeneficiaryPortfolio').and.resolveTo([]);

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ReportFiltersStore,
        {
          provide: ReportsService,
          useValue: {
            listCurrencies,
            listPeople,
            summary: summarySpy,
            listAlerts,
            listBeneficiaryPortfolio,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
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
    expect(component.alerts().length).toBe(1);
    expect(component.dueSoonCount()).toBe(1);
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

  it('carga la cartera por beneficiario con los mayores saldos', async () => {
    store.setCurrency('PEN');
    listBeneficiaryPortfolio.and.resolveTo([
      {
        beneficiary_id: 'ben-1',
        loan_id: 'prestamo-1',
        person_id: 'per-1',
        person_full_name: 'Ana Pérez',
        amount: 1000,
        share: 100,
        interest_accrued: 100,
        interest_paid: 0,
        interest_refunded: 0,
        interest_recovered: 0,
        interest_prepaid: 0,
        interest_outstanding: 100,
        capital_outstanding: 1000,
        paid_amount: 0,
        balance: 1100,
        loan_person_id: 'per-1',
        loan_person_full_name: 'Ana Pérez',
        currency_id: 'cur-pen',
        currency_code: 'PEN',
        currency_name: 'Sol',
        disbursement_date: '2026-11-01',
        due_date: null,
        next_due_date: '2026-12-01',
        days_to_due: 5,
        overdue_days: 0,
        financial_status: 'current',
      },
    ]);

    await component.load();

    expect(listBeneficiaryPortfolio).toHaveBeenCalledWith(store.filters(), 5);
    expect(component.portfolio().length).toBe(1);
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

  it('envía todos los filtros múltiples al resumen y a la cartera', async () => {
    const filters = {
      currencyCode: 'PEN',
      from: '2026-11-01',
      to: '2026-11-30',
      personIds: ['per-1', 'per-2'],
      beneficiaryIds: ['ben-1', OWNER_BENEFICIARY_ID],
      statuses: ['overdue' as const, 'paid' as const],
    };
    store.set(filters);

    await component.load();

    expect(summarySpy).toHaveBeenCalledWith(filters);
    expect(listBeneficiaryPortfolio).toHaveBeenCalledWith(filters, 5);
  });

  it('muestra el filtro de beneficiario con «Prestamista» y las personas', () => {
    component.loadingFilters.set(false);
    component.people.set(PEOPLE);
    fixture.detectChanges();

    const filters = fixture.debugElement.query(By.directive(ReportFiltersComponent))
      .componentInstance as ReportFiltersComponent;
    expect(filters.beneficiaryOptions()).toEqual([
      { label: 'Prestamista', value: OWNER_BENEFICIARY_ID },
      { label: 'Pérez, Ana', value: 'per-1' },
    ]);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Beneficiario');
    expect(text).toContain('Persona');
  });

  it('distingue la cartera vacía con filtros activos de la cartera vacía sin filtros', () => {
    component.summary.set(SUMMARY);
    component.loading.set(false);
    component.loadingFilters.set(false);
    store.set({
      currencyCode: 'PEN',
      from: null,
      to: null,
      personIds: ['per-1'],
      beneficiaryIds: [],
      statuses: [],
    });

    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No hay saldos por beneficiario con esos filtros.',
    );

    store.clear();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No hay saldos por beneficiario en esta moneda.',
    );
  });
});
