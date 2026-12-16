import { registerLocaleData } from '@angular/common';
import localeEsPe from '@angular/common/locales/es-PE';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { InterestRefundVoidDialogComponent } from './interest-refund-void-dialog.component';
import { makeLoan, makeMovement } from '../testing/payment.testing';
import { PaymentsService } from '../services/payments.service';

registerLocaleData(localeEsPe, 'es-PE');

describe('InterestRefundVoidDialogComponent', () => {
  let fixture: ComponentFixture<InterestRefundVoidDialogComponent>;
  let component: InterestRefundVoidDialogComponent;
  let voidRefundSpy: jasmine.Spy;

  beforeEach(async () => {
    voidRefundSpy = jasmine.createSpy('voidInterestRefund').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [InterestRefundVoidDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PaymentsService, useValue: { voidInterestRefund: voidRefundSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InterestRefundVoidDialogComponent);
    fixture.componentRef.setInput('loan', makeLoan());
    fixture.componentRef.setInput(
      'refund',
      makeMovement({ movement_type: 'interest_refund', movement_id: 'devolucion-1' }),
    );
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('no anula la devolución sin motivo', async () => {
    await component.onSubmit();

    expect(component.reason.touched).toBeTrue();
    expect(voidRefundSpy).not.toHaveBeenCalled();
  });

  it('envía el motivo al servicio de anulación', async () => {
    component.reason.setValue('  Registrada por error  ');

    await component.onSubmit();

    expect(voidRefundSpy).toHaveBeenCalledWith('devolucion-1', '  Registrada por error  ');
  });
});
