import { DatePipe } from '@angular/common';
import { Component, input, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TagModule } from 'primeng/tag';
import { Person } from './person.model';

@Component({
  selector: 'app-person-detail-dialog',
  imports: [DatePipe, ButtonModule, DialogModule, TagModule],
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      (onHide)="closed.emit()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [style]="{ width: '32rem', maxWidth: 'calc(100vw - 2rem)' }"
      header="Detalle de la persona"
    >
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h3 class="text-lg font-semibold app-text">
            {{ person().last_name }}, {{ person().first_name }}
          </h3>
          @if (person().deleted_at) {
            <p-tag severity="secondary" value="Dada de baja" icon="pi pi-ban" />
          } @else {
            <p-tag severity="success" value="Activa" icon="pi pi-check-circle" />
          }
        </div>

        <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt class="app-text-muted">Nombre</dt>
            <dd class="app-text">{{ person().first_name }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Apellidos</dt>
            <dd class="app-text">{{ person().last_name }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Documento</dt>
            <dd class="app-text">{{ display(person().document_number) }}</dd>
          </div>
          <div>
            <dt class="app-text-muted">Teléfono</dt>
            <dd class="app-text">{{ display(person().phone) }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="app-text-muted">Correo electrónico</dt>
            <dd class="app-text break-words">{{ display(person().email) }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="app-text-muted">Dirección</dt>
            <dd class="app-text">{{ display(person().address) }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="app-text-muted">Observaciones</dt>
            <dd class="app-text whitespace-pre-line">{{ display(person().notes) }}</dd>
          </div>
        </dl>

        @if (person().deleted_at) {
          <div class="border-t app-border pt-4 space-y-2 text-sm">
            <h4 class="font-medium app-text">Baja</h4>
            <p class="app-text">
              <span class="app-text-muted">Fecha de baja:</span>
              {{ person().deleted_at | date }}
            </p>
            <p class="app-text">
              <span class="app-text-muted">Motivo:</span>
              {{ display(person().deleted_reason) }}
            </p>
          </div>
        }
      </div>

      <ng-template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <p-button
            label="Cerrar"
            severity="secondary"
            [text]="true"
            (onClick)="visible.set(false)"
          />
          @if (!person().deleted_at) {
            <p-button
              label="Editar"
              icon="pi pi-pencil"
              severity="secondary"
              [outlined]="true"
              (onClick)="edit.emit(person())"
            />
            <p-button
              label="Dar de baja"
              icon="pi pi-user-minus"
              severity="danger"
              (onClick)="deactivate.emit(person())"
            />
          }
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class PersonDetailDialogComponent {
  readonly person = input.required<Person>();
  readonly edit = output<Person>();
  readonly deactivate = output<Person>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);

  display(value: string | null): string {
    return value && value.trim().length > 0 ? value : '—';
  }
}
