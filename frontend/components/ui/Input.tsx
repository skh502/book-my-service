import type { InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export default function Input({ label, error, id, ...props }: InputProps) {
  const inputId = id ?? props.name;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-base font-medium">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={!!error}
        {...props}
        className={`rounded-md border bg-transparent px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent ${
          error ? 'border-red-500' : 'border-border'
        }`}
      />
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
