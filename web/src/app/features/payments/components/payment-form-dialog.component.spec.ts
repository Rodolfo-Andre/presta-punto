import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PaymentFormDialogComponent } from './payment-form-dialog.component';
import { makeLoan } from '../testing/payment.testing';
import { PaymentsService } from '../services/payments.service';

describe('PaymentFormDialogComponent', () => {
  let fixture: ComponentFixture<PaymentFormDialogComponent>;
  let component: PaymentFormDialogComponent;
  let registerSpy: jasmine.Spy;

  beforeEach(async () => {
    registerSpy = jasmine.createSpy('register').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [PaymentFormDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PaymentsService, useValue: { register: registerSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PaymentFormDialogComponent);
    fixture.componentRef.setInput('loan', makeLoan());
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('inicia con la fecha de hoy y sin aviso de fecha futura', () => {
    expect(component.form.controls.payment_date.value).toEqual(component.today);
    expect(component.isFutureDate()).toBeFalse();
  });

  it('no registra el pago si el monto está vacío', async () => {
    await component.onSubmit();

    expect(component.form.invalid).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('no registra un monto mayor al saldo', async () => {
    component.form.controls.amount.setValue(150);
    await component.onSubmit();

    expect(component.form.controls.amount.hasError('amountAboveBalance')).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('no registra una fecha anterior al desembolso', async () => {
    component.form.controls.amount.setValue(50);
    component.form.controls.payment_date.setValue(new Date(2026, 9, 31));
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('dateBeforeDisbursement')).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('registra un pago válido con las notas recortadas', async () => {
    component.form.controls.amount.setValue(40);
    component.form.controls.payment_date.setValue(new Date(2026, 11, 2));
    component.form.controls.notes.setValue('  Pago parcial  ');

    await component.onSubmit();

    expect(registerSpy).toHaveBeenCalledWith('prestamo-1', {
      amount: 40,
      payment_date: '2026-12-02',
      notes: 'Pago parcial',
    });
  });

  it('activa el aviso informativo con una fecha futura (PA-01)', () => {
    component.form.controls.payment_date.setValue(new Date(2030, 0, 1));

    expect(component.isFutureDate()).toBeTrue();
  });
});
