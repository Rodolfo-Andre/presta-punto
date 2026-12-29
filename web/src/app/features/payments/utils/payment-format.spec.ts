import { makeMovement } from '../testing/payment.testing';
import { PAYMENT_MOVEMENT_DISPLAY, movementStatusDisplay } from './payment-format';

describe('payment-format', () => {
  it('etiqueta las devoluciones de prepagado y sus anulaciones', () => {
    expect(PAYMENT_MOVEMENT_DISPLAY.interest_refund.label).toBe('Devolución de interés prepagado');
    expect(PAYMENT_MOVEMENT_DISPLAY.interest_refund_voided.label).toBe('Anulación de devolución');
  });

  it('muestra el estado de la devolución y no lo confunde con una anulación', () => {
    expect(movementStatusDisplay(makeMovement({ movement_type: 'interest_refund' }))).toEqual(
      jasmine.objectContaining({ label: 'Vigente' }),
    );
    expect(
      movementStatusDisplay(
        makeMovement({ movement_type: 'interest_refund_voided', payment_status: 'voided' }),
      ),
    ).toEqual(jasmine.objectContaining({ label: 'Anulado' }));
  });

  it('mantiene el desembolso sin estado', () => {
    expect(
      movementStatusDisplay(makeMovement({ movement_type: 'disbursement', payment_status: null })),
    ).toBeNull();
  });

  it('etiqueta el cambio de fecha de pago y lo deja sin estado de pago', () => {
    const movement = makeMovement({
      movement_type: 'payment_date_changed',
      amount: null,
      payment_status: null,
      payment_type_name: 'Interés',
      notes: 'Corrección',
      previous_payment_date: '2026-12-01',
      new_payment_date: '2026-12-03',
      changed_by_email: 'ana@example.test',
    });

    expect(PAYMENT_MOVEMENT_DISPLAY.payment_date_changed).toEqual({
      label: 'Cambio de fecha de pago',
      icon: 'pi pi-calendar',
    });
    expect(movementStatusDisplay(movement)).toBeNull();
  });
});
