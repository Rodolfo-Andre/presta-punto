import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Person } from '../models/person.model';
import { PersonDeactivateDialogComponent } from './person-deactivate-dialog.component';
import { PeopleError, PeopleService } from '../services/people.service';

function makePerson(overrides: Partial<Person> = {}): Person {
  return {
    id: 'persona-1',
    first_name: 'Ana',
    last_name: 'Torres',
    document_type_id: 'dni',
    document_number: '12345678',
    phone: null,
    email: null,
    address: null,
    notes: null,
    is_active: true,
    deleted_at: null,
    deleted_reason: null,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

describe('PersonDeactivateDialogComponent', () => {
  let fixture: ComponentFixture<PersonDeactivateDialogComponent>;
  let component: PersonDeactivateDialogComponent;
  let deactivateSpy: jasmine.Spy;

  beforeEach(async () => {
    deactivateSpy = jasmine.createSpy('deactivate').and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [PersonDeactivateDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PeopleService, useValue: { deactivate: deactivateSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PersonDeactivateDialogComponent);
    fixture.componentRef.setInput('person', makePerson());
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('describe la persona que se va a dar de baja', () => {
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Ana Torres');
    expect(text).toContain('conservará');
  });

  it('no da de baja sin motivo', async () => {
    await component.onSubmit();

    expect(component.reason.touched).toBeTrue();
    expect(deactivateSpy).not.toHaveBeenCalled();
  });

  it('envía el motivo al servicio de bajas', async () => {
    component.reason.setValue('Solicitud de la persona');

    await component.onSubmit();

    expect(deactivateSpy).toHaveBeenCalledWith('persona-1', 'Solicitud de la persona');
    expect(component.isSaving()).toBeFalse();
  });

  it('muestra el mensaje del servicio cuando la baja falla', async () => {
    deactivateSpy.and.rejectWith(
      new PeopleError('No se puede dar de baja: la persona tiene préstamos activos.'),
    );
    component.reason.setValue('Motivo');

    await component.onSubmit();

    expect(component.errorMessage()).toBe(
      'No se puede dar de baja: la persona tiene préstamos activos.',
    );
  });

  it('usa un mensaje genérico ante un error inesperado', async () => {
    deactivateSpy.and.rejectWith(new Error('boom'));
    component.reason.setValue('Motivo');

    await component.onSubmit();

    expect(component.errorMessage()).toBe(
      'No se pudo dar de baja a la persona. Inténtalo de nuevo.',
    );
  });
});
