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
  normalizeLoanUpdate,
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

describe('normalizeLoanUpdate', () => {
  it('no envía person_id y normaliza la descripción', () => {
    const update = normalizeLoanUpdate({ ...LOAN_INPUT, description: '  Edición  ' });

    expect(Object.keys(update)).not.toContain('person_id');
    expect(update.description).toBe('Edición');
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

  it('crea el préstamo con la descripción normalizada', async () => {
    const insert = jasmine.createSpy('insert').and.resolveTo({ error: null });
    from.and.returnValue({ insert });

    await service.create({ ...LOAN_INPUT, description: '  Préstamo personal  ' });

    expect(from).toHaveBeenCalledWith('loans');
    expect(insert).toHaveBeenCalledWith({
      ...LOAN_INPUT,
      description: 'Préstamo personal',
    });
  });

  it('informa cuando el alta es rechazada por la base de datos', async () => {
    const insert = jasmine.createSpy('insert').and.resolveTo({
      error: postgrestError(
        'P0001',
        'La persona está dada de baja y no puede recibir préstamos (RN-15)',
      ),
    });
    from.and.returnValue({ insert });

    await expectAsync(service.create(LOAN_INPUT)).toBeRejectedWithError(
      LoansError,
      'La persona está dada de baja y no puede recibir préstamos.',
    );
  });

  it('actualiza solo préstamos activos y falla si no afecta filas', async () => {
    const maybeSingle = jasmine.createSpy('maybeSingle').and.resolveTo({
      data: null,
      error: null,
    });
    const select = jasmine.createSpy('select').and.returnValue({ maybeSingle });
    const eqStatus = jasmine.createSpy('eqStatus').and.returnValue({ select });
    const eqId = jasmine.createSpy('eqId').and.returnValue({ eq: eqStatus });
    const update = jasmine.createSpy('update').and.returnValue({ eq: eqId });
    from.and.returnValue({ update });

    await expectAsync(service.update('prestamo-1', LOAN_INPUT)).toBeRejectedWithError(
      LoansError,
      'El préstamo no existe o está anulado. Recarga el listado.',
    );

    expect(update).toHaveBeenCalledWith({
      amount: LOAN_INPUT.amount,
      currency_id: LOAN_INPUT.currency_id,
      interest_type_id: LOAN_INPUT.interest_type_id,
      interest_rate: LOAN_INPUT.interest_rate,
      fixed_interest_amount: LOAN_INPUT.fixed_interest_amount,
      disbursement_date: LOAN_INPUT.disbursement_date,
      due_date: LOAN_INPUT.due_date,
      payment_modality_id: LOAN_INPUT.payment_modality_id,
      description: LOAN_INPUT.description,
    });
    const payload = update.calls.mostRecent().args[0] as Record<string, unknown>;
    expect(Object.keys(payload)).not.toContain('person_id');
    expect(eqId).toHaveBeenCalledWith('id', 'prestamo-1');
    expect(eqStatus).toHaveBeenCalledWith('status', 'active');
  });

  it('construye el listado con filtros, orden y rango', async () => {
    const range = jasmine.createSpy('range').and.resolveTo({
      data: [],
      error: null,
      count: 0,
    });
    const orderTie = jasmine.createSpy('orderTie').and.returnValue({ range });
    const orderField = jasmine.createSpy('orderField').and.returnValue({ order: orderTie });
    const or = jasmine.createSpy('or').and.returnValue({ order: orderField });
    const lte = jasmine.createSpy('lte').and.returnValue({ or });
    const gte = jasmine.createSpy('gte').and.returnValue({ lte });
    const eqPerson = jasmine.createSpy('eqPerson').and.returnValue({ gte });
    const eqStatus = jasmine.createSpy('eqStatus').and.returnValue({ eq: eqPerson });
    const select = jasmine.createSpy('select').and.returnValue({ eq: eqStatus });
    from.and.returnValue({ select });

    const page = await service.list({
      search: '  Ana, (Pérez)*  ',
      financialStatus: 'overdue',
      personId: 'persona-1',
      disbursementFrom: '2026-01-01',
      disbursementTo: '2026-01-31',
      page: 2,
      pageSize: 10,
      sortField: 'balance',
      sortOrder: 'asc',
    });

    expect(from).toHaveBeenCalledWith('v_loans_overview');
    expect(select).toHaveBeenCalledWith(jasmine.any(String), { count: 'exact' });
    expect(eqStatus).toHaveBeenCalledWith('financial_status', 'overdue');
    expect(eqPerson).toHaveBeenCalledWith('person_id', 'persona-1');
    expect(gte).toHaveBeenCalledWith('disbursement_date', '2026-01-01');
    expect(lte).toHaveBeenCalledWith('disbursement_date', '2026-01-31');
    expect(or).toHaveBeenCalledWith(
      'person_full_name.ilike.%Ana Pérez%,document_number.ilike.%Ana Pérez%',
    );
    expect(orderField).toHaveBeenCalledWith('balance', {
      ascending: true,
      nullsFirst: false,
    });
    expect(orderTie).toHaveBeenCalledWith('id', { ascending: true });
    expect(range).toHaveBeenCalledWith(10, 19);
    expect(page).toEqual({ rows: [], total: 0 });
  });

  it('usa el orden por defecto si el campo no es válido', async () => {
    const range = jasmine.createSpy('range').and.resolveTo({
      data: [],
      error: null,
      count: 0,
    });
    const orderTie = jasmine.createSpy('orderTie').and.returnValue({ range });
    const orderField = jasmine.createSpy('orderField').and.returnValue({ order: orderTie });
    const select = jasmine.createSpy('select').and.returnValue({ order: orderField });
    from.and.returnValue({ select });

    await service.list({
      search: '',
      financialStatus: 'all',
      personId: null,
      disbursementFrom: null,
      disbursementTo: null,
      page: 1,
      pageSize: 10,
      sortField: 'unknown' as never,
      sortOrder: 'desc',
    });

    expect(orderField).toHaveBeenCalledWith('disbursement_date', {
      ascending: false,
      nullsFirst: false,
    });
    expect(orderTie).toHaveBeenCalledWith('id', { ascending: true });
  });
});
