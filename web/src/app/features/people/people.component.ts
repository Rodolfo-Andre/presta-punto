import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { MessageService, MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Menu, MenuModule } from 'primeng/menu';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import { PeopleError, PeopleService } from './people.service';
import { Person, PersonFilters, PersonStatusFilter } from './person.model';
import { PersonDeactivateDialogComponent } from './person-deactivate-dialog.component';
import { PersonDetailDialogComponent } from './person-detail-dialog.component';
import { PersonFormDialogComponent } from './person-form-dialog.component';

interface SelectOption<T> {
  label: string;
  value: T;
}

@Component({
  selector: 'app-people',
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
    PersonFormDialogComponent,
    PersonDetailDialogComponent,
    PersonDeactivateDialogComponent,
  ],
  providers: [MessageService],
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight app-text">Personas</h1>
          <p class="app-text-muted text-sm">Directorio de prestatarios.</p>
        </div>
        <p-button label="Registrar persona" icon="pi pi-plus" (onClick)="openCreate()" />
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
            <label for="people-search" class="text-sm font-medium app-text">Buscar</label>
            <input
              id="people-search"
              type="search"
              pInputText
              [formControl]="searchControl"
              class="w-full"
              placeholder="Nombre, apellidos, documento o teléfono"
            />
          </div>

          <div class="flex flex-col gap-1.5 sm:w-48">
            <label
              id="people-status-label"
              for="people-status"
              class="text-sm font-medium app-text"
            >
              Estado
            </label>
            <p-select
              inputId="people-status"
              [formControl]="statusControl"
              [options]="statusOptions"
              optionLabel="label"
              optionValue="value"
              ariaLabelledBy="people-status-label"
              [fluid]="true"
            />
          </div>

          <div class="flex flex-col gap-1.5 sm:w-28">
            <label
              id="people-pagesize-label"
              for="people-pagesize"
              class="text-sm font-medium app-text"
            >
              Filas
            </label>
            <p-select
              inputId="people-pagesize"
              [formControl]="pageSizeControl"
              [options]="pageSizeOptions"
              optionLabel="label"
              optionValue="value"
              ariaLabelledBy="people-pagesize-label"
              [fluid]="true"
            />
          </div>
        </div>

        @if (loading() && rows().length === 0) {
          <div
            class="app-surface border app-border rounded-md p-4 space-y-4"
            aria-busy="true"
            aria-live="polite"
          >
            <span class="sr-only">Cargando personas…</span>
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
                [value]="rows()"
                [lazy]="true"
                [lazyLoadOnInit]="false"
                [paginator]="total() > 0"
                [rows]="pageSize()"
                [first]="first()"
                [totalRecords]="total()"
                [rowsPerPageOptions]="[]"
                [showCurrentPageReport]="true"
                currentPageReportTemplate="Mostrando {first} a {last} de {totalRecords}"
                [loading]="loading()"
                [rowHover]="true"
                dataKey="id"
                [tableStyle]="{ 'min-width': '40rem' }"
                (onLazyLoad)="onLazyLoad($event)"
              >
                <ng-template #header>
                  <tr>
                    <th scope="col" class="text-left">Nombre completo</th>
                    <th scope="col" class="text-left">Documento</th>
                    <th scope="col" class="text-left hidden md:table-cell">Teléfono</th>
                    <th scope="col" class="text-left hidden lg:table-cell">Correo</th>
                    <th scope="col" class="text-left">Estado</th>
                    <th scope="col" class="text-right">
                      <span class="sr-only">Acciones</span>
                    </th>
                  </tr>
                </ng-template>

                <ng-template #body let-person>
                  <tr>
                    <td>
                      <button
                        type="button"
                        class="app-focus app-touch inline-flex items-center text-left font-medium app-text hover:underline"
                        (click)="openDetail(person)"
                      >
                        {{ person.last_name }}, {{ person.first_name }}
                      </button>
                    </td>
                    <td class="app-text">{{ person.document_number ?? '—' }}</td>
                    <td class="app-text hidden md:table-cell">{{ person.phone ?? '—' }}</td>
                    <td class="app-text hidden lg:table-cell break-all">
                      {{ person.email ?? '—' }}
                    </td>
                    <td>
                      @if (person.deleted_at) {
                        <p-tag severity="secondary" value="Dada de baja" icon="pi pi-ban" />
                      } @else {
                        <p-tag severity="success" value="Activa" icon="pi pi-check-circle" />
                      }
                    </td>
                    <td class="text-right">
                      <p-button
                        icon="pi pi-ellipsis-v"
                        severity="secondary"
                        [text]="true"
                        [rounded]="true"
                        styleClass="app-touch"
                        [ariaLabel]="'Acciones de ' + person.first_name + ' ' + person.last_name"
                        (onClick)="openRowMenu($event, person, rowMenu)"
                      />
                    </td>
                  </tr>
                </ng-template>

                <ng-template #emptymessage>
                  <tr>
                    <td colspan="6" class="p-8 text-center">
                      <div class="flex flex-col items-center gap-3">
                        <i class="pi pi-users text-3xl app-text-muted" aria-hidden="true"></i>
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
                            label="Registrar persona"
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
      <app-person-form-dialog
        [person]="editingPerson()"
        (saved)="onSaved($event)"
        (closed)="closeForm()"
      />
    }

    @if (detailPerson(); as person) {
      <app-person-detail-dialog
        [person]="person"
        (edit)="openEdit($event)"
        (deactivate)="openDeactivate($event)"
        (closed)="closeDetail()"
      />
    }

    @if (deactivatingPerson(); as person) {
      <app-person-deactivate-dialog
        [person]="person"
        (deactivated)="onDeactivated()"
        (closed)="closeDeactivate()"
      />
    }
  `,
})
export class PeopleComponent implements OnInit {
  private readonly peopleService = inject(PeopleService);
  private readonly messageService = inject(MessageService);

  readonly rows = signal<Person[]>([]);
  readonly total = signal<number>(0);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly page = signal<number>(1);
  readonly pageSize = signal<number>(10);
  readonly searchTerm = signal<string>('');
  readonly status = signal<PersonStatusFilter>('active');

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<PersonStatusFilter>('active', { nonNullable: true });
  readonly pageSizeControl = new FormControl<number>(10, { nonNullable: true });

  readonly statusOptions: SelectOption<PersonStatusFilter>[] = [
    { label: 'Activas', value: 'active' },
    { label: 'Dadas de baja', value: 'inactive' },
    { label: 'Todas', value: 'all' },
  ];

  readonly pageSizeOptions: SelectOption<number>[] = [
    { label: '10', value: 10 },
    { label: '20', value: 20 },
    { label: '50', value: 50 },
  ];

  readonly skeletonRows = [0, 1, 2, 3, 4];

  readonly first = computed<number>(() => (this.page() - 1) * this.pageSize());
  readonly hasFilters = computed<boolean>(
    () => this.searchTerm().length > 0 || this.status() !== 'active',
  );
  readonly emptyMessage = computed<string>(() =>
    this.hasFilters()
      ? 'No se encontraron personas con esos filtros.'
      : 'Aún no hay personas registradas.',
  );

  readonly formVisible = signal<boolean>(false);
  readonly editingPerson = signal<Person | null>(null);
  readonly detailPerson = signal<Person | null>(null);
  readonly deactivatingPerson = signal<Person | null>(null);
  readonly menuPerson = signal<Person | null>(null);

  readonly rowMenuItems = computed<MenuItem[]>(() => {
    const person = this.menuPerson();
    if (!person) {
      return [];
    }

    const items: MenuItem[] = [
      { label: 'Ver detalle', icon: 'pi pi-eye', command: () => this.openDetail(person) },
    ];

    if (!person.deleted_at) {
      items.push({
        label: 'Editar',
        icon: 'pi pi-pencil',
        command: () => this.openEdit(person),
      });
      items.push({
        label: 'Dar de baja',
        icon: 'pi pi-user-minus',
        command: () => this.openDeactivate(person),
      });
    }

    return items;
  });

  private loadSequence = 0;

  constructor() {
    this.searchControl.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.searchTerm.set(value.trim());
        this.page.set(1);
        void this.load();
      });

    this.statusControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.status.set(value);
        this.page.set(1);
        void this.load();
      });

    this.pageSizeControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.pageSize.set(value);
        this.page.set(1);
        void this.load();
      });
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.error.set(null);

    const filters: PersonFilters = {
      search: this.searchControl.value,
      status: this.statusControl.value,
      page: this.page(),
      pageSize: this.pageSize(),
    };

    try {
      const result = await this.peopleService.list(filters);
      if (sequence !== this.loadSequence) {
        return;
      }
      this.rows.set(result.rows);
      this.total.set(result.total);
    } catch (error) {
      if (sequence !== this.loadSequence) {
        return;
      }
      this.rows.set([]);
      this.total.set(0);
      this.error.set(
        error instanceof PeopleError
          ? error.message
          : 'No se pudieron cargar las personas. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      if (sequence === this.loadSequence) {
        this.loading.set(false);
      }
    }
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.pageSize();
    const first = event.first ?? 0;

    // Sin filas es un reinicio estructural de la tabla, no una acción del usuario.
    if (rows <= 0) {
      return;
    }

    const page = Math.floor(first / rows) + 1;

    if (page === this.page() && rows === this.pageSize()) {
      return;
    }

    this.page.set(page);
    this.pageSize.set(rows);
    if (this.pageSizeControl.value !== rows) {
      this.pageSizeControl.setValue(rows, { emitEvent: false });
    }
    void this.load();
  }

  openCreate(): void {
    this.editingPerson.set(null);
    this.formVisible.set(true);
  }

  openEdit(person: Person): void {
    this.detailPerson.set(null);
    this.editingPerson.set(person);
    this.formVisible.set(true);
  }

  openDetail(person: Person): void {
    this.detailPerson.set(person);
  }

  openDeactivate(person: Person): void {
    this.detailPerson.set(null);
    this.deactivatingPerson.set(person);
  }

  openRowMenu(event: Event, person: Person, menu: Menu): void {
    event.stopPropagation();
    this.menuPerson.set(person);
    menu.toggle(event);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.editingPerson.set(null);
  }

  closeDetail(): void {
    this.detailPerson.set(null);
  }

  closeDeactivate(): void {
    this.deactivatingPerson.set(null);
  }

  onSaved(mode: 'create' | 'edit'): void {
    this.closeForm();

    if (mode === 'create') {
      this.resetFiltersForCreate();
    }

    this.messageService.add({
      severity: 'success',
      summary: mode === 'create' ? 'Persona registrada' : 'Persona actualizada',
      detail:
        mode === 'create'
          ? 'La persona se registró correctamente.'
          : 'Los cambios se guardaron correctamente.',
    });

    void this.load();
  }

  onDeactivated(): void {
    const wasLastRowOnPage =
      this.status() === 'active' && this.rows().length === 1 && this.page() > 1;
    this.closeDeactivate();

    if (wasLastRowOnPage) {
      this.page.update((page) => page - 1);
    }

    this.messageService.add({
      severity: 'success',
      summary: 'Persona dada de baja',
      detail: 'La persona ya no aparece en el listado activo.',
    });

    void this.load();
  }

  clearFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.statusControl.setValue('active', { emitEvent: false });
    this.searchTerm.set('');
    this.status.set('active');
    this.page.set(1);
    void this.load();
  }

  private resetFiltersForCreate(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.statusControl.setValue('active', { emitEvent: false });
    this.searchTerm.set('');
    this.status.set('active');
    this.page.set(1);
  }
}
