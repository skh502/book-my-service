import Button from '@/components/ui/Button';
import { actionLabel } from '@/lib/admin';
import type { AdminBooking, BookingStatus } from '@/lib/types';

interface Props {
  booking: AdminBooking;
  onAction: (booking: AdminBooking, status: BookingStatus) => void;
  /** Small buttons for table rows. */
  compact?: boolean;
}

/**
 * One button per status the backend says this booking can move to
 * (`allowed_next_statuses`). The transition rules are not copied here.
 */
export default function StatusActionButtons({
  booking,
  onAction,
  compact = false,
}: Props) {
  return (
    <>
      {booking.allowed_next_statuses.map((status) => (
        <Button
          key={status}
          type="button"
          variant={status === 'CANCELLED' ? 'secondary' : 'primary'}
          className={`${compact ? 'w-auto! px-3! py-1!' : 'sm:w-auto'} ${
            status === 'CANCELLED' ? 'text-red-700!' : ''
          }`}
          onClick={() => onAction(booking, status)}
        >
          {actionLabel(status)}
        </Button>
      ))}
    </>
  );
}
