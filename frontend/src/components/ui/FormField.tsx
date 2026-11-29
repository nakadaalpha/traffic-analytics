import React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from './cn';

export interface FormFieldProps {
  id?: string;
  label?: React.ReactNode;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Shared accessible form field chrome providing consistent label, hint, and error messaging.
 */
export function FormField({
  id,
  label,
  hint,
  error,
  required,
  className,
  children,
}: FormFieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium text-zinc-700 leading-tight"
        >
          {label}
          {required && (
            <span className="text-rose-500 ml-0.5" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      {children}

      {error ? (
        <p
          id={id ? `${id}-error` : undefined}
          role="alert"
          className="flex items-center gap-1.5 text-[11px] font-medium text-rose-600"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : (
        hint && (
          <p id={id ? `${id}-hint` : undefined} className="text-[11px] text-zinc-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
