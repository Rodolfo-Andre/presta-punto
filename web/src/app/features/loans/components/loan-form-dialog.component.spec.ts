import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { LoanFormDialogComponent } from './loan-form-dialog.component';
import { LoansService } from '../services/loans.service';

describe('LoanFormDialogComponent', () => {
  let fixture: ComponentFixture<LoanFormDialogComponent>;
  let component: LoanFormDialogComponent;
  let createSpy: jasmine.Spy;

  beforeEach(async () => {
    createSpy = jasmine.createSpy('create').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [LoanFormDialogComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: LoansService,
          useValue: {
            create: createSpy,
            update: jasmine.createSpy('update').and.resolveTo(),
            listPeople: jasmine
              .createSpy('listPeople')
              .and.resolveTo([
                { id: 'person-1', first_name: 'Ana', last_name: 'Torres', document_number: '1' },
                { id: 'person-2', first_name: 'Beto', last_name: 'Ramos', document_number: '2' },
              ]),
            listCurrencies: jasmine
              .createSpy('listCurrencies')
              .and.resolveTo([{ id: 'pen', code: 'PEN', name: 'Sol peruano' }]),
            listPaymentModalities: jasmine
              .createSpy('listPaymentModalities')
              .and.resolveTo([{ id: 'free', code: 'free_payment', name: 'Pago libre' }]),
            listInterestTypes: jasmine.createSpy('listInterestTypes').and.resolveTo([
              { id: 'percentage', code: 'percentage', name: 'Porcentaje' },
              { id: 'fixed_amount', code: 'fixed_amount', name: 'Monto fijo' },
            ]),
            listBeneficiaries: jasmine.createSpy('listBeneficiaries').and.resolveTo([]),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoanFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('crea el formulario al inicializar (regresión de takeUntilDestroyed)', () => {
    expect(component.form).toBeDefined();
    expect(component.form.controls.currency_id.value).toBe('pen');
  });

  it('no envía el préstamo si el formulario está vacío', async () => {
    await component.onSubmit();

    expect(component.form.invalid).toBeTrue();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('alterna la tasa y el monto fijo según el tipo de interés', () => {
    component.form.controls.interest_type_id.setValue('fixed_amount');
    expect(component.isFixedInterest()).toBeTrue();
    expect(component.form.controls.fixed_interest_amount.hasError('required')).toBeTrue();
    expect(component.form.controls.interest_rate.valid).toBeTrue();

    component.form.controls.interest_type_id.setValue('percentage');
    expect(component.isFixedInterest()).toBeFalse();
    expect(component.form.controls.interest_rate.hasError('required')).toBeTrue();
    expect(component.form.controls.fixed_interest_amount.valid).toBeTrue();
  });

  it('envía solo el monto fijo y sin fecha límite cuando corresponde (RN-25)', async () => {
    component.form.patchValue({
      person_id: 'person-1',
      amount: 1000,
      interest_type_id: 'fixed_amount',
      fixed_interest_amount: 60,
      interest_rate: 10,
      disbursement_date: new Date(),
      due_date: null,
      payment_modality_id: 'free',
    });
    component.addBeneficiary('person-2', 1000);

    await component.onSubmit();

    expect(createSpy).toHaveBeenCalledTimes(1);
    const payload = createSpy.calls.mostRecent().args[0] as Record<string, unknown>;
    expect(payload['fixed_interest_amount']).toBe(60);
    expect(payload['interest_rate']).toBeNull();
    expect(payload['due_date']).toBeNull();
    expect(payload['beneficiaries']).toEqual([{ person_id: 'person-2', amount: 1000 }]);
  });

  it('acepta guardar un préstamo sin beneficiarios (RN-41 v3)', async () => {
    component.form.patchValue({
      person_id: 'person-1',
      amount: 1000,
      disbursement_date: new Date(),
      payment_modality_id: 'free',
    });
    component.form.controls.interest_type_id.setValue('percentage');
    component.form.controls.interest_rate.setValue(10);

    await component.onSubmit();

    expect(createSpy).toHaveBeenCalledTimes(1);
    const payload = createSpy.calls.mostRecent().args[0] as Record<string, unknown>;
    expect(payload['beneficiaries']).toEqual([]);
  });

  it('agrega y quita filas de beneficiarios hasta dejarla vacía', () => {
    expect(component.beneficiaries.length).toBe(0);

    component.addBeneficiary();
    expect(component.beneficiaries.length).toBe(1);

    component.addBeneficiary();
    expect(component.beneficiaries.length).toBe(2);

    component.removeBeneficiary(0);
    expect(component.beneficiaries.length).toBe(1);

    component.removeBeneficiary(0);
    expect(component.beneficiaries.length).toBe(0);
  });

  it('bloquea el guardado mientras el reparto no suma el capital (RN-41)', async () => {
    component.form.patchValue({
      person_id: 'person-1',
      amount: 1000,
      disbursement_date: new Date(),
      payment_modality_id: 'free',
    });
    component.form.controls.interest_type_id.setValue('percentage');
    component.form.controls.interest_rate.setValue(10);
    component.addBeneficiary('person-2', 900);

    await component.onSubmit();

    expect(component.form.hasError('beneficiariesMismatch')).toBeTrue();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('explica que los beneficiarios aportan el capital (spec 014)', () => {
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('aportan el capital del préstamo');
    expect(text).toContain('Sin beneficiarios: el capital lo aporta el prestamista.');
    expect(text).not.toContain('corresponde al deudor');
  });
});
