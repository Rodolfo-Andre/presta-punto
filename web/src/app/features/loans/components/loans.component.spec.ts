import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import { makeLoan } from '../../payments/testing/payment.testing';
import { LoansComponent } from './loans.component';
import { LoansService } from '../services/loans.service';

describe('LoansComponent con el listado vacío', () => {
  let fixture: ComponentFixture<LoansComponent>;
  let component: LoansComponent;
  let listSpy: jasmine.Spy;
  let addSpy: jasmine.Spy;

  beforeEach(async () => {
    listSpy = jasmine.createSpy('list').and.resolveTo({ rows: [], total: 0 });

    await TestBed.configureTestingModule({
      imports: [LoansComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        {
          provide: LoansService,
          useValue: {
            list: listSpy,
            listPeople: jasmine.createSpy('listPeople').and.resolveTo([]),
            getById: jasmine.createSpy('getById').and.resolveTo(null),
            softDelete: jasmine.createSpy('softDelete').and.resolveTo(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoansComponent);
    component = fixture.componentInstance;
    addSpy = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('pide el listado una sola vez cuando no hay préstamos', () => {
    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('usa el orden por defecto: creado más reciente primero', () => {
    const filters = listSpy.calls.mostRecent().args[0];

    expect(filters.sortField).toBe('created_at');
    expect(filters.sortOrder).toBe('desc');
    expect(filters.page).toBe(1);
  });

  it('ignora un evento de tabla sin filas (reinicio estructural)', () => {
    component.onLazyLoad({ first: 0, rows: 0 } as TableLazyLoadEvent);

    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('no recarga si el evento repite el estado actual', () => {
    component.onLazyLoad({
      first: 0,
      rows: 10,
      sortField: 'created_at',
      sortOrder: -1,
    } as TableLazyLoadEvent);

    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('ignora un orden distinto que no viene de una cabecera', () => {
    component.onLazyLoad({
      first: 0,
      rows: 10,
      sortField: null,
      sortOrder: 1,
    } as TableLazyLoadEvent);

    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(listSpy.calls.mostRecent().args[0].sortOrder).toBe('desc');
  });

  it('mantiene el orden al cambiar de página', () => {
    component.onLazyLoad({
      first: 10,
      rows: 10,
      sortField: 'created_at',
      sortOrder: -1,
    } as TableLazyLoadEvent);

    expect(listSpy).toHaveBeenCalledTimes(2);
    const filters = listSpy.calls.mostRecent().args[0];
    expect(filters.page).toBe(2);
    expect(filters.sortOrder).toBe('desc');
  });

  it('aplica el orden de una cabecera y vuelve a la primera página', () => {
    component.onLazyLoad({
      first: 0,
      rows: 10,
      sortField: 'amount',
      sortOrder: 1,
    } as TableLazyLoadEvent);

    expect(listSpy).toHaveBeenCalledTimes(2);
    const calls = listSpy.calls.allArgs().map((args) => args[0]);
    const last = calls[calls.length - 1];
    expect(last.sortField).toBe('amount');
    expect(last.sortOrder).toBe('asc');
    expect(last.page).toBe(1);
  });

  it('restablece filtros y orden por creación al registrar un préstamo', () => {
    component.onLazyLoad({
      first: 0,
      rows: 10,
      sortField: 'amount',
      sortOrder: 1,
    } as TableLazyLoadEvent);

    component.onSaved('create');

    const last = listSpy.calls.mostRecent().args[0];
    expect(last.sortField).toBe('created_at');
    expect(last.sortOrder).toBe('desc');
    expect(last.page).toBe(1);
    expect(component.searchControl.value).toBe('');
    expect(component.statusControl.value).toEqual([]);
    expect(component.personControl.value).toEqual([]);
  });

  it('ofrece los estados múltiples de préstamos sin opción «Todos»', () => {
    expect(component.statusOptions).toEqual([
      { label: 'Vigentes', value: 'current' },
      { label: 'Vencidos', value: 'overdue' },
      { label: 'Cancelados', value: 'paid' },
      { label: 'Anulados', value: 'voided' },
    ]);
  });

  it('aplica varios estados y personas con .in y vuelve a la página 1', async () => {
    component.onLazyLoad({
      first: 10,
      rows: 10,
      sortField: 'created_at',
      sortOrder: -1,
    } as TableLazyLoadEvent);
    const callsBefore = listSpy.calls.count();

    component.statusControl.setValue(['current', 'overdue']);
    component.personControl.setValue(['persona-1', 'persona-2']);
    await fixture.whenStable();

    expect(listSpy.calls.count()).toBe(callsBefore + 2);
    const last = listSpy.calls.mostRecent().args[0];
    expect(last.page).toBe(1);
    expect(last.financialStatuses).toEqual(['current', 'overdue']);
    expect(last.personIds).toEqual(['persona-1', 'persona-2']);
  });

  it('limpia los filtros dejando arreglos vacíos y página 1', async () => {
    component.statusControl.setValue(['paid']);
    component.personControl.setValue(['persona-1']);
    await fixture.whenStable();
    component.page.set(3);

    component.clearFilters();
    await fixture.whenStable();

    expect(component.searchControl.value).toBe('');
    expect(component.statusControl.value).toEqual([]);
    expect(component.personControl.value).toEqual([]);
    expect(component.fromControl.value).toBeNull();
    expect(component.toControl.value).toBeNull();
    expect(component.page()).toBe(1);
    const last = listSpy.calls.mostRecent().args[0];
    expect(last.financialStatuses).toEqual([]);
    expect(last.personIds).toEqual([]);
  });

  it('ofrece «Eliminar» en el menú solo para préstamos anulados', () => {
    component.menuLoan.set(makeLoan({ status: 'active' }));
    expect(component.rowMenuItems().map((item) => item.label)).toEqual([
      'Ver detalle',
      'Editar',
      'Anular',
    ]);

    component.menuLoan.set(makeLoan({ status: 'voided', financial_status: 'voided' }));
    expect(component.rowMenuItems().map((item) => item.label)).toEqual(['Ver detalle', 'Eliminar']);
  });

  it('abre el diálogo de eliminación y actualiza la grilla al confirmar', async () => {
    const loan = makeLoan({ status: 'voided', financial_status: 'voided' });
    component.rows.set([loan]);
    component.page.set(2);
    component.detailLoan.set(loan);
    component.openDelete(loan);

    expect(component.deleteTarget()).toEqual(loan);

    await component.onDeleted();

    expect(component.deleteTarget()).toBeNull();
    expect(component.detailLoan()).toBeNull();
    expect(component.page()).toBe(1);
    expect(addSpy).toHaveBeenCalledWith({
      severity: 'success',
      summary: 'Préstamo eliminado',
      detail: 'El préstamo ya no aparece en el listado y conserva su historial.',
    });
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('mantiene la página al eliminar si quedan filas o es la primera', async () => {
    const loan = makeLoan({ status: 'voided', financial_status: 'voided' });
    component.rows.set([loan, makeLoan({ id: 'prestamo-2' })]);
    component.page.set(2);
    component.openDelete(loan);

    await component.onDeleted();

    expect(component.page()).toBe(2);
  });

  it('apila estado y aviso de vencimiento con separación en la columna Estado', async () => {
    component.rows.set([
      makeLoan({
        financial_status: 'current',
        status: 'active',
        days_to_due: 5,
        interest_outstanding: 10,
      }),
    ]);
    component.total.set(1);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const statusCell = fixture.nativeElement.querySelector(
      'td .flex.flex-col.items-start.gap-2',
    ) as HTMLElement | null;
    expect(statusCell).not.toBeNull();
    expect(statusCell?.querySelectorAll('p-tag').length).toBe(2);
  });

  it('oculta el aviso de vencimiento cuando no hay interés pendiente', async () => {
    component.rows.set([
      makeLoan({
        financial_status: 'current',
        status: 'active',
        days_to_due: 5,
        interest_outstanding: 0,
      }),
    ]);
    component.total.set(1);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const statusCell = fixture.nativeElement.querySelector(
      'td .flex.flex-col.items-start.gap-2',
    ) as HTMLElement | null;
    expect(statusCell).not.toBeNull();
    expect(statusCell?.querySelectorAll('p-tag').length).toBe(1);
    expect(statusCell?.textContent).not.toContain('Vence');
    expect(statusCell?.textContent).toContain('Vigente');
  });
});
