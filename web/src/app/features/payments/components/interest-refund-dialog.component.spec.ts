import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { DatePicker } from 'primeng/datepicker';
import { InterestRefundDialogComponent } from './interest-refund-dialog.component';
import { makeLoan } from '../testing/payment.testing';
import { PaymentsService } from '../services/payments.service';

describe('InterestRefundDialogComponent', () => {
  let fixture: ComponentFixture<InterestRefundDialogComponent>;
  let component: InterestRefundDialogComponent;
  let registerRefundSpy: jasmine.Spy;

  beforeEach(async () => {
    registerRefundSpy = jasmine.createSpy('registerInterestRefund').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [InterestRefundDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PaymentsService, useValue: { registerInterestRefund: registerRefundSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InterestRefundDialogComponent);
    fixture.componentRef.setInput(
      'loan',
      makeLoan({
        capital_outstanding: 0,
        interest_prepaid: 25,
        interest_recovered: 25,
        interest_outstanding: 0,
        balance: 0,
      }),
    );
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('abre el calendario al pulsar el campo de fecha y lo deja al botón', () => {
    const showOverlay = jasmine.createSpy('showOverlay');
    const picker = { showOverlay } as unknown as DatePicker;
    const input = fixture.nativeElement.querySelector('#refund_date') as HTMLInputElement;

    component.openDateOnClick({ target: input } as unknown as MouseEvent, picker);
    expect(showOverlay).toHaveBeenCalled();

    showOverlay.calls.reset();
    component.openDateOnClick(
      { target: document.createElement('button') } as unknown as MouseEvent,
      picker,
    );
    expect(showOverlay).not.toHaveBeenCalled();
  });

  it('no registra la devolución sin monto ni motivo', async () => {
    await component.onSubmit();

    expect(component.form.invalid).toBeTrue();
    expect(registerRefundSpy).not.toHaveBeenCalled();
  });

  it('rechaza un monto mayor al interés prepagado', () => {
    component.form.controls.amount.setValue(30);

    expect(component.form.controls.amount.hasError('amountAboveAvailable')).toBeTrue();
  });

  it('registra la devolución con el monto, la fecha y el motivo', async () => {
    component.form.controls.amount.setValue(20);
    component.form.controls.refund_date.setValue(new Date(2026, 11, 10));
    component.form.controls.reason.setValue('  Sobró el adelanto  ');

    await component.onSubmit();

    expect(registerRefundSpy).toHaveBeenCalledWith('prestamo-1', {
      amount: 20,
      refund_date: '2026-12-10',
      reason: 'Sobró el adelanto',
    });
  });
});
