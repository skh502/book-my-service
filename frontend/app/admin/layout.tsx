import type { ReactNode } from 'react';

import AdminGuard from '@/components/admin/AdminGuard';

export const instant = false;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminGuard>{children}</AdminGuard>;
}
