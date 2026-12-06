import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { MenuItem, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Menu, MenuModule } from 'primeng/menu';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import type { TablePageEvent } from 'primeng/types/table';
import { Catalog, CatalogType } from './catalog.model';
import { describeCatalogMetadata } from './catalog-form.validators';
import { CatalogFormDialogComponent } from './catalog-form-dialog.component';
import { CatalogStatusDialogComponent } from './catalog-status-dialog.component';
import { CatalogsError, CatalogsService } from './catalogs.service';

interface SelectOption<T> {
  label: string;
  value: T;
}

@Component({
  selector: 'app-catalogs',
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    MenuModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TableModule,
    TagModule,
    ToastModule,
    CatalogFormDialogComponent,
    CatalogStatusDialogComponent,
  ],
  providers: [MessageService],
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight app-text">Catálogos</h1>
          <p class="app-text-muted text-sm">
            Monedas, modalidades de pago y tipos de documento.
          </p>
        </div>
        <p-button
          label="Nuevo catálogo"
          icon="pi pi-plus"
          [disabled]="loading() || error() !== null"
          (onClick)="openCreate()"
        />
      </div>

      @if (error()) {
        <div
          class="app-surface border app-border rounded-md p-6 flex flex-col items-center gap-3 text-center"
          role="alert"
          aria-live="assertive"
        >
          <i class="pi pi-exclamation-circle text-2xl app-danger" aria-hidden="true"></i>
          <p class="app-text">{{ error() }}</p>
          <p-button label="Reintentar" icon="pi pi-refresh" (onClick)="load()" />
        </div>
      } @else {
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div class="flex flex-col gap-1.5 flex-1">
            <label for="catalogs-search" class="text-sm font-medium app-text">Buscar</label>
            <input
              id="catalogs-search"
              type="search"
              pInputText
              [formControl]="searchControl"
              class="w-full"
              placeholder="Nombre o código"
            />
          </div>

          <div class="flex flex-col gap-1.5 sm:w-56">
            <label
              id="catalogs-type-label"
              for="catalogs-type"
              class="text-sm font-medium app-text"
            >
              Tipo
            </label>
            <p-select
              inputId="catalogs-type"
              [formControl]="typeControl"
              [options]="typeOptions()"
              optionLabel="label"
              optionValue="value"
              ariaLabelledBy="catalogs-type-label"
              [fluid]="true"
            />
          </div>

          @if (hasFilters()) {
            <p-button
              label="Limpiar filtros"
              icon="pi pi-filter-slash"
              severity="secondary"
              [outlined]="true"
              (onClick)="clearFilters()"
            />
          }
        </div>

        @if (loading() && catalogs().length === 0) {
          <div
            class="app-surface border app-border rounded-md p-4 space-y-4"
            aria-busy="true"
            aria-live="polite"
          >
            <span class="sr-only">Cargando catálogos…</span>
            @for (row of skeletonRows; track $index) {
              <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
                <p-skeleton width="80%" height="1rem" />
                <p-skeleton width="60%" height="1rem" />
                <p-skeleton width="70%" height="1rem" />
                <p-skeleton width="50%" height="1rem" />
              </div>
            }
          </div>
        } @else {
          <div class="app-surface border app-border rounded-md overflow-hidden">
            <div class="overflow-x-auto">
              <p-table
                [value]="filteredCatalogs()"
                [paginator]="filteredCatalogs().length > 10"
                [rows]="10"
                [first]="first()"
                [rowsPerPageOptions]="[10, 20, 50]"
                [showCurrentPageReport]="true"
                currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords}"
                [rowHover]="true"
                dataKey="id"
                [tableStyle]="{ 'min-width': '52rem' }"
                (onPage)="onPageChange($event)"
              >
                <ng-template #header>
                  <tr>
                    <th scope="col" pSortableColumn="name" class="text-left">
                      <div class="flex items-center gap-1">
                        Nombre
                        <p-sort-icon field="name" />
                      </div>
                    </th>
                    <th scope="col" pSortableColumn="code" class="text-left">
                      <div class="flex items-center gap-1">
                        Código
                        <p-sort-icon field="code" />
                      </div>
                    </th>
                    <th scope="col" pSortableColumn="type" class="text-left hidden md:table-cell">
                      <div class="flex items-center gap-1">
                        Tipo
                        <p-sort-icon field="type" />
                      </div>
                    </th>
                    <th
                      scope="col"
                      pSortableColumn="sort_order"
                      class="text-right hidden lg:table-cell"
                    >
                      <div class="flex items-center justify-end gap-1">
                        Orden
                        <p-sort-icon field="sort_order" />
                      </div>
                    </th>
                    <th scope="col" class="text-left">Estado</th>
                    <th scope="col" class="text-left">Origen</th>
                    <th scope="col" class="text-left hidden lg:table-cell">Detalle</th>
                    <th scope="col" class="text-right">
                      <span class="sr-only">Acciones</span>
                    </th>
                  </tr>
                </ng-template>

                <ng-template #body let-catalog>
                  <tr>
                    <td class="font-medium app-text">{{ catalog.name }}</td>
                    <td class="app-text"><code>{{ catalog.code }}</code></td>
                    <td class="app-text hidden md:table-cell">{{ typeName(catalog.type) }}</td>
                    <td class="app-text text-right hidden lg:table-cell">
                      {{ catalog.sort_order }}
                    </td>
                    <td>
                      @if (catalog.is_active) {
                        <p-tag severity="success" value="Activo" icon="pi pi-check-circle" />
                      } @else {
                        <p-tag severity="secondary" value="Inactivo" icon="pi pi-ban" />
                      }
                    </td>
                    <td>
                      @if (catalog.is_system) {
                        <span class="inline-flex items-center gap-1">
                          <i class="pi pi-lock app-text-muted" aria-hidden="true"></i>
                          <p-tag severity="info" value="Sistema" />
                        </span>
                      } @else {
                        <p-tag severity="contrast" value="Propio" icon="pi pi-user" />
                      }
                    </td>
                    <td class="app-text hidden lg:table-cell">{{ describe(catalog) }}</td>
                    <td class="text-right">
                      @if (!catalog.is_system) {
                        <p-button
                          icon="pi pi-ellipsis-v"
                          severity="secondary"
                          [text]="true"
                          [rounded]="true"
                          styleClass="app-touch"
                          [ariaLabel]="'Acciones de ' + catalog.name"
                          (onClick)="openRowMenu($event, catalog, rowMenu)"
                        />
                      }
                    </td>
                  </tr>
                </ng-template>

                <ng-template #emptymessage>
                  <tr>
                    <td colspan="8" class="p-8 text-center">
                      <div class="flex flex-col items-center gap-3">
                        <i class="pi pi-tags text-3xl app-text-muted" aria-hidden="true"></i>
                        <p class="app-text-muted">{{ emptyMessage() }}</p>
                        @if (hasFilters()) {
                          <p-button
                            label="Limpiar filtros"
                            icon="pi pi-filter-slash"
                            severity="secondary"
                            [outlined]="true"
                            (onClick)="clearFilters()"
                          />
                        } @else {
                          <p-button
                            label="Nuevo catálogo"
                            icon="pi pi-plus"
                            (onClick)="openCreate()"
                          />
                        }
                      </div>
                    </td>
                  </tr>
                </ng-template>
              </p-table>
            </div>
          </div>
        }
      }
    </div>

    <p-menu #rowMenu [popup]="true" [model]="rowMenuItems()" appendTo="body" />

    <p-toast position="top-right" />

    @if (formVisible()) {
      <app-catalog-form-dialog
        [catalog]="editingCatalog()"
        [types]="types()"
        (saved)="onSaved($event)"
        (closed)="closeForm()"
      />
    }

    @if (statusCatalog(); as catalog) {
      <app-catalog-status-dialog
        [catalog]="catalog"
        (changed)="onStatusChanged()"
        (closed)="closeStatus()"
      />
    }
  `,
})
export class CatalogsComponent implements OnInit {
  private readonly catalogsService = inject(CatalogsService);
  private readonly messageService = inject(MessageService);

  readonly types = signal<CatalogType[]>([]);
  readonly catalogs = signal<Catalog[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly first = signal<number>(0);
  readonly searchTerm = signal<string>('');
  readonly typeFilter = signal<string>('all');

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly typeControl = new FormControl<string>('all', { nonNullable: true });

  readonly skeletonRows = [0, 1, 2, 3, 4];

  readonly typeOptions = computed<SelectOption<string>[]>(() => [
    { label: 'Todos', value: 'all' },
    ...this.types().map((type) => ({ label: type.name, value: type.code })),
  ]);

  readonly filteredCatalogs = computed<Catalog[]>(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const type = this.typeFilter();

    return this.catalogs().filter((catalog) => {
      if (type !== 'all' && catalog.type !== type) {
        return false;
      }
      if (term.length === 0) {
        return true;
      }

      return (
        catalog.name.toLowerCase().includes(term) || catalog.code.toLowerCase().includes(term)
      );
    });
  });

  readonly hasFilters = computed<boolean>(
    () => this.searchTerm().length > 0 || this.typeFilter() !== 'all',
  );

  readonly emptyMessage = computed<string>(() =>
    this.hasFilters()
      ? 'No se encontraron catálogos con esos filtros.'
      : 'Aún no hay catálogos registrados.',
  );

  readonly formVisible = signal<boolean>(false);
  readonly editingCatalog = signal<Catalog | null>(null);
  readonly statusCatalog = signal<Catalog | null>(null);
  readonly menuCatalog = signal<Catalog | null>(null);

  readonly rowMenuItems = computed<MenuItem[]>(() => {
    const catalog = this.menuCatalog();
    if (!catalog || catalog.is_system) {
      return [];
    }

    return [
      {
        label: 'Editar',
        icon: 'pi pi-pencil',
        command: () => this.openEdit(catalog),
      },
      {
        label: catalog.is_active ? 'Desactivar' : 'Activar',
        icon: catalog.is_active ? 'pi pi-ban' : 'pi pi-check',
        command: () => this.openStatus(catalog),
      },
    ];
  });

  constructor() {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.searchTerm.set(value.trim());
        this.first.set(0);
      });

    this.typeControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.typeFilter.set(value);
        this.first.set(0);
      });
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const [types, catalogs] = await Promise.all([
        this.catalogsService.listTypes(),
        this.catalogsService.list(),
      ]);
      this.types.set(types);
      this.catalogs.set(catalogs);
    } catch (error) {
      this.catalogs.set([]);
      this.error.set(
        error instanceof CatalogsError
          ? error.message
          : 'No se pudieron cargar los catálogos. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  typeName(code: string): string {
    return this.types().find((type) => type.code === code)?.name ?? code;
  }

  describe(catalog: Catalog): string {
    return describeCatalogMetadata(catalog);
  }

  onPageChange(event: TablePageEvent): void {
    this.first.set(event.first ?? 0);
  }

  openCreate(): void {
    this.editingCatalog.set(null);
    this.formVisible.set(true);
  }

  openEdit(catalog: Catalog): void {
    this.editingCatalog.set(catalog);
    this.formVisible.set(true);
  }

  openStatus(catalog: Catalog): void {
    this.statusCatalog.set(catalog);
  }

  openRowMenu(event: Event, catalog: Catalog, menu: Menu): void {
    event.stopPropagation();
    this.menuCatalog.set(catalog);
    menu.toggle(event);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.editingCatalog.set(null);
  }

  closeStatus(): void {
    this.statusCatalog.set(null);
  }

  onSaved(mode: 'create' | 'edit'): void {
    this.closeForm();
    this.messageService.add({
      severity: 'success',
      summary: mode === 'create' ? 'Catálogo creado' : 'Catálogo actualizado',
      detail:
        mode === 'create'
          ? 'El catálogo se registró correctamente.'
          : 'Los cambios se guardaron correctamente.',
    });
    void this.load();
  }

  onStatusChanged(): void {
    const wasActive = this.statusCatalog()?.is_active ?? false;
    this.closeStatus();
    this.messageService.add({
      severity: 'success',
      summary: wasActive ? 'Catálogo desactivado' : 'Catálogo activado',
      detail: wasActive
        ? 'El catálogo ya no se ofrece en los formularios nuevos.'
        : 'El catálogo vuelve a estar disponible en los formularios.',
    });
    void this.load();
  }

  clearFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.typeControl.setValue('all', { emitEvent: false });
    this.searchTerm.set('');
    this.typeFilter.set('all');
    this.first.set(0);
  }
}
