import { Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';

/**
 * Diálogo reutilizable para acciones que exigen un motivo. Las pantallas
 * proyectan el resumen de la operación; el motivo, el error y los botones
 * se gestionan aquí.
 */
@Component({
  selector: 'app-reason-dialog',
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, MessageModule, TextareaModule],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="visibleChange.emit($event)"
      (onHide)="hidden.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closable]="!saving()"
      [closeOnEscape]="!saving()"
      [styleClass]="styleClass()"
      [header]="header()"
    >
      <div class="app-form-stack">
        <ng-content />

        @if (errorMessage()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ errorMessage() }}
          </p-message>
        }

        <ng-content select="[after-error]" />

        <div class="app-field">
          <label [for]="fieldId()" class="app-label">
            {{ fieldLabel() }}
          </label>
          <textarea
            [id]="fieldId()"
            pTextarea
            [formControl]="control()"
            rows="3"
            class="w-full"
            [placeholder]="placeholder()"
            [invalid]="invalid()"
            [attr.aria-invalid]="invalid()"
            [attr.aria-describedby]="invalid() ? fieldId() + '-error' : null"
          ></textarea>
          @if (invalid()) {
            <small [id]="fieldId() + '-error'" class="app-error" aria-live="polite">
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
            [disabled]="saving()"
            (onClick)="visibleChange.emit(false)"
          />
          <p-button
            [label]="confirmLabel()"
            [icon]="confirmIcon()"
            severity="danger"
            [loading]="saving()"
            [disabled]="saving()"
            (onClick)="confirmed.emit()"
          />
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class ReasonDialogComponent {
  readonly visible = input.required<boolean>();
  readonly header = input.required<string>();
  readonly styleClass = input<string>('app-dialog-sm');
  readonly confirmLabel = input.required<string>();
  readonly confirmIcon = input.required<string>();
  readonly saving = input<boolean>(false);
  readonly errorMessage = input<string | null>(null);
  readonly control = input.required<FormControl<string>>();
  readonly fieldId = input.required<string>();
  readonly fieldLabel = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly invalid = input<boolean>(false);

  readonly visibleChange = output<boolean>();
  readonly hidden = output<void>();
  readonly confirmed = output<void>();
}
