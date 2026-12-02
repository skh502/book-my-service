'use client';

import { useEffect, useState, type ReactNode } from 'react';

import StatusActionButtons from '@/components/admin/StatusActionButtons';
import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { ApiRequestError } from '@/lib/api';
import { getAdminBooking } from '@/lib/admin';
import { formatDateTime } from '@/lib/bookings';
import { errorMessage } from '@/lib/hooks';
import { formatDuration, formatPrice } from '@/lib/services';
import type { AdminBooking, BookingStatus } from '@/lib/types';

interface Props {
  bookingId: number;
  /** Change this to load the booking again (after a status change). */
  refreshKey: number;
  onClose: () => void;
  onAction: (booking: AdminBooking, status: BookingStatus) => void;
}

type State =
  | { key: string; booking: AdminBooking }
  | { key: string; error: string; notFound: boolean };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-3 sm:gap-4">
      <dt className="text-sm text-muted sm:pt-0.5">{label}</dt>
      <dd className="text-base break-words sm:col-span-2">{children}</dd>
    </div>
  );
}

/** Everything about one booking, from GET /admin/bookings/{id}. */
export default function AdminBookingDetailsModal({
  bookingId,
  refreshKey,
  onClose,
  onAction,
}: Props) {
  const [retries, setRetries] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const key = `${bookingId}#${refreshKey}#${retries}`;

  useEffect(() => {
    let cancelled = false;
    getAdminBooking(bookingId)
      .then((booking) => {
        if (!cancelled) setState({ key, booking });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({
          key,
          error: errorMessage(err),
          notFound: err instanceof ApiRequestError && err.status === 404,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, key]);

  // Keep showing the last result while a refresh is loading
  const booking = state && 'booking' in state ? state.booking : null;
  const failed = state && state.key === key && 'error' in state ? state : null;

  return (
    <Modal title={`Booking #${bookingId}`} onClose={onClose}>
      {failed ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-base text-red-600">
            {failed.error}
          </p>
          {!failed.notFound && (
            <Button
              type="button"
              className="sm:w-auto"
              onClick={() => setRetries((n) => n + 1)}
            >
              Try again
            </Button>
          )}
        </div>
      ) : !booking ? (
        <div className="animate-pulse space-y-3" aria-busy="true">
          <div className="h-6 w-1/2 rounded bg-border" />
          <div className="h-4 w-full rounded bg-border" />
          <div className="h-4 w-2/3 rounded bg-border" />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-semibold">{booking.service.name}</h3>
            <BookingStatusBadge status={booking.status} />
          </div>
          <dl className="flex flex-col gap-3">
            <Row label="Customer">
              <span className="font-medium">{booking.customer.name}</span>
              <br />
              <span className="text-muted">{booking.customer.email}</span>
            </Row>
            <Row label="Phone">{booking.contact_phone || 'Not provided'}</Row>
            <Row label="Address">{booking.address}</Row>
            <Row label="When">{formatDateTime(booking.scheduled_at)}</Row>
            <Row label="Service">
              {booking.service.category},{' '}
              {formatDuration(booking.service.duration_minutes)}
            </Row>
            <Row label="Total price">
              <strong>{formatPrice(booking.total_price)}</strong>
            </Row>
            <Row label="Notes">
              <span className="whitespace-pre-line">
                {booking.notes || 'None'}
              </span>
            </Row>
            <Row label="Booked on">{formatDateTime(booking.created_at)}</Row>
            {booking.cancelled_at && (
              <>
                <Row label="Cancelled on">
                  {formatDateTime(booking.cancelled_at)}
                </Row>
                <Row label="Reason">
                  {booking.cancellation_reason || 'No reason given'}
                </Row>
              </>
            )}
          </dl>
          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              className="sm:w-auto"
              onClick={onClose}
            >
              Close
            </Button>
            <StatusActionButtons booking={booking} onAction={onAction} />
          </div>
        </div>
      )}
    </Modal>
  );
}
