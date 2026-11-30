'use client';

import React from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { cn } from './cn';

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  isLoading?: boolean;
  wrapperClassName?: string;
}

/**
 * Standardized 36px (h-9) toolbar search input with clear trigger and WCAG contrast.
 */
export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  function SearchInput(
    {
      value,
      onChange,
      onClear,
      clearLabel = 'Bersihkan pencarian',
      isLoading = false,
      placeholder = 'Cari...',
      wrapperClassName,
      className,
      ...props
    },
    ref
  ) {
    const handleClear = () => {
      onChange('');
      onClear?.();
    };

    return (
      <div className={cn('relative flex items-center', wrapperClassName)}>
        {isLoading ? (
          <RefreshCw
            className="w-3.5 h-3.5 text-zinc-600 animate-spin absolute left-3 pointer-events-none shrink-0"
            aria-hidden="true"
          />
        ) : (
          <Search
            className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none shrink-0"
            aria-hidden="true"
          />
        )}
        <input
          ref={ref}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cn(
            'w-full h-9 pr-8 bg-white border border-zinc-200 rounded-xl text-xs text-zinc-900 placeholder:text-zinc-500 shadow-card transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900',
            className
          )}
          style={{ paddingLeft: '2.125rem' }}
          {...props}
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={clearLabel}
            title={clearLabel}
            className="absolute right-2 p-1 rounded-md text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }
);
