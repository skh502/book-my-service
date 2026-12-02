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

export type BookingStatus =
  'PENDING' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

/** The short service object nested in a booking. */
export interface BookingService {
  id: number;
  name: string;
  category: string;
  price: number;
  duration_minutes: number;
}

export interface Booking {
  id: number;
  user_id: number;
  service_id: number;
  service: BookingService;
  scheduled_at: string;
  status: BookingStatus;
  address: string;
  contact_phone: string | null;
  notes: string | null;
  /** Price copied from the service when the booking was made */
  total_price: number;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingInput {
  service_id: number;
  /** ISO 8601 with a timezone offset */
  scheduled_at: string;
  address: string;
  contact_phone: string | null;
  notes: string | null;
}

export type BookingSortBy = 'scheduled_at' | 'created_at' | 'total_price';

/** Filters for "my bookings". Empty string means "not set". Dates are local YYYY-MM-DD. */
export interface BookingQuery {
  page: number;
  limit: number;
  status: BookingStatus | '';
  from_date: string;
  to_date: string;
  sort_by: BookingSortBy;
  sort_order: SortOrder;
}

/** The customer shown on an admin booking. */
export interface BookingCustomer {
  id: number;
  name: string;
  email: string;
}

export interface AdminBooking extends Booking {
  customer: BookingCustomer;
  /** The statuses this booking can move to now. The backend decides, not the UI. */
  allowed_next_statuses: BookingStatus[];
}

export interface UserAdmin {
  id: number;
  name: string;
  email: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  bookings_count: number;
}

export interface DashboardStats {
  bookings: { total: number; by_status: Record<BookingStatus, number> };
  services: { total: number; active: number; inactive: number };
  users: { customers: number };
  /** Completed bookings only */
  revenue: number;
  recent_bookings: AdminBooking[];
}
