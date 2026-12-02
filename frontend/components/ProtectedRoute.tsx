'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { dashboardPath, useAuth } from '@/context/AuthContext';
import type { Role } from '@/lib/types';

export function FullPageLoader() {
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-base text-muted">
      Loading...
    </div>
  );
}

interface Props {
  children: ReactNode;
  /** If set, only these roles may view the page. */
  roles?: Role[];
}

export default function ProtectedRoute({ children, roles }: Props) {
  const { user, loading } = useAuth();
  const router = useRouter();

  const allowed = !!user && (!roles || roles.includes(user.role));

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/login');
    else if (!allowed) router.replace(dashboardPath(user.role));
  }, [loading, user, allowed, router]);

  if (loading || !allowed) return <FullPageLoader />;
  return <>{children}</>;
}
