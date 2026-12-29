import { inject, Injectable } from '@angular/core';
import type { PostgrestError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { pageRange } from '../../../core/utils/pagination';
import { matchErrorMessage, PERMISSION_ERROR_MESSAGE } from '../../../core/utils/postgrest-error';
import type { ErrorMessageRule } from '../../../core/utils/postgrest-error';
import { sanitizeSearch } from '../../../core/utils/search';
import { trimToNull } from '../../../core/utils/text';
import {
  DocumentType,
  PeoplePage,
  Person,
  PersonFilters,
  PersonInput,
} from '../models/person.model';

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
  return {
    first_name: input.first_name.trim(),
    last_name: input.last_name.trim(),
    document_type_id: input.document_type_id,
    document_number: trimToNull(input.document_number),
    phone: trimToNull(input.phone),
    email: trimToNull(input.email),
    address: trimToNull(input.address),
    notes: trimToNull(input.notes),
  };
}

const PERSON_CHECK_RULES: readonly ErrorMessageRule[] = [
  ['people_email_format', 'El correo electrónico no tiene un formato válido.'],
  ['people_phone_format', 'El teléfono no tiene un formato válido.'],
  ['people_document_format', 'El documento no tiene un formato válido para el tipo seleccionado.'],
  ['people_deleted_reason_required', 'Indica el motivo de la baja.'],
  [
    'people_active_consistency',
    'El estado de la persona no es válido. Recarga e inténtalo de nuevo.',
  ],
];

const PERSON_BUSINESS_RULES: readonly ErrorMessageRule[] = [
  [
    'saldo pendiente',
    'No se puede dar de baja: la persona tiene préstamos activos con saldo pendiente.',
  ],
  ['motivo de la baja', 'Indica el motivo de la baja.'],
  ['dada de baja', 'La persona está dada de baja y no se puede modificar.'],
  ['estado de la persona', 'El estado de la persona no es válido. Recarga e inténtalo de nuevo.'],
  ['tipo de documento es obligatorio', 'Selecciona el tipo de documento.'],
  [
    'tipo de documento seleccionado no es válido',
    'El tipo de documento seleccionado no es válido.',
  ],
  ['documento debe tener', 'El documento no tiene la longitud esperada para el tipo seleccionado.'],
  [
    'documento debe contener solo números',
    'El documento debe contener solo números para el tipo seleccionado.',
  ],
];

/** Traduce errores técnicos a mensajes claros, sin exponer el documento ni detalles internos. */
export function translatePeopleError(error: PostgrestError): string {
  if (error.code === '23505') {
    return 'Ya existe una persona con ese documento.';
  }

  if (error.code === '23514') {
    return matchErrorMessage(
      error.message,
      PERSON_CHECK_RULES,
      'Los datos de la persona no son válidos. Revisa los campos.',
    );
  }

  if (error.code === 'P0001') {
    return matchErrorMessage(
      error.message,
      PERSON_BUSINESS_RULES,
      'No se pudo guardar la persona. Inténtalo de nuevo.',
    );
  }

  if (error.code === '42501') {
    return PERMISSION_ERROR_MESSAGE;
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

    if (filters.statuses.length === 1 && filters.statuses[0] === 'active') {
      query = query.is('deleted_at', null);
    } else if (filters.statuses.length === 1 && filters.statuses[0] === 'inactive') {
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

    const { from, to } = pageRange(filters.page, filters.pageSize);

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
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
