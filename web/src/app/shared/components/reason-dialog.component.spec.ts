import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ReasonDialogComponent } from './reason-dialog.component';

@Component({
  imports: [ReasonDialogComponent],
  template: `
    <app-reason-dialog
      [visible]="visible()"
      (visibleChange)="onVisible($event)"
      header="Anular préstamo"
      confirmLabel="Anular préstamo"
      confirmIcon="pi pi-ban"
      fieldId="void_reason"
      fieldLabel="Motivo de la anulación"
      placeholder="Explica el motivo"
      [saving]="saving()"
      [errorMessage]="errorMessage()"
      [invalid]="invalid()"
      [control]="control"
      (confirmed)="confirmed.set(true)"
      (hidden)="hidden.set(true)"
    >
      <p class="summary">Resumen del préstamo</p>
    </app-reason-dialog>
  `,
})
class ReasonDialogHostComponent {
  readonly visible = signal(true);
  readonly saving = signal(false);
  readonly invalid = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly confirmed = signal(false);
  readonly hidden = signal(false);
  readonly lastVisible = signal<boolean | null>(null);

  readonly control = new FormControl('', { nonNullable: true });

  onVisible(value: boolean): void {
    this.lastVisible.set(value);
  }
}

function buttonByText(fixture: ComponentFixture<ReasonDialogHostComponent>, text: string) {
  const buttons = Array.from(
    fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
  );
  return buttons.find((button) => button.textContent?.includes(text));
}

describe('ReasonDialogComponent', () => {
  let fixture: ComponentFixture<ReasonDialogHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReasonDialogHostComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();

    fixture = TestBed.createComponent(ReasonDialogHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('muestra el encabezado, el resumen y la etiqueta del motivo', () => {
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Anular préstamo');
    expect(text).toContain('Resumen del préstamo');
    expect(text).toContain('Motivo de la anulación');
  });

  it('emite el cierre al pulsar Cancelar', () => {
    buttonByText(fixture, 'Cancelar')?.click();

    expect(fixture.componentInstance.lastVisible()).toBeFalse();
  });

  it('emite la confirmación al pulsar el botón principal', () => {
    buttonByText(fixture, 'Anular préstamo')?.click();

    expect(fixture.componentInstance.confirmed()).toBeTrue();
  });

  it('muestra el error de guardado cuando existe', () => {
    fixture.componentInstance.errorMessage.set('No se pudo anular el préstamo.');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No se pudo anular el préstamo.');
  });

  it('muestra el error de validación cuando el motivo es inválido', () => {
    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('El motivo es obligatorio.');
  });

  it('bloquea el cierre mientras se guarda', () => {
    fixture.componentInstance.saving.set(true);
    fixture.detectChanges();

    const cancel = buttonByText(fixture, 'Cancelar');

    expect(cancel?.disabled).toBeTrue();
  });
});
