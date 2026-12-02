'use client';

import { useState } from 'react';

import BookingStatusBadge from '@/components/bookings/BookingStatusBadge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Notice from '@/components/ui/Notice';
import { cancelBooking, formatDateTime } from '@/lib/bookings';
import { errorMessage } from '@/lib/hooks';
import type { Booking } from '@/lib/types';

interface Props {
  booking: Booking;
  onClose: () => void;
  onCancelled: (booking: Booking, message: string) => void;
}

/** Confirm a cancellation, with an optional reason. The backend has the final say. */
export default function CancelBookingDialog({
  booking,
  onClose,
  onCancelled,
}: Props) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (reason.length > 255) {
      setError('Reason is too long (max 255)');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await cancelBooking(booking.id, reason.trim() || null);
      onCancelled(res.data, res.message);
    } catch (err) {
      // Shown as the API wrote it, e.g. when the cancellation window has closed
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Cancel booking?" onClose={onClose} busy={busy}>
      <div className="mb-4 flex flex-col gap-1 text-base">
        <p className="font-medium">{booking.service.name}</p>
        <p className="text-muted">{formatDateTime(booking.scheduled_at)}</p>
        <div>
          <BookingStatusBadge status={booking.status} />
        </div>
      </div>
      {error && (
        <div className="mb-4">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      <div className="mb-4 flex flex-col gap-1">
        <label htmlFor="cancel-reason" className="text-base font-medium">
          Reason (optional)
        </label>
        <textarea
          id="cancel-reason"
          rows={3}
          maxLength={255}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy}
          className="rounded-md border border-border bg-transparent px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent"
        />
      </div>
      {/* Full-width stacked buttons on phones, a row from sm up */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          className="sm:w-auto"
          disabled={busy}
          onClick={onClose}
        >
          Keep booking
        </Button>
        <Button
          type="button"
          className="sm:w-auto"
          loading={busy}
          onClick={confirm}
        >
          Cancel booking
        </Button>
      </div>
    </Modal>
  );
}
