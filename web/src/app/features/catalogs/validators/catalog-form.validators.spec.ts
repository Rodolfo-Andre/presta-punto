import { FormControl } from '@angular/forms';
import {
  CATALOG_CODE_PATTERN,
  CURRENCY_CODE_PATTERN,
  buildCatalogMetadata,
  catalogCodeValidator,
  describeCatalogMetadata,
  requiredTrimmed,
  toCatalogInput,
  toCatalogUpdateInput,
} from './catalog-form.validators';
import { Catalog, CatalogFormRawValue } from '../models/catalog.model';

function rawValue(overrides: Partial<CatalogFormRawValue> = {}): CatalogFormRawValue {
  return {
    type: 'currency',
    code: 'USD',
    name: ' Dólar ',
    sort_order: 2,
    is_active: true,
    symbol: ' $ ',
    document_length: null,
    document_numeric: true,
    ...overrides,
  };
}

function catalog(overrides: Partial<Catalog> = {}): Catalog {
  return {
    id: 'catalogo-1',
    owner_id: 'usuario-1',
    type: 'currency',
    code: 'USD',
    name: 'Dólar',
    sort_order: 2,
    is_active: true,
    is_system: false,
    metadata: { symbol: '$' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('requiredTrimmed', () => {
  it('rechaza un valor vacío o solo con espacios', () => {
    expect(requiredTrimmed(new FormControl('   '))).toEqual({ required: true });
  });

  it('acepta un valor con contenido', () => {
    expect(requiredTrimmed(new FormControl(' Moneda '))).toBeNull();
  });
});

describe('catalogCodeValidator', () => {
  it('exige ISO 4217 para las monedas', () => {
    const validator = catalogCodeValidator(() => 'currency');

    expect(validator(new FormControl('USD'))).toBeNull();
    expect(validator(new FormControl('US'))).toEqual({ catalogCode: true });
    expect(validator(new FormControl('US1'))).toEqual({ catalogCode: true });
  });

  it('usa el patrón general para los demás tipos', () => {
    const validator = catalogCodeValidator(() => 'document_type');

    expect(validator(new FormControl('CE_2'))).toBeNull();
    expect(validator(new FormControl('C'))).toEqual({ catalogCode: true });
    expect(validator(new FormControl('con espacio'))).toEqual({ catalogCode: true });
  });

  it('acepta el campo vacío y deja el obligatorio a otro validador', () => {
    expect(catalogCodeValidator(() => 'currency')(new FormControl(''))).toBeNull();
  });

  it('expone los patrones usados por la base de datos', () => {
    expect(CURRENCY_CODE_PATTERN.test('PEN')).toBe(true);
    expect(CATALOG_CODE_PATTERN.test('free_payment')).toBe(true);
  });
});

describe('buildCatalogMetadata', () => {
  it('guarda solo el símbolo en las monedas', () => {
    expect(buildCatalogMetadata(rawValue())).toEqual({ symbol: '$' });
  });

  it('guarda longitud y numericidad en los tipos de documento', () => {
    expect(
      buildCatalogMetadata(
        rawValue({
          type: 'document_type',
          document_length: 9,
          document_numeric: false,
        }),
      ),
    ).toEqual({ length: 9, numeric: false });
  });

  it('usa 8 caracteres por defecto en los tipos de documento', () => {
    expect(
      buildCatalogMetadata(rawValue({ type: 'document_type', document_length: null })),
    ).toEqual({ length: 8, numeric: true });
  });

  it('no inventa metadatos para los tipos genéricos', () => {
    expect(buildCatalogMetadata(rawValue({ type: 'payment_modality' }))).toEqual({});
  });
});

describe('toCatalogInput', () => {
  it('recorta textos y normaliza el orden', () => {
    expect(toCatalogInput(rawValue({ sort_order: null }))).toEqual({
      type: 'currency',
      code: 'USD',
      name: 'Dólar',
      sort_order: 0,
      is_active: true,
      metadata: { symbol: '$' },
    });
  });
});

describe('toCatalogUpdateInput', () => {
  it('no incluye el tipo ni el código en la edición', () => {
    expect(toCatalogUpdateInput(rawValue({ type: 'currency', code: 'USD' }))).toEqual({
      name: 'Dólar',
      sort_order: 2,
      is_active: true,
      metadata: { symbol: '$' },
    });
  });
});

describe('describeCatalogMetadata', () => {
  it('describe el símbolo de una moneda', () => {
    expect(describeCatalogMetadata(catalog())).toBe('Símbolo $');
  });

  it('describe la longitud de un tipo de documento numérico', () => {
    expect(
      describeCatalogMetadata(
        catalog({ type: 'document_type', metadata: { length: 8, numeric: true } }),
      ),
    ).toBe('8 dígitos');
  });

  it('describe la longitud de un tipo de documento alfanumérico', () => {
    expect(
      describeCatalogMetadata(
        catalog({ type: 'document_type', metadata: { length: 9, numeric: false } }),
      ),
    ).toBe('9 alfanumérico');
  });

  it('devuelve un guion cuando no hay metadatos', () => {
    expect(describeCatalogMetadata(catalog({ type: 'payment_modality', metadata: {} }))).toBe(
      '—',
    );
  });
});
