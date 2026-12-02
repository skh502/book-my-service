'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';

import AdminBookingDetailsModal from '@/components/admin/AdminBookingDetailsModal';
import StatusActionButtons from '@/components/admin/StatusActionButtons';
import StatusChangeDialog from '@/components/admin/StatusChangeDialog';
import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import { FullPageLoader } from '@/components/ProtectedRoute';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Notice from '@/components/ui/Notice';
import Pagination from '@/components/ui/Pagination';
import Select from '@/components/ui/Select';
import {
  ADMIN_SORT_OPTIONS,
  type AdminBookingQuery,
  getAdminBooking,
  hasAdminFilters,
  listAdminBookings,
  parseAdminQuery,
  toAdminQueryString,
} from '@/lib/admin';
import { BOOKING_STATUSES, formatDateTime } from '@/lib/bookings';
import { useDebouncedValue, usePagedList } from '@/lib/hooks';
import { formatPrice } from '@/lib/services';
import type { AdminBooking, BookingStatus } from '@/lib/types';

function AdminBookingsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The URL is the source of truth for filters and the page
  const query = useMemo(() => parseAdminQuery(searchParams), [searchParams]);

  const [search, setSearch] = useState(query.search);
  const debouncedSearch = useDebouncedValue(search);
  // Keep the input in step when the URL changes (back/forward, clear filters)
  const [syncedSearch, setSyncedSearch] = useState(query.search);
  if (syncedSearch !== query.search) {
    setSyncedSearch(query.search);
    setSearch(query.search);
  }

  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  // A link from the dashboard can open a booking with ?booking=ID
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const id = Number(searchParams.get('booking'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [detailsRefresh, setDetailsRefresh] = useState(0);
  const [action, setAction] = useState<{
    booking: AdminBooking;
    status: BookingStatus;
  } | null>(null);

  const rangeError =
    query.from_date && query.to_date && query.from_date > query.to_date
      ? 'The "from" date must not be after the "to" date'
      : '';

  const { page, error, loading, reload, replaceItem } = usePagedList(
    listAdminBookings,
    toAdminQueryString(query, true),
  );

  function update(patch: Partial<AdminBookingQuery>) {
    // Any filter change goes back to the first page
    const next = { ...query, page: 1, ...patch };
    router.replace(`${pathname}${toAdminQueryString(next)}`, { scroll: false });
  }

  // Typed search reaches the URL after a short pause
  useEffect(() => {
    if (debouncedSearch !== query.search) update({ search: debouncedSearch });
    // Only when the typed value settles. Filters changed elsewhere must not re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  function closeDetails() {
    setSelectedId(null);
    if (searchParams.get('booking')) {
      router.replace(`${pathname}${toAdminQueryString(query)}`, {
        scroll: false,
      });
    }
  }

  function onChanged(booking: AdminBooking, message: string) {
    replaceItem(booking);
    setNotice({ kind: 'success', text: message });
    setAction(null);
    setDetailsRefresh((n) => n + 1);
    // A filter on status may no longer include this row
    if (query.status) reload();
  }

  // Someone else changed this booking first: show why, then refetch it
  function onConflict(message: string) {
    const stale = action?.booking;
    setAction(null);
    setNotice({ kind: 'error', text: message });
    if (stale) {
      getAdminBooking(stale.id)
        .then(replaceItem)
        .catch(() => {});
    }
    setDetailsRefresh((n) => n + 1);
    reload();
  }

  const items = page?.data ?? [];
  const showSkeleton = loading && !page;
  const sortValue = `${query.sort_by}:${query.sort_order}`;

  return (
    <main className="mx-auto w-full max-w-6xl p-4">
      <div className="mb-4">
        <h1 className="text-3xl font-semibold">Manage bookings</h1>
        <p className="text-base text-muted">
          See every booking and move it through its lifecycle.
        </p>
      </div>

      {notice && (
        <div className="mb-4">
          <Notice kind={notice.kind} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      <Card className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Input
          label="Search customer"
          name="search"
          type="search"
          placeholder="Name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Status"
          name="status"
          value={query.status}
          onChange={(e) =>
            update({ status: e.target.value as AdminBookingQuery['status'] })
          }
          options={[{ value: '', label: 'All statuses' }, ...BOOKING_STATUSES]}
        />
        <Select
          label="Sort by"
          name="sort"
          value={sortValue}
          onChange={(e) => {
            const option = ADMIN_SORT_OPTIONS.find(
              (o) => o.value === e.target.value,
            );
            if (option)
              update({
                sort_by: option.sort_by,
                sort_order: option.sort_order,
              });
          }}
          options={ADMIN_SORT_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
          }))}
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
        {rangeError && (
          <p
            role="alert"
            className="text-sm text-red-600 sm:col-span-2 lg:col-span-3"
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
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-10 rounded bg-border" />
          ))}
        </Card>
      ) : items.length === 0 && !loading ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p className="text-lg font-medium">No bookings found</p>
          {hasAdminFilters(query) ? (
            <Button
              type="button"
              className="sm:w-auto"
              onClick={() =>
                update({ status: '', from_date: '', to_date: '', search: '' })
              }
            >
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
            <p className="text-base text-muted">
              Bookings will show up here when customers make them.
            </p>
          )}
        </Card>
      ) : (
        <>
          {/* Table from lg up, with horizontal scroll if it is still too wide */}
          <Card
            aria-busy={loading}
            className={`hidden overflow-x-auto p-0 lg:block ${loading ? 'opacity-60' : ''}`}
          >
            <table className="w-full text-left text-base">
              <thead className="border-b border-border text-sm text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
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
                    <td className="px-4 py-3 text-muted">#{booking.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{booking.customer.name}</p>
                      <p className="text-sm text-muted">
                        {booking.customer.email}
                      </p>
                    </td>
                    <td className="px-4 py-3">{booking.service.name}</td>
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
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-auto! px-3! py-1!"
                          onClick={() => setSelectedId(booking.id)}
                        >
                          Details
                        </Button>
                        <StatusActionButtons
                          booking={booking}
                          compact
                          onAction={(b, status) =>
                            setAction({ booking: b, status })
                          }
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Cards below lg */}
          <div
            aria-busy={loading}
            className={`flex flex-col gap-3 lg:hidden ${loading ? 'opacity-60' : ''}`}
          >
            {items.map((booking) => (
              <Card key={booking.id} className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {booking.service.name}
                    </h2>
                    <p className="text-sm text-muted">#{booking.id}</p>
                  </div>
                  <BookingStatusBadge status={booking.status} />
                </div>
                <p className="text-base">
                  {booking.customer.name}
                  <span className="block break-words text-sm text-muted">
                    {booking.customer.email}
                  </span>
                </p>
                <p className="text-base">
                  {formatDateTime(booking.scheduled_at)}
                </p>
                <p className="text-base font-semibold">
                  {formatPrice(booking.total_price)}
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="sm:w-auto"
                    onClick={() => setSelectedId(booking.id)}
                  >
                    Details
                  </Button>
                  <StatusActionButtons
                    booking={booking}
                    onAction={(b, status) => setAction({ booking: b, status })}
                  />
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
        <AdminBookingDetailsModal
          bookingId={selectedId}
          refreshKey={detailsRefresh}
          onClose={closeDetails}
          onAction={(booking, status) => setAction({ booking, status })}
        />
      )}

      {action && (
        <StatusChangeDialog
          booking={action.booking}
          status={action.status}
          onClose={() => setAction(null)}
          onChanged={onChanged}
          onConflict={onConflict}
        />
      )}
    </main>
  );
}

// The /admin layout already restricts everything under /admin to admins
export default function AdminBookingsPage() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <AdminBookingsContent />
    </Suspense>
  );
}
