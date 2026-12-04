import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { MenuItem, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { Menu, MenuModule } from 'primeng/menu';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { Table, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import {
  LOAN_STATUS_DISPLAY,
  LoanStatusDisplay,
  formatCurrency,
  formatDateOnly,
  personLabel,
  startOfToday,
  toDateOnly,
} from './loan-format';
import {
  Loan,
  LoanFilters,
  LoanFinancialStatusFilter,
  LoanPerson,
  LoanSortField,
  LoanSortOrder,
} from './loan.model';
import { LoanDetailDialogComponent } from './loan-detail-dialog.component';
import { LoanFormDialogComponent } from './loan-form-dialog.component';
import { LoanVoidDialogComponent } from './loan-void-dialog.component';
import { LoansError, LoansService } from './loans.service';

interface SelectOption<T> {
  label: string;
  value: T;
}

const SORT_FIELDS: readonly LoanSortField[] = [
  'person_full_name',
  'amount',
  'balance',
  'disbursement_date',
  'due_date',
  'financial_status',
];

@Component({
  selector: 'app-loans',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    DatePickerModule,
    InputTextModule,
    MenuModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TableModule,
    TagModule,
    ToastModule,
    LoanFormDialogComponent,
    LoanDetailDialogComponent,
    LoanVoidDialogComponent,
  ],
  providers: [MessageService],
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight app-text">Préstamos</h1>
          <p class="app-text-muted text-sm">
            Consulta montos, saldos y estados calculados por la base de datos.
          </p>
        </div>
        <p-button label="Registrar préstamo" icon="pi pi-plus" (onClick)="openCreate()" />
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
        <div class="flex flex-col gap-3">
          <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div class="flex flex-col gap-1.5 flex-1 sm:min-w-56">
              <label for="loans-search" class="text-sm font-medium app-text">Buscar</label>
              <input
                id="loans-search"
                type="search"
                pInputText
                [formControl]="searchControl"
                class="w-full"
                placeholder="Nombre, apellidos o documento"
              />
            </div>

            <div class="flex flex-col gap-1.5 sm:w-44">
              <label
                id="loans-status-label"
                for="loans-status"
                class="text-sm font-medium app-text"
              >
                Estado
              </label>
              <p-select
                inputId="loans-status"
                [formControl]="statusControl"
                [options]="statusOptions"
                optionLabel="label"
                optionValue="value"
                ariaLabelledBy="loans-status-label"
                [fluid]="true"
              />
            </div>

            <div class="flex flex-col gap-1.5 sm:w-64">
              <label
                id="loans-person-label"
                for="loans-person"
                class="text-sm font-medium app-text"
              >
                Persona
              </label>
              <p-select
                inputId="loans-person"
                [formControl]="personControl"
                [options]="personFilterOptions()"
                optionLabel="label"
                optionValue="value"
                ariaLabelledBy="loans-person-label"
                [filter]="true"
                filterBy="label"
                [loading]="loadingPeople()"
                [fluid]="true"
              />
              @if (peopleError()) {
                <small class="app-danger text-xs" aria-live="polite">
                  No se pudieron cargar las personas.
                </small>
              }
            </div>

            <div class="flex flex-col gap-1.5 sm:w-24">
              <label
                id="loans-pagesize-label"
                for="loans-pagesize"
                class="text-sm font-medium app-text"
              >
                Filas
              </label>
              <p-select
                inputId="loans-pagesize"
                [formControl]="pageSizeControl"
                [options]="pageSizeOptions"
                optionLabel="label"
                optionValue="value"
                ariaLabelledBy="loans-pagesize-label"
                [fluid]="true"
              />
            </div>
          </div>

          <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div class="flex flex-col gap-1.5 sm:w-48">
              <label for="loans-from" class="text-sm font-medium app-text">
                Desembolso desde
              </label>
              <p-datepicker
                inputId="loans-from"
                [formControl]="fromControl"
                dateFormat="dd/mm/yy"
                [maxDate]="today"
                [readonlyInput]="true"
                [showIcon]="true"
                [showClear]="true"
                [fluid]="true"
              />
            </div>

            <div class="flex flex-col gap-1.5 sm:w-48">
              <label for="loans-to" class="text-sm font-medium app-text">Desembolso hasta</label>
              <p-datepicker
                inputId="loans-to"
                [formControl]="toControl"
                dateFormat="dd/mm/yy"
                [minDate]="fromDate()"
                [maxDate]="today"
                [readonlyInput]="true"
                [showIcon]="true"
                [showClear]="true"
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
        </div>

        @if (loading() && rows().length === 0) {
          <div
            class="app-surface border app-border rounded-md p-4 space-y-4"
            aria-busy="true"
            aria-live="polite"
          >
            <span class="sr-only">Cargando préstamos…</span>
            @for (row of skeletonRows; track $index) {
              <div class="grid grid-cols-2 md:grid-cols-5 gap-4">
                <p-skeleton width="80%" height="1rem" />
                <p-skeleton width="60%" height="1rem" />
                <p-skeleton width="70%" height="1rem" />
                <p-skeleton width="50%" height="1rem" />
                <p-skeleton width="40%" height="1rem" />
              </div>
            }
          </div>
        } @else {
          <div class="app-surface border app-border rounded-md overflow-hidden">
            <div class="overflow-x-auto">
              <p-table
                #loansTable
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
                [tableStyle]="{ 'min-width': '44rem' }"
                (onLazyLoad)="onLazyLoad($event)"
              >
                <ng-template #header>
                  <tr>
                    <th scope="col" pSortableColumn="person_full_name" class="text-left">
                      <div class="flex items-center gap-1">
                        Persona
                        <p-sort-icon field="person_full_name" />
                      </div>
                    </th>
                    <th
                      scope="col"
                      pSortableColumn="amount"
                      class="text-right hidden md:table-cell"
                    >
                      <div class="flex items-center justify-end gap-1">
                        Monto
                        <p-sort-icon field="amount" />
                      </div>
                    </th>
                    <th scope="col" class="text-right hidden lg:table-cell">Interés</th>
                    <th scope="col" class="text-right hidden lg:table-cell">Total a pagar</th>
                    <th scope="col" class="text-right hidden xl:table-cell">Pagado</th>
                    <th scope="col" pSortableColumn="balance" class="text-right">
                      <div class="flex items-center justify-end gap-1">
                        Saldo pendiente
                        <p-sort-icon field="balance" />
                      </div>
                    </th>
                    <th
                      scope="col"
                      pSortableColumn="due_date"
                      class="text-left hidden md:table-cell"
                    >
                      <div class="flex items-center gap-1">
                        Vencimiento
                        <p-sort-icon field="due_date" />
                      </div>
                    </th>
                    <th scope="col" pSortableColumn="financial_status" class="text-left">
                      <div class="flex items-center gap-1">
                        Estado
                        <p-sort-icon field="financial_status" />
                      </div>
                    </th>
                    <th scope="col" class="text-right">
                      <span class="sr-only">Acciones</span>
                    </th>
                  </tr>
                </ng-template>

                <ng-template #body let-loan>
                  @let status = statusOf(loan);
                  <tr>
                    <td>
                      <button
                        type="button"
                        class="app-focus app-touch inline-flex items-center text-left font-medium app-text hover:underline"
                        (click)="openDetail(loan)"
                      >
                        {{ loan.person_full_name }}
                      </button>
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden md:table-cell">
                      {{ formatCurrency(loan.amount, loan.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden lg:table-cell">
                      {{ formatCurrency(loan.interest_amount, loan.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden lg:table-cell">
                      {{ formatCurrency(loan.total_due, loan.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap hidden xl:table-cell">
                      {{ formatCurrency(loan.paid_amount, loan.currency_code) }}
                    </td>
                    <td class="text-right tabular-nums whitespace-nowrap font-semibold app-text">
                      {{ formatCurrency(loan.balance, loan.currency_code) }}
                    </td>
                    <td class="whitespace-nowrap hidden md:table-cell">
                      {{ formatDateOnly(loan.due_date) }}
                    </td>
                    <td>
                      <p-tag
                        [severity]="status.severity"
                        [value]="status.label"
                        [icon]="status.icon"
                      />
                    </td>
                    <td class="text-right">
                      <p-button
                        icon="pi pi-ellipsis-v"
                        severity="secondary"
                        [text]="true"
                        [rounded]="true"
                        styleClass="app-touch"
                        [ariaLabel]="'Acciones del préstamo de ' + loan.person_full_name"
                        (onClick)="openRowMenu($event, loan, rowMenu)"
                      />
                    </td>
                  </tr>
                </ng-template>

                <ng-template #emptymessage>
                  <tr>
                    <td colspan="9" class="p-8 text-center">
                      <div class="flex flex-col items-center gap-3">
                        <i class="pi pi-wallet text-3xl app-text-muted" aria-hidden="true"></i>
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
                            label="Registrar préstamo"
                            icon="pi pi-plus"
                            (onClick)="openCreate()"
                          />
                          @if (!loadingPeople() && !peopleError() && people().length === 0) {
                            <p class="text-sm app-text-muted">
                              No hay personas activas.
                              <a routerLink="/people" class="underline font-medium">
                                Registra una persona
                              </a>
                              para poder crear un préstamo.
                            </p>
                          }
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
      <app-loan-form-dialog [loan]="formLoan()" (saved)="onSaved($event)" (closed)="closeForm()" />
    }

    @if (detailLoan(); as loan) {
      <app-loan-detail-dialog
        [loan]="loan"
        (edit)="openEdit($event)"
        (voidRequested)="openVoid($event)"
        (loanUpdated)="onLoanUpdated($event)"
        (closed)="closeDetail()"
      />
    }

    @if (voidTarget(); as loan) {
      <app-loan-void-dialog [loan]="loan" (voided)="onVoided()" (closed)="closeVoid()" />
    }
  `,
})
export class LoansComponent implements OnInit {
  private readonly loansService = inject(LoansService);
  private readonly messageService = inject(MessageService);

  readonly rows = signal<Loan[]>([]);
  readonly total = signal<number>(0);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly page = signal<number>(1);
  readonly pageSize = signal<number>(10);
  readonly sortField = signal<LoanSortField>('disbursement_date');
  readonly sortOrder = signal<LoanSortOrder>('desc');

  readonly people = signal<LoanPerson[]>([]);
  readonly loadingPeople = signal<boolean>(true);
  readonly peopleError = signal<boolean>(false);

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<LoanFinancialStatusFilter>('all', {
    nonNullable: true,
  });
  readonly personControl = new FormControl<string>('', { nonNullable: true });
  readonly pageSizeControl = new FormControl<number>(10, { nonNullable: true });
  readonly fromControl = new FormControl<Date | null>(null);
  readonly toControl = new FormControl<Date | null>(null);

  readonly searchTerm = signal<string>('');
  readonly financialStatus = signal<LoanFinancialStatusFilter>('all');
  readonly personId = signal<string | null>(null);
  readonly fromDate = signal<Date | null>(null);
  readonly toDate = signal<Date | null>(null);

  readonly today = startOfToday();
  readonly formatCurrency = formatCurrency;
  readonly formatDateOnly = formatDateOnly;

  readonly statusOptions: SelectOption<LoanFinancialStatusFilter>[] = [
    { label: 'Todos', value: 'all' },
    { label: 'Vigentes', value: 'current' },
    { label: 'Vencidos', value: 'overdue' },
    { label: 'Cancelados', value: 'paid' },
    { label: 'Anulados', value: 'voided' },
  ];

  readonly pageSizeOptions: SelectOption<number>[] = [
    { label: '10', value: 10 },
    { label: '20', value: 20 },
    { label: '50', value: 50 },
  ];

  readonly skeletonRows = [0, 1, 2, 3, 4];

  readonly first = computed<number>(() => (this.page() - 1) * this.pageSize());
  readonly hasFilters = computed<boolean>(
    () =>
      this.searchTerm().length > 0 ||
      this.financialStatus() !== 'all' ||
      this.personId() !== null ||
      this.fromDate() !== null ||
      this.toDate() !== null,
  );
  readonly emptyMessage = computed<string>(() =>
    this.hasFilters()
      ? 'No se encontraron préstamos con esos filtros.'
      : 'Aún no hay préstamos registrados.',
  );
  readonly personFilterOptions = computed<SelectOption<string>[]>(() => [
    { label: 'Todas', value: '' },
    ...this.people().map((person) => ({
      label: personLabel(person),
      value: person.id,
    })),
  ]);

  readonly formVisible = signal<boolean>(false);
  readonly formLoan = signal<Loan | null>(null);
  readonly detailLoan = signal<Loan | null>(null);
  readonly voidTarget = signal<Loan | null>(null);
  readonly menuLoan = signal<Loan | null>(null);

  readonly rowMenuItems = computed<MenuItem[]>(() => {
    const loan = this.menuLoan();
    if (!loan) {
      return [];
    }

    const items: MenuItem[] = [
      { label: 'Ver detalle', icon: 'pi pi-eye', command: () => this.openDetail(loan) },
    ];

    if (loan.status === 'active') {
      items.push({
        label: 'Editar',
        icon: 'pi pi-pencil',
        command: () => this.openEdit(loan),
      });

      // Con pagos vigentes el detalle muestra el motivo y deshabilita el botón;
      // un ítem deshabilitado del menú no es accesible con teclado.
      if (loan.active_payments_count === 0) {
        items.push({
          label: 'Anular',
          icon: 'pi pi-ban',
          command: () => this.openVoid(loan),
        });
      }
    }

    return items;
  });

  private readonly loansTable = viewChild<Table>('loansTable');

  private loadSequence = 0;

  constructor() {
    // La tabla se crea después del esqueleto de carga. Cuando aparece, se le
    // aplica el orden actual para que su indicador y nuestra consulta coincidan;
    // a partir de ahí la tabla es la que avisa de los clics en las cabeceras.
    effect(() => {
      const table = this.loansTable();
      if (!table) {
        return;
      }

      const field = this.sortField();
      const order = this.sortOrder() === 'asc' ? 1 : -1;

      untracked(() => {
        if (table.sortField === field && table.sortOrder === order) {
          return;
        }

        table.sortField = field;
        table.sortOrder = order;
        table.sortSingle(false);
      });
    });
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
        this.financialStatus.set(value);
        this.page.set(1);
        void this.load();
      });

    this.personControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.personId.set(value.length > 0 ? value : null);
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

    this.fromControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.fromDate.set(value);
        if (value && this.toControl.value && this.toControl.value < value) {
          this.toControl.setValue(null, { emitEvent: false });
          this.toDate.set(null);
        }
        this.page.set(1);
        void this.load();
      });

    this.toControl.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((value) => {
        this.toDate.set(value);
        this.page.set(1);
        void this.load();
      });
  }

  ngOnInit(): void {
    void this.load();
    void this.loadPeople();
  }

  async load(): Promise<void> {
    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.error.set(null);

    const filters: LoanFilters = {
      search: this.searchControl.value,
      financialStatus: this.statusControl.value,
      personId: this.personControl.value.length > 0 ? this.personControl.value : null,
      disbursementFrom: toDateOnly(this.fromControl.value),
      disbursementTo: toDateOnly(this.toControl.value),
      page: this.page(),
      pageSize: this.pageSize(),
      sortField: this.sortField(),
      sortOrder: this.sortOrder(),
    };

    try {
      const result = await this.loansService.list(filters);
      if (sequence !== this.loadSequence) {
        return;
      }

      this.rows.set(result.rows);
      this.total.set(result.total);

      if (result.rows.length === 0 && result.total > 0) {
        const lastPage = Math.max(1, Math.ceil(result.total / this.pageSize()));
        if (lastPage < this.page()) {
          this.page.set(lastPage);
          void this.load();
          return;
        }
      }
    } catch (error) {
      if (sequence !== this.loadSequence) {
        return;
      }
      this.rows.set([]);
      this.total.set(0);
      this.error.set(
        error instanceof LoansError
          ? error.message
          : 'No se pudieron cargar los préstamos. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      if (sequence === this.loadSequence) {
        this.loading.set(false);
      }
    }
  }

  async loadPeople(): Promise<void> {
    this.loadingPeople.set(true);
    this.peopleError.set(false);

    try {
      this.people.set(await this.loansService.listPeople());
    } catch {
      this.people.set([]);
      this.peopleError.set(true);
    } finally {
      this.loadingPeople.set(false);
    }
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.pageSize();
    const first = event.first ?? 0;

    // Sin filas es un reinicio estructural de la tabla, no una acción del usuario.
    if (rows <= 0) {
      return;
    }

    // Un evento sin `sortField` no viene de un clic en una cabecera: es la
    // tabla reiniciándose. Se conserva el orden actual de la consulta.
    const hasSort = typeof event.sortField === 'string' && event.sortField.length > 0;
    const field = hasSort ? this.normalizeSortField(event.sortField) : this.sortField();
    const order: LoanSortOrder = hasSort
      ? event.sortOrder === -1
        ? 'desc'
        : 'asc'
      : this.sortOrder();

    const page = Math.floor(first / rows) + 1;

    if (
      page === this.page() &&
      rows === this.pageSize() &&
      field === this.sortField() &&
      order === this.sortOrder()
    ) {
      return;
    }

    this.page.set(page);
    this.pageSize.set(rows);
    this.sortField.set(field);
    this.sortOrder.set(order);

    if (this.pageSizeControl.value !== rows) {
      this.pageSizeControl.setValue(rows, { emitEvent: false });
    }

    void this.load();
  }

  statusOf(loan: Loan): LoanStatusDisplay {
    return LOAN_STATUS_DISPLAY[loan.financial_status];
  }

  openCreate(): void {
    this.formLoan.set(null);
    this.formVisible.set(true);
  }

  openEdit(loan: Loan): void {
    this.detailLoan.set(null);
    this.formLoan.set(loan);
    this.formVisible.set(true);
  }

  openDetail(loan: Loan): void {
    this.detailLoan.set(loan);
  }

  openVoid(loan: Loan): void {
    this.voidTarget.set(loan);
  }

  openRowMenu(event: Event, loan: Loan, menu: Menu): void {
    event.stopPropagation();
    this.menuLoan.set(loan);
    menu.toggle(event);
  }

  closeForm(): void {
    this.formVisible.set(false);
    this.formLoan.set(null);
  }

  closeDetail(): void {
    this.detailLoan.set(null);
  }

  onLoanUpdated(loan: Loan): void {
    this.detailLoan.set(loan);
    void this.load();
  }

  closeVoid(): void {
    this.voidTarget.set(null);
  }

  onSaved(mode: 'create' | 'edit'): void {
    this.closeForm();

    if (mode === 'create') {
      this.resetFiltersForCreate();
    }

    this.messageService.add({
      severity: 'success',
      summary: mode === 'create' ? 'Préstamo registrado' : 'Préstamo actualizado',
      detail:
        mode === 'create'
          ? 'El préstamo se registró correctamente.'
          : 'Los cambios se guardaron correctamente.',
    });

    void this.load();
  }

  async onVoided(): Promise<void> {
    const target = this.voidTarget();
    const wasLastRowOnPage = this.rows().length === 1 && this.page() > 1;
    this.closeVoid();

    if (wasLastRowOnPage) {
      this.page.update((page) => page - 1);
    }

    if (target && this.detailLoan()?.id === target.id) {
      try {
        const updated = await this.loansService.getById(target.id);
        if (updated) {
          this.detailLoan.set(updated);
        }
      } catch {
        this.detailLoan.set(null);
      }
    }

    this.messageService.add({
      severity: 'success',
      summary: 'Préstamo anulado',
      detail: 'El préstamo quedó anulado y conserva su historial.',
    });

    void this.load();
  }

  clearFilters(): void {
    this.resetFilterControls();
    void this.load();
  }

  private resetFiltersForCreate(): void {
    this.resetFilterControls();
    this.sortField.set('disbursement_date');
    this.sortOrder.set('desc');
  }

  private resetFilterControls(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.statusControl.setValue('all', { emitEvent: false });
    this.personControl.setValue('', { emitEvent: false });
    this.fromControl.setValue(null, { emitEvent: false });
    this.toControl.setValue(null, { emitEvent: false });
    this.searchTerm.set('');
    this.financialStatus.set('all');
    this.personId.set(null);
    this.fromDate.set(null);
    this.toDate.set(null);
    this.page.set(1);
  }

  private normalizeSortField(field: string | string[] | null | undefined): LoanSortField {
    if (typeof field === 'string' && SORT_FIELDS.includes(field as LoanSortField)) {
      return field as LoanSortField;
    }

    return 'disbursement_date';
  }
}
