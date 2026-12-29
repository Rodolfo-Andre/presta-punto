import { TestBed } from '@angular/core/testing';
import { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import {
  PeopleError,
  PeopleService,
  normalizePersonInput,
  sanitizeSearch,
  translatePeopleError,
} from './people.service';
import { PersonFilters, PersonInput } from '../models/person.model';

function postgrestError(code: string, message: string): PostgrestError {
  return new PostgrestError({ code, message, details: '', hint: '' });
}

describe('sanitizeSearch', () => {
  it('recorta y elimina los caracteres que rompen la sintaxis de PostgREST', () => {
    expect(sanitizeSearch('  Ana, (Pérez)*  ')).toBe('Ana Pérez');
  });

  it('conserva los caracteres válidos de un teléfono', () => {
    expect(sanitizeSearch('+51 999-888')).toBe('+51 999-888');
  });

  it('limita la búsqueda a 80 caracteres', () => {
    expect(sanitizeSearch('a'.repeat(120)).length).toBe(80);
  });

  it('elimina los comodines de ilike', () => {
    expect(sanitizeSearch('%Ana_')).toBe('Ana');
  });

  it('elimina las comillas que rompen la sintaxis de PostgREST', () => {
    expect(sanitizeSearch('Ana "Pérez"')).toBe('Ana Pérez');
  });
});

describe('normalizePersonInput', () => {
  it('convierte los textos vacíos en null y recorta los nombres', () => {
    const input: PersonInput = {
      first_name: '  Ana ',
      last_name: ' Pérez  ',
      document_type_id: 'tipo-1',
      document_number: '   ',
      phone: '',
      email: '  ana@example.test ',
      address: '',
      notes: '  ',
    };

    expect(normalizePersonInput(input)).toEqual({
      first_name: 'Ana',
      last_name: 'Pérez',
      document_type_id: 'tipo-1',
      document_number: null,
      phone: null,
      email: 'ana@example.test',
      address: null,
      notes: null,
    });
  });
});

describe('translatePeopleError', () => {
  it('traduce el documento duplicado sin exponer el número', () => {
    const message = translatePeopleError(postgrestError('23505', 'duplicate key'));

    expect(message).toBe('Ya existe una persona con ese documento.');
    expect(message).not.toContain('12345678');
  });

  it('traduce el error de formato de email', () => {
    expect(
      translatePeopleError(
        postgrestError('23514', 'violates check constraint "people_email_format"'),
      ),
    ).toBe('El correo electrónico no tiene un formato válido.');
  });

  it('traduce el bloqueo por saldo pendiente', () => {
    expect(
      translatePeopleError(
        postgrestError(
          'P0001',
          'No se puede dar de baja una persona con préstamos activos con saldo pendiente (RN-15)',
        ),
      ),
    ).toBe('No se puede dar de baja: la persona tiene préstamos activos con saldo pendiente.');
  });

  it('usa un mensaje genérico para errores desconocidos', () => {
    expect(translatePeopleError(postgrestError('XX000', 'internal error'))).toBe(
      'No se pudo guardar la persona. Inténtalo de nuevo.',
    );
  });
});

describe('PeopleError', () => {
  it('conserva el mensaje para mostrarlo en la interfaz', () => {
    const error = new PeopleError('Mensaje de prueba');

    expect(error.message).toBe('Mensaje de prueba');
    expect(error.name).toBe('PeopleError');
  });
});

describe('PeopleService', () => {
  function setup() {
    const range = jasmine.createSpy('range').and.resolveTo({ data: [], error: null, count: 0 });
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'is', 'not', 'or', 'ilike', 'order']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    query['range'] = range;
    const from = jasmine.createSpy('from').and.returnValue(query);
    TestBed.configureTestingModule({
      providers: [PeopleService, { provide: SupabaseService, useValue: { client: { from } } }],
    });
    const service = TestBed.inject(PeopleService);

    return { service, query, range };
  }

  it('ordena el listado por creación descendente con desempates estables', async () => {
    const { service, query, range } = setup();
    const filters: PersonFilters = { search: '', statuses: ['active'], page: 1, pageSize: 10 };

    await service.list(filters);

    expect(query['is']).toHaveBeenCalledWith('deleted_at', null);
    expect(query['order'].calls.allArgs()).toEqual([
      ['created_at', { ascending: false }],
      ['last_name', { ascending: true }],
      ['first_name', { ascending: true }],
      ['id', { ascending: true }],
    ]);
    expect(range).toHaveBeenCalledWith(0, 9);
  });

  it('consulta solo personas dadas de baja cuando se selecciona «Dadas de baja»', async () => {
    const { service, query } = setup();

    await service.list({ search: '', statuses: ['inactive'], page: 1, pageSize: 10 });

    expect(query['not']).toHaveBeenCalledWith('deleted_at', 'is', null);
    expect(query['is']).not.toHaveBeenCalled();
  });

  it('no filtra por estado cuando se eligen ambos o ninguno', async () => {
    const first = setup();
    await first.service.list({
      search: '',
      statuses: ['active', 'inactive'],
      page: 1,
      pageSize: 10,
    });
    expect(first.query['is']).not.toHaveBeenCalled();
    expect(first.query['not']).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const second = setup();
    await second.service.list({ search: '', statuses: [], page: 1, pageSize: 10 });
    expect(second.query['is']).not.toHaveBeenCalled();
    expect(second.query['not']).not.toHaveBeenCalled();
  });
});
