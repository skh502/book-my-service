import { apiRequest } from '@/lib/api';
import type {
  ApiResponse,
  Booking,
  BookingInput,
  BookingQuery,
  BookingSortBy,
  BookingStatus,
  PaginatedResponse,
} from '@/lib/types';

export const BOOKING_STATUSES: { value: BookingStatus; label: string }[] = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export function statusLabel(status: BookingStatus): string {
  return BOOKING_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export const DEFAULT_BOOKING_QUERY: BookingQuery = {
  page: 1,
  limit: 10,
  status: '',
  from_date: '',
  to_date: '',
  sort_by: 'created_at',
  sort_order: 'desc',
};

export const BOOKING_SORT_OPTIONS: {
  value: string;
  label: string;
  sort_by: BookingSortBy;
  sort_order: 'asc' | 'desc';
}[] = [
  {
    value: 'created_at:desc',
    label: 'Recently booked',
    sort_by: 'created_at',
    sort_order: 'desc',
  },
  {
    value: 'scheduled_at:asc',
    label: 'Date (soonest first)',
    sort_by: 'scheduled_at',
    sort_order: 'asc',
  },
  {
    value: 'scheduled_at:desc',
    label: 'Date (latest first)',
    sort_by: 'scheduled_at',
    sort_order: 'desc',
  },
  {
    value: 'total_price:asc',
    label: 'Price (low to high)',
    sort_by: 'total_price',
    sort_order: 'asc',
  },
  {
    value: 'total_price:desc',
    label: 'Price (high to low)',
    sort_by: 'total_price',
    sort_order: 'desc',
  },
];

const STATUS_VALUES = new Set<string>(BOOKING_STATUSES.map((s) => s.value));
const SORT_BY_VALUES = new Set<string>(
  BOOKING_SORT_OPTIONS.map((o) => o.sort_by),
);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Read list filters from URL search params, ignoring anything invalid. */
export function parseBookingQuery(params: URLSearchParams): BookingQuery {
  const page = Number(params.get('page'));
  const status = params.get('status') ?? '';
  const sortBy = params.get('sort_by') ?? '';
  const sortOrder = params.get('sort_order');
  const from = params.get('from_date') ?? '';
  const to = params.get('to_date') ?? '';
  return {
    ...DEFAULT_BOOKING_QUERY,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    status: STATUS_VALUES.has(status) ? (status as BookingStatus) : '',
    from_date: DATE_RE.test(from) ? from : '',
    to_date: DATE_RE.test(to) ? to : '',
    sort_by: SORT_BY_VALUES.has(sortBy)
      ? (sortBy as BookingSortBy)
      : DEFAULT_BOOKING_QUERY.sort_by,
    sort_order:
      sortOrder === 'asc' || sortOrder === 'desc' ? sortOrder : 'desc',
  };
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** A Date as ISO 8601 in the user's own timezone, e.g. 2026-12-10T10:00:00+05:45. */
export function toOffsetISO(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Combine a date input (YYYY-MM-DD) and a time input (HH:mm), both local. */
export function combineDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}`);
}

/** Today as YYYY-MM-DD in local time (for `min` on date inputs). */
export function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Query string for a filter set (with leading "?", or "" when empty).
 * Defaults are left out. With `forApi` the date range becomes full local days
 * (start of the first day to the end of the last) and the page size is added.
 */
export function toBookingQueryString(
  query: BookingQuery,
  forApi = false,
): string {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);

  if (forApi) {
    if (query.from_date) {
      params.set(
        'from_date',
        toOffsetISO(combineDateTime(query.from_date, '00:00:00')),
      );
    }
    if (query.to_date) {
      params.set(
        'to_date',
        toOffsetISO(combineDateTime(query.to_date, '23:59:59')),
      );
    }
    params.set('sort_by', query.sort_by);
    params.set('sort_order', query.sort_order);
    params.set('page', String(query.page));
    params.set('limit', String(query.limit));
  } else {
    if (query.from_date) params.set('from_date', query.from_date);
    if (query.to_date) params.set('to_date', query.to_date);
    if (
      query.sort_by !== DEFAULT_BOOKING_QUERY.sort_by ||
      query.sort_order !== DEFAULT_BOOKING_QUERY.sort_order
    ) {
      params.set('sort_by', query.sort_by);
      params.set('sort_order', query.sort_order);
    }
    if (query.page > 1) params.set('page', String(query.page));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** True if any filter (not sort or page) is set. */
export function hasBookingFilters(query: BookingQuery): boolean {
  return !!(query.status || query.from_date || query.to_date);
}

/** The backend makes the final call; this only decides whether to show the button. */
export function canCancel(booking: Booking): boolean {
  return booking.status === 'PENDING' || booking.status === 'CONFIRMED';
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function createBooking(input: BookingInput) {
  return apiRequest<ApiResponse<Booking>>('/bookings', {
    method: 'POST',
    body: input,
    raw: true,
  });
}

export function listMyBookings(queryString: string) {
  return apiRequest<PaginatedResponse<Booking>>(`/bookings/my${queryString}`, {
    raw: true,
  });
}

export function getBooking(id: number) {
  return apiRequest<Booking>(`/bookings/${id}`);
}

export function cancelBooking(id: number, reason: string | null) {
  return apiRequest<ApiResponse<Booking>>(`/bookings/${id}/cancel`, {
    method: 'POST',
    body: reason ? { reason } : undefined,
    raw: true,
  });
}
