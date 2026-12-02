'use client';

import ProtectedRoute from '@/components/ProtectedRoute';
import Card from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';

function Content() {
  const { user } = useAuth();
  return (
    <main className="mx-auto w-full max-w-5xl p-4">
      <Card>
        <h1 className="text-3xl font-semibold">Customer Dashboard</h1>
        <p className="mt-2 text-base text-muted">
          Welcome, {user?.name}. Your bookings will appear here in a later step.
        </p>
      </Card>
    </main>
  );
}

export default function CustomerDashboardPage() {
  return (
    <ProtectedRoute roles={['CUSTOMER']}>
      <Content />
    </ProtectedRoute>
  );
}
