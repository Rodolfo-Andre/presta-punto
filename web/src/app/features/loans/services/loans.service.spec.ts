import { TestBed } from '@angular/core/testing';
import { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { LoanInput } from '../models/loan.model';
import {
  LoansError,
  LoansService,
  buildLoanSearch,
  loanRange,
  normalizeLoanInput,
  translateLoansError,
} from './loans.service';

function postgrestError(code: string, message: string): PostgrestError {
  return new PostgrestError({ code, message, details: '', hint: '' });
}

const LOAN_INPUT: LoanInput = {
  person_id: 'persona-1',
  amount: 1000,
  currency_id: 'pen',
  interest_type_id: 'percentage',
  interest_rate: 10,
  fixed_interest_amount: null,
  disbursement_date: '2026-11-10',
  due_date: '2026-12-10',
  payment_modality_id: 'libre',
  description: 'Préstamo personal',
  beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
};

describe('buildLoanSearch', () => {
  it('devuelve null cuando la búsqueda queda vacía', () => {
    expect(buildLoanSearch('   ')).toBeNull();
  });

  it('busca por nombre completo y documento, con el texto saneado', () => {
    expect(buildLoanSearch('  Ana, (Pérez)*  ')).toBe(
      'person_full_name.ilike.%Ana Pérez%,document_number.ilike.%Ana Pérez%',
    );
  });

  it('elimina los comodines de ilike', () => {
    expect(buildLoanSearch('%Ana_')).toBe(
      'person_full_name.ilike.%Ana%,document_number.ilike.%Ana%',
    );
  });
});

describe('loanRange', () => {
  it('calcula el rango de la primera página', () => {
    expect(loanRange(1, 10)).toEqual({ from: 0, to: 9 });
  });

  it('calcula el rango de páginas siguientes', () => {
    expect(loanRange(3, 20)).toEqual({ from: 40, to: 59 });
  });

  it('normaliza páginas y tamaños inválidos', () => {
    expect(loanRange(0, 0)).toEqual({ from: 0, to: 0 });
  });
});

describe('normalizeLoanInput', () => {
  it('recorta la descripción y convierte el vacío en null', () => {
    expect(
      normalizeLoanInput({
        ...LOAN_INPUT,
        description: '  Préstamo personal  ',
      }).description,
    ).toBe('Préstamo personal');

    expect(
      normalizeLoanInput({
        ...LOAN_INPUT,
        description: '   ',
      }).description,
    ).toBeNull();
  });
});

describe('translateLoansError', () => {
  it('traduce el monto fuera de rango', () => {
    expect(
      translateLoansError(
        postgrestError('23514', 'violates check constraint "loans_amount_check"'),
      ),
    ).toBe('El monto debe ser mayor que 0.');
  });

  it('traduce la tasa fuera de rango', () => {
    expect(
      translateLoansError(
        postgrestError('23514', 'violates check constraint "loans_interest_rate_check"'),
      ),
    ).toBe('La tasa debe estar entre 0 y 100.');
  });

  it('traduce la fecha límite anterior al desembolso', () => {
    expect(
      translateLoansError(
        postgrestError('23514', 'violates check constraint "loans_due_date_check"'),
      ),
    ).toBe('La fecha límite no puede ser anterior a la fecha de desembolso.');
  });

  it('traduce el bloqueo de campos con pagos vigentes (RN-13)', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'No se pueden modificar monto, tasa o moneda (RN-13)'),
      ),
    ).toBe(
      'Con pagos vigentes no se pueden modificar monto, interés, moneda ni fecha de desembolso.',
    );
  });

  it('traduce el motivo de anulación vacío antes que RN-14', () => {
    expect(
      translateLoansError(postgrestError('P0001', 'El motivo de anulación es obligatorio (RN-14)')),
    ).toBe('El motivo de anulación es obligatorio.');
  });

  it('traduce la anulación con pagos vigentes (RN-14)', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'Un préstamo solo se puede anular sin pagos (RN-14)'),
      ),
    ).toBe('No se puede anular: el préstamo tiene pagos vigentes.');
  });

  it('traduce el desembolso futuro (RN-19)', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'La fecha de desembolso no puede ser futura (RN-19)'),
      ),
    ).toBe('La fecha de desembolso no puede ser futura.');
  });

  it('traduce el cambio de persona (RN-20)', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'La persona del préstamo no se puede cambiar (RN-20)'),
      ),
    ).toBe('La persona de un préstamo no se puede cambiar.');
  });

  it('traduce la fecha límite anterior a un pago (RN-21)', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'La fecha límite no puede ser anterior a un pago (RN-21)'),
      ),
    ).toBe('La fecha límite no puede ser anterior a la fecha de un pago vigente.');
  });

  it('traduce la persona dada de baja', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'La persona está dada de baja y no puede recibir préstamos'),
      ),
    ).toBe('La persona está dada de baja y no puede recibir préstamos.');
  });

  it('traduce el préstamo anulado', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'El préstamo está anulado y no se puede modificar'),
      ),
    ).toBe('El préstamo está anulado y no se puede modificar.');
  });

  it('traduce el error de permisos', () => {
    expect(translateLoansError(postgrestError('42501', 'permission denied'))).toBe(
      'No tienes permiso para realizar esta acción.',
    );
  });

  it('traduce los errores de eliminación lógica (RN-57)', () => {
    expect(
      translateLoansError(
        postgrestError('P0001', 'El motivo de eliminación es obligatorio (RN-57)'),
      ),
    ).toBe('El motivo de eliminación es obligatorio.');
    expect(
      translateLoansError(
        postgrestError('P0001', 'Solo se puede eliminar un préstamo anulado (RN-57)'),
      ),
    ).toBe('Solo se puede eliminar un préstamo anulado.');
    expect(
      translateLoansError(postgrestError('P0001', 'El préstamo ya se encuentra eliminado')),
    ).toBe('El préstamo ya fue eliminado.');
    expect(
      translateLoansError(
        postgrestError('P0001', 'Un préstamo eliminado no puede modificarse (RN-57)'),
      ),
    ).toBe('Un préstamo eliminado no se puede modificar ni restaurar.');
  });

  it('usa un mensaje genérico para errores desconocidos', () => {
    expect(translateLoansError(postgrestError('XX000', 'internal error'))).toBe(
      'No se pudo guardar el préstamo. Inténtalo de nuevo.',
    );
  });
});

describe('LoansService', () => {
  let service: LoansService;
  let rpc: jasmine.Spy;
  let from: jasmine.Spy;

  beforeEach(() => {
    rpc = jasmine.createSpy('rpc');
    from = jasmine.createSpy('from');

    TestBed.configureTestingModule({
      providers: [LoansService, { provide: SupabaseService, useValue: { client: { rpc, from } } }],
    });

    service = TestBed.inject(LoansService);
  });

  it('anula mediante la RPC void_loan con el motivo recortado', async () => {
    rpc.and.resolveTo({ data: null, error: null });

    await service.void('prestamo-1', '  Motivo de prueba  ');

    expect(rpc).toHaveBeenCalledWith('void_loan', {
      p_loan_id: 'prestamo-1',
      p_reason: 'Motivo de prueba',
    });
  });

  it('no llama a la RPC si el motivo está vacío', async () => {
    await expectAsync(service.void('prestamo-1', '   ')).toBeRejectedWithError(
      LoansError,
      'El motivo de anulación es obligatorio.',
    );

    expect(rpc).not.toHaveBeenCalled();
  });

  it('traduce el rechazo de la RPC por pagos vigentes', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError(
        'P0001',
        'Un préstamo solo se puede anular si no tiene pagos vigentes (RN-14)',
      ),
    });

    await expectAsync(service.void('prestamo-1', 'Motivo')).toBeRejectedWithError(
      LoansError,
      'No se puede anular: el préstamo tiene pagos vigentes.',
    );
  });

  it('elimina lógicamente un préstamo anulado con la RPC y el motivo recortado', async () => {
    rpc.and.resolveTo({ data: true, error: null });

    await service.softDelete('prestamo-1', '  Registrado por error  ');

    expect(rpc).toHaveBeenCalledWith('soft_delete_loan', {
      p_loan_id: 'prestamo-1',
      p_reason: 'Registrado por error',
    });
  });

  it('no llama a la RPC de eliminación si el motivo está vacío', async () => {
    await expectAsync(service.softDelete('prestamo-1', '   ')).toBeRejectedWithError(
      LoansError,
      'El motivo de eliminación es obligatorio.',
    );

    expect(rpc).not.toHaveBeenCalled();
  });

  it('traduce el rechazo de la eliminación de un préstamo no anulado', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError('P0001', 'Solo se puede eliminar un préstamo anulado (RN-57)'),
    });

    await expectAsync(service.softDelete('prestamo-1', 'Motivo')).toBeRejectedWithError(
      LoansError,
      'Solo se puede eliminar un préstamo anulado.',
    );
  });

  it('crea el préstamo y los beneficiarios con una sola RPC', async () => {
    rpc.and.resolveTo({ data: null, error: null });

    await service.create({ ...LOAN_INPUT, description: '  Préstamo personal  ' });

    expect(rpc).toHaveBeenCalledWith('create_loan', {
      p_person_id: 'persona-1',
      p_amount: 1000,
      p_currency_id: 'pen',
      p_interest_type_id: 'percentage',
      p_interest_rate: 10,
      p_fixed_interest_amount: null,
      p_disbursement_date: '2026-11-10',
      p_due_date: '2026-12-10',
      p_payment_modality_id: 'libre',
      p_description: 'Préstamo personal',
      p_beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('informa cuando el alta es rechazada por la base de datos', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError(
        'P0001',
        'La persona está dada de baja y no puede recibir préstamos (RN-15)',
      ),
    });

    await expectAsync(service.create(LOAN_INPUT)).toBeRejectedWithError(
      LoansError,
      'La persona está dada de baja y no puede recibir préstamos.',
    );
  });

  it('actualiza el préstamo y el reparto con una sola RPC', async () => {
    rpc.and.resolveTo({ data: null, error: null });

    await service.update('prestamo-1', { ...LOAN_INPUT, description: '  Edición  ' });

    expect(rpc).toHaveBeenCalledWith('update_loan', {
      p_loan_id: 'prestamo-1',
      p_amount: 1000,
      p_currency_id: 'pen',
      p_interest_type_id: 'percentage',
      p_interest_rate: 10,
      p_fixed_interest_amount: null,
      p_disbursement_date: '2026-11-10',
      p_due_date: '2026-12-10',
      p_payment_modality_id: 'libre',
      p_description: 'Edición',
      p_beneficiaries: [{ person_id: 'persona-1', amount: 1000 }],
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('traduce el rechazo de la RPC por pagos vigentes al editar beneficiarios', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError(
        'P0001',
        'Con pagos vigentes no se pueden modificar los beneficiarios (RN-43)',
      ),
    });

    await expectAsync(service.update('prestamo-1', LOAN_INPUT)).toBeRejectedWithError(
      LoansError,
      'Con pagos vigentes no se pueden modificar los beneficiarios.',
    );
  });

  it('lista los beneficiarios del préstamo con los saldos derivados', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'eq', 'order']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    let orderCalls = 0;
    query['order'].and.callFake(() => {
      orderCalls += 1;
      return orderCalls < 2 ? query : Promise.resolve({ data: [{ amount: 1000 }], error: null });
    });
    from.and.returnValue(query);

    const rows = await service.listBeneficiaries('prestamo-1');

    expect(from).toHaveBeenCalledWith('v_loan_beneficiary_balances');
    expect(query['eq']).toHaveBeenCalledWith('loan_id', 'prestamo-1');
    expect(rows.length).toBe(1);
  });

  it('construye el listado con filtros múltiples, orden y rango', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'in', 'gte', 'lte', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    const page = await service.list({
      search: '  Ana, (Pérez)*  ',
      financialStatuses: ['overdue', 'voided'],
      personIds: ['persona-1', 'persona-2'],
      disbursementFrom: '2026-01-01',
      disbursementTo: '2026-01-31',
      page: 2,
      pageSize: 10,
      sortField: 'balance',
      sortOrder: 'asc',
    });

    expect(from).toHaveBeenCalledWith('v_loans_overview');
    expect(query['select']).toHaveBeenCalledWith(jasmine.any(String), { count: 'exact' });
    expect(query['in']).toHaveBeenCalledWith('financial_status', ['overdue', 'voided']);
    expect(query['in']).toHaveBeenCalledWith('person_id', ['persona-1', 'persona-2']);
    expect(query['gte']).toHaveBeenCalledWith('disbursement_date', '2026-01-01');
    expect(query['lte']).toHaveBeenCalledWith('disbursement_date', '2026-01-31');
    expect(query['or']).toHaveBeenCalledWith(
      'person_full_name.ilike.%Ana Pérez%,document_number.ilike.%Ana Pérez%',
    );
    expect(query['order']).toHaveBeenCalledWith('balance', {
      ascending: true,
      nullsFirst: false,
    });
    expect(query['order']).toHaveBeenCalledWith('id', { ascending: true });
    expect(query['range']).toHaveBeenCalledWith(10, 19);
    expect(page).toEqual({ rows: [], total: 0 });
  });

  it('omite las condiciones in cuando no hay estados ni personas seleccionados', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'in', 'gte', 'lte', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    await service.list({
      search: '',
      financialStatuses: [],
      personIds: [],
      disbursementFrom: null,
      disbursementTo: null,
      page: 1,
      pageSize: 10,
      sortField: 'created_at',
      sortOrder: 'desc',
    });

    expect(query['in']).not.toHaveBeenCalled();
    expect(query['gte']).not.toHaveBeenCalled();
    expect(query['lte']).not.toHaveBeenCalled();
    expect(query['or']).not.toHaveBeenCalled();
  });

  it('usa el orden por defecto si el campo no es válido', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'in', 'gte', 'lte', 'or', 'order', 'range']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'].and.resolveTo({ data: [], error: null, count: 0 });
    from.and.returnValue(query);

    await service.list({
      search: '',
      financialStatuses: [],
      personIds: [],
      disbursementFrom: null,
      disbursementTo: null,
      page: 1,
      pageSize: 10,
      sortField: 'unknown' as never,
      sortOrder: 'desc',
    });

    expect(query['order']).toHaveBeenCalledWith('created_at', {
      ascending: false,
      nullsFirst: false,
    });
    expect(query['order']).toHaveBeenCalledWith('id', { ascending: true });
  });

  it('selecciona la fecha de pago del cronograma junto al resto de columnas', async () => {
    const order = jasmine.createSpy('order').and.resolveTo({ data: [], error: null });
    const eq = jasmine.createSpy('eq').and.returnValue({ order });
    const select = jasmine.createSpy('select').and.returnValue({ eq });
    from.and.returnValue({ select });

    await service.listInterestPeriods('prestamo-1');

    expect(select.calls.mostRecent().args[0]).toContain('payment_id, payment_date');
    expect(eq).toHaveBeenCalledWith('loan_id', 'prestamo-1');
  });
});
