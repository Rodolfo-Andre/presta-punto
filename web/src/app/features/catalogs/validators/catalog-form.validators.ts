import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import {
  Catalog,
  CatalogFormRawValue,
  CatalogInput,
  CatalogMetadata,
  CatalogUpdateInput,
} from '../models/catalog.model';

export const CATALOG_CODE_PATTERN = /^[A-Za-z0-9_]{2,40}$/;
export const CURRENCY_CODE_PATTERN = /^[A-Za-z]{3}$/;

function stringValue(control: AbstractControl | null): string {
  return typeof control?.value === 'string' ? control.value.trim() : '';
}

/** Obligatorio, ignorando los espacios al inicio y al final. */
export const requiredTrimmed: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  stringValue(control).length > 0 ? null : { required: true };

/** Valida el código con el formato del tipo seleccionado. */
export function catalogCodeValidator(getType: () => string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = stringValue(control);
    if (value.length === 0) {
      return null;
    }

    const pattern = getType() === 'currency' ? CURRENCY_CODE_PATTERN : CATALOG_CODE_PATTERN;
    return pattern.test(value) ? null : { catalogCode: true };
  };
}

export function buildCatalogMetadata(raw: CatalogFormRawValue): CatalogMetadata {
  if (raw.type === 'currency') {
    return { symbol: raw.symbol.trim() };
  }

  if (raw.type === 'document_type') {
    return {
      length: raw.document_length ?? 8,
      numeric: raw.document_numeric,
    };
  }

  return {};
}

export function toCatalogInput(raw: CatalogFormRawValue): CatalogInput {
  return {
    type: raw.type,
    code: raw.code.trim(),
    name: raw.name.trim(),
    sort_order: raw.sort_order ?? 0,
    is_active: raw.is_active,
    metadata: buildCatalogMetadata(raw),
  };
}

export function toCatalogUpdateInput(raw: CatalogFormRawValue): CatalogUpdateInput {
  return {
    name: raw.name.trim(),
    sort_order: raw.sort_order ?? 0,
    is_active: raw.is_active,
    metadata: buildCatalogMetadata(raw),
  };
}

/** Texto breve de los metadatos para la columna «Detalle». */
export function describeCatalogMetadata(catalog: Catalog): string {
  if (catalog.type === 'currency') {
    const symbol = catalog.metadata.symbol;
    return typeof symbol === 'string' && symbol.trim().length > 0 ? `Símbolo ${symbol}` : '—';
  }

  if (catalog.type === 'document_type') {
    const length = catalog.metadata.length;
    if (typeof length !== 'number' || length <= 0) {
      return '—';
    }

    return `${length} ${catalog.metadata.numeric === false ? 'alfanumérico' : 'dígitos'}`;
  }

  return '—';
}
