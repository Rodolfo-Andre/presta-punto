export interface CatalogType {
  code: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface CatalogMetadata {
  symbol?: string;
  length?: number;
  numeric?: boolean;
  [key: string]: unknown;
}

export interface Catalog {
  id: string;
  owner_id: string | null;
  type: string;
  code: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  is_system: boolean;
  metadata: CatalogMetadata;
  created_at: string;
  updated_at: string;
}

export interface CatalogInput {
  type: string;
  code: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  metadata: CatalogMetadata;
}

export interface CatalogUpdateInput {
  name: string;
  sort_order: number;
  is_active: boolean;
  metadata: CatalogMetadata;
}

export interface CatalogUsage {
  loans_count: number;
  people_count: number;
  total_count: number;
}

export interface CatalogFormRawValue {
  type: string;
  code: string;
  name: string;
  sort_order: number | null;
  is_active: boolean;
  symbol: string;
  document_length: number | null;
  document_numeric: boolean;
}
