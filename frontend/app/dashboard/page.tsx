'use client';

import Link from 'next/link';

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
          Welcome, {user?.name}. Find a service you need and book it in a few
          clicks, or check on your existing bookings.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/services"
            className="rounded-md bg-accent px-4 py-2 font-semibold text-accent-text hover:bg-accent-hover"
          >
            Book a service
          </Link>
          <Link
            href="/bookings"
            className="rounded-md border border-border px-4 py-2 hover:bg-surface-hover"
          >
            My bookings
          </Link>
        </div>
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
