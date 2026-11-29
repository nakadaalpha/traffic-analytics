import React from 'react';
import { cn } from './cn';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

/**
 * Consistent empty state block when tables, feeds, or filtered results contain no items.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center border border-dashed border-zinc-200 rounded-2xl bg-zinc-50/60',
        compact ? 'px-4 py-8' : 'px-6 py-12',
        className
      )}
    >
      {icon && (
        <div className="w-10 h-10 rounded-xl bg-white border border-zinc-200 shadow-card flex items-center justify-center text-zinc-500 mb-3">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
      {description && (
        <p className="text-xs text-zinc-500 leading-relaxed max-w-md mt-1">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
