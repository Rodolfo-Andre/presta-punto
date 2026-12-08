import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReasonDialogBase } from './reason-dialog.base';

@Component({ template: '' })
class TestReasonDialog extends ReasonDialogBase {
  submitted: string[] = [];
  succeeded = 0;
  failure: unknown = null;

  protected async submit(reason: string): Promise<void> {
    if (this.failure) {
      throw this.failure;
    }
    this.submitted.push(reason);
  }

  protected onSuccess(): void {
    this.succeeded += 1;
  }

  protected resolveError(): string {
    return 'No se pudo completar la operación.';
  }
}

describe('ReasonDialogBase', () => {
  let fixture: ComponentFixture<TestReasonDialog>;
  let dialog: TestReasonDialog;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TestReasonDialog] }).compileComponents();

    fixture = TestBed.createComponent(TestReasonDialog);
    dialog = fixture.componentInstance;
  });

  it('empieza visible y sin errores', () => {
    expect(dialog.visible()).toBeTrue();
    expect(dialog.isSaving()).toBeFalse();
    expect(dialog.errorMessage()).toBeNull();
  });

  it('no envía nada si el motivo está vacío y lo marca como tocado', async () => {
    await dialog.onSubmit();

    expect(dialog.reason.touched).toBeTrue();
    expect(dialog.submitted).toEqual([]);
    expect(dialog.isSaving()).toBeFalse();
  });

  it('envía el motivo y ejecuta el éxito', async () => {
    dialog.reason.setValue('Registrado por error');

    await dialog.onSubmit();

    expect(dialog.submitted).toEqual(['Registrado por error']);
    expect(dialog.succeeded).toBe(1);
    expect(dialog.isSaving()).toBeFalse();
    expect(dialog.errorMessage()).toBeNull();
  });

  it('muestra el mensaje de error y deja de guardar si falla', async () => {
    dialog.reason.setValue('Motivo');
    dialog.failure = new Error('fallo');

    await dialog.onSubmit();

    expect(dialog.errorMessage()).toBe('No se pudo completar la operación.');
    expect(dialog.isSaving()).toBeFalse();
    expect(dialog.succeeded).toBe(0);
  });

  it('limpia el error al cambiar el motivo', async () => {
    dialog.reason.setValue('Motivo');
    dialog.failure = new Error('fallo');
    await dialog.onSubmit();
    expect(dialog.errorMessage()).not.toBeNull();

    dialog.reason.setValue('Otro motivo');

    expect(dialog.errorMessage()).toBeNull();
  });

  it('detecta si el motivo es inválido y ya se tocó', () => {
    expect(dialog.isReasonInvalid()).toBeFalse();

    dialog.reason.markAsTouched();

    expect(dialog.isReasonInvalid()).toBeTrue();
  });

  it('no cierra el diálogo mientras se guarda', () => {
    dialog.isSaving.set(true);

    dialog.onVisibleChange(false);

    expect(dialog.visible()).toBeTrue();
  });

  it('cierra el diálogo cuando no se está guardando', () => {
    dialog.onVisibleChange(false);

    expect(dialog.visible()).toBeFalse();
  });
});
