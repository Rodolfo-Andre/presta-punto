import { FormControl, Validators } from '@angular/forms';
import { canCloseDialog, isControlInvalid } from './dialog-state';

function requiredControl(): FormControl<string> {
  return new FormControl('', { nonNullable: true, validators: [Validators.required] });
}

describe('isControlInvalid', () => {
  it('no marca un control válido', () => {
    expect(isControlInvalid(new FormControl('hola'))).toBeFalse();
  });

  it('no marca un control inválido que aún no se tocó', () => {
    expect(isControlInvalid(requiredControl())).toBeFalse();
  });

  it('marca un control inválido después de tocarlo', () => {
    const control = requiredControl();
    control.markAsTouched();

    expect(isControlInvalid(control)).toBeTrue();
  });

  it('marca un control inválido después de modificarlo', () => {
    const control = requiredControl();
    control.markAsDirty();

    expect(isControlInvalid(control)).toBeTrue();
  });
});

describe('canCloseDialog', () => {
  it('permite cerrar cuando no se está guardando', () => {
    expect(canCloseDialog(false, false)).toBeTrue();
  });

  it('bloquea el cierre mientras se guarda', () => {
    expect(canCloseDialog(false, true)).toBeFalse();
  });

  it('permite abrir siempre', () => {
    expect(canCloseDialog(true, true)).toBeTrue();
  });
});
