import { statusLabel } from '@/lib/bookings';
import type { BookingStatus } from '@/lib/types';

const STYLES: Record<BookingStatus, string> = {
  PENDING: 'bg-amber-500/15 text-amber-800',
  CONFIRMED: 'bg-blue-500/15 text-blue-800',
  IN_PROGRESS: 'bg-violet-500/15 text-violet-800',
  COMPLETED: 'bg-green-600/15 text-green-800',
  CANCELLED: 'bg-red-500/10 text-red-700',
};

/** One colour per booking status. Reused by the admin pages later. */
export default function BookingStatusBadge({
  status,
}: {
  status: BookingStatus;
}) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-sm font-medium ${STYLES[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}
