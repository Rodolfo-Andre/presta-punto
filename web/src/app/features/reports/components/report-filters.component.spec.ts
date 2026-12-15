import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { OWNER_BENEFICIARY_ID, ReportFilters } from '../models/report.model';
import { ReportFiltersComponent } from './report-filters.component';

const FILTERS: ReportFilters = {
  currencyCode: 'PEN',
  from: null,
  to: null,
  personId: null,
  beneficiaryId: null,
  status: 'all',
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

  it('ofrece «Prestamista» además de las personas activas', () => {
    const options = component.beneficiaryOptions();

    expect(options[0]).toEqual({ label: 'Todos', value: '' });
    expect(options[1]).toEqual({ label: 'Prestamista', value: OWNER_BENEFICIARY_ID });
    expect(options[2]).toEqual({ label: 'Pérez, Ana', value: 'per-1' });
  });

  it('emite el filtro con el valor del prestamista', () => {
    const emitted: ReportFilters[] = [];
    component.filtersChange.subscribe((filters) => emitted.push(filters));

    component.beneficiaryControl.setValue(OWNER_BENEFICIARY_ID);

    expect(emitted[emitted.length - 1].beneficiaryId).toBe(OWNER_BENEFICIARY_ID);
  });
});
