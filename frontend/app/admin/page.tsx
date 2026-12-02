'use client';

import Link from 'next/link';

import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';
import { getDashboard, listUsers } from '@/lib/admin';
import { formatDateTime } from '@/lib/bookings';
import { useFetch } from '@/lib/hooks';
import { formatPrice } from '@/lib/services';
import type { DashboardStats } from '@/lib/types';

// Defined outside the component so the fetcher is the same function every render
const fetchRecentCustomers = () =>
  listUsers('?limit=5&role=CUSTOMER&sort_by=created_at&sort_order=desc');

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-3xl font-semibold">{value}</span>
    </Card>
  );
}

function StatCards({ stats }: { stats: DashboardStats }) {
  const by = stats.bookings.by_status;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard label="Total bookings" value={stats.bookings.total} />
      <StatCard label="Pending" value={by.PENDING} />
      <StatCard label="Confirmed" value={by.CONFIRMED} />
      <StatCard label="In progress" value={by.IN_PROGRESS} />
      <StatCard label="Completed" value={by.COMPLETED} />
      <StatCard label="Cancelled" value={by.CANCELLED} />
      <StatCard label="Active services" value={stats.services.active} />
      <StatCard label="Customers" value={stats.users.customers} />
      <StatCard
        label="Revenue (completed)"
        value={formatPrice(stats.revenue)}
      />
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
    >
      {Array.from({ length: 9 }, (_, i) => (
        <Card key={i} className="h-24 animate-pulse p-4">
          <div className="h-4 w-1/2 rounded bg-border" />
          <div className="mt-3 h-8 w-1/3 rounded bg-border" />
        </Card>
      ))}
    </div>
  );
}

function RecentBookings({ stats }: { stats: DashboardStats }) {
  return (
    <Card className="p-0">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-xl font-semibold">Recent bookings</h2>
        <Link
          href="/admin/bookings"
          className="text-base text-accent hover:underline"
        >
          View all
        </Link>
      </div>
      {stats.recent_bookings.length === 0 ? (
        <p className="px-4 py-6 text-center text-base text-muted">
          No bookings yet. They will show up here when customers make them.
        </p>
      ) : (
        <ul>
          {stats.recent_bookings.map((booking) => (
            <li
              key={booking.id}
              className="border-b border-border last:border-0"
            >
              <Link
                href={`/admin/bookings?booking=${booking.id}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-hover"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {booking.service.name}
                  </span>
                  <span className="block truncate text-sm text-muted">
                    {booking.customer.name},{' '}
                    {formatDateTime(booking.scheduled_at)}
                  </span>
                </span>
                <BookingStatusBadge status={booking.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RecentCustomers() {
  const { data, error, loading, reload } = useFetch(fetchRecentCustomers);
  return (
    <Card className="p-0">
      <h2 className="border-b border-border px-4 py-3 text-xl font-semibold">
        Recent customers
      </h2>
      {error ? (
        <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
          <p role="alert" className="text-base text-red-600">
            {error}
          </p>
          <Button type="button" className="sm:w-auto" onClick={reload}>
            Try again
          </Button>
        </div>
      ) : loading ? (
        <div className="animate-pulse space-y-3 p-4" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-8 rounded bg-border" />
          ))}
        </div>
      ) : !data || data.data.length === 0 ? (
        <p className="px-4 py-6 text-center text-base text-muted">
          No customers yet.
        </p>
      ) : (
        <ul>
          {data.data.map((user) => (
            <li
              key={user.id}
              className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-0"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{user.name}</span>
                <span className="block truncate text-sm text-muted">
                  {user.email}
                </span>
              </span>
              <span className="shrink-0 text-sm text-muted">
                {user.bookings_count}{' '}
                {user.bookings_count === 1 ? 'booking' : 'bookings'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const { data: stats, error, loading, reload } = useFetch(getDashboard);

  return (
    <main className="mx-auto w-full max-w-5xl p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Admin Dashboard</h1>
          <p className="text-base text-muted">
            Welcome, {user?.name}. Here is how the business is doing.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/services"
            className="rounded-md border border-border px-4 py-2 hover:bg-surface-hover"
          >
            Manage services
          </Link>
          <Link
            href="/admin/bookings"
            className="rounded-md bg-accent px-4 py-2 font-semibold text-accent-text hover:bg-accent-hover"
          >
            Manage bookings
          </Link>
        </div>
      </div>

      {error ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-base text-red-600">
            {error}
          </p>
          <Button type="button" className="sm:w-auto" onClick={reload}>
            Try again
          </Button>
        </Card>
      ) : loading || !stats ? (
        <StatsSkeleton />
      ) : (
        <div className="flex flex-col gap-6">
          <StatCards stats={stats} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <RecentBookings stats={stats} />
            </div>
            <div className="lg:col-span-2">
              <RecentCustomers />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
