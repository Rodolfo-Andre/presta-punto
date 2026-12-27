import { TestBed } from '@angular/core/testing';
import { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { PaymentMovement } from '../models/payment.model';
import {
  PaymentsError,
  PaymentsService,
  normalizePaymentNotes,
  translatePaymentsError,
} from './payments.service';

function postgrestError(code: string, message: string): PostgrestError {
  return new PostgrestError({ code, message, details: '', hint: '' });
}

const MOVEMENTS: PaymentMovement[] = [
  {
    movement_id: 'pago-1',
    loan_id: 'prestamo-1',
    movement_type: 'payment',
    movement_date: '2026-12-01',
    amount: 50,
    notes: 'Pago parcial',
    void_reason: null,
    payment_status: 'active',
    payment_type_id: 'tipo-capital',
    payment_type_name: 'Capital',
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    movement_id: 'prestamo-1',
    loan_id: 'prestamo-1',
    movement_type: 'disbursement',
    movement_date: '2026-11-01',
    amount: 100,
    notes: null,
    void_reason: null,
    payment_status: null,
    payment_type_id: null,
    payment_type_name: null,
    created_at: '2026-11-01T10:00:00Z',
  },
];

function thenableQuery(result: { data: unknown; error: PostgrestError | null }) {
  const query = {
    select: jasmine.createSpy('select'),
    eq: jasmine.createSpy('eq'),
    order: jasmine.createSpy('order'),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };

  query.select.and.returnValue(query);
  query.eq.and.returnValue(query);
  query.order.and.returnValue(query);

  return query;
}

describe('normalizePaymentNotes', () => {
  it('recorta las notas y convierte el vacío en null', () => {
    expect(normalizePaymentNotes('  Nota  ')).toBe('Nota');
    expect(normalizePaymentNotes('   ')).toBeNull();
    expect(normalizePaymentNotes(null)).toBeNull();
  });
});

describe('translatePaymentsError', () => {
  it('traduce el monto mayor al saldo (RN-07)', () => {
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'El monto del pago no puede superar el saldo pendiente (RN-07)'),
      ),
    ).toBe('El monto no puede superar el saldo pendiente.');
  });

  it('traduce el exceso sobre el componente elegido (RN-07 v3)', () => {
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'El monto supera el interés pendiente a la fecha del pago (RN-07)'),
      ),
    ).toBe('El monto no puede superar el interés pendiente.');
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'El monto supera el capital pendiente a la fecha del pago (RN-07)'),
      ),
    ).toBe('El monto no puede superar el capital pendiente.');
  });

  it('traduce el tipo de pago obligatorio (RN-47)', () => {
    expect(
      translatePaymentsError(postgrestError('P0001', 'Selecciona un tipo de pago válido (RN-47)')),
    ).toBe('Selecciona un tipo de pago válido.');
  });

  it('traduce el monto no positivo antes que RN-07', () => {
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'El monto del pago debe ser mayor a 0 (RN-07)'),
      ),
    ).toBe('El monto debe ser mayor que 0.');
  });

  it('traduce el préstamo no disponible (RN-08)', () => {
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'Solo se pueden registrar pagos en préstamos activos (RN-08)'),
      ),
    ).toBe('El préstamo no está disponible para recibir pagos.');
  });

  it('traduce la fecha anterior al desembolso (RN-11)', () => {
    expect(
      translatePaymentsError(
        postgrestError(
          'P0001',
          'La fecha de pago no puede ser anterior a la fecha de desembolso (RN-11)',
        ),
      ),
    ).toBe('La fecha de pago no puede ser anterior al desembolso.');
  });

  it('traduce la fecha de pago obligatoria', () => {
    expect(translatePaymentsError(postgrestError('P0001', 'La fecha de pago es obligatoria'))).toBe(
      'La fecha de pago es obligatoria.',
    );
  });

  it('traduce el motivo de anulación vacío', () => {
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'El motivo de anulación es obligatorio (RN-09)'),
      ),
    ).toBe('El motivo de anulación es obligatorio.');
  });

  it('traduce la anulación repetida', () => {
    expect(translatePaymentsError(postgrestError('P0001', 'El pago ya se encuentra anulado'))).toBe(
      'El pago ya está anulado.',
    );
  });

  it('traduce las reglas de devolución de prepagado (RN-53, RN-54)', () => {
    expect(
      translatePaymentsError(
        postgrestError(
          'P0001',
          'Solo se puede devolver interés prepagado cuando no hay capital pendiente (RN-53)',
        ),
      ),
    ).toBe('Solo se puede devolver el interés prepagado cuando no hay capital pendiente.');
    expect(
      translatePaymentsError(
        postgrestError('P0001', 'La devolución ya se encuentra anulada (RN-54)'),
      ),
    ).toBe('La devolución ya está anulada.');
    expect(
      translatePaymentsError(
        postgrestError(
          'P0001',
          'No se puede anular el pago porque hay devoluciones de interés prepagado vigentes. Anula primero las devoluciones (RN-54)',
        ),
      ),
    ).toBe(
      'No se puede anular el pago porque hay devoluciones de interés prepagado vigentes. Anula primero las devoluciones.',
    );
  });

  it('traduce el pago o el préstamo no encontrado', () => {
    expect(
      translatePaymentsError(postgrestError('P0001', 'Pago no encontrado o no autorizado')),
    ).toBe('El pago no existe o no tienes permiso para verlo.');
    expect(
      translatePaymentsError(postgrestError('P0001', 'Préstamo no encontrado o no autorizado')),
    ).toBe('El préstamo no existe o no tienes permiso para verlo.');
  });

  it('traduce el error de permisos', () => {
    expect(translatePaymentsError(postgrestError('42501', 'permission denied'))).toBe(
      'No tienes permiso para realizar esta acción.',
    );
  });

  it('usa un mensaje genérico para errores desconocidos', () => {
    expect(translatePaymentsError(postgrestError('XX000', 'internal error'))).toBe(
      'No se pudo completar la operación. Inténtalo de nuevo.',
    );
  });
});

describe('PaymentsService', () => {
  let service: PaymentsService;
  let rpc: jasmine.Spy;
  let from: jasmine.Spy;

  beforeEach(() => {
    rpc = jasmine.createSpy('rpc');
    from = jasmine.createSpy('from');

    TestBed.configureTestingModule({
      providers: [
        PaymentsService,
        { provide: SupabaseService, useValue: { client: { rpc, from } } },
      ],
    });

    service = TestBed.inject(PaymentsService);
  });

  it('consulta el historial en una sola petición y ordenado por timestamp de la acción', async () => {
    const query = thenableQuery({ data: MOVEMENTS, error: null });
    from.and.returnValue(query);

    const movements = await service.listMovements('prestamo-1');

    expect(from).toHaveBeenCalledWith('v_loan_movements');
    expect(query.eq).toHaveBeenCalledWith('loan_id', 'prestamo-1');
    expect(query.order.calls.allArgs()).toEqual([
      ['created_at', { ascending: false }],
      ['movement_date', { ascending: false }],
      ['movement_type', { ascending: true }],
      ['movement_id', { ascending: true }],
    ]);
    expect(movements).toEqual(MOVEMENTS);
  });

  it('informa cuando no se puede cargar el historial', async () => {
    from.and.returnValue(thenableQuery({ data: null, error: postgrestError('XX000', 'boom') }));

    await expectAsync(service.listMovements('prestamo-1')).toBeRejectedWithError(
      PaymentsError,
      'No se pudo cargar el historial de movimientos.',
    );
  });

  it('registra el pago con la RPC y normaliza las notas', async () => {
    rpc.and.resolveTo({ data: 'pago-1', error: null });

    await service.register('prestamo-1', {
      amount: 50,
      payment_date: '2026-12-01',
      payment_type_id: 'tipo-capital',
      notes: '  Pago parcial  ',
    });

    expect(rpc).toHaveBeenCalledWith('register_payment', {
      p_loan_id: 'prestamo-1',
      p_amount: 50,
      p_payment_date: '2026-12-01',
      p_payment_type_id: 'tipo-capital',
      p_notes: 'Pago parcial',
    });
  });

  it('envía null cuando las notas están vacías', async () => {
    rpc.and.resolveTo({ data: 'pago-1', error: null });

    await service.register('prestamo-1', {
      amount: 50,
      payment_date: '2026-12-01',
      payment_type_id: 'tipo-interes',
      notes: '   ',
    });

    expect(rpc).toHaveBeenCalledWith('register_payment', {
      p_loan_id: 'prestamo-1',
      p_amount: 50,
      p_payment_date: '2026-12-01',
      p_payment_type_id: 'tipo-interes',
      p_notes: null,
    });
  });

  it('traduce el rechazo del registro', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError(
        'P0001',
        'El monto del pago no puede superar el saldo pendiente (RN-07)',
      ),
    });

    await expectAsync(
      service.register('prestamo-1', {
        amount: 500,
        payment_date: '2026-12-01',
        payment_type_id: 'tipo-capital',
        notes: null,
      }),
    ).toBeRejectedWithError(PaymentsError, 'El monto no puede superar el saldo pendiente.');
  });

  it('registra la devolución de prepagado con la RPC y el motivo recortado', async () => {
    rpc.and.resolveTo({ data: 'devolucion-1', error: null });

    await service.registerInterestRefund('prestamo-1', {
      amount: 20,
      refund_date: '2026-12-10',
      reason: '  Sobró el adelanto  ',
    });

    expect(rpc).toHaveBeenCalledWith('register_interest_refund', {
      p_loan_id: 'prestamo-1',
      p_amount: 20,
      p_refund_date: '2026-12-10',
      p_reason: 'Sobró el adelanto',
    });
  });

  it('no registra la devolución sin motivo', async () => {
    await expectAsync(
      service.registerInterestRefund('prestamo-1', {
        amount: 20,
        refund_date: '2026-12-10',
        reason: '   ',
      }),
    ).toBeRejectedWithError(PaymentsError, 'El motivo de la devolución es obligatorio.');

    expect(rpc).not.toHaveBeenCalled();
  });

  it('traduce el rechazo de la devolución por prepagado insuficiente', async () => {
    rpc.and.resolveTo({
      data: null,
      error: postgrestError('P0001', 'El monto supera el interés prepagado vigente (RN-53)'),
    });

    await expectAsync(
      service.registerInterestRefund('prestamo-1', {
        amount: 20,
        refund_date: '2026-12-10',
        reason: 'Sobró el adelanto',
      }),
    ).toBeRejectedWithError(PaymentsError, 'El monto no puede superar el interés prepagado.');
  });

  it('anula la devolución con la RPC y el motivo recortado', async () => {
    rpc.and.resolveTo({ data: true, error: null });

    await service.voidInterestRefund('devolucion-1', '  Registrada por error  ');

    expect(rpc).toHaveBeenCalledWith('void_interest_refund', {
      p_refund_id: 'devolucion-1',
      p_reason: 'Registrada por error',
    });
  });

  it('no anula la devolución sin motivo', async () => {
    await expectAsync(service.voidInterestRefund('devolucion-1', '   ')).toBeRejectedWithError(
      PaymentsError,
      'El motivo de anulación es obligatorio.',
    );

    expect(rpc).not.toHaveBeenCalled();
  });

  it('carga los tipos de pago activos del catálogo', async () => {
    const query = thenableQuery({
      data: [
        { id: 'tipo-capital', code: 'capital', name: 'Capital' },
        { id: 'tipo-interes', code: 'interest', name: 'Interés' },
      ],
      error: null,
    });
    from.and.returnValue(query);

    const types = await service.listPaymentTypes();

    expect(from).toHaveBeenCalledWith('catalogs');
    expect(query.eq.calls.allArgs()).toEqual([
      ['type', 'payment_type'],
      ['is_active', true],
    ]);
    expect(query.order).toHaveBeenCalledWith('sort_order', { ascending: true });
    expect(types.length).toBe(2);
  });

  it('informa cuando no se pueden cargar los tipos de pago', async () => {
    from.and.returnValue(thenableQuery({ data: null, error: postgrestError('XX000', 'boom') }));

    await expectAsync(service.listPaymentTypes()).toBeRejectedWithError(
      PaymentsError,
      'No se pudieron cargar los tipos de pago.',
    );
  });

  it('anula mediante la RPC void_payment con el motivo recortado', async () => {
    rpc.and.resolveTo({ data: true, error: null });

    await service.void('pago-1', '  Registrado por error  ');

    expect(rpc).toHaveBeenCalledWith('void_payment', {
      p_payment_id: 'pago-1',
      p_reason: 'Registrado por error',
    });
  });

  it('no llama a la RPC si el motivo está vacío', async () => {
    await expectAsync(service.void('pago-1', '   ')).toBeRejectedWithError(
      PaymentsError,
      'El motivo de anulación es obligatorio.',
    );

    expect(rpc).not.toHaveBeenCalled();
  });
});
