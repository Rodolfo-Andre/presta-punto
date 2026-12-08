import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { requiredTrimmed } from '../../core/forms/validators';
import { canCloseDialog, isControlInvalid } from './dialog-state';

/**
 * Estado y validación de los diálogos que piden un motivo obligatorio.
 * Cada funcionalidad aporta la llamada al servicio y el mensaje de error.
 */
export abstract class ReasonDialogBase {
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [requiredTrimmed],
  });

  constructor() {
    this.reason.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.errorMessage()) {
        this.errorMessage.set(null);
      }
    });
  }

  isReasonInvalid(): boolean {
    return isControlInvalid(this.reason);
  }

  onVisibleChange(value: boolean): void {
    if (canCloseDialog(value, this.isSaving())) {
      this.visible.set(value);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.reason.invalid) {
      this.reason.markAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);

    try {
      await this.submit(this.reason.value);
      this.onSuccess();
    } catch (error) {
      this.errorMessage.set(this.resolveError(error));
    } finally {
      this.isSaving.set(false);
    }
  }

  protected abstract submit(reason: string): Promise<void>;
  protected abstract onSuccess(): void;
  protected abstract resolveError(error: unknown): string;
}
