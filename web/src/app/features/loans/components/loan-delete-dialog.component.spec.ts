import { registerLocaleData } from '@angular/common';
import localeEsPe from '@angular/common/locales/es-PE';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { makeLoan } from '../../payments/testing/payment.testing';
import { LoanDeleteDialogComponent } from './loan-delete-dialog.component';
import { LoansError, LoansService } from '../services/loans.service';

registerLocaleData(localeEsPe, 'es-PE');

describe('LoanDeleteDialogComponent', () => {
  let fixture: ComponentFixture<LoanDeleteDialogComponent>;
  let component: LoanDeleteDialogComponent;
  let softDeleteSpy: jasmine.Spy;

  beforeEach(async () => {
    softDeleteSpy = jasmine.createSpy('softDelete').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [LoanDeleteDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: LoansService, useValue: { softDelete: softDeleteSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoanDeleteDialogComponent);
    fixture.componentRef.setInput(
      'loan',
      makeLoan({ status: 'voided', financial_status: 'voided' }),
    );
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('describe el préstamo que se va a eliminar lógicamente', () => {
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Ana Torres');
    expect(text).toContain('conservará');
    expect(text).toContain('Motivo de eliminación');
  });

  it('no elimina sin motivo', async () => {
    await component.onSubmit();

    expect(component.reason.touched).toBeTrue();
    expect(component.isReasonInvalid()).toBeTrue();
    expect(softDeleteSpy).not.toHaveBeenCalled();
  });

  it('envía el motivo al servicio y avisa del éxito', async () => {
    const deleted: number[] = [];
    component.deleted.subscribe(() => deleted.push(1));
    component.reason.setValue('Registrado por error');

    await component.onSubmit();

    expect(softDeleteSpy).toHaveBeenCalledWith('prestamo-1', 'Registrado por error');
    expect(deleted).toEqual([1]);
    expect(component.isSaving()).toBeFalse();
  });

  it('muestra el mensaje del servicio cuando la eliminación falla', async () => {
    softDeleteSpy.and.rejectWith(new LoansError('Solo se puede eliminar un préstamo anulado.'));
    component.reason.setValue('Motivo');

    await component.onSubmit();

    expect(component.errorMessage()).toBe('Solo se puede eliminar un préstamo anulado.');
  });

  it('usa un mensaje genérico ante un error inesperado', async () => {
    softDeleteSpy.and.rejectWith(new Error('boom'));
    component.reason.setValue('Motivo');

    await component.onSubmit();

    expect(component.errorMessage()).toBe('No se pudo eliminar el préstamo. Inténtalo de nuevo.');
  });
});
