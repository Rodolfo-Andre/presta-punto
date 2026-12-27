import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import type { TableLazyLoadEvent } from 'primeng/types/table';
import { LoansComponent } from './loans.component';
import { LoansService } from '../services/loans.service';

describe('LoansComponent con el listado vacío', () => {
  let fixture: ComponentFixture<LoansComponent>;
  let component: LoansComponent;
  let listSpy: jasmine.Spy;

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
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoansComponent);
    component = fixture.componentInstance;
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
    expect(component.statusControl.value).toBe('all');
  });
});
