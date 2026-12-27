import { TestBed } from '@angular/core/testing';
import { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { CatalogsError, CatalogsService, translateCatalogsError } from './catalogs.service';

function postgrestError(code: string, message: string): PostgrestError {
  return new PostgrestError({ code, message, details: '', hint: '' });
}

describe('translateCatalogsError', () => {
  it('traduce el código duplicado', () => {
    expect(translateCatalogsError(postgrestError('23505', 'duplicate key'))).toBe(
      'Ya existe un catálogo con ese código para el tipo seleccionado.',
    );
  });

  it('traduce el código duplicado detectado por el trigger', () => {
    expect(
      translateCatalogsError(
        postgrestError('P0001', 'Ya existe un catálogo con ese código para el tipo seleccionado'),
      ),
    ).toBe('Ya existe un catálogo con ese código para el tipo seleccionado.');
  });

  it('traduce un tipo inexistente por clave foránea', () => {
    expect(translateCatalogsError(postgrestError('23503', 'foreign key'))).toBe(
      'El tipo de catálogo no es válido.',
    );
  });

  it('traduce la falta de permisos', () => {
    expect(translateCatalogsError(postgrestError('42501', 'permission denied'))).toBe(
      'No tienes permiso para realizar esta acción.',
    );
  });

  it('traduce el símbolo obligatorio', () => {
    expect(
      translateCatalogsError(postgrestError('P0001', 'El símbolo de la moneda es obligatorio')),
    ).toBe('El símbolo de la moneda es obligatorio.');
  });

  it('traduce el código ISO 4217', () => {
    expect(
      translateCatalogsError(
        postgrestError('P0001', 'El código de la moneda debe ser ISO 4217 de 3 letras'),
      ),
    ).toBe('El código de la moneda debe ser ISO 4217 de 3 letras.');
  });

  it('traduce la longitud del tipo de documento', () => {
    expect(
      translateCatalogsError(
        postgrestError('P0001', 'La longitud del tipo de documento debe estar entre 1 y 30'),
      ),
    ).toBe('La longitud del tipo de documento debe estar entre 1 y 30.');
  });

  it('traduce el bloqueo de desactivación en uso', () => {
    expect(
      translateCatalogsError(
        postgrestError(
          'P0001',
          'No se puede desactivar: el catálogo está en uso por 1 préstamos y 0 personas',
        ),
      ),
    ).toBe('No se puede desactivar: el catálogo está en uso.');
  });

  it('traduce los catálogos del sistema de solo lectura', () => {
    expect(
      translateCatalogsError(
        postgrestError('P0001', 'Los catálogos del sistema son de solo lectura (RN-24)'),
      ),
    ).toBe('Los catálogos del sistema son de solo lectura.');
  });

  it('traduce la inmutabilidad del tipo y el código', () => {
    expect(
      translateCatalogsError(
        postgrestError(
          'P0001',
          'El tipo, el código, el propietario y el origen del catálogo no se pueden modificar',
        ),
      ),
    ).toBe('El tipo y el código no se pueden modificar después del alta.');
  });

  it('traduce el tipo inactivo', () => {
    expect(
      translateCatalogsError(
        postgrestError('P0001', 'El tipo de catálogo está inactivo y no admite altas'),
      ),
    ).toBe('El tipo de catálogo está inactivo.');
  });

  it('traduce un código con formato inválido', () => {
    expect(
      translateCatalogsError(
        postgrestError(
          'P0001',
          'El código debe tener entre 2 y 40 caracteres: letras, números o guion bajo',
        ),
      ),
    ).toBe('El código no tiene un formato válido.');
  });

  it('usa un mensaje genérico para errores desconocidos', () => {
    expect(translateCatalogsError(postgrestError('XX000', 'internal error'))).toBe(
      'No se pudo guardar el catálogo. Inténtalo de nuevo.',
    );
  });
});

describe('CatalogsError', () => {
  it('conserva el mensaje para mostrarlo en la interfaz', () => {
    const error = new CatalogsError('Mensaje de prueba');

    expect(error.message).toBe('Mensaje de prueba');
    expect(error.name).toBe('CatalogsError');
  });
});

describe('CatalogsService', () => {
  it('ordena el listado por creación descendente con desempates estables', async () => {
    const query: Record<string, jasmine.Spy> = {};
    for (const name of ['select', 'order']) {
      query[name] = jasmine.createSpy(name).and.returnValue(query);
    }
    const from = jasmine.createSpy('from').and.returnValue(query);
    let orderCalls = 0;
    query['order'].and.callFake(() => {
      orderCalls += 1;
      return orderCalls < 5 ? query : Promise.resolve({ data: [], error: null });
    });
    TestBed.configureTestingModule({
      providers: [CatalogsService, { provide: SupabaseService, useValue: { client: { from } } }],
    });
    const service = TestBed.inject(CatalogsService);

    await service.list();

    expect(query['order'].calls.allArgs()).toEqual([
      ['created_at', { ascending: false }],
      ['type', { ascending: true }],
      ['sort_order', { ascending: true }],
      ['name', { ascending: true }],
      ['id', { ascending: true }],
    ]);
  });
});
