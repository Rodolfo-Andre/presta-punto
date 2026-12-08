import { TestBed } from '@angular/core/testing';
import { Catalog } from '../models/catalog.model';
import { CatalogStatusDialogComponent } from './catalog-status-dialog.component';
import { CatalogsService } from '../services/catalogs.service';

function makeCatalog(overrides: Partial<Catalog> = {}): Catalog {
  return {
    id: 'cat-1',
    owner_id: null,
    type: 'currency',
    code: 'PEN',
    name: 'Sol peruano',
    sort_order: 1,
    is_active: true,
    is_system: true,
    metadata: {},
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

describe('CatalogStatusDialogComponent', () => {
  let component: CatalogStatusDialogComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CatalogStatusDialogComponent],
      providers: [
        {
          provide: CatalogsService,
          useValue: {
            usage: jasmine.createSpy('usage').and.resolveTo({
              loans_count: 0,
              people_count: 0,
              total_count: 0,
            }),
            setActive: jasmine.createSpy('setActive').and.resolveTo(),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CatalogStatusDialogComponent);
    fixture.componentRef.setInput('catalog', makeCatalog());
    component = fixture.componentInstance;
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
