'use client';

import { useEffect, useState } from 'react';

import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { ApiRequestError } from '@/lib/api';
import { canCancel, formatDateTime, getBooking } from '@/lib/bookings';
import { errorMessage } from '@/lib/hooks';
import { formatDuration, formatPrice } from '@/lib/services';
import type { Booking } from '@/lib/types';

interface Props {
  bookingId: number;
  /** Change this to load the booking again (after a cancel). */
  refreshKey: number;
  onClose: () => void;
  onCancel: (booking: Booking) => void;
}

type State =
  | { key: string; booking: Booking }
  | { key: string; error: string; notFound: boolean };

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-3 sm:gap-4">
      <dt className="text-sm text-muted sm:pt-0.5">{label}</dt>
      <dd className="text-base sm:col-span-2">{children}</dd>
    </div>
  );
}

/** Full details of one booking, loaded with GET /bookings/{id}. */
export default function BookingDetailsModal({
  bookingId,
  refreshKey,
  onClose,
  onCancel,
}: Props) {
  const key = `${bookingId}#${refreshKey}`;
  const [retries, setRetries] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const fullKey = `${key}#${retries}`;

  useEffect(() => {
    let cancelled = false;
    getBooking(bookingId)
      .then((booking) => {
        if (!cancelled) setState({ key: fullKey, booking });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({
          key: fullKey,
          error: errorMessage(err),
          notFound: err instanceof ApiRequestError && err.status === 404,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, fullKey]);

  // Keep showing the last result while a refresh is loading
  const booking = state && 'booking' in state ? state.booking : null;
  const failed =
    state && state.key === fullKey && 'error' in state ? state : null;

  return (
    <Modal title="Booking details" onClose={onClose}>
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
            <Row label="When">{formatDateTime(booking.scheduled_at)}</Row>
            <Row label="Service">
              {booking.service.category},{' '}
              {formatDuration(booking.service.duration_minutes)}
            </Row>
            <Row label="Total price">
              <strong>{formatPrice(booking.total_price)}</strong>
            </Row>
            <Row label="Address">{booking.address}</Row>
            <Row label="Phone">{booking.contact_phone || 'Not provided'}</Row>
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
          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              className="sm:w-auto"
              onClick={onClose}
            >
              Close
            </Button>
            {canCancel(booking) && (
              <Button
                type="button"
                className="sm:w-auto"
                onClick={() => onCancel(booking)}
              >
                Cancel booking
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
