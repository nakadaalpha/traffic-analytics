'use client';

import React from 'react';
import { cn } from './cn';

export interface TabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  count?: number | string;
  disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Accessible horizontal underline tab navigation following WCAG tablist semantics.
 */
export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel = 'Navigasi tab',
  className,
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('border-b border-zinc-200 flex items-center gap-1 overflow-x-auto overflow-y-hidden', className)}
    >
      {items.map((item) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-inset rounded-t-lg',
              'disabled:opacity-45 disabled:cursor-not-allowed',
              isActive
                ? 'border-zinc-900 text-zinc-900 font-semibold'
                : 'border-transparent text-zinc-600 hover:text-zinc-900 hover:border-zinc-300'
            )}
          >
            {item.icon && <span className="shrink-0 inline-flex">{item.icon}</span>}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none tabular-nums',
                  isActive ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface SegmentedControlProps<T extends string = string> {
  items: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Compact 8pt-aligned segmented pill switcher for toolbar view/filter toggles.
 */
export function SegmentedControl<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel = 'Pilihan segmen',
  size = 'md',
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center bg-zinc-100 border border-zinc-200 rounded-xl p-0.5 gap-0.5 overflow-x-auto overflow-y-hidden max-w-full',
        size === 'md' ? 'h-9' : 'h-8',
        className
      )}
    >
      {items.map((item) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[10px] text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900',
              'disabled:opacity-45 disabled:cursor-not-allowed',
              size === 'md' ? 'h-7 px-3' : 'h-6 px-2.5 text-[11px]',
              isActive
                ? 'bg-white text-zinc-900 font-semibold shadow-card'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-white/60'
            )}
          >
            {item.icon && <span className="shrink-0 inline-flex">{item.icon}</span>}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none tabular-nums',
                  isActive ? 'bg-zinc-900 text-white' : 'bg-zinc-200/80 text-zinc-700'
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
