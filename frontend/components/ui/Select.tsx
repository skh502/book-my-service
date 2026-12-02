import type { SelectHTMLAttributes } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: { value: string; label: string }[];
}

export default function Select({
  label,
  options,
  id,
  className = '',
  ...props
}: SelectProps) {
  const selectId = id ?? props.name ?? label;
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={selectId} className="text-base font-medium">
        {label}
      </label>
      <select
        id={selectId}
        {...props}
        className="rounded-md border border-border bg-surface px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
