import { matchErrorMessage, PERMISSION_ERROR_MESSAGE } from './postgrest-error';

const RULES = [
  ['ya existe', 'El registro ya existe.'],
  ['no existe', 'El registro no existe.'],
] as const;

describe('matchErrorMessage', () => {
  it('devuelve el mensaje de la primera regla que coincide', () => {
    expect(matchErrorMessage('ERROR: ya existe el código', RULES, 'Otro')).toBe(
      'El registro ya existe.',
    );
  });

  it('respeta el orden de las reglas', () => {
    expect(matchErrorMessage('ya existe y no existe', RULES, 'Otro')).toBe(
      'El registro ya existe.',
    );
  });

  it('devuelve el mensaje por defecto si ninguna regla coincide', () => {
    expect(matchErrorMessage('permiso denegado', RULES, 'Otro')).toBe('Otro');
  });

  it('devuelve el mensaje por defecto con una lista vacía', () => {
    expect(matchErrorMessage('cualquier cosa', [], 'Otro')).toBe('Otro');
  });
});

describe('PERMISSION_ERROR_MESSAGE', () => {
  it('describe la falta de permisos sin detalles internos', () => {
    expect(PERMISSION_ERROR_MESSAGE).toBe('No tienes permiso para realizar esta acción.');
  });
});
