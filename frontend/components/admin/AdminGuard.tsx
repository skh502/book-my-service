'use client';

import type { ReactNode } from 'react';

import ProtectedRoute from '@/components/ProtectedRoute';

export default function AdminGuard({ children }: { children: ReactNode }) {
  return <ProtectedRoute roles={['ADMIN']}>{children}</ProtectedRoute>;
}
