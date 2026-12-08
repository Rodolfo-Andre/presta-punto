import { trimToNull } from './text';

describe('trimToNull', () => {
  it('recorta los espacios de los extremos', () => {
    expect(trimToNull('  hola  ')).toBe('hola');
  });

  it('convierte el texto vacío o solo con espacios en null', () => {
    expect(trimToNull('')).toBeNull();
    expect(trimToNull('   ')).toBeNull();
  });

  it('convierte null y undefined en null', () => {
    expect(trimToNull(null)).toBeNull();
    expect(trimToNull(undefined)).toBeNull();
  });
});
