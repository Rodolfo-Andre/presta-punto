import {
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { DocumentType, Person } from '../models/person.model';
import {
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  PersonFormRawValue,
  documentNumberValidator,
  documentPairValidator,
  optionalMaxLength,
  optionalPattern,
  phoneValidator,
  requiredTrimmed,
  toPersonInput,
} from '../validators/person-form.validators';
import { PeopleError, PeopleService } from '../services/people.service';

interface PersonFormControls {
  first_name: FormControl<string>;
  last_name: FormControl<string>;
  document_type_id: FormControl<string | null>;
  document_number: FormControl<string>;
  phone: FormControl<string>;
  email: FormControl<string>;
  address: FormControl<string>;
  notes: FormControl<string>;
}

@Component({
  selector: 'app-person-form-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    DialogModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TextareaModule,
  ],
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
      styleClass="app-dialog-md"
      [header]="title()"
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="app-form-stack" novalidate>
        @if (formError()) {
          <p-message severity="error" styleClass="w-full" aria-live="assertive">
            {{ formError() }}
          </p-message>
        }

        @if (typesError()) {
          <div class="flex flex-col gap-2" role="alert" aria-live="assertive">
            <p-message severity="error" styleClass="w-full">
              No se pudieron cargar los tipos de documento.
            </p-message>
            <p-button
              type="button"
              label="Reintentar"
              icon="pi pi-refresh"
              severity="secondary"
              [outlined]="true"
              [loading]="loadingTypes()"
              (onClick)="loadDocumentTypes()"
            />
          </div>
        }

        <div class="app-form-grid">
          <div class="app-field">
            <label for="first_name" class="app-label">Nombre</label>
            <input
              id="first_name"
              type="text"
              pInputText
              formControlName="first_name"
              class="w-full"
              autocomplete="given-name"
              [class.ng-invalid]="isInvalid('first_name')"
              [attr.aria-invalid]="isInvalid('first_name')"
              [attr.aria-describedby]="isInvalid('first_name') ? 'first_name-error' : null"
            />
            @if (isInvalid('first_name')) {
              <small id="first_name-error" class="app-error" aria-live="polite">
                El nombre es obligatorio.
              </small>
            }
          </div>

          <div class="app-field">
            <label for="last_name" class="app-label">Apellidos</label>
            <input
              id="last_name"
              type="text"
              pInputText
              formControlName="last_name"
              class="w-full"
              autocomplete="family-name"
              [class.ng-invalid]="isInvalid('last_name')"
              [attr.aria-invalid]="isInvalid('last_name')"
              [attr.aria-describedby]="isInvalid('last_name') ? 'last_name-error' : null"
            />
            @if (isInvalid('last_name')) {
              <small id="last_name-error" class="app-error" aria-live="polite">
                Los apellidos son obligatorios.
              </small>
            }
          </div>

          <div class="app-field">
            <label
              id="document_type_id-label"
              for="document_type_id"
              class="app-label"
            >
              Tipo de documento
            </label>
            <p-select
              inputId="document_type_id"
              formControlName="document_type_id"
              [options]="documentTypes()"
              optionLabel="name"
              optionValue="id"
              placeholder="Selecciona el tipo"
              [ariaLabelledBy]="
                hasDocumentTypeError()
                  ? 'document_type_id-label document_type_id-error'
                  : 'document_type_id-label'
              "
              [fluid]="true"
              [loading]="loadingTypes()"
              [invalid]="hasDocumentTypeError()"
            />
            @if (hasDocumentTypeError()) {
              <small id="document_type_id-error" class="app-error" aria-live="polite">
                Selecciona el tipo de documento.
              </small>
            }
          </div>

          <div class="app-field">
            <label for="document_number" class="app-label">
              Número de documento
            </label>
            <input
              id="document_number"
              type="text"
              pInputText
              formControlName="document_number"
              class="w-full"
              [attr.inputmode]="documentNumeric() ? 'numeric' : 'text'"
              [attr.maxlength]="documentMaxLength()"
              autocomplete="off"
              [class.ng-invalid]="isInvalid('document_number')"
              [attr.aria-invalid]="isInvalid('document_number')"
              [attr.aria-describedby]="
                isInvalid('document_number') ? 'document_number-error' : null
              "
            />
            @if (isInvalid('document_number')) {
              <small id="document_number-error" class="app-error" aria-live="polite">
                {{ documentError() }}
              </small>
            }
          </div>

          <div class="app-field">
            <label for="phone" class="app-label">Teléfono</label>
            <input
              id="phone"
              type="tel"
              pInputText
              formControlName="phone"
              class="w-full"
              autocomplete="tel"
              placeholder="+51 999 999 999"
              [class.ng-invalid]="isInvalid('phone')"
              [attr.aria-invalid]="isInvalid('phone')"
              [attr.aria-describedby]="isInvalid('phone') ? 'phone-error' : null"
            />
            @if (isInvalid('phone')) {
              <small id="phone-error" class="app-error" aria-live="polite">
                Ingresa un teléfono de 6 a 20 caracteres y al menos 6 dígitos.
              </small>
            }
          </div>

          <div class="app-field">
            <label for="email" class="app-label">Correo electrónico</label>
            <input
              id="email"
              type="email"
              pInputText
              formControlName="email"
              class="w-full"
              autocomplete="email"
              spellcheck="false"
              [class.ng-invalid]="isInvalid('email')"
              [attr.aria-invalid]="isInvalid('email')"
              [attr.aria-describedby]="isInvalid('email') ? 'email-error' : null"
            />
            @if (isInvalid('email')) {
              <small id="email-error" class="app-error" aria-live="polite">
                @if (form.controls.email.hasError('emailMaxLength')) {
                  El correo no puede superar los 254 caracteres.
                } @else {
                  Ingresa un correo electrónico válido.
                }
              </small>
            }
          </div>

          <div class="app-field app-span-2">
            <label for="address" class="app-label">Dirección</label>
            <input
              id="address"
              type="text"
              pInputText
              formControlName="address"
              class="w-full"
              autocomplete="street-address"
            />
          </div>

          <div class="app-field app-span-2">
            <label for="notes" class="app-label">Observaciones</label>
            <textarea
              id="notes"
              pTextarea
              formControlName="notes"
              rows="3"
              class="w-full"
            ></textarea>
          </div>
        </div>

        <div class="app-actions">
          <p-button
            type="button"
            label="Cancelar"
            severity="secondary"
            [outlined]="true"
            [disabled]="isSaving()"
            (onClick)="onVisibleChange(false)"
          />
          <p-button
            type="submit"
            [label]="mode() === 'edit' ? 'Guardar cambios' : 'Guardar'"
            icon="pi pi-check"
            [loading]="isSaving()"
            [disabled]="isSaving()"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class PersonFormDialogComponent implements OnInit {
  private readonly peopleService = inject(PeopleService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly person = input<Person | null>(null);
  readonly saved = output<'create' | 'edit'>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly loadingTypes = signal<boolean>(false);
  readonly typesError = signal<boolean>(false);
  readonly documentTypes = signal<DocumentType[]>([]);
  readonly selectedDocumentType = signal<DocumentType | null>(null);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);

  readonly mode = computed<'create' | 'edit'>(() => (this.person() ? 'edit' : 'create'));
  readonly title = computed(() => (this.person() ? 'Editar persona' : 'Registrar persona'));

  readonly form = new FormGroup<PersonFormControls>(
    {
      first_name: new FormControl('', {
        nonNullable: true,
        validators: [requiredTrimmed],
      }),
      last_name: new FormControl('', {
        nonNullable: true,
        validators: [requiredTrimmed],
      }),
      document_type_id: new FormControl<string | null>(null),
      document_number: new FormControl('', {
        nonNullable: true,
        validators: [documentNumberValidator(() => this.selectedDocumentType())],
      }),
      phone: new FormControl('', {
        nonNullable: true,
        validators: [phoneValidator],
      }),
      email: new FormControl('', {
        nonNullable: true,
        validators: [
          optionalPattern(EMAIL_PATTERN, 'email'),
          optionalMaxLength(EMAIL_MAX_LENGTH, 'emailMaxLength'),
        ],
      }),
      address: new FormControl('', { nonNullable: true }),
      notes: new FormControl('', { nonNullable: true }),
    },
    { validators: [documentPairValidator] },
  );

  readonly documentMaxLength = computed<number | null>(
    () => this.selectedDocumentType()?.metadata.length ?? null,
  );
  readonly documentNumeric = computed<boolean>(
    () => this.selectedDocumentType()?.metadata.numeric !== false,
  );

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });

    this.form.controls.document_type_id.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.syncSelectedDocumentType());
  }

  ngOnInit(): void {
    const person = this.person();
    if (person) {
      this.form.patchValue({
        first_name: person.first_name,
        last_name: person.last_name,
        document_type_id: person.document_type_id,
        document_number: person.document_number ?? '',
        phone: person.phone ?? '',
        email: person.email ?? '',
        address: person.address ?? '',
        notes: person.notes ?? '',
      });
    }

    void this.loadDocumentTypes();
  }

  async loadDocumentTypes(): Promise<void> {
    this.loadingTypes.set(true);
    this.typesError.set(false);

    try {
      const types = await this.peopleService.listDocumentTypes();
      this.documentTypes.set(types);

      if (!this.person() && this.form.controls.document_type_id.value === null) {
        const dni = types.find((type) => type.code === 'DNI');
        if (dni) {
          this.form.controls.document_type_id.setValue(dni.id);
        }
      }

      this.syncSelectedDocumentType();
    } catch {
      this.typesError.set(true);
    } finally {
      this.loadingTypes.set(false);
    }
  }

  documentError(): string | null {
    const errors = this.form.controls.document_number.errors;
    if (!errors) {
      return null;
    }

    if (errors['documentLength']) {
      const length = (errors['documentLength'] as { length: number }).length;
      return `El documento debe tener ${length} caracteres.`;
    }

    if (errors['documentNumeric']) {
      return 'El documento debe contener solo números.';
    }

    return 'El documento no es válido para el tipo seleccionado.';
  }

  isInvalid(field: keyof PersonFormControls): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.dirty || control.touched);
  }

  hasDocumentTypeError(): boolean {
    const number = this.form.controls.document_number;
    return this.form.hasError('documentTypeRequired') && (number.dirty || number.touched);
  }

  onVisibleChange(value: boolean): void {
    if (!value && this.isSaving()) {
      return;
    }
    this.visible.set(value);
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.isSaving.set(true);
    this.formError.set(null);

    try {
      const input = toPersonInput(this.form.getRawValue() as PersonFormRawValue);
      const person = this.person();

      if (person) {
        await this.peopleService.update(person.id, input);
      } else {
        await this.peopleService.create(input);
      }

      this.saved.emit(this.mode());
    } catch (error) {
      this.formError.set(
        error instanceof PeopleError
          ? error.message
          : 'No se pudo guardar la persona. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  private syncSelectedDocumentType(): void {
    const id = this.form.controls.document_type_id.value;
    const type = id ? (this.documentTypes().find((item) => item.id === id) ?? null) : null;

    this.selectedDocumentType.set(type);
    this.form.controls.document_number.updateValueAndValidity({ emitEvent: false });
  }

  private focusFirstInvalid(): void {
    const fieldOrder: (keyof PersonFormControls)[] = [
      'first_name',
      'last_name',
      'document_type_id',
      'document_number',
      'phone',
      'email',
      'address',
      'notes',
    ];

    // Se espera un ciclo para que los mensajes de error ya estén en el DOM.
    setTimeout(() => {
      const field = this.hasDocumentTypeError()
        ? 'document_type_id'
        : fieldOrder.find((name) => this.form.controls[name].invalid);

      if (!field) {
        return;
      }

      const element = this.host.nativeElement.querySelector<HTMLElement>(`#${field}`);
      if (!element) {
        return;
      }

      element.focus();
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
}
