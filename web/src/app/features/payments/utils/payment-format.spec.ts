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
});
