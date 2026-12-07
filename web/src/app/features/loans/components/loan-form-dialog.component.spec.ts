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
              ]),
            listCurrencies: jasmine
              .createSpy('listCurrencies')
              .and.resolveTo([{ id: 'pen', code: 'PEN', name: 'Sol peruano' }]),
            listPaymentModalities: jasmine
              .createSpy('listPaymentModalities')
              .and.resolveTo([{ id: 'free', code: 'FREE', name: 'Pago libre' }]),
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
});
