import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import {
  BeneficiaryReportRow,
  ReportCurrency,
  ReportFilters,
  ReportLoan,
  ReportPerson,
} from '../models/report.model';
import { ReportFiltersStore } from '../services/report-filters.store';
import { ReportsError, ReportsService } from '../services/reports.service';
import { ReportsComponent } from './reports.component';

const CURRENCIES: ReportCurrency[] = [
  { currency_id: 'cur-pen', currency_code: 'PEN', currency_name: 'Sol' },
];

const PEOPLE: ReportPerson[] = [
  { id: 'per-1', first_name: 'Ana', last_name: 'Pérez', document_number: null },
];

function makeLoan(overrides: Partial<ReportLoan> = {}): ReportLoan {
  return {
    id: 'prestamo-1',
    person_id: 'per-1',
    person_full_name: 'Ana Pérez',
    amount: 100,
    interest_accrued: 10,
    interest_paid: 0,
    interest_refunded: 0,
    interest_recovered: 0,
    interest_prepaid: 0,
    interest_outstanding: 10,
    total_due: 110,
    paid_amount: 0,
    balance: 110,
    disbursement_date: '2026-11-01',
    due_date: '2026-12-01',
    next_due_date: '2026-12-01',
    days_to_due: 5,
    overdue_days: 0,
    financial_status: 'current',
    currency_id: 'cur-pen',
    currency_code: 'PEN',
    currency_name: 'Sol',
    created_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

function makeBeneficiary(overrides: Partial<BeneficiaryReportRow> = {}): BeneficiaryReportRow {
  return {
    beneficiary_id: 'prestamo-1',
    loan_id: 'prestamo-1',
    person_id: null,
    person_full_name: 'Prestamista',
    amount: 100,
    share: 100,
    interest_accrued: 10,
    interest_paid: 0,
    interest_refunded: 0,
    interest_recovered: 0,
    interest_prepaid: 0,
    interest_outstanding: 10,
    capital_outstanding: 100,
    paid_amount: 0,
    balance: 110,
    is_implicit: true,
    loan_person_id: 'per-1',
    loan_person_full_name: 'Ana Pérez',
    currency_id: 'cur-pen',
    currency_code: 'PEN',
    currency_name: 'Sol',
    disbursement_date: '2026-11-01',
    due_date: '2026-12-01',
    next_due_date: '2026-12-01',
    days_to_due: 5,
    overdue_days: 0,
    financial_status: 'current',
    ...overrides,
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

describe('ReportsComponent', () => {
  let fixture: ComponentFixture<ReportsComponent>;
  let component: ReportsComponent;
  let store: ReportFiltersStore;
  let listCurrencies: jasmine.Spy;
  let listPeople: jasmine.Spy;
  let listSpy: jasmine.Spy;
  let listBeneficiaries: jasmine.Spy;

  beforeEach(async () => {
    listCurrencies = jasmine.createSpy('listCurrencies').and.resolveTo(CURRENCIES);
    listPeople = jasmine.createSpy('listPeople').and.resolveTo(PEOPLE);
    listSpy = jasmine.createSpy('list').and.resolveTo({ rows: [makeLoan()], total: 1 });
    listBeneficiaries = jasmine
      .createSpy('listBeneficiaries')
      .and.resolveTo({ rows: [], total: 0 });

    await TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [
        ReportFiltersStore,
        {
          provide: ReportsService,
          useValue: { listCurrencies, listPeople, list: listSpy, listBeneficiaries },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
    store = TestBed.inject(ReportFiltersStore);
  });

  it('carga monedas, personas y la primera página al iniciar', async () => {
    await component.init();
    await flush();

    expect(component.currencies()).toEqual(CURRENCIES);
    expect(component.people()).toEqual(PEOPLE);
    expect(component.rows()).toEqual([makeLoan()]);
    expect(component.total()).toBe(1);
    expect(component.loading()).toBeFalse();
  });

  it('carga la tabla por beneficiario con los filtros compartidos', async () => {
    await component.init();
    await flush();

    expect(listBeneficiaries).toHaveBeenCalledWith(store.filters(), 1, 10);
    expect(component.beneficiaryRows()).toEqual([]);
    expect(component.beneficiariesLoading()).toBeFalse();
  });

  it('no consulta el listado si no hay moneda', async () => {
    listCurrencies.and.resolveTo([]);

    await component.init();
    await flush();

    expect(component.rows()).toEqual([]);
    expect(component.total()).toBe(0);
    expect(listSpy).not.toHaveBeenCalled();
    expect(component.loading()).toBeFalse();
  });

  it('retrocede a la última página cuando la actual quedó vacía', async () => {
    store.setCurrency('PEN');
    component.page.set(3);
    listSpy.and.callFake((_filters: ReportFilters, page: number) =>
      Promise.resolve(page === 3 ? { rows: [], total: 15 } : { rows: [makeLoan()], total: 15 }),
    );

    await component.load();
    await flush();

    expect(component.page()).toBe(2);
    expect(component.rows()).toEqual([makeLoan()]);
  });

  it('muestra el mensaje del servicio cuando el listado falla', async () => {
    store.setCurrency('PEN');
    listSpy.and.rejectWith(new ReportsError('No se pudo cargar el reporte.'));

    await component.load();

    expect(component.error()).toBe('No se pudo cargar el reporte.');
    expect(component.rows()).toEqual([]);
    expect(component.total()).toBe(0);
    expect(component.loading()).toBeFalse();
  });

  it('usa un mensaje genérico ante un error inesperado', async () => {
    store.setCurrency('PEN');
    listSpy.and.rejectWith(new Error('boom'));

    await component.load();

    expect(component.error()).toContain('Revisa tu conexión');
  });

  it('vuelve a la primera página al cambiar los filtros', async () => {
    store.setCurrency('PEN');
    component.page.set(3);
    const filters: ReportFilters = {
      currencyCode: 'PEN',
      from: '2026-01-01',
      to: null,
      personIds: [],
      beneficiaryIds: [],
      statuses: ['current'],
    };

    component.onFiltersChange(filters);
    await flush();

    expect(component.page()).toBe(1);
    expect(store.filters()).toEqual(filters);
    expect(listSpy).toHaveBeenCalledWith(filters, 1, 10);
  });

  it('vuelve a la primera página al limpiar los filtros', async () => {
    store.setCurrency('PEN');
    store.set({
      currencyCode: 'PEN',
      from: '2026-01-01',
      to: null,
      personIds: ['per-1'],
      beneficiaryIds: [],
      statuses: ['overdue'],
    });
    component.page.set(2);

    component.clearFilters();
    await flush();

    expect(component.page()).toBe(1);
    expect(component.isFiltering()).toBeFalse();
  });

  it('actualiza la página con el evento de la tabla', async () => {
    store.setCurrency('PEN');

    component.onLazyLoad({ first: 20, rows: 10 } as TableLazyLoadEvent);
    await flush();

    expect(component.page()).toBe(3);
    expect(component.pageSize()).toBe(10);
    expect(listSpy).toHaveBeenCalledWith(store.filters(), 3, 10);
  });

  it('ignora el reinicio estructural de la tabla', async () => {
    store.setCurrency('PEN');

    component.onLazyLoad({ first: 0, rows: 0 } as TableLazyLoadEvent);
    await flush();

    expect(component.page()).toBe(1);
    expect(listSpy).not.toHaveBeenCalled();
  });

  it('calcula la primera fila de la página actual', () => {
    component.page.set(3);
    component.pageSize.set(25);

    expect(component.first()).toBe(50);
  });

  it('apila estado y aviso de vencimiento con separación en la columna Estado', async () => {
    await component.init();
    await flush();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const statusCells = fixture.nativeElement.querySelectorAll(
      'td .flex.flex-col.items-start.gap-2',
    ) as NodeListOf<HTMLElement>;
    expect(statusCells.length).toBeGreaterThan(0);
    expect(statusCells[0].querySelectorAll('p-tag').length).toBe(2);
  });

  it('oculta el aviso de vencimiento sin interés pendiente en ambas tablas', async () => {
    listSpy.and.resolveTo({
      rows: [makeLoan({ days_to_due: 5, interest_outstanding: 0 })],
      total: 1,
    });
    listBeneficiaries.and.resolveTo({
      rows: [makeBeneficiary({ days_to_due: 5, interest_outstanding: 0 })],
      total: 1,
    });

    await component.init();
    await flush();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const statusCells = Array.from(
      fixture.nativeElement.querySelectorAll(
        'td .flex.flex-col.items-start.gap-2',
      ) as NodeListOf<HTMLElement>,
    );
    expect(statusCells.length).toBe(2);
    for (const cell of statusCells) {
      expect(cell.querySelectorAll('p-tag').length).toBe(1);
      expect(cell.textContent).not.toContain('Vence');
      expect(cell.textContent).toContain('Vigente');
    }
  });
});
