import { registerLocaleData } from '@angular/common';
import localeEsPe from '@angular/common/locales/es-PE';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { LoanDetailDialogComponent } from './loan-detail-dialog.component';
import { Loan } from '../models/loan.model';
import { LoansService } from '../services/loans.service';
import { makeLoan, makeMovement } from '../../payments/testing/payment.testing';
import { PaymentsService } from '../../payments/services/payments.service';

registerLocaleData(localeEsPe, 'es-PE');

describe('LoanDetailDialogComponent con pagos', () => {
  let fixture: ComponentFixture<LoanDetailDialogComponent>;
  let component: LoanDetailDialogComponent;
  let listMovementsSpy: jasmine.Spy;
  let listPeriodsSpy: jasmine.Spy;
  let listBeneficiariesSpy: jasmine.Spy;
  let getByIdSpy: jasmine.Spy;
  let listPaymentTypesSpy: jasmine.Spy;
  let addSpy: jasmine.Spy;

  const updatedLoan = makeLoan({
    paid_amount: 50,
    balance: 50,
    active_payments_count: 1,
  });

  beforeEach(async () => {
    listMovementsSpy = jasmine.createSpy('listMovements').and.resolveTo([makeMovement()]);
    listPeriodsSpy = jasmine.createSpy('listInterestPeriods').and.resolveTo([
      {
        loan_id: 'prestamo-1',
        period_index: 1,
        period_start: '2026-11-01',
        period_end: '2026-11-30',
        base_capital: 100,
        days: 30,
        interest: 10,
        interest_paid: 0,
        interest_outstanding: 10,
        status: 'due',
      },
    ]);
    listBeneficiariesSpy = jasmine.createSpy('listBeneficiaries').and.resolveTo([
      {
        beneficiary_id: 'ben-1',
        loan_id: 'prestamo-1',
        person_id: 'per-1',
        person_full_name: 'Ana Pérez',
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
        is_implicit: false,
      },
    ]);
    getByIdSpy = jasmine.createSpy('getById').and.resolveTo(updatedLoan);
    listPaymentTypesSpy = jasmine.createSpy('listPaymentTypes').and.resolveTo([
      { id: 'tipo-capital', code: 'capital', name: 'Capital' },
      { id: 'tipo-interes', code: 'interest', name: 'Interés' },
    ]);
    addSpy = jasmine.createSpy('add');

    await TestBed.configureTestingModule({
      imports: [LoanDetailDialogComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: PaymentsService,
          useValue: {
            listMovements: listMovementsSpy,
            register: jasmine.createSpy('register').and.resolveTo(),
            void: jasmine.createSpy('void').and.resolveTo(),
            listPaymentTypes: listPaymentTypesSpy,
          },
        },
        {
          provide: LoansService,
          useValue: {
            getById: getByIdSpy,
            listInterestPeriods: listPeriodsSpy,
            listBeneficiaries: listBeneficiariesSpy,
          },
        },
        { provide: MessageService, useValue: { add: addSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoanDetailDialogComponent);
    fixture.componentRef.setInput('loan', makeLoan());
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('carga el historial del préstamo al abrir el detalle', () => {
    expect(listMovementsSpy).toHaveBeenCalledWith('prestamo-1');
    expect(component.movements().length).toBe(1);
    expect(component.historyLoading()).toBeFalse();
  });

  it('carga el cronograma de intereses al abrir el detalle', () => {
    expect(listPeriodsSpy).toHaveBeenCalledWith('prestamo-1');
    expect(component.periods().length).toBe(1);
    expect(component.periodsLoading()).toBeFalse();
    expect(component.periodsError()).toBeNull();
  });

  it('carga el desglose por beneficiario al abrir el detalle', () => {
    expect(listBeneficiariesSpy).toHaveBeenCalledWith('prestamo-1');
    expect(component.beneficiaries().length).toBe(1);
    expect(component.beneficiaries()[0].balance).toBe(110);
    expect(component.beneficiariesLoading()).toBeFalse();
    expect(component.beneficiariesError()).toBeNull();
  });

  it('muestra al prestamista como aportante implícito', async () => {
    listBeneficiariesSpy.and.resolveTo([
      {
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
      },
    ]);

    await component.loadBeneficiaries();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Prestamista');
    expect(text).toContain('Aporte propio');
    expect(text).not.toContain('Deudor');
  });

  it('solo ofrece registrar pago en préstamos activos con saldo', () => {
    expect(component.canRegisterPayment()).toBeTrue();

    fixture.componentRef.setInput('loan', makeLoan({ financial_status: 'paid', balance: 0 }));
    expect(component.canRegisterPayment()).toBeFalse();

    fixture.componentRef.setInput(
      'loan',
      makeLoan({ status: 'voided', financial_status: 'voided' }),
    );
    expect(component.canRegisterPayment()).toBeFalse();
  });

  it('solo permite anular pagos vigentes', () => {
    expect(component.canVoid(makeMovement())).toBeTrue();
    expect(component.canVoid(makeMovement({ payment_status: 'voided' }))).toBeFalse();
    expect(
      component.canVoid(
        makeMovement({ movement_type: 'payment_voided', payment_status: 'voided' }),
      ),
    ).toBeFalse();
    expect(
      component.canVoid(makeMovement({ movement_type: 'disbursement', payment_status: null })),
    ).toBeFalse();
  });

  it('refresca el préstamo y el historial tras registrar un pago', async () => {
    const emitted: Loan[] = [];
    component.loanUpdated.subscribe((loan) => emitted.push(loan));

    await component.onPaymentSaved();

    expect(listMovementsSpy).toHaveBeenCalledTimes(2);
    expect(listPeriodsSpy).toHaveBeenCalledTimes(2);
    expect(getByIdSpy).toHaveBeenCalledWith('prestamo-1');
    expect(emitted).toEqual([updatedLoan]);
    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'success', summary: 'Pago registrado' }),
    );
  });

  it('ofrece devolver el prepagado solo sin capital pendiente', () => {
    expect(component.canRefund()).toBeFalse();

    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        capital_outstanding: 0,
        interest_prepaid: 25,
        interest_outstanding: 0,
        balance: 0,
      }),
    );
    expect(component.canRefund()).toBeTrue();

    fixture.componentRef.setInput(
      'loan',
      makeLoan({ capital_outstanding: 100, interest_prepaid: 25 }),
    );
    expect(component.canRefund()).toBeFalse();

    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        status: 'voided',
        financial_status: 'voided',
        capital_outstanding: 0,
        interest_prepaid: 25,
      }),
    );
    expect(component.canRefund()).toBeFalse();
  });

  it('solo permite anular devoluciones vigentes', () => {
    expect(component.canVoidRefund(makeMovement({ movement_type: 'interest_refund' }))).toBeTrue();
    expect(
      component.canVoidRefund(
        makeMovement({ movement_type: 'interest_refund_voided', payment_status: 'voided' }),
      ),
    ).toBeFalse();
    expect(component.canVoidRefund(makeMovement())).toBeFalse();
  });

  it('refresca el préstamo y el historial tras registrar una devolución', async () => {
    const emitted: Loan[] = [];
    component.loanUpdated.subscribe((loan) => emitted.push(loan));

    await component.onRefundSaved();

    expect(listMovementsSpy).toHaveBeenCalledTimes(2);
    expect(listPeriodsSpy).toHaveBeenCalledTimes(2);
    expect(getByIdSpy).toHaveBeenCalledWith('prestamo-1');
    expect(emitted).toEqual([updatedLoan]);
    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'success', summary: 'Devolución registrada' }),
    );
  });

  it('mantiene el detalle si no se puede refrescar el préstamo', async () => {
    getByIdSpy.and.rejectWith(new Error('sin conexión'));
    const emitted: Loan[] = [];
    component.loanUpdated.subscribe((loan) => emitted.push(loan));

    await component.onPaymentVoided();

    expect(emitted).toEqual([]);
    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'success', summary: 'Pago anulado' }),
    );
  });

  it('muestra «Pagar interés» solo en el primer periodo con pendiente de un préstamo activo', async () => {
    listPeriodsSpy.and.resolveTo([
      {
        loan_id: 'prestamo-1',
        period_index: 1,
        period_start: '2026-10-01',
        period_end: '2026-10-31',
        base_capital: 100,
        days: 31,
        interest: 10,
        interest_paid: 10,
        interest_outstanding: 0,
        status: 'paid',
      },
      {
        loan_id: 'prestamo-1',
        period_index: 2,
        period_start: '2026-11-01',
        period_end: '2026-11-30',
        base_capital: 100,
        days: 30,
        interest: 10,
        interest_paid: 0,
        interest_outstanding: 10,
        status: 'due',
      },
      {
        loan_id: 'prestamo-1',
        period_index: 3,
        period_start: '2026-12-01',
        period_end: '2026-12-31',
        base_capital: 100,
        days: 31,
        interest: 10,
        interest_paid: 5,
        interest_outstanding: 5,
        status: 'partial',
      },
    ]);
    await component.loadPeriods();
    fixture.detectChanges();

    expect(component.quickPaymentPeriodIndex()).toBe(2);
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).filter((button) => button.textContent?.includes('Pagar interés'));
    expect(buttons.length).toBe(1);
    expect(buttons[0].getAttribute('aria-label')).toBe(
      'Pagar interés del periodo del 1 nov. 2026 al 30 nov. 2026',
    );
    expect(buttons[0].classList.contains('app-touch-mobile')).toBeTrue();
    expect(buttons[0].classList.contains('p-button-sm')).toBeTrue();

    fixture.componentRef.setInput(
      'loan',
      makeLoan({ status: 'voided', financial_status: 'voided' }),
    );
    fixture.detectChanges();
    expect(component.quickPaymentPeriodIndex()).toBeNull();
  });

  it('abre «Registrar pago» precargado con el periodo y refresca tras pagar', async () => {
    const period = component.periods()[0];
    component.openQuickPayment(period);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.paymentFormVisible()).toBeTrue();
    expect(component.quickPaymentPeriod()).toEqual(period);
    expect(component.quickPaymentPrefill()).toEqual({
      payment_type_code: 'interest',
      amount: 10,
      notes: 'Pago de interés del periodo 1',
    });

    const emitted: Loan[] = [];
    component.loanUpdated.subscribe((loan) => emitted.push(loan));
    await component.onPaymentSaved();

    expect(component.paymentFormVisible()).toBeFalse();
    expect(component.quickPaymentPeriod()).toBeNull();
    expect(listMovementsSpy).toHaveBeenCalledTimes(2);
    expect(listPeriodsSpy).toHaveBeenCalledTimes(2);
    expect(listBeneficiariesSpy).toHaveBeenCalledTimes(2);
    expect(getByIdSpy).toHaveBeenCalledWith('prestamo-1');
    expect(emitted).toEqual([updatedLoan]);
    expect(addSpy).toHaveBeenCalledWith({
      severity: 'success',
      summary: 'Pago registrado',
      detail: 'El pago se registró correctamente.',
    });
  });

  it('cierra el formulario precargado sin refrescar cuando se cancela', async () => {
    const period = component.periods()[0];
    component.openQuickPayment(period);
    fixture.detectChanges();

    component.onPaymentFormClosed();

    expect(component.paymentFormVisible()).toBeFalse();
    expect(component.quickPaymentPeriod()).toBeNull();
    expect(getByIdSpy).not.toHaveBeenCalled();
  });

  it('no abre el pago rápido con un periodo que no es el primero pendiente', () => {
    const period = component.periods()[0];

    component.openQuickPayment({ ...period, interest_outstanding: 0 });

    expect(component.paymentFormVisible()).toBeFalse();
    expect(component.quickPaymentPeriod()).toBeNull();
  });

  it('muestra el aviso por vencer solo con interés pendiente', () => {
    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        financial_status: 'current',
        days_to_due: 5,
        next_due_date: '2026-12-31',
        interest_outstanding: 10,
      }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Vence en 5 d');

    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        financial_status: 'current',
        days_to_due: 5,
        next_due_date: '2026-12-31',
        interest_outstanding: 0,
      }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Vence en');
    expect(fixture.nativeElement.textContent).not.toContain('Próximo cierre:');
  });

  it('muestra el aviso de vencido solo con interés pendiente', () => {
    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        financial_status: 'overdue',
        overdue_days: 7,
        days_to_due: -7,
        interest_outstanding: 0,
      }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Vencido hace');

    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        financial_status: 'overdue',
        overdue_days: 7,
        days_to_due: -7,
        interest_outstanding: 10,
      }),
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Vencido hace 7 días');
  });

  it('ofrece «Eliminar» solo cuando el préstamo está anulado', () => {
    const findDelete = () =>
      Array.from(
        fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
      ).find((button) => button.textContent?.includes('Eliminar'));

    expect(findDelete()).toBeUndefined();

    fixture.componentRef.setInput(
      'loan',
      makeLoan({ status: 'voided', financial_status: 'voided' }),
    );
    fixture.detectChanges();

    const emitted: Loan[] = [];
    component.deleteRequested.subscribe((loan) => emitted.push(loan));
    findDelete()?.click();
    fixture.detectChanges();

    expect(emitted.length).toBe(1);
    expect(emitted[0].status).toBe('voided');
  });
});
