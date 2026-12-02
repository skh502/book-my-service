import { apiRequest } from '@/lib/api';
import type {
  ApiResponse,
  PaginatedResponse,
  Service,
  ServiceInput,
  ServiceQuery,
  ServiceSortBy,
  SortOrder,
} from '@/lib/types';

export const DEFAULT_QUERY: ServiceQuery = {
  page: 1,
  limit: 9,
  search: '',
  category: '',
  min_price: '',
  max_price: '',
  sort_by: 'created_at',
  sort_order: 'desc',
  status: 'all',
};

export const SORT_OPTIONS: {
  value: string;
  label: string;
  sort_by: ServiceSortBy;
  sort_order: SortOrder;
}[] = [
  {
    value: 'created_at:desc',
    label: 'Newest first',
    sort_by: 'created_at',
    sort_order: 'desc',
  },
  {
    value: 'created_at:asc',
    label: 'Oldest first',
    sort_by: 'created_at',
    sort_order: 'asc',
  },
  {
    value: 'name:asc',
    label: 'Name (A to Z)',
    sort_by: 'name',
    sort_order: 'asc',
  },
  {
    value: 'name:desc',
    label: 'Name (Z to A)',
    sort_by: 'name',
    sort_order: 'desc',
  },
  {
    value: 'price:asc',
    label: 'Price (low to high)',
    sort_by: 'price',
    sort_order: 'asc',
  },
  {
    value: 'price:desc',
    label: 'Price (high to low)',
    sort_by: 'price',
    sort_order: 'desc',
  },
  {
    value: 'duration_minutes:asc',
    label: 'Duration (shortest)',
    sort_by: 'duration_minutes',
    sort_order: 'asc',
  },
  {
    value: 'duration_minutes:desc',
    label: 'Duration (longest)',
    sort_by: 'duration_minutes',
    sort_order: 'desc',
  },
];

const SORT_BY_VALUES = new Set<string>(SORT_OPTIONS.map((o) => o.sort_by));

function positiveInt(value: string | null, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

/** Read list filters from URL search params, ignoring anything invalid. */
export function parseQuery(params: URLSearchParams): ServiceQuery {
  const sortBy = params.get('sort_by') ?? '';
  const sortOrder = params.get('sort_order');
  const status = params.get('status');
  return {
    page: positiveInt(params.get('page'), 1),
    limit: DEFAULT_QUERY.limit,
    search: params.get('search') ?? '',
    category: params.get('category') ?? '',
    min_price: params.get('min_price') ?? '',
    max_price: params.get('max_price') ?? '',
    sort_by: SORT_BY_VALUES.has(sortBy)
      ? (sortBy as ServiceSortBy)
      : DEFAULT_QUERY.sort_by,
    sort_order:
      sortOrder === 'asc' || sortOrder === 'desc' ? sortOrder : 'desc',
    status: status === 'active' || status === 'inactive' ? status : 'all',
  };
}

/**
 * Query string for a filter set (with leading "?", or "" when empty).
 * Defaults are left out. With `forApi` the status filter is sent as `is_active`
 * and the page size is included.
 */
export function toQueryString(query: ServiceQuery, forApi = false): string {
  const params = new URLSearchParams();
  const search = query.search.trim();
  if (search) params.set('search', search);
  if (query.category) params.set('category', query.category);
  if (query.min_price.trim()) params.set('min_price', query.min_price.trim());
  if (query.max_price.trim()) params.set('max_price', query.max_price.trim());

  if (forApi) {
    params.set('sort_by', query.sort_by);
    params.set('sort_order', query.sort_order);
    params.set('page', String(query.page));
    params.set('limit', String(query.limit));
    if (query.status !== 'all') {
      params.set('is_active', String(query.status === 'active'));
    }
  } else {
    if (
      query.sort_by !== DEFAULT_QUERY.sort_by ||
      query.sort_order !== DEFAULT_QUERY.sort_order
    ) {
      params.set('sort_by', query.sort_by);
      params.set('sort_order', query.sort_order);
    }
    if (query.page > 1) params.set('page', String(query.page));
    if (query.status !== 'all') params.set('status', query.status);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** True if any filter (not sort or page) is set. */
export function hasActiveFilters(query: ServiceQuery): boolean {
  return !!(
    query.search.trim() ||
    query.category ||
    query.min_price.trim() ||
    query.max_price.trim() ||
    query.status !== 'all'
  );
}

export function listServices(queryString: string) {
  return apiRequest<PaginatedResponse<Service>>(`/services${queryString}`, {
    raw: true,
  });
}

export function listCategories() {
  return apiRequest<string[]>('/services/categories');
}

export function getService(id: string | number) {
  return apiRequest<Service>(`/services/${encodeURIComponent(String(id))}`);
}

export function createService(input: ServiceInput) {
  return apiRequest<ApiResponse<Service>>('/services', {
    method: 'POST',
    body: input,
    raw: true,
  });
}

export function updateService(id: number, input: Partial<ServiceInput>) {
  return apiRequest<ApiResponse<Service>>(`/services/${id}`, {
    method: 'PATCH',
    body: input,
    raw: true,
  });
}

/** Deactivates by default. With `permanent` it deletes (fails if booked). */
export function deleteService(id: number, permanent = false) {
  return apiRequest<ApiResponse<Service | null>>(
    `/services/${id}${permanent ? '?permanent=true' : ''}`,
    { method: 'DELETE', raw: true },
  );
}

export function formatPrice(price: number): string {
  return price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
