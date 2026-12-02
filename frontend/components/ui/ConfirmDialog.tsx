import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Notice from '@/components/ui/Notice';

interface ConfirmDialogProps {
  title: string;
  message: string;
  /** Error from the last attempt (kept so the user can read it). */
  error?: string;
  busy?: boolean;
  actions: {
    label: string;
    onClick: () => void;
    variant?: 'primary' | 'secondary';
  }[];
  onCancel: () => void;
}

export default function ConfirmDialog({
  title,
  message,
  error,
  busy = false,
  actions,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal title={title} onClose={onCancel} busy={busy}>
      <p className="mb-4 text-base text-muted">{message}</p>
      {error && (
        <div className="mb-4">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      {/* Full-width stacked buttons on phones (main action on top), a row from sm up */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          className="sm:w-auto"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
        {actions.map((a) => (
          <Button
            key={a.label}
            type="button"
            variant={a.variant}
            className="sm:w-auto"
            loading={busy}
            onClick={a.onClick}
          >
            {a.label}
          </Button>
        ))}
      </div>
    </Modal>
  );
}
