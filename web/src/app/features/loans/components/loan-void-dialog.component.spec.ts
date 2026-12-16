import { registerLocaleData } from '@angular/common';
import localeEsPe from '@angular/common/locales/es-PE';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Loan } from '../models/loan.model';
import { LoanVoidDialogComponent } from './loan-void-dialog.component';
import { LoansError, LoansService } from '../services/loans.service';

registerLocaleData(localeEsPe, 'es-PE');

function makeLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 'prestamo-1',
    person_id: 'persona-1',
    person_full_name: 'Ana Torres',
    amount: 100,
    interest_type_id: 'percentage',
    interest_type_catalog_type: 'interest_type',
    interest_type_code: 'percentage',
    interest_type_name: 'Porcentaje',
    interest_rate: 0,
    fixed_interest_amount: null,
    capital_outstanding: 100,
    interest_accrued: 0,
    interest_paid: 0,
    interest_refunded: 0,
    interest_recovered: 0,
    interest_prepaid: 0,
    interest_outstanding: 0,
    total_due: 100,
    paid_amount: 0,
    balance: 100,
    principal_recovered: 0,
    next_due_date: null,
    days_to_due: null,
    overdue_days: 0,
    overdue_since: null,
    disbursement_date: '2026-11-01',
    due_date: '2026-12-01',
    description: null,
    status: 'active',
    financial_status: 'current',
    currency_id: 'pen',
    currency_code: 'PEN',
    currency_name: 'Sol peruano',
    payment_modality_id: 'libre',
    payment_modality_code: 'free_payment',
    payment_modality_name: 'Pago libre',
    active_payments_count: 0,
    latest_active_payment_date: null,
    void_reason: null,
    voided_at: null,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

describe('LoanVoidDialogComponent', () => {
  let fixture: ComponentFixture<LoanVoidDialogComponent>;
  let component: LoanVoidDialogComponent;
  let voidSpy: jasmine.Spy;

  beforeEach(async () => {
    voidSpy = jasmine.createSpy('void').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [LoanVoidDialogComponent],
      providers: [provideNoopAnimations(), { provide: LoansService, useValue: { void: voidSpy } }],
    }).compileComponents();

    fixture = TestBed.createComponent(LoanVoidDialogComponent);
    fixture.componentRef.setInput('loan', makeLoan());
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('describe el préstamo que se va a anular', () => {
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Ana Torres');
    expect(text).toContain('conservará su historial');
  });

  it('no anula sin motivo', async () => {
    await component.onSubmit();

    expect(component.reason.touched).toBeTrue();
    expect(voidSpy).not.toHaveBeenCalled();
  });

  it('envía el motivo al servicio de anulación', async () => {
    component.reason.setValue('Registrado por error');

    await component.onSubmit();

    expect(voidSpy).toHaveBeenCalledWith('prestamo-1', 'Registrado por error');
    expect(component.isSaving()).toBeFalse();
  });

  it('muestra el mensaje del servicio cuando la anulación falla', async () => {
    voidSpy.and.rejectWith(new LoansError('No se puede anular: el préstamo tiene pagos vigentes.'));
    component.reason.setValue('Motivo');

    await component.onSubmit();

    expect(component.errorMessage()).toBe('No se puede anular: el préstamo tiene pagos vigentes.');
  });

  it('usa un mensaje genérico ante un error inesperado', async () => {
    voidSpy.and.rejectWith(new Error('boom'));
    component.reason.setValue('Motivo');

    await component.onSubmit();

    expect(component.errorMessage()).toBe('No se pudo anular el préstamo. Inténtalo de nuevo.');
  });
});
