import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { sanitizeSearch } from '../../../core/utils/search';
import { DocumentType, PeoplePage, Person, PersonFilters, PersonInput } from '../models/person.model';

export { sanitizeSearch };

const PERSON_COLUMNS = [
  'id',
  'first_name',
  'last_name',
  'document_type_id',
  'document_number',
  'phone',
  'email',
  'address',
  'notes',
  'is_active',
  'deleted_at',
  'deleted_reason',
  'created_at',
  'updated_at',
].join(',');

export class PeopleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PeopleError';
  }
}

/** Convierte cadenas vacías en `null` y recorta espacios antes de enviar a la base de datos. */
export function normalizePersonInput(input: PersonInput): PersonInput {
  const clean = (value: string | null): string | null => {
    const trimmed = value?.trim() ?? '';
    return trimmed.length > 0 ? trimmed : null;
  };

  return {
    first_name: input.first_name.trim(),
    last_name: input.last_name.trim(),
    document_type_id: input.document_type_id,
    document_number: clean(input.document_number),
    phone: clean(input.phone),
    email: clean(input.email),
    address: clean(input.address),
    notes: clean(input.notes),
  };
}

/** Traduce errores técnicos a mensajes claros, sin exponer el documento ni detalles internos. */
export function translatePeopleError(error: PostgrestError): string {
  if (error.code === '23505') {
    return 'Ya existe una persona con ese documento.';
  }

  if (error.code === '23514') {
    if (error.message.includes('people_email_format')) {
      return 'El correo electrónico no tiene un formato válido.';
    }
    if (error.message.includes('people_phone_format')) {
      return 'El teléfono no tiene un formato válido.';
    }
    if (error.message.includes('people_document_format')) {
      return 'El documento no tiene un formato válido para el tipo seleccionado.';
    }
    if (error.message.includes('people_deleted_reason_required')) {
      return 'Indica el motivo de la baja.';
    }
    if (error.message.includes('people_active_consistency')) {
      return 'El estado de la persona no es válido. Recarga e inténtalo de nuevo.';
    }
    return 'Los datos de la persona no son válidos. Revisa los campos.';
  }

  if (error.code === 'P0001') {
    if (error.message.includes('saldo pendiente')) {
      return 'No se puede dar de baja: la persona tiene préstamos activos con saldo pendiente.';
    }
    if (error.message.includes('motivo de la baja')) {
      return 'Indica el motivo de la baja.';
    }
    if (error.message.includes('dada de baja')) {
      return 'La persona está dada de baja y no se puede modificar.';
    }
    if (error.message.includes('estado de la persona')) {
      return 'El estado de la persona no es válido. Recarga e inténtalo de nuevo.';
    }
    if (error.message.includes('tipo de documento es obligatorio')) {
      return 'Selecciona el tipo de documento.';
    }
    if (error.message.includes('tipo de documento seleccionado no es válido')) {
      return 'El tipo de documento seleccionado no es válido.';
    }
    if (error.message.includes('documento debe tener')) {
      return 'El documento no tiene la longitud esperada para el tipo seleccionado.';
    }
    if (error.message.includes('documento debe contener solo números')) {
      return 'El documento debe contener solo números para el tipo seleccionado.';
    }
  }

  if (error.code === '42501') {
    return 'No tienes permiso para realizar esta acción.';
  }

  return 'No se pudo guardar la persona. Inténtalo de nuevo.';
}

@Injectable({
  providedIn: 'root',
})
export class PeopleService {
  private readonly supabase = inject(SupabaseService);

  async list(filters: PersonFilters): Promise<PeoplePage> {
    let query = this.supabase.client.from('people').select(PERSON_COLUMNS, { count: 'exact' });

    if (filters.status === 'active') {
      query = query.is('deleted_at', null);
    } else if (filters.status === 'inactive') {
      query = query.not('deleted_at', 'is', null);
    }

    const search = sanitizeSearch(filters.search);
    if (search.length > 0) {
      query = query.or(
        [
          `first_name.ilike.%${search}%`,
          `last_name.ilike.%${search}%`,
          `document_number.ilike.%${search}%`,
          `phone.ilike.%${search}%`,
        ].join(','),
      );
    }

    const from = (filters.page - 1) * filters.pageSize;
    const to = from + filters.pageSize - 1;

    const { data, error, count } = await query
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new PeopleError('No se pudieron cargar las personas.');
    }

    return {
      rows: (data ?? []) as unknown as Person[],
      total: count ?? 0,
    };
  }

  async getById(id: string): Promise<Person | null> {
    const { data, error } = await this.supabase.client
      .from('people')
      .select(PERSON_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      throw new PeopleError('No se pudo cargar la persona.');
    }

    return (data as unknown as Person | null) ?? null;
  }

  async create(input: PersonInput): Promise<void> {
    const { error } = await this.supabase.client.from('people').insert(normalizePersonInput(input));

    if (error) {
      throw new PeopleError(translatePeopleError(error));
    }
  }

  async update(id: string, input: PersonInput): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('people')
      .update(normalizePersonInput(input))
      .eq('id', id)
      .is('deleted_at', null)
      .select('id')
      .maybeSingle();

    if (error) {
      throw new PeopleError(translatePeopleError(error));
    }

    if (!data) {
      throw new PeopleError('La persona no existe o ya está dada de baja. Recarga el listado.');
    }
  }

  async deactivate(id: string, reason: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('people')
      .update({
        deleted_at: new Date().toISOString(),
        is_active: false,
        deleted_reason: reason.trim(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select('id')
      .maybeSingle();

    if (error) {
      throw new PeopleError(translatePeopleError(error));
    }

    if (!data) {
      throw new PeopleError('La persona no existe o ya está dada de baja. Recarga el listado.');
    }
  }

  async listDocumentTypes(): Promise<DocumentType[]> {
    const { data, error } = await this.supabase.client
      .from('catalogs')
      .select('id, code, name, metadata')
      .eq('type', 'document_type')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) {
      throw new PeopleError('No se pudieron cargar los tipos de documento.');
    }

    return (data ?? []) as unknown as DocumentType[];
  }
}
