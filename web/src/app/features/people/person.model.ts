export type PersonStatusFilter = 'active' | 'inactive' | 'all';

export interface Person {
  id: string;
  first_name: string;
  last_name: string;
  document_type_id: string | null;
  document_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  deleted_at: string | null;
  deleted_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonInput {
  first_name: string;
  last_name: string;
  document_type_id: string | null;
  document_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

export interface PersonFilters {
  search: string;
  status: PersonStatusFilter;
  page: number;
  pageSize: number;
}

export interface PeoplePage {
  rows: Person[];
  total: number;
}

export interface DocumentTypeMetadata {
  length?: number;
  numeric?: boolean;
  [key: string]: unknown;
}

export interface DocumentType {
  id: string;
  code: string;
  name: string;
  metadata: DocumentTypeMetadata;
}
