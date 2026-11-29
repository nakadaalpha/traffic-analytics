'use client';

import React, { useId } from 'react';
import { cn } from './cn';
import { FormField } from './FormField';

const BASE_CONTROL_CLASSES =
  'w-full bg-white border rounded-xl text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors ' +
  'focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 ' +
  'disabled:bg-zinc-50 disabled:text-zinc-500 disabled:cursor-not-allowed';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  wrapperClassName?: string;
}

/**
 * Standardized text input with optional label, icon, action slot, hint, and validation error.
 */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    hint,
    error,
    required,
    leftIcon,
    rightElement,
    wrapperClassName,
    className,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = error
    ? `${fieldId}-error`
    : hint
      ? `${fieldId}-hint`
      : undefined;

  return (
    <FormField
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative flex items-center">
        {leftIcon && (
          <span
            className="absolute left-3 text-zinc-400 pointer-events-none inline-flex"
            aria-hidden="true"
          >
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={fieldId}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            BASE_CONTROL_CLASSES,
            'h-10 px-3.5',
            error ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15' : 'border-zinc-200',
            Boolean(leftIcon) && 'pl-9',
            Boolean(rightElement) && 'pr-10',
            className
          )}
          {...props}
        />
        {rightElement && (
          <span className="absolute right-2.5 inline-flex items-center">{rightElement}</span>
        )}
      </div>
    </FormField>
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: React.ReactNode;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
}

/**
 * Standardized multi-line textarea input sharing the same validation and focus tokens as Input.
 */
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { id, label, hint, error, required, wrapperClassName, className, rows = 3, ...props },
  ref
) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const describedBy = error
    ? `${fieldId}-error`
    : hint
      ? `${fieldId}-hint`
      : undefined;

  return (
    <FormField
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        className={cn(
          BASE_CONTROL_CLASSES,
          'px-3.5 py-2.5 leading-relaxed resize-y',
          error ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15' : 'border-zinc-200',
          className
        )}
        {...props}
      />
    </FormField>
  );
});
