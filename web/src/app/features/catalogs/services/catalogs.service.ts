import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import {
  Catalog,
  CatalogInput,
  CatalogType,
  CatalogUpdateInput,
  CatalogUsage,
} from '../models/catalog.model';

const CATALOG_COLUMNS = [
  'id',
  'owner_id',
  'type',
  'code',
  'name',
  'sort_order',
  'is_active',
  'is_system',
  'metadata',
  'created_at',
  'updated_at',
].join(',');

export class CatalogsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogsError';
  }
}

/** Traduce errores técnicos a mensajes claros, sin detalles internos. */
export function translateCatalogsError(error: PostgrestError): string {
  if (error.code === '23505') {
    return 'Ya existe un catálogo con ese código para el tipo seleccionado.';
  }

  if (error.code === '23503') {
    return 'El tipo de catálogo no es válido.';
  }

  if (error.code === '23514') {
    return 'Los datos del catálogo no son válidos. Revisa los campos.';
  }

  if (error.code === '42501') {
    return 'No tienes permiso para realizar esta acción.';
  }

  if (error.code === 'P0001') {
    const message = error.message;

    if (message.includes('Ya existe')) {
      return 'Ya existe un catálogo con ese código para el tipo seleccionado.';
    }
    if (message.includes('símbolo')) {
      return 'El símbolo de la moneda es obligatorio.';
    }
    if (message.includes('ISO 4217')) {
      return 'El código de la moneda debe ser ISO 4217 de 3 letras.';
    }
    if (message.includes('longitud')) {
      return 'La longitud del tipo de documento debe estar entre 1 y 30.';
    }
    if (message.includes('numeric')) {
      return 'Indica si el documento es solo numérico.';
    }
    if (message.includes('metadatos')) {
      return 'Los metadatos del catálogo no son válidos.';
    }
    if (message.includes('en uso')) {
      return 'No se puede desactivar: el catálogo está en uso.';
    }
    if (message.includes('solo lectura')) {
      return 'Los catálogos del sistema son de solo lectura.';
    }
    if (message.includes('no se pueden modificar')) {
      return 'El tipo y el código no se pueden modificar después del alta.';
    }
    if (message.includes('inactivo')) {
      return 'El tipo de catálogo está inactivo.';
    }
    if (message.includes('no existe')) {
      return 'El tipo de catálogo no es válido.';
    }
    if (message.includes('obligatorio')) {
      return 'Completa los campos obligatorios.';
    }
    if (message.includes('código')) {
      return 'El código no tiene un formato válido.';
    }

    return 'No se pudo guardar el catálogo. Revisa los datos.';
  }

  return 'No se pudo guardar el catálogo. Inténtalo de nuevo.';
}

@Injectable({
  providedIn: 'root',
})
export class CatalogsService {
  private readonly supabase = inject(SupabaseService);

  async listTypes(): Promise<CatalogType[]> {
    const { data, error } = await this.supabase.client
      .from('catalog_types')
      .select('code, name, description, sort_order, is_active')
      .order('sort_order', { ascending: true })
      .order('code', { ascending: true });

    if (error) {
      throw new CatalogsError('No se pudieron cargar los tipos de catálogo.');
    }

    return (data ?? []) as unknown as CatalogType[];
  }

  async list(): Promise<Catalog[]> {
    const { data, error } = await this.supabase.client
      .from('catalogs')
      .select(CATALOG_COLUMNS)
      .order('type', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (error) {
      throw new CatalogsError('No se pudieron cargar los catálogos.');
    }

    return (data ?? []) as unknown as Catalog[];
  }

  async create(input: CatalogInput): Promise<void> {
    const { error } = await this.supabase.client.from('catalogs').insert(input);

    if (error) {
      throw new CatalogsError(translateCatalogsError(error));
    }
  }

  async update(id: string, input: CatalogUpdateInput): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('catalogs')
      .update(input)
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      throw new CatalogsError(translateCatalogsError(error));
    }

    if (!data) {
      throw new CatalogsError('El catálogo no existe o no se puede modificar. Recarga el listado.');
    }
  }

  async setActive(id: string, isActive: boolean): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('catalogs')
      .update({ is_active: isActive })
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      throw new CatalogsError(translateCatalogsError(error));
    }

    if (!data) {
      throw new CatalogsError('El catálogo no existe o no se puede modificar. Recarga el listado.');
    }
  }

  async usage(id: string): Promise<CatalogUsage> {
    const { data, error } = await this.supabase.client
      .rpc('get_catalog_usage', { p_catalog_id: id })
      .single();

    if (error) {
      throw new CatalogsError('No se pudo comprobar el uso del catálogo.');
    }

    return data as unknown as CatalogUsage;
  }
}
