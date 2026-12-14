import {
  matchErrorMessage,
  PERMISSION_ERROR_MESSAGE,
  stripRuleReferences,
} from './postgrest-error';

const RULES = [
  ['ya existe', 'El registro ya existe.'],
  ['no existe', 'El registro no existe.'],
  ['RN-14', 'No se puede anular: el préstamo tiene pagos.'],
] as const;

describe('stripRuleReferences', () => {
  it('quita la referencia entre paréntesis', () => {
    expect(stripRuleReferences('El deudor no puede ser beneficiario (RN-42).')).toBe(
      'El deudor no puede ser beneficiario.',
    );
  });

  it('quita la referencia sin paréntesis', () => {
    expect(stripRuleReferences('La fecha de desembolso no puede ser futura RN-19.')).toBe(
      'La fecha de desembolso no puede ser futura.',
    );
  });

  it('quita la referencia con espacio antes del paréntesis', () => {
    expect(stripRuleReferences('El monto no puede superar el saldo  (RN-07)')).toBe(
      'El monto no puede superar el saldo',
    );
  });

  it('deja intacto un mensaje sin referencias', () => {
    expect(stripRuleReferences('El registro ya existe.')).toBe('El registro ya existe.');
  });

  it('devuelve una cadena vacía para un mensaje vacío', () => {
    expect(stripRuleReferences('')).toBe('');
  });
});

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

  it('sanea las referencias del mensaje de la regla', () => {
    expect(matchErrorMessage('Un préstamo solo se anula sin pagos (RN-14)', RULES, 'Otro')).toBe(
      'No se puede anular: el préstamo tiene pagos.',
    );
  });

  it('sanea las referencias del mensaje por defecto', () => {
    expect(matchErrorMessage('otra cosa', RULES, 'Inténtalo de nuevo (RN-99).')).toBe(
      'Inténtalo de nuevo.',
    );
  });
});

describe('PERMISSION_ERROR_MESSAGE', () => {
  it('describe la falta de permisos sin detalles internos', () => {
    expect(PERMISSION_ERROR_MESSAGE).toBe('No tienes permiso para realizar esta acción.');
  });
});
