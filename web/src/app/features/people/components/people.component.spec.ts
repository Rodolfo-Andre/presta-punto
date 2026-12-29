import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Person } from '../models/person.model';
import { PeopleService } from '../services/people.service';
import { PeopleComponent } from './people.component';

function makePerson(overrides: Partial<Person> = {}): Person {
  return {
    id: 'per-1',
    first_name: 'Ana',
    last_name: 'Pérez',
    document_type_id: null,
    document_number: '12345678',
    phone: '999888777',
    email: 'ana@example.test',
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

describe('PeopleComponent', () => {
  let fixture: ComponentFixture<PeopleComponent>;
  let component: PeopleComponent;
  let listSpy: jasmine.Spy;

  beforeEach(async () => {
    listSpy = jasmine.createSpy('list').and.resolveTo({ rows: [], total: 0 });

    await TestBed.configureTestingModule({
      imports: [PeopleComponent],
      providers: [provideNoopAnimations(), { provide: PeopleService, useValue: { list: listSpy } }],
    }).compileComponents();

    fixture = TestBed.createComponent(PeopleComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('inicia con el estado en «Activas», placeholder «Todas» al vaciarlo y consulta solo activas', () => {
    expect(component.statusControl.value).toEqual(['active']);
    expect(component.status()).toEqual(['active']);
    expect(component.hasFilters()).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Activas');
    expect(fixture.nativeElement.textContent).not.toContain('Todas');
    expect(listSpy).toHaveBeenCalledWith({
      search: '',
      statuses: ['active'],
      page: 1,
      pageSize: 10,
    });

    component.statusControl.setValue([]);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Todas');
  });

  it('consulta con los estados seleccionados y vuelve a la página 1', async () => {
    component.page.set(2);
    listSpy.calls.reset();

    component.statusControl.setValue(['active', 'inactive']);
    await fixture.whenStable();

    expect(component.status()).toEqual(['active', 'inactive']);
    expect(component.page()).toBe(1);
    expect(listSpy).toHaveBeenCalledWith({
      search: '',
      statuses: ['active', 'inactive'],
      page: 1,
      pageSize: 10,
    });
  });

  it('considera filtros activos al buscar, quitar el estado por defecto o vaciar el estado', () => {
    expect(component.emptyMessage()).toBe('Aún no hay personas registradas.');

    component.statusControl.setValue(['inactive']);
    expect(component.hasFilters()).toBeTrue();
    expect(component.emptyMessage()).toBe('No se encontraron personas con esos filtros.');

    component.statusControl.setValue([]);
    expect(component.hasFilters()).toBeTrue();

    component.statusControl.setValue(['active']);
    component.searchTerm.set('ana');
    expect(component.hasFilters()).toBeTrue();
  });

  it('limpia los filtros dejando «Activas» y la página 1', async () => {
    component.statusControl.setValue(['active', 'inactive']);
    component.page.set(3);
    await fixture.whenStable();
    listSpy.calls.reset();

    component.clearFilters();
    await fixture.whenStable();

    expect(component.searchControl.value).toBe('');
    expect(component.statusControl.value).toEqual(['active']);
    expect(component.status()).toEqual(['active']);
    expect(component.page()).toBe(1);
    expect(listSpy).toHaveBeenCalledWith({
      search: '',
      statuses: ['active'],
      page: 1,
      pageSize: 10,
    });
  });

  it('aplica la búsqueda tras el debounce y reinicia la página', fakeAsync(() => {
    component.page.set(2);
    listSpy.calls.reset();

    component.searchControl.setValue('ana');
    tick(299);
    expect(listSpy).not.toHaveBeenCalled();

    tick(1);
    expect(component.searchTerm()).toBe('ana');
    expect(component.page()).toBe(1);
    expect(listSpy).toHaveBeenCalledWith({
      search: 'ana',
      statuses: ['active'],
      page: 1,
      pageSize: 10,
    });
  }));

  it('retrocede de página al dar de baja la última fila activa de una página posterior', async () => {
    component.rows.set([makePerson()]);
    component.page.set(2);
    listSpy.calls.reset();

    component.onDeactivated();
    await fixture.whenStable();

    expect(component.page()).toBe(1);
    expect(listSpy).toHaveBeenCalledWith({
      search: '',
      statuses: ['active'],
      page: 1,
      pageSize: 10,
    });
  });

  it('mantiene la página al dar de baja una fila si no es la última activa', async () => {
    component.rows.set([makePerson(), makePerson({ id: 'per-2', first_name: 'Luis' })]);
    component.page.set(2);
    listSpy.calls.reset();

    component.onDeactivated();
    await fixture.whenStable();

    expect(component.page()).toBe(2);
  });
});
