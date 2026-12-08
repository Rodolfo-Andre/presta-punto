import { TestBed } from '@angular/core/testing';
import { CatalogType } from '../models/catalog.model';
import { CatalogFormDialogComponent } from './catalog-form-dialog.component';
import { CatalogsService } from '../services/catalogs.service';

const TYPES: CatalogType[] = [
  { code: 'currency', name: 'Moneda', description: null, sort_order: 1, is_active: true },
  {
    code: 'document_type',
    name: 'Tipo de documento',
    description: null,
    sort_order: 2,
    is_active: true,
  },
];

describe('CatalogFormDialogComponent', () => {
  let component: CatalogFormDialogComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CatalogFormDialogComponent],
      providers: [
        {
          provide: CatalogsService,
          useValue: {
            create: jasmine.createSpy('create').and.resolveTo(),
            update: jasmine.createSpy('update').and.resolveTo(),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CatalogFormDialogComponent);
    fixture.componentRef.setInput('types', TYPES);
    component = fixture.componentInstance;
  });

  it('no marca como inválido un campo que aún no se tocó', () => {
    expect(component.isInvalid('name')).toBeFalse();
  });

  it('marca como inválido un campo obligatorio ya tocado', () => {
    component.form.controls.name.markAsTouched();

    expect(component.isInvalid('name')).toBeTrue();
  });

  it('deja de marcar el campo cuando vuelve a ser válido', () => {
    component.form.controls.name.markAsTouched();
    component.form.controls.name.setValue('Moneda');

    expect(component.isInvalid('name')).toBeFalse();
  });

  it('cierra el diálogo cuando no se está guardando', () => {
    component.onVisibleChange(false);

    expect(component.visible()).toBeFalse();
  });

  it('no cierra el diálogo mientras se guarda', () => {
    component.isSaving.set(true);

    component.onVisibleChange(false);

    expect(component.visible()).toBeTrue();
  });
});
