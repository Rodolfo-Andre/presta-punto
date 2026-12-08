import { Component, inject, input, output } from '@angular/core';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog.component';
import { ReasonDialogBase } from '../../../shared/forms/reason-dialog.base';
import { Person } from '../models/person.model';
import { PeopleError, PeopleService } from '../services/people.service';

@Component({
  selector: 'app-person-deactivate-dialog',
  imports: [ReasonDialogComponent],
  template: `
    <app-reason-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      (hidden)="closed.emit()"
      styleClass="app-dialog-xs"
      header="Dar de baja a la persona"
      confirmLabel="Dar de baja"
      confirmIcon="pi pi-user-minus"
      [saving]="isSaving()"
      [errorMessage]="errorMessage()"
      [control]="reason"
      fieldId="deleted_reason"
      fieldLabel="Motivo de la baja"
      placeholder="Explica el motivo de la baja"
      [invalid]="isReasonInvalid()"
      (confirmed)="onSubmit()"
    >
      <p class="text-sm app-text">
        Vas a dar de baja a
        <strong>{{ person().first_name }} {{ person().last_name }}</strong
        >. La persona dejará de aparecer en el listado, pero su historial se conservará.
      </p>
    </app-reason-dialog>
  `,
})
export class PersonDeactivateDialogComponent extends ReasonDialogBase {
  private readonly peopleService = inject(PeopleService);

  readonly person = input.required<Person>();
  readonly deactivated = output<void>();
  readonly closed = output<void>();

  protected async submit(reason: string): Promise<void> {
    await this.peopleService.deactivate(this.person().id, reason);
  }

  protected onSuccess(): void {
    this.deactivated.emit();
  }

  protected resolveError(error: unknown): string {
    return error instanceof PeopleError
      ? error.message
      : 'No se pudo dar de baja a la persona. Inténtalo de nuevo.';
  }
}
