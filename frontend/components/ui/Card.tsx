import type { HTMLAttributes } from 'react';

export default function Card({
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={`rounded-lg border border-border bg-surface p-6 shadow-md ${className}`}
    >
      {children}
    </div>
  );
}
