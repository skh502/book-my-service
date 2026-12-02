'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';

import BookingDetailsModal from '@/components/bookings/BookingDetailsModal';
import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import CancelBookingDialog from '@/components/bookings/CancelBookingDialog';
import ProtectedRoute, { FullPageLoader } from '@/components/ProtectedRoute';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Notice from '@/components/ui/Notice';
import Pagination from '@/components/ui/Pagination';
import Select from '@/components/ui/Select';
import { useBookingList } from '@/lib/hooks';
import {
  BOOKING_SORT_OPTIONS,
  BOOKING_STATUSES,
  canCancel,
  formatDateTime,
  hasBookingFilters,
  parseBookingQuery,
  toBookingQueryString,
} from '@/lib/bookings';
import { formatPrice } from '@/lib/services';
import type { Booking, BookingQuery } from '@/lib/types';

function MyBookingsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The URL is the source of truth for filters and the page
  const query = useMemo(() => parseBookingQuery(searchParams), [searchParams]);
  const justCreated = searchParams.get('created') === '1';

  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailsRefresh, setDetailsRefresh] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);

  const rangeError =
    query.from_date && query.to_date && query.from_date > query.to_date
      ? 'The "from" date must not be after the "to" date'
      : '';

  const { page, error, loading, reload, replaceItem } = useBookingList(
    toBookingQueryString(query, true),
  );

  function update(patch: Partial<BookingQuery>) {
    // Any filter change goes back to the first page
    const next = { ...query, page: 1, ...patch };
    router.replace(`${pathname}${toBookingQueryString(next)}`, {
      scroll: false,
    });
  }

  function clearFilters() {
    update({ status: '', from_date: '', to_date: '' });
  }

  function onCancelled(booking: Booking, message: string) {
    replaceItem(booking);
    setNotice(message);
    setCancelTarget(null);
    setDetailsRefresh((n) => n + 1);
  }

  const items = page?.data ?? [];
  const showSkeleton = loading && !page;
  const sortValue = `${query.sort_by}:${query.sort_order}`;

  return (
    <main className="mx-auto w-full max-w-5xl p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">My bookings</h1>
          <p className="text-base text-muted">
            Track your bookings and cancel the ones you no longer need.
          </p>
        </div>
        <Link
          href="/services"
          className="rounded-md bg-accent px-4 py-2 font-semibold text-accent-text hover:bg-accent-hover"
        >
          Book a service
        </Link>
      </div>

      {(notice || justCreated) && (
        <div className="mb-4">
          <Notice
            kind="success"
            onDismiss={() => {
              setNotice(null);
              if (justCreated) {
                router.replace(`${pathname}${toBookingQueryString(query)}`, {
                  scroll: false,
                });
              }
            }}
          >
            {notice ?? 'Booking created successfully. We will confirm it soon.'}
          </Notice>
        </div>
      )}

      <Card className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Status"
          name="status"
          value={query.status}
          onChange={(e) =>
            update({ status: e.target.value as BookingQuery['status'] })
          }
          options={[{ value: '', label: 'All statuses' }, ...BOOKING_STATUSES]}
        />
        <Input
          label="From date"
          name="from_date"
          type="date"
          value={query.from_date}
          max={query.to_date || undefined}
          onChange={(e) => update({ from_date: e.target.value })}
        />
        <Input
          label="To date"
          name="to_date"
          type="date"
          value={query.to_date}
          min={query.from_date || undefined}
          onChange={(e) => update({ to_date: e.target.value })}
        />
        <Select
          label="Sort by"
          name="sort"
          value={sortValue}
          onChange={(e) => {
            const option = BOOKING_SORT_OPTIONS.find(
              (o) => o.value === e.target.value,
            );
            if (option)
              update({
                sort_by: option.sort_by,
                sort_order: option.sort_order,
              });
          }}
          options={BOOKING_SORT_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
          }))}
        />
        {rangeError && (
          <p
            role="alert"
            className="text-sm text-red-600 sm:col-span-2 lg:col-span-4"
          >
            {rangeError}
          </p>
        )}
      </Card>

      {rangeError ? null : error ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-base text-red-600">
            {error}
          </p>
          <Button type="button" className="sm:w-auto" onClick={reload}>
            Try again
          </Button>
        </Card>
      ) : showSkeleton ? (
        <Card className="animate-pulse space-y-3" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-10 rounded bg-border" />
          ))}
        </Card>
      ) : items.length === 0 && !loading ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p className="text-lg font-medium">
            {hasBookingFilters(query)
              ? 'No bookings match your filters'
              : query.page > 1
                ? 'No bookings on this page'
                : 'You have no bookings yet'}
          </p>
          {hasBookingFilters(query) ? (
            <Button type="button" className="sm:w-auto" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : query.page > 1 ? (
            <Button
              type="button"
              className="sm:w-auto"
              onClick={() => update({ page: 1 })}
            >
              Back to the first page
            </Button>
          ) : (
            <>
              <p className="text-base text-muted">
                Find a service and book your first one.
              </p>
              <Link
                href="/services"
                className="rounded-md bg-accent px-4 py-2 font-semibold text-accent-text hover:bg-accent-hover"
              >
                Browse services
              </Link>
            </>
          )}
        </Card>
      ) : (
        <>
          {/* Table from md up */}
          <Card
            aria-busy={loading}
            className={`hidden overflow-x-auto p-0 md:block ${loading ? 'opacity-60' : ''}`}
          >
            <table className="w-full text-left text-base">
              <thead className="border-b border-border text-sm text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Service</th>
                  <th className="px-4 py-3 font-medium">Date and time</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((booking) => (
                  <tr
                    key={booking.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedId(booking.id)}
                        className="text-left font-medium text-accent hover:underline"
                      >
                        {booking.service.name}
                      </button>
                      <p className="text-sm text-muted">
                        {booking.service.category}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {formatDateTime(booking.scheduled_at)}
                    </td>
                    <td className="px-4 py-3">
                      <BookingStatusBadge status={booking.status} />
                    </td>
                    <td className="px-4 py-3">
                      {formatPrice(booking.total_price)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-auto! px-3! py-1!"
                          onClick={() => setSelectedId(booking.id)}
                        >
                          Details
                        </Button>
                        {canCancel(booking) && (
                          <Button
                            type="button"
                            variant="secondary"
                            className="w-auto! px-3! py-1! text-red-700!"
                            onClick={() => setCancelTarget(booking)}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Cards below md */}
          <div
            aria-busy={loading}
            className={`flex flex-col gap-3 md:hidden ${loading ? 'opacity-60' : ''}`}
          >
            {items.map((booking) => (
              <Card key={booking.id} className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {booking.service.name}
                    </h2>
                    <p className="text-sm text-muted">
                      {booking.service.category}
                    </p>
                  </div>
                  <BookingStatusBadge status={booking.status} />
                </div>
                <p className="text-base">
                  {formatDateTime(booking.scheduled_at)}
                </p>
                <p className="text-base font-semibold">
                  {formatPrice(booking.total_price)}
                </p>
                <div className="mt-1 flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setSelectedId(booking.id)}
                  >
                    Details
                  </Button>
                  {canCancel(booking) && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="text-red-700!"
                      onClick={() => setCancelTarget(booking)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {page && (
            <Pagination
              page={page.page}
              totalPages={page.total_pages}
              total={page.total}
              disabled={loading}
              onChange={(next) => update({ page: next })}
            />
          )}
        </>
      )}

      {selectedId !== null && (
        <BookingDetailsModal
          bookingId={selectedId}
          refreshKey={detailsRefresh}
          onClose={() => setSelectedId(null)}
          onCancel={setCancelTarget}
        />
      )}

      {cancelTarget && (
        <CancelBookingDialog
          booking={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onCancelled={onCancelled}
        />
      )}
    </main>
  );
}

export default function MyBookingsPage() {
  return (
    // Customers only: an admin is sent to the admin dashboard
    <ProtectedRoute roles={['CUSTOMER']}>
      <Suspense fallback={<FullPageLoader />}>
        <MyBookingsContent />
      </Suspense>
    </ProtectedRoute>
  );
}
