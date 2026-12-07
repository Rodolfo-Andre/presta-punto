import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Catalog, CatalogType } from '../models/catalog.model';
import { CatalogsService } from '../services/catalogs.service';
import { CatalogsComponent } from './catalogs.component';

const TYPES: CatalogType[] = [
  { code: 'currency', name: 'Moneda', description: null, sort_order: 1, is_active: true },
  {
    code: 'payment_modality',
    name: 'Modalidad de pago',
    description: null,
    sort_order: 2,
    is_active: true,
  },
];

function catalog(overrides: Partial<Catalog>): Catalog {
  return {
    id: 'catalogo-1',
    owner_id: null,
    type: 'currency',
    code: 'PEN',
    name: 'Sol peruano',
    sort_order: 1,
    is_active: true,
    is_system: true,
    metadata: { symbol: 'S/' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

const CATALOGS: Catalog[] = [
  catalog({}),
  catalog({
    id: 'catalogo-2',
    owner_id: 'usuario-1',
    type: 'payment_modality',
    code: 'weekly',
    name: 'Semanal',
    sort_order: 3,
    is_system: false,
    metadata: {},
  }),
];

describe('CatalogsComponent', () => {
  let fixture: ComponentFixture<CatalogsComponent>;
  let component: CatalogsComponent;
  let listSpy: jasmine.Spy;
  let listTypesSpy: jasmine.Spy;

  beforeEach(async () => {
    listSpy = jasmine.createSpy('list').and.resolveTo(CATALOGS);
    listTypesSpy = jasmine.createSpy('listTypes').and.resolveTo(TYPES);

    await TestBed.configureTestingModule({
      imports: [CatalogsComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: CatalogsService,
          useValue: {
            list: listSpy,
            listTypes: listTypesSpy,
            create: jasmine.createSpy('create').and.resolveTo(),
            update: jasmine.createSpy('update').and.resolveTo(),
            setActive: jasmine.createSpy('setActive').and.resolveTo(),
            usage: jasmine
              .createSpy('usage')
              .and.resolveTo({ loans_count: 0, people_count: 0, total_count: 0 }),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CatalogsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('carga los tipos y los catálogos al inicializar', () => {
    expect(listTypesSpy).toHaveBeenCalled();
    expect(listSpy).toHaveBeenCalled();
    expect(component.types().length).toBe(2);
    expect(component.catalogs().length).toBe(2);
    expect(component.loading()).toBeFalse();
  });

  it('filtra por búsqueda y por tipo', () => {
    component.searchTerm.set('semanal');
    fixture.detectChanges();
    expect(component.filteredCatalogs().map((item) => item.code)).toEqual(['weekly']);

    component.searchTerm.set('');
    component.typeControl.setValue('currency');
    fixture.detectChanges();
    expect(component.filteredCatalogs().map((item) => item.code)).toEqual(['PEN']);

    component.clearFilters();
    fixture.detectChanges();
    expect(component.filteredCatalogs().length).toBe(2);
    expect(component.hasFilters()).toBeFalse();
  });

  it('describe los metadatos de cada tipo', () => {
    expect(component.describe(CATALOGS[0])).toBe('Símbolo S/');
    expect(component.describe(CATALOGS[1])).toBe('—');
  });

  it('no ofrece acciones para los catálogos del sistema', () => {
    component.openRowMenu(new Event('click'), CATALOGS[0], {
      toggle: () => undefined,
    } as never);

    expect(component.rowMenuItems()).toEqual([]);

    component.openRowMenu(new Event('click'), CATALOGS[1], {
      toggle: () => undefined,
    } as never);

    expect(component.rowMenuItems().map((item) => item.label)).toEqual(['Editar', 'Desactivar']);
  });

  it('abre el alta y la edición con el catálogo correcto', () => {
    component.openCreate();
    expect(component.formVisible()).toBeTrue();
    expect(component.editingCatalog()).toBeNull();

    component.closeForm();
    component.openEdit(CATALOGS[1]);
    expect(component.formVisible()).toBeTrue();
    expect(component.editingCatalog()?.code).toBe('weekly');
  });

  it('muestra un aviso al guardar y recarga el listado', () => {
    const messageService = fixture.debugElement.injector.get(MessageService);
    spyOn(messageService, 'add');

    component.onSaved('create');

    expect(messageService.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'success', summary: 'Catálogo creado' }),
    );
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('muestra un error y permite reintentar si falla la carga', async () => {
    listSpy.and.rejectWith(new Error('fallo'));

    await component.load();

    expect(component.error()).toBe(
      'No se pudieron cargar los catálogos. Revisa tu conexión e inténtalo de nuevo.',
    );
    expect(component.loading()).toBeFalse();
  });
});
