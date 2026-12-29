import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { DatePicker } from 'primeng/datepicker';
import { LoanInterestPeriod } from '../../loans/models/loan.model';
import { makeLoan, makeMovement } from '../testing/payment.testing';
import { PaymentsError, PaymentsService } from '../services/payments.service';
import { PaymentDateEditDialogComponent } from './payment-date-edit-dialog.component';

function makePeriod(overrides: Partial<LoanInterestPeriod> = {}): LoanInterestPeriod {
  return {
    loan_id: 'prestamo-1',
    period_index: 1,
    period_start: '2025-01-01',
    period_end: '2025-01-31',
    base_capital: 100,
    days: 31,
    interest: 10,
    interest_paid: 10,
    interest_outstanding: 0,
    status: 'paid',
    payment_id: 'pago-1',
    payment_date: '2025-01-15',
    ...overrides,
  };
}

describe('PaymentDateEditDialogComponent', () => {
  let fixture: ComponentFixture<PaymentDateEditDialogComponent>;
  let component: PaymentDateEditDialogComponent;
  let updateDateSpy: jasmine.Spy;

  beforeEach(async () => {
    updateDateSpy = jasmine.createSpy('updateDate').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [PaymentDateEditDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PaymentsService, useValue: { updateDate: updateDateSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PaymentDateEditDialogComponent);
    fixture.componentRef.setInput('loan', makeLoan({ disbursement_date: '2025-01-01' }));
    fixture.componentRef.setInput('period', makePeriod());
    fixture.componentRef.setInput(
      'payment',
      makeMovement({
        movement_id: 'pago-1',
        movement_date: '2025-01-15',
        amount: 10,
        payment_type_name: 'Interés',
      }),
    );
    fixture.componentRef.setInput('affectedPeriods', [makePeriod()]);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('inicia con la fecha vacía, motivo vacío y el resumen del pago visible', () => {
    expect(component.form.controls.payment_date.value).toBeNull();
    expect(component.form.controls.reason.value).toBe('');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Editar fecha de pago');
    expect(text).toContain('Interés');
    expect(text).toContain('15 ene. 2025');
  });

  it('monta el calendario en body con mínimo el desembolso y máximo hoy', () => {
    const picker = fixture.debugElement.query(By.directive(DatePicker))
      .componentInstance as DatePicker;

    expect(picker.appendTo()).toBe('body');
    expect(picker.minDate()).toEqual(new Date(2025, 0, 1));
    expect(picker.maxDate()).toEqual(component.today);
  });

  it('no envía peticiones con los campos vacíos y marca los errores', async () => {
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('required')).toBeTrue();
    expect(component.form.controls.reason.hasError('required')).toBeTrue();
    expect(updateDateSpy).not.toHaveBeenCalled();
  });

  it('rechaza una fecha anterior al desembolso', async () => {
    component.form.controls.payment_date.setValue(new Date(2024, 11, 31));
    component.form.controls.reason.setValue('Corrección');
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('dateBeforeDisbursement')).toBeTrue();
    expect(updateDateSpy).not.toHaveBeenCalled();
  });

  it('rechaza una fecha futura', async () => {
    component.form.controls.payment_date.setValue(new Date(2099, 0, 1));
    component.form.controls.reason.setValue('Corrección');
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('dateAfterToday')).toBeTrue();
    expect(updateDateSpy).not.toHaveBeenCalled();
  });

  it('rechaza la misma fecha actual', async () => {
    component.form.controls.payment_date.setValue(new Date(2025, 0, 15));
    component.form.controls.reason.setValue('Corrección');
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('samePaymentDate')).toBeTrue();
    expect(updateDateSpy).not.toHaveBeenCalled();
  });

  it('rechaza un motivo con solo espacios', async () => {
    component.form.controls.payment_date.setValue(new Date(2025, 0, 20));
    component.form.controls.reason.setValue('   ');
    await component.onSubmit();

    expect(component.form.controls.reason.hasError('required')).toBeTrue();
    expect(updateDateSpy).not.toHaveBeenCalled();
  });

  it('envía la nueva fecha y el motivo recortado, y emite saved al guardar', async () => {
    const saved = jasmine.createSpy('saved');
    component.saved.subscribe(saved);
    component.form.controls.payment_date.setValue(new Date(2025, 0, 20));
    component.form.controls.reason.setValue('  Fecha mal registrada  ');

    await component.onSubmit();

    expect(updateDateSpy).toHaveBeenCalledWith('pago-1', {
      payment_date: '2025-01-20',
      reason: 'Fecha mal registrada',
    });
    expect(saved).toHaveBeenCalled();
    expect(component.formError()).toBeNull();
    expect(component.isSaving()).toBeFalse();
  });

  it('muestra el error del servidor y permite reintentar', async () => {
    updateDateSpy.and.rejectWith(new PaymentsError('El pago está anulado y no se puede editar.'));
    component.form.controls.payment_date.setValue(new Date(2025, 0, 20));
    component.form.controls.reason.setValue('Corrección');

    await component.onSubmit();
    fixture.detectChanges();

    expect(component.formError()).toBe('El pago está anulado y no se puede editar.');
    expect(fixture.nativeElement.textContent).toContain(
      'El pago está anulado y no se puede editar.',
    );
    expect(component.isSaving()).toBeFalse();
  });

  it('avisa cuando el pago cubre más de un periodo', async () => {
    fixture.componentRef.setInput('affectedPeriods', [
      makePeriod(),
      makePeriod({ period_index: 2, period_start: '2025-02-01', period_end: '2025-02-28' }),
    ]);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Este pago cubre 2 periodos');
    expect(text).toContain('El cambio de fecha afectará a todos los periodos cubiertos');
  });

  it('no muestra el aviso de pago compartido para un solo periodo', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Este pago cubre');
  });

  it('impide cerrar el diálogo mientras guarda', () => {
    component.isSaving.set(true);
    component.onVisibleChange(false);

    expect(component.visible()).toBeTrue();

    component.isSaving.set(false);
    component.onVisibleChange(false);
    expect(component.visible()).toBeFalse();
  });
});
