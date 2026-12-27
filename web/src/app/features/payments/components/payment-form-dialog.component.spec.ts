import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { DatePicker } from 'primeng/datepicker';
import { PaymentFormDialogComponent } from './payment-form-dialog.component';
import { makeLoan } from '../testing/payment.testing';
import { PaymentFormPrefill } from '../models/payment.model';
import { PaymentsService } from '../services/payments.service';

const PAYMENT_TYPES = [
  { id: 'tipo-capital', code: 'capital' as const, name: 'Capital' },
  { id: 'tipo-interes', code: 'interest' as const, name: 'Interés' },
];

describe('PaymentFormDialogComponent', () => {
  let fixture: ComponentFixture<PaymentFormDialogComponent>;
  let component: PaymentFormDialogComponent;
  let registerSpy: jasmine.Spy;
  let listTypesSpy: jasmine.Spy;

  beforeEach(async () => {
    registerSpy = jasmine.createSpy('register').and.resolveTo();
    listTypesSpy = jasmine.createSpy('listPaymentTypes').and.resolveTo(PAYMENT_TYPES);

    await TestBed.configureTestingModule({
      imports: [PaymentFormDialogComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: PaymentsService,
          useValue: { register: registerSpy, listPaymentTypes: listTypesSpy },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PaymentFormDialogComponent);
    fixture.componentRef.setInput(
      'loan',
      makeLoan({ capital_outstanding: 100, interest_outstanding: 30, balance: 130 }),
    );
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('carga los tipos de pago al abrir el diálogo', () => {
    expect(listTypesSpy).toHaveBeenCalled();
    expect(component.paymentTypes().length).toBe(2);
  });

  it('inicia con la fecha de hoy y sin error de fecha', () => {
    expect(component.form.controls.payment_date.value).toEqual(component.today);
    expect(component.form.controls.payment_date.hasError('dateAfterToday')).toBeFalse();
  });

  it('abre el calendario al pulsar el campo de fecha y lo deja al botón', () => {
    const showOverlay = jasmine.createSpy('showOverlay');
    const picker = { showOverlay } as unknown as DatePicker;
    const input = fixture.nativeElement.querySelector('#payment_date') as HTMLInputElement;

    component.openDateOnClick({ target: input } as unknown as MouseEvent, picker);
    expect(showOverlay).toHaveBeenCalled();

    showOverlay.calls.reset();
    component.openDateOnClick(
      { target: document.createElement('button') } as unknown as MouseEvent,
      picker,
    );
    expect(showOverlay).not.toHaveBeenCalled();
  });

  it('monta el calendario en body para no generar scroll dentro del diálogo', () => {
    const picker = fixture.debugElement.query(By.directive(DatePicker))
      .componentInstance as DatePicker;

    expect(picker.appendTo()).toBe('body');
  });

  it('no registra el pago sin tipo', async () => {
    component.form.controls.amount.setValue(40);
    await component.onSubmit();

    expect(component.form.controls.payment_type_id.hasError('required')).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('no registra el pago si el monto está vacío', async () => {
    component.form.controls.payment_type_id.setValue('tipo-capital');
    await component.onSubmit();

    expect(component.form.invalid).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('no registra un monto mayor al disponible del tipo', async () => {
    component.form.controls.payment_type_id.setValue('tipo-capital');
    component.form.controls.amount.setValue(150);
    await component.onSubmit();

    expect(component.form.controls.amount.hasError('amountAboveAvailable')).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('permite adelantar interés sin tope mientras haya capital pendiente (RN-07 v4)', () => {
    component.form.controls.amount.setValue(50);
    expect(component.form.controls.amount.valid).toBeTrue();

    component.form.controls.payment_type_id.setValue('tipo-interes');

    expect(component.interestUnlimited()).toBeTrue();
    expect(component.form.controls.amount.hasError('amountAboveAvailable')).toBeFalse();
    expect(component.form.controls.amount.valid).toBeTrue();
  });

  it('no registra una fecha anterior al desembolso', async () => {
    component.form.controls.payment_type_id.setValue('tipo-capital');
    component.form.controls.amount.setValue(50);
    component.form.controls.payment_date.setValue(new Date(2026, 9, 31));
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('dateBeforeDisbursement')).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('registra un pago válido con el tipo y las notas recortadas', async () => {
    component.form.controls.amount.setValue(40);
    component.form.controls.payment_date.setValue(new Date(2026, 11, 2));
    component.form.controls.payment_type_id.setValue('tipo-capital');
    component.form.controls.notes.setValue('  Pago parcial  ');

    await component.onSubmit();

    expect(registerSpy).toHaveBeenCalledWith('prestamo-1', {
      amount: 40,
      payment_date: '2026-12-02',
      payment_type_id: 'tipo-capital',
      notes: 'Pago parcial',
    });
  });

  it('no registra un pago con fecha futura (RN-38)', async () => {
    component.form.controls.payment_type_id.setValue('tipo-capital');
    component.form.controls.amount.setValue(50);
    component.form.controls.payment_date.setValue(new Date(2030, 0, 1));
    await component.onSubmit();

    expect(component.form.controls.payment_date.hasError('dateAfterToday')).toBeTrue();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('precarga tipo, monto y notas y deja todos los campos editables', async () => {
    const created = await createWithPrefill({
      payment_type_code: 'interest',
      amount: 30,
      notes: 'Pago de interés del periodo 1',
    });

    expect(created.component.form.controls.payment_type_id.value).toBe('tipo-interes');
    expect(created.component.form.controls.amount.value).toBe(30);
    expect(created.component.form.controls.notes.value).toBe('Pago de interés del periodo 1');
    expect(created.component.form.controls.payment_date.value).toEqual(created.component.today);
    expect(created.component.form.controls.payment_type_id.enabled).toBeTrue();

    created.component.form.controls.payment_type_id.setValue('tipo-capital');
    expect(created.component.selectedTypeCode()).toBe('capital');
    expect(created.component.form.controls.amount.enabled).toBeTrue();
    expect(created.component.form.controls.payment_date.enabled).toBeTrue();
    expect(created.component.form.controls.notes.enabled).toBeTrue();
  });

  it('registra el pago precargado después de editar monto y fecha', async () => {
    const created = await createWithPrefill({
      payment_type_code: 'interest',
      amount: 30,
      notes: 'Pago de interés del periodo 1',
    });

    created.component.form.controls.amount.setValue(10);
    created.component.form.controls.payment_date.setValue(new Date(2026, 11, 2));
    await created.component.onSubmit();

    expect(registerSpy).toHaveBeenCalledWith('prestamo-1', {
      amount: 10,
      payment_date: '2026-12-02',
      payment_type_id: 'tipo-interes',
      notes: 'Pago de interés del periodo 1',
    });
  });

  it('mantiene el pago parcial dentro del interés pendiente sin capital', async () => {
    const created = await createWithPrefill({
      payment_type_code: 'interest',
      amount: 30,
      notes: 'Pago de interés del periodo 1',
    });

    created.component.form.controls.amount.setValue(10);
    expect(created.component.form.controls.amount.valid).toBeTrue();

    created.component.form.controls.amount.setValue(31);
    expect(created.component.form.controls.amount.hasError('amountAboveAvailable')).toBeTrue();
  });

  it('muestra un error si el tipo precargado no está disponible', async () => {
    listTypesSpy.and.resolveTo([{ id: 'tipo-capital', code: 'capital' as const, name: 'Capital' }]);

    const created = await createWithPrefill({
      payment_type_code: 'interest',
      amount: 30,
      notes: 'Pago de interés del periodo 1',
    });

    expect(created.component.formError()).toBe('El tipo de pago de interés no está disponible.');
    expect(created.component.form.controls.amount.value).toBe(30);
  });

  async function createWithPrefill(prefill: PaymentFormPrefill): Promise<{
    fixture: ComponentFixture<PaymentFormDialogComponent>;
    component: PaymentFormDialogComponent;
  }> {
    const prefillFixture = TestBed.createComponent(PaymentFormDialogComponent);
    prefillFixture.componentRef.setInput(
      'loan',
      makeLoan({
        capital_outstanding: 0,
        interest_outstanding: 30,
        balance: 30,
      }),
    );
    prefillFixture.componentRef.setInput('prefill', prefill);
    prefillFixture.detectChanges();
    await prefillFixture.whenStable();
    prefillFixture.detectChanges();

    return { fixture: prefillFixture, component: prefillFixture.componentInstance };
  }
});
