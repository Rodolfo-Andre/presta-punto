import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { canCloseDialog, isControlInvalid } from '../../../shared/forms/dialog-state';
import { Catalog, CatalogFormRawValue, CatalogType } from '../models/catalog.model';
import {
  catalogCodeValidator,
  requiredTrimmed,
  toCatalogInput,
  toCatalogUpdateInput,
} from '../validators/catalog-form.validators';
import { CatalogsError, CatalogsService } from '../services/catalogs.service';

interface CatalogFormControls {
  type: FormControl<string>;
  code: FormControl<string>;
  name: FormControl<string>;
  sort_order: FormControl<number | null>;
  is_active: FormControl<boolean>;
  symbol: FormControl<string>;
  document_length: FormControl<number | null>;
  document_numeric: FormControl<boolean>;
}

@Component({
  selector: 'app-catalog-form-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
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

        <div class="app-form-grid">
          <div class="app-field">
            <label for="catalog_type" class="app-label">Tipo</label>
            @if (mode() === 'create') {
              <p-select
                inputId="catalog_type"
                formControlName="type"
                [options]="typeOptions()"
                optionLabel="label"
                optionValue="value"
                placeholder="Selecciona el tipo"
                [fluid]="true"
                [invalid]="isInvalid('type')"
              />
              @if (isInvalid('type')) {
                <small class="app-error" aria-live="polite">
                  Selecciona el tipo de catálogo.
                </small>
              }
            } @else {
              <input
                id="catalog_type"
                type="text"
                pInputText
                class="w-full"
                [value]="typeLabel()"
                readonly
                aria-readonly="true"
              />
            }
          </div>

          <div class="app-field">
            <label for="catalog_code" class="app-label">Código</label>
            @if (mode() === 'create') {
              <input
                id="catalog_code"
                type="text"
                pInputText
                formControlName="code"
                class="w-full"
                autocomplete="off"
                spellcheck="false"
                [class.ng-invalid]="isInvalid('code')"
                [attr.aria-invalid]="isInvalid('code')"
                [attr.aria-describedby]="
                  isInvalid('code') ? 'catalog_code-error' : 'catalog_code-help'
                "
              />
              @if (isInvalid('code')) {
                <small id="catalog_code-error" class="app-error" aria-live="polite">
                  @if (selectedType() === 'currency') {
                    La moneda debe tener un código ISO 4217 de 3 letras.
                  } @else {
                    Usa entre 2 y 40 letras, números o guion bajo.
                  }
                </small>
              } @else {
                <small id="catalog_code-help" class="app-help">
                  El código no se puede cambiar después del alta.
                </small>
              }
            } @else {
              <input
                id="catalog_code"
                type="text"
                pInputText
                class="w-full"
                [value]="catalog()?.code ?? ''"
                readonly
                aria-readonly="true"
              />
            }
          </div>

          <div class="app-field app-span-2">
            <label for="catalog_name" class="app-label">Nombre</label>
            <input
              id="catalog_name"
              type="text"
              pInputText
              formControlName="name"
              class="w-full"
              [class.ng-invalid]="isInvalid('name')"
              [attr.aria-invalid]="isInvalid('name')"
              [attr.aria-describedby]="isInvalid('name') ? 'catalog_name-error' : null"
            />
            @if (isInvalid('name')) {
              <small id="catalog_name-error" class="app-error" aria-live="polite">
                El nombre es obligatorio.
              </small>
            }
          </div>

          <div class="app-field">
            <label for="catalog_sort_order" class="app-label">Orden</label>
            <p-inputnumber
              inputId="catalog_sort_order"
              formControlName="sort_order"
              [min]="0"
              [showButtons]="false"
              [fluid]="true"
              [invalid]="isInvalid('sort_order')"
            />
            @if (isInvalid('sort_order')) {
              <small class="app-error" aria-live="polite">
                El orden debe ser un número mayor o igual que 0.
              </small>
            }
          </div>

          <div class="flex items-center gap-2 md:pt-7">
            <p-checkbox inputId="catalog_active" formControlName="is_active" [binary]="true" />
            <label for="catalog_active" class="app-label">Activo</label>
          </div>

          @if (selectedType() === 'currency') {
            <div class="app-field app-span-2">
              <label for="catalog_symbol" class="app-label">Símbolo</label>
              <input
                id="catalog_symbol"
                type="text"
                pInputText
                formControlName="symbol"
                class="w-full"
                placeholder="S/"
                [class.ng-invalid]="isInvalid('symbol')"
                [attr.aria-invalid]="isInvalid('symbol')"
                [attr.aria-describedby]="
                  isInvalid('symbol') ? 'catalog_symbol-error' : 'catalog_symbol-help'
                "
              />
              @if (isInvalid('symbol')) {
                <small id="catalog_symbol-error" class="app-error" aria-live="polite">
                  El símbolo de la moneda es obligatorio.
                </small>
              } @else {
                <small id="catalog_symbol-help" class="app-help">
                  Se usa para mostrar los importes de esta moneda.
                </small>
              }
            </div>
          }

          @if (selectedType() === 'document_type') {
            <div class="app-field">
              <label for="catalog_length" class="app-label">Longitud</label>
              <p-inputnumber
                inputId="catalog_length"
                formControlName="document_length"
                [min]="1"
                [max]="30"
                [showButtons]="false"
                [fluid]="true"
                [invalid]="isInvalid('document_length')"
              />
              @if (isInvalid('document_length')) {
                <small class="app-error" aria-live="polite">
                  La longitud debe estar entre 1 y 30.
                </small>
              }
            </div>

            <div class="flex items-center gap-2 md:pt-7">
              <p-checkbox
                inputId="catalog_numeric"
                formControlName="document_numeric"
                [binary]="true"
              />
              <label for="catalog_numeric" class="app-label"> Solo números </label>
            </div>
          }

          @if (selectedType() !== 'currency' && selectedType() !== 'document_type') {
            <p-message severity="info" styleClass="w-full md:col-span-2">
              Este tipo no necesita metadatos adicionales.
            </p-message>
          }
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
export class CatalogFormDialogComponent implements OnInit {
  private readonly catalogsService = inject(CatalogsService);

  readonly catalog = input<Catalog | null>(null);
  readonly types = input.required<CatalogType[]>();
  readonly saved = output<'create' | 'edit'>();
  readonly closed = output<void>();

  readonly visible = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly selectedType = signal<string>('');

  readonly mode = computed<'create' | 'edit'>(() => (this.catalog() ? 'edit' : 'create'));
  readonly title = computed(() => (this.catalog() ? 'Editar catálogo' : 'Nuevo catálogo'));

  readonly typeOptions = computed(() =>
    this.types()
      .filter((type) => type.is_active)
      .map((type) => ({ label: type.name, value: type.code })),
  );

  readonly typeLabel = computed(() => {
    const code = this.catalog()?.type ?? this.selectedType();
    return this.types().find((type) => type.code === code)?.name ?? code;
  });

  readonly form = new FormGroup<CatalogFormControls>({
    type: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    code: new FormControl('', {
      nonNullable: true,
      validators: [requiredTrimmed, catalogCodeValidator(() => this.selectedType())],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [requiredTrimmed],
    }),
    sort_order: new FormControl<number | null>(0, {
      validators: [Validators.required, Validators.min(0)],
    }),
    is_active: new FormControl(true, { nonNullable: true }),
    symbol: new FormControl('', { nonNullable: true }),
    document_length: new FormControl<number | null>(null),
    document_numeric: new FormControl(true, { nonNullable: true }),
  });

  constructor() {
    this.form.controls.type.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      this.selectedType.set(type);
      this.applyTypeValidators(type);
      this.form.controls.code.updateValueAndValidity({ emitEvent: false });
    });

    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.formError()) {
        this.formError.set(null);
      }
    });
  }

  ngOnInit(): void {
    const catalog = this.catalog();

    if (catalog) {
      this.selectedType.set(catalog.type);
      this.form.patchValue({
        type: catalog.type,
        code: catalog.code,
        name: catalog.name,
        sort_order: catalog.sort_order,
        is_active: catalog.is_active,
        symbol: typeof catalog.metadata.symbol === 'string' ? catalog.metadata.symbol : '',
        document_length:
          typeof catalog.metadata.length === 'number' ? catalog.metadata.length : null,
        document_numeric: catalog.metadata.numeric !== false,
      });
      this.applyTypeValidators(catalog.type);
      return;
    }

    const firstActive = this.types().find((type) => type.is_active);
    if (firstActive) {
      this.form.controls.type.setValue(firstActive.code);
      this.selectedType.set(firstActive.code);
      this.applyTypeValidators(firstActive.code);
    }
  }

  isInvalid(field: keyof CatalogFormControls): boolean {
    return isControlInvalid(this.form.controls[field]);
  }

  onVisibleChange(value: boolean): void {
    if (canCloseDialog(value, this.isSaving())) {
      this.visible.set(value);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.formError.set(null);

    try {
      const raw = this.form.getRawValue() as CatalogFormRawValue;
      const catalog = this.catalog();

      if (catalog) {
        await this.catalogsService.update(catalog.id, toCatalogUpdateInput(raw));
      } else {
        await this.catalogsService.create(toCatalogInput(raw));
      }

      this.saved.emit(this.mode());
    } catch (error) {
      this.formError.set(
        error instanceof CatalogsError
          ? error.message
          : 'No se pudo guardar el catálogo. Inténtalo de nuevo.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  private applyTypeValidators(type: string): void {
    const symbol = this.form.controls.symbol;
    const length = this.form.controls.document_length;

    if (type === 'currency') {
      symbol.setValidators([requiredTrimmed]);
      length.clearValidators();
    } else if (type === 'document_type') {
      symbol.clearValidators();
      length.setValidators([Validators.required, Validators.min(1), Validators.max(30)]);
    } else {
      symbol.clearValidators();
      length.clearValidators();
    }

    symbol.updateValueAndValidity({ emitEvent: false });
    length.updateValueAndValidity({ emitEvent: false });
  }
}
