import type { ReactNode } from 'react';

interface NoticeProps {
  kind: 'success' | 'error';
  children: ReactNode;
  onDismiss?: () => void;
}

export default function Notice({ kind, children, onDismiss }: NoticeProps) {
  const styles =
    kind === 'success'
      ? 'border-accent/40 bg-accent/10 text-accent-hover'
      : 'border-red-500/40 bg-red-500/10 text-red-700';
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-base ${styles}`}
    >
      <span>{children}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-lg leading-none"
        >
          &times;
        </button>
      )}
    </div>
  );
}
