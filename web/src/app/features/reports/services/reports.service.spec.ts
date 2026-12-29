import { TestBed } from '@angular/core/testing';
import { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import {
  EMPTY_REPORT_SUMMARY,
  OWNER_BENEFICIARY_ID,
  ReportFilters,
  ReportSummary,
} from '../models/report.model';
import {
  ReportsError,
  ReportsService,
  reportRange,
  translateReportsError,
} from './reports.service';

function postgrestError(code: string, message: string): PostgrestError {
  return new PostgrestError({ code, message, details: '', hint: '' });
}

const FILTERS: ReportFilters = {
  currencyCode: 'PEN',
  from: '2026-11-01',
  to: '2026-11-30',
  personIds: ['persona-1'],
  beneficiaryIds: [],
  statuses: ['current'],
};

const SUMMARY: ReportSummary = {
  total_lent: 1000,
  total_recovered: 400,
  interest_generated: 100,
  interest_recovered: 100,
  interest_pending: 50,
  interest_prepaid: 0,
  pending_balance: 600,
  current_count: 1,
  overdue_count: 0,
  paid_count: 0,
  loan_count: 1,
};

describe('reportRange', () => {
  it('calcula el rango de la primera página', () => {
    expect(reportRange(1, 10)).toEqual({ from: 0, to: 9 });
  });

  it('calcula el rango de páginas siguientes', () => {
    expect(reportRange(3, 20)).toEqual({ from: 40, to: 59 });
  });

  it('normaliza páginas y tamaños inválidos', () => {
    expect(reportRange(0, 0)).toEqual({ from: 0, to: 0 });
  });
});

describe('translateReportsError', () => {
  it('traduce la moneda obligatoria', () => {
    expect(
      translateReportsError(
        postgrestError('P0001', 'La moneda es obligatoria para calcular el resumen (RN-06)'),
      ),
    ).toBe('Selecciona una moneda para ver el resumen.');
  });

  it('traduce un estado fuera del contrato', () => {
    expect(
      translateReportsError(postgrestError('P0001', 'Estado financiero no válido: voided')),
    ).toBe('El estado seleccionado no es válido.');
  });

  it('traduce la falta de permisos', () => {
    expect(translateReportsError(postgrestError('42501', 'permission denied'))).toBe(
      'No tienes permiso para ver los reportes.',
    );
  });

  it('usa un mensaje genérico para errores desconocidos', () => {
    expect(translateReportsError(postgrestError('XX000', 'internal error'))).toBe(
      'No se pudieron cargar los reportes. Inténtalo de nuevo.',
    );
  });
});

describe('ReportsService', () => {
  let service: ReportsService;
  let rpc: jasmine.Spy;
  let from: jasmine.Spy;

  beforeEach(() => {
    rpc = jasmine.createSpy('rpc');
    from = jasmine.createSpy('from');

    TestBed.configureTestingModule({
      providers: [
        ReportsService,
        { provide: SupabaseService, useValue: { client: { rpc, from } } },
      ],
    });

    service = TestBed.inject(ReportsService);
  });

  it('pide el resumen a la RPC con los filtros y devuelve la primera fila', async () => {
    rpc.and.resolveTo({ data: [SUMMARY], error: null });

    const result = await service.summary(FILTERS);

    expect(result).toEqual(SUMMARY);
    expect(rpc).toHaveBeenCalledWith('get_report_summary', {
      p_currency_code: 'PEN',
      p_from: '2026-11-01',
      p_to: '2026-11-30',
      p_person_ids: ['persona-1'],
      p_statuses: ['current'],
    });
  });

  it('envía arreglos vacíos a la RPC cuando no hay personas ni estados seleccionados', async () => {
    rpc.and.resolveTo({ data: [SUMMARY], error: null });

    await service.summary({ ...FILTERS, personIds: [], statuses: [] });

    expect(rpc).toHaveBeenCalledWith('get_report_summary', {
      p_currency_code: 'PEN',
      p_from: '2026-11-01',
      p_to: '2026-11-30',
      p_person_ids: [],
      p_statuses: [],
    });
  });

  it('devuelve el resumen vacío si la RPC no devuelve filas', async () => {
    rpc.and.resolveTo({ data: [], error: null });

    expect(await service.summary(FILTERS)).toEqual(EMPTY_REPORT_SUMMARY);
  });

  it('exige una moneda sin llamar a la RPC', async () => {
    await expectAsync(service.summary({ ...FILTERS, currencyCode: '' })).toBeRejectedWithError(
      ReportsError,
      'Selecciona una moneda para ver el resumen.',
    );

    expect(rpc).not.toHaveBeenCalled();
  });

  it('traduce el rechazo de la RPC', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError('P0001', 'Estado financiero no válido: voided'),
    });

    await expectAsync(service.summary(FILTERS)).toBeRejectedWithError(
      ReportsError,
      'El estado seleccionado no es válido.',
    );
  });

  it('lista las monedas con datos', async () => {
    const order = jasmine.createSpy('order').and.resolveTo({
      data: [{ currency_id: 'pen', currency_code: 'PEN', currency_name: 'Sol' }],
      error: null,
    });
    const select = jasmine.createSpy('select').and.returnValue({ order });
    from.and.returnValue({ select });

    const result = await service.listCurrencies();

    expect(from).toHaveBeenCalledWith('v_report_currencies');
    expect(result.length).toBe(1);
  });

  it('lista las personas activas para el filtro', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'is', 'order']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }

    let orderCalls = 0;
    query['order'].and.callFake(() => {
      orderCalls += 1;
      return orderCalls < 3 ? query : Promise.resolve({ data: [], error: null });
    });
    from.and.returnValue(query);

    await service.listPeople();

    expect(from).toHaveBeenCalledWith('people');
    expect(query['is']).toHaveBeenCalledWith('deleted_at', null);
  });

  it('construye el reporte con moneda, filtros, orden y rango', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    const result = await service.list(FILTERS, 2, 10);

    expect(result).toEqual({ rows: [], total: 0 });
    expect(from).toHaveBeenCalledWith('v_report_loans');
    expect(query['eq']).toHaveBeenCalledWith('currency_code', 'PEN');
    expect(query['gte']).toHaveBeenCalledWith('disbursement_date', '2026-11-01');
    expect(query['lte']).toHaveBeenCalledWith('disbursement_date', '2026-11-30');
    expect(query['in']).toHaveBeenCalledWith('person_id', ['persona-1']);
    expect(query['in']).toHaveBeenCalledWith('financial_status', ['current']);
    expect(query['order']).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(query['order']).toHaveBeenCalledWith('id', { ascending: true });
    expect(query['select'].calls.mostRecent().args[0]).toContain('created_at');
    expect(query['range']).toHaveBeenCalledWith(10, 19);
  });

  it('omite las condiciones in cuando no hay personas ni estados seleccionados', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    await service.list({ ...FILTERS, personIds: [], statuses: [] }, 1, 10);

    expect(query['in']).not.toHaveBeenCalled();
  });

  it('no consulta el reporte sin moneda', async () => {
    await expectAsync(service.list({ ...FILTERS, currencyCode: '' }, 1, 10)).toBeRejectedWithError(
      ReportsError,
      'Selecciona una moneda para ver el reporte.',
    );

    expect(from).not.toHaveBeenCalled();
  });

  it('construye el reporte por beneficiario con sus filtros', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    const result = await service.listBeneficiaries(
      { ...FILTERS, beneficiaryIds: ['ben-1'] },
      1,
      10,
    );

    expect(result).toEqual({ rows: [], total: 0 });
    expect(from).toHaveBeenCalledWith('v_report_beneficiaries');
    expect(query['eq']).toHaveBeenCalledWith('currency_code', 'PEN');
    expect(query['in']).toHaveBeenCalledWith('loan_person_id', ['persona-1']);
    expect(query['in']).toHaveBeenCalledWith('person_id', ['ben-1']);
    expect(query['in']).toHaveBeenCalledWith('financial_status', ['current']);
    expect(query['gte']).toHaveBeenCalledWith('disbursement_date', '2026-11-01');
    expect(query['lte']).toHaveBeenCalledWith('disbursement_date', '2026-11-30');
    expect(query['order']).toHaveBeenCalledWith('balance', { ascending: false });
    expect(query['range']).toHaveBeenCalledWith(0, 9);
  });

  it('filtra por aportantes implícitos cuando se elige «Prestamista»', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    await service.listBeneficiaries({ ...FILTERS, beneficiaryIds: [OWNER_BENEFICIARY_ID] }, 1, 10);

    expect(query['eq']).toHaveBeenCalledWith('is_implicit', true);
    expect(query['in']).not.toHaveBeenCalledWith('person_id', [OWNER_BENEFICIARY_ID]);
  });

  it('combina «Prestamista» y personas con .or sin filtrar por person_id', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    await service.listBeneficiaries(
      { ...FILTERS, beneficiaryIds: [OWNER_BENEFICIARY_ID, 'ben-1', 'ben-2'] },
      1,
      10,
    );

    expect(query['or']).toHaveBeenCalledWith('is_implicit.eq.true,person_id.in.(ben-1,ben-2)');
    expect(query['eq']).not.toHaveBeenCalledWith('is_implicit', true);
    expect(query['in']).not.toHaveBeenCalledWith('person_id', [
      OWNER_BENEFICIARY_ID,
      'ben-1',
      'ben-2',
    ]);
  });

  it('omite las condiciones de persona, beneficiario y estado cuando los arreglos están vacíos', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    await service.listBeneficiaries(
      { ...FILTERS, personIds: [], beneficiaryIds: [], statuses: [] },
      1,
      10,
    );

    expect(query['eq']).toHaveBeenCalledTimes(1);
    expect(query['eq']).toHaveBeenCalledWith('currency_code', 'PEN');
    expect(query['in']).not.toHaveBeenCalled();
    expect(query['or']).not.toHaveBeenCalled();
  });

  it('consulta los mayores saldos por beneficiario para el dashboard con todos los filtros', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'gte', 'lte', 'in', 'or', 'order', 'limit']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['limit'].and.resolveTo({ data: [], error: null });
    from.and.returnValue(query);

    const result = await service.listBeneficiaryPortfolio(
      { ...FILTERS, beneficiaryIds: [OWNER_BENEFICIARY_ID] },
      5,
    );

    expect(result).toEqual([]);
    expect(from).toHaveBeenCalledWith('v_report_beneficiaries');
    expect(query['eq']).toHaveBeenCalledWith('currency_code', 'PEN');
    expect(query['eq']).toHaveBeenCalledWith('is_implicit', true);
    expect(query['in']).toHaveBeenCalledWith('loan_person_id', ['persona-1']);
    expect(query['in']).toHaveBeenCalledWith('financial_status', ['current']);
    expect(query['gte']).toHaveBeenCalledWith('disbursement_date', '2026-11-01');
    expect(query['lte']).toHaveBeenCalledWith('disbursement_date', '2026-11-30');
    expect(query['order']).toHaveBeenCalledWith('balance', { ascending: false });
    expect(query['order']).toHaveBeenCalledWith('beneficiary_id', { ascending: true });
    expect(query['limit']).toHaveBeenCalledWith(5);
  });
});
