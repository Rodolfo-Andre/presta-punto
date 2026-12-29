import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { OWNER_BENEFICIARY_ID, ReportFilters } from '../models/report.model';
import { ReportFiltersComponent } from './report-filters.component';

const FILTERS: ReportFilters = {
  currencyCode: 'PEN',
  from: null,
  to: null,
  personIds: [],
  beneficiaryIds: [],
  statuses: [],
};

describe('ReportFiltersComponent', () => {
  let fixture: ComponentFixture<ReportFiltersComponent>;
  let component: ReportFiltersComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReportFiltersComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportFiltersComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('filters', FILTERS);
    fixture.componentRef.setInput('currencies', [
      { currency_id: 'pen', currency_code: 'PEN', currency_name: 'Sol' },
    ]);
    fixture.componentRef.setInput('people', [
      { id: 'per-1', first_name: 'Ana', last_name: 'Pérez', document_number: null },
    ]);
    fixture.detectChanges();
  });

  it('ofrece «Prestamista» y personas sin opción «Todos»', () => {
    const options = component.beneficiaryOptions();

    expect(options[0]).toEqual({ label: 'Prestamista', value: OWNER_BENEFICIARY_ID });
    expect(options[1]).toEqual({ label: 'Pérez, Ana', value: 'per-1' });
    expect(options.some((option) => option.value === '')).toBeFalse();
  });

  it('ofrece estados múltiples sin opción «Todos»', () => {
    expect(component.statusOptions).toEqual([
      { label: 'Vigentes', value: 'current' },
      { label: 'Vencidos', value: 'overdue' },
      { label: 'Cancelados', value: 'paid' },
    ]);
  });

  it('emite el filtro con el valor del prestamista', () => {
    const emitted: ReportFilters[] = [];
    component.filtersChange.subscribe((filters) => emitted.push(filters));

    component.beneficiaryControl.setValue([OWNER_BENEFICIARY_ID]);

    expect(emitted[emitted.length - 1].beneficiaryIds).toEqual([OWNER_BENEFICIARY_ID]);
  });

  it('emite copias independientes de los arreglos seleccionados', () => {
    const emitted: ReportFilters[] = [];
    component.filtersChange.subscribe((filters) => emitted.push(filters));

    const selection = ['per-1'];
    component.personControl.setValue(selection);
    selection.push('per-2');

    expect(emitted[emitted.length - 1].personIds).toEqual(['per-1']);
  });

  it('inicia con placeholders y controles vacíos', () => {
    expect(component.personControl.value).toEqual([]);
    expect(component.beneficiaryControl.value).toEqual([]);
    expect(component.statusControl.value).toEqual([]);
    expect(component.form.invalid).toBeFalse();
  });

  it('limpia fechas, personas, beneficiarios y estados conservando la moneda', () => {
    const emitted: ReportFilters[] = [];
    component.filtersChange.subscribe((filters) => emitted.push(filters));
    component.personControl.setValue(['per-1']);
    component.beneficiaryControl.setValue([OWNER_BENEFICIARY_ID]);
    component.statusControl.setValue(['overdue']);
    component.fromControl.setValue(new Date(2026, 10, 1));
    component.toControl.setValue(new Date(2026, 10, 30));

    component.clear();

    expect(emitted[emitted.length - 1]).toEqual({
      currencyCode: 'PEN',
      from: null,
      to: null,
      personIds: [],
      beneficiaryIds: [],
      statuses: [],
    });
  });

  it('refleja cambios externos de filtros en los controles', () => {
    fixture.componentRef.setInput('filters', {
      ...FILTERS,
      personIds: ['per-1'],
      beneficiaryIds: [OWNER_BENEFICIARY_ID],
      statuses: ['current', 'paid'],
    });
    fixture.detectChanges();

    expect(component.personControl.value).toEqual(['per-1']);
    expect(component.beneficiaryControl.value).toEqual([OWNER_BENEFICIARY_ID]);
    expect(component.statusControl.value).toEqual(['current', 'paid']);
  });
});
