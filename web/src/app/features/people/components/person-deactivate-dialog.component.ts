import { Component, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { Person } from '../models/person.model';
import { requiredTrimmed } from '../validators/person-form.validators';
import { PeopleError, PeopleService } from '../services/people.service';

@Component({
  selector: 'app-person-deactivate-dialog',
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, MessageModule, TextareaModule],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (onHide)="closed.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closable]="!isSaving()"
      [closeOnEscape]="!isSaving()"
      styleClass="app-dialog-xs"
      header="Dar de baja a la persona"
    >
      <div class="app-form-stack">
        <p class="text-sm app-text">
          Vas a dar de baja a
          <strong>{{ person().first_name }} {{ person().last_name }}</strong
          >. La persona dejará de aparecer en el listado, pero su historial se conservará.
        </p>

        @if (errorMessage()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ errorMessage() }}
          </p-message>
        }

        <div class="app-field">
          <label for="deleted_reason" class="app-label">
            Motivo de la baja
          </label>
          <textarea
            id="deleted_reason"
            pTextarea
            [formControl]="reason"
            rows="3"
            class="w-full"
            placeholder="Explica el motivo de la baja"
            [invalid]="isReasonInvalid()"
            [attr.aria-invalid]="isReasonInvalid()"
            [attr.aria-describedby]="isReasonInvalid() ? 'deleted_reason-error' : null"
          ></textarea>
          @if (isReasonInvalid()) {
            <small id="deleted_reason-error" class="app-error" aria-live="polite">
              El motivo es obligatorio.
            </small>
          }
        </div>
      </div>

      <ng-template #footer>
        <div class="flex justify-end gap-2">
          <p-button
            label="Cancelar"
            severity="secondary"
            [outlined]="true"
            [disabled]="isSaving()"
            (onClick)="onVisibleChange(false)"
          />
          <p-button
            label="Dar de baja"
            icon="pi pi-user-minus"
            severity="danger"
            [loading]="isSaving()"
            [disabled]="isSaving()"
            (onClick)="onSubmit()"
          />
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class PersonDeactivateDialogComponent {
  private readonly peopleService = inject(PeopleService);

  readonly person = input.required<Person>();
  readonly deactivated = output<void>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [requiredTrimmed],
  });

  constructor() {
    this.reason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.errorMessage()) {
        this.errorMessage.set(null);
      }
    });
  }

  isReasonInvalid(): boolean {
    return this.reason.invalid && (this.reason.dirty || this.reason.touched);
  }

  onVisibleChange(value: boolean): void {
    if (!value && this.isSaving()) {
      return;
    }
    this.visible.set(value);
  }

  async onSubmit(): Promise<void> {
    if (this.reason.invalid) {
      this.reason.markAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);

    try {
      await this.peopleService.deactivate(this.person().id, this.reason.value);
      this.deactivated.emit();
    } catch (error) {
      this.errorMessage.set(
        error instanceof PeopleError
          ? error.message
          : 'No se pudo dar de baja a la persona. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
