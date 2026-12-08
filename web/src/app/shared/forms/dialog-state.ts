import { AbstractControl } from '@angular/forms';

/** El control es inválido y el usuario ya lo tocó: es el momento de mostrar el error. */
export function isControlInvalid(control: AbstractControl): boolean {
  return control.invalid && (control.dirty || control.touched);
}

/** Un diálogo que está guardando no se puede cerrar para no perder la operación. */
export function canCloseDialog(next: boolean, isSaving: boolean): boolean {
  return next || !isSaving;
}
