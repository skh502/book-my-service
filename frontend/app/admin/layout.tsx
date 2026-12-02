'use client';

import type { ReactNode } from 'react';

import ProtectedRoute from '@/components/ProtectedRoute';

// Guards every page under /admin/*
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <ProtectedRoute roles={['ADMIN']}>{children}</ProtectedRoute>;
}
