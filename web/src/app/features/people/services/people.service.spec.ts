import { PostgrestError } from '@supabase/supabase-js';
import {
  PeopleError,
  normalizePersonInput,
  sanitizeSearch,
  translatePeopleError,
} from './people.service';
import { PersonInput } from '../models/person.model';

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
