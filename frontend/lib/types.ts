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
