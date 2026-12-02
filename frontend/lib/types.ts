export type Role = 'CUSTOMER' | 'ADMIN';

export interface ApiResponse<T> {
  success: true;
  message: string;
  data: T;
}

export interface PaginatedResponse<T> {
  success: true;
  message: string;
  data: T[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface FieldError {
  field: string;
  message: string;
}

export interface ApiError {
  message: string;
  code: string;
  details: FieldError[] | unknown | null;
  status: number;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  created_at: string;
}

export interface SessionData {
  user: User;
  csrf_token: string;
}

export interface Service {
  id: number;
  name: string;
  description: string | null;
  category: string;
  /** Always a JSON number from the API */
  price: number;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ServiceInput {
  name: string;
  description: string | null;
  category: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
}

export type ServiceSortBy =
  'name' | 'price' | 'duration_minutes' | 'created_at';
export type SortOrder = 'asc' | 'desc';
export type ServiceStatusFilter = 'all' | 'active' | 'inactive';

/** Filters for the service list. Empty string means "not set". */
export interface ServiceQuery {
  page: number;
  limit: number;
  search: string;
  category: string;
  min_price: string;
  max_price: string;
  sort_by: ServiceSortBy;
  sort_order: SortOrder;
  /** Admin only */
  status: ServiceStatusFilter;
}
