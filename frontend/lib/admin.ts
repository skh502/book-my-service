import { apiRequest } from '@/lib/api';
import {
  BOOKING_SORT_OPTIONS,
  DEFAULT_BOOKING_QUERY,
  parseBookingQuery,
  statusLabel,
  toBookingQueryString,
} from '@/lib/bookings';
import type {
  AdminBooking,
  ApiResponse,
  BookingQuery,
  BookingSortBy,
  BookingStatus,
  DashboardStats,
  PaginatedResponse,
  SortOrder,
  UserAdmin,
} from '@/lib/types';

export type AdminBookingSortBy = BookingSortBy | 'status';

/** Admin booking filters: the customer ones plus a search and the status sort. */
export interface AdminBookingQuery extends Omit<BookingQuery, 'sort_by'> {
  sort_by: AdminBookingSortBy;
  search: string;
}

export const ADMIN_SORT_OPTIONS: {
  value: string;
  label: string;
  sort_by: AdminBookingSortBy;
  sort_order: SortOrder;
}[] = [
  ...BOOKING_SORT_OPTIONS,
  {
    value: 'status:asc',
    label: 'Status (A to Z)',
    sort_by: 'status',
    sort_order: 'asc',
  },
  {
    value: 'status:desc',
    label: 'Status (Z to A)',
    sort_by: 'status',
    sort_order: 'desc',
  },
];

const SORT_BY_VALUES = new Set<string>(
  ADMIN_SORT_OPTIONS.map((o) => o.sort_by),
);

export const DEFAULT_ADMIN_QUERY: AdminBookingQuery = {
  ...DEFAULT_BOOKING_QUERY,
  search: '',
};

/** Read list filters from URL search params, ignoring anything invalid. */
export function parseAdminQuery(params: URLSearchParams): AdminBookingQuery {
  const base = parseBookingQuery(params);
  const sortBy = params.get('sort_by') ?? '';
  return {
    ...base,
    sort_by: SORT_BY_VALUES.has(sortBy)
      ? (sortBy as AdminBookingSortBy)
      : DEFAULT_ADMIN_QUERY.sort_by,
    search: params.get('search') ?? '',
  };
}

/** Query string (with leading "?", or "" when empty). `forApi` adds paging and sorting. */
export function toAdminQueryString(
  query: AdminBookingQuery,
  forApi = false,
): string {
  // The shared helper does status, dates and the page. Sorting and search are set here.
  const params = new URLSearchParams(
    toBookingQueryString(
      { ...query, sort_by: 'created_at', sort_order: 'desc' },
      forApi,
    ),
  );
  const isDefaultSort =
    query.sort_by === DEFAULT_ADMIN_QUERY.sort_by &&
    query.sort_order === DEFAULT_ADMIN_QUERY.sort_order;
  if (forApi || !isDefaultSort) {
    params.set('sort_by', query.sort_by);
    params.set('sort_order', query.sort_order);
  }
  const search = query.search.trim();
  if (search) params.set('search', search);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** True if any filter (not sort or page) is set. */
export function hasAdminFilters(query: AdminBookingQuery): boolean {
  return !!(
    query.status ||
    query.from_date ||
    query.to_date ||
    query.search.trim()
  );
}

const ACTION_LABELS: Partial<Record<BookingStatus, string>> = {
  CONFIRMED: 'Confirm',
  IN_PROGRESS: 'Start',
  COMPLETED: 'Complete',
  CANCELLED: 'Cancel',
};

/** Button text for moving a booking to this status. */
export function actionLabel(status: BookingStatus): string {
  return ACTION_LABELS[status] ?? statusLabel(status);
}

export function listAdminBookings(queryString: string) {
  return apiRequest<PaginatedResponse<AdminBooking>>(
    `/admin/bookings${queryString}`,
    { raw: true },
  );
}

export function getAdminBooking(id: number) {
  return apiRequest<AdminBooking>(`/admin/bookings/${id}`);
}

export function updateBookingStatus(
  id: number,
  status: BookingStatus,
  reason: string | null,
) {
  return apiRequest<ApiResponse<AdminBooking>>(`/admin/bookings/${id}/status`, {
    method: 'PATCH',
    body: reason ? { status, reason } : { status },
    raw: true,
  });
}

export function listUsers(queryString: string) {
  return apiRequest<PaginatedResponse<UserAdmin>>(
    `/admin/users${queryString}`,
    {
      raw: true,
    },
  );
}

export function getDashboard() {
  return apiRequest<DashboardStats>('/admin/dashboard');
}
