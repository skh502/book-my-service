'use client';

import { useState } from 'react';

import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Notice from '@/components/ui/Notice';
import { ApiRequestError } from '@/lib/api';
import { actionLabel, updateBookingStatus } from '@/lib/admin';
import { formatDateTime } from '@/lib/bookings';
import { errorMessage } from '@/lib/hooks';
import type { AdminBooking, BookingStatus } from '@/lib/types';

interface Props {
  booking: AdminBooking;
  status: BookingStatus;
  onClose: () => void;
  onChanged: (booking: AdminBooking, message: string) => void;
  /** The booking changed under us (409): the page shows the message and refetches. */
  onConflict: (message: string) => void;
}

/** Confirm a status change. Cancelling also asks for an optional reason. */
export default function StatusChangeDialog({
  booking,
  status,
  onClose,
  onChanged,
  onConflict,
}: Props) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cancelling = status === 'CANCELLED';

  async function confirm() {
    if (reason.length > 255) {
      setError('Reason is too long (max 255)');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await updateBookingStatus(
        booking.id,
        status,
        cancelling ? reason.trim() || null : null,
      );
      onChanged(res.data, res.message);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        onConflict(err.message);
        return;
      }
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`${actionLabel(status)} booking?`}
      onClose={onClose}
      busy={busy}
    >
      <div className="mb-4 flex flex-col gap-1 text-base">
        <p className="font-medium">
          #{booking.id}: {booking.service.name}
        </p>
        <p className="text-muted">
          {booking.customer.name}, {formatDateTime(booking.scheduled_at)}
        </p>
        <p className="flex flex-wrap items-center gap-2">
          <BookingStatusBadge status={booking.status} />
          <span aria-hidden="true">&rarr;</span>
          <BookingStatusBadge status={status} />
        </p>
      </div>
      {error && (
        <div className="mb-4">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      {cancelling && (
        <div className="mb-4 flex flex-col gap-1">
          <label htmlFor="status-reason" className="text-base font-medium">
            Reason (optional)
          </label>
          <textarea
            id="status-reason"
            rows={3}
            maxLength={255}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={busy}
            className="rounded-md border border-border bg-transparent px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
      )}
      {/* Full-width stacked buttons on phones, a row from sm up */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          className="sm:w-auto"
          disabled={busy}
          onClick={onClose}
        >
          Go back
        </Button>
        <Button
          type="button"
          className="sm:w-auto"
          loading={busy}
          onClick={confirm}
        >
          {actionLabel(status)}
        </Button>
      </div>
    </Modal>
  );
}
