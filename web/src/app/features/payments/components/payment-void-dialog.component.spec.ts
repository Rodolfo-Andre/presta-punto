import { registerLocaleData } from '@angular/common';
import localeEsPe from '@angular/common/locales/es-PE';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PaymentVoidDialogComponent } from './payment-void-dialog.component';
import { makeLoan, makeMovement } from '../testing/payment.testing';
import { PaymentsService } from '../services/payments.service';

registerLocaleData(localeEsPe, 'es-PE');

describe('PaymentVoidDialogComponent', () => {
  let fixture: ComponentFixture<PaymentVoidDialogComponent>;
  let component: PaymentVoidDialogComponent;
  let voidSpy: jasmine.Spy;

  beforeEach(async () => {
    voidSpy = jasmine.createSpy('void').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [PaymentVoidDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PaymentsService, useValue: { void: voidSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PaymentVoidDialogComponent);
    fixture.componentRef.setInput('loan', makeLoan());
    fixture.componentRef.setInput('payment', makeMovement());
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('no anula sin motivo', async () => {
    await component.onSubmit();

    expect(component.reason.touched).toBeTrue();
    expect(voidSpy).not.toHaveBeenCalled();
  });

  it('envía el motivo al servicio de anulación', async () => {
    component.reason.setValue('  Registrado por error  ');

    await component.onSubmit();

    expect(voidSpy).toHaveBeenCalledWith('pago-1', '  Registrado por error  ');
  });

  it('advierte la reapertura cuando el préstamo está cancelado (PA-04)', async () => {
    fixture.componentRef.setInput('loan', makeLoan({ financial_status: 'paid', balance: 0 }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('volverá a quedar vigente o vencido');
  });
});
