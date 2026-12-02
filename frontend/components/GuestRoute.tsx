'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { FullPageLoader } from '@/components/ProtectedRoute';
import { dashboardPath, useAuth } from '@/context/AuthContext';

export default function GuestRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace(dashboardPath(user.role));
  }, [loading, user, router]);

  if (loading || user) return <FullPageLoader />;
  return <>{children}</>;
}
