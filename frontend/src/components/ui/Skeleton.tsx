import React from 'react';
import { cn } from './cn';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}

const ROUNDED_CLASSES = {
  sm: 'rounded',
  md: 'rounded-lg',
  lg: 'rounded-xl',
  xl: 'rounded-2xl',
  full: 'rounded-full',
};

/**
 * Animated loading placeholder block matching surface rounding tokens.
 */
export function Skeleton({ rounded = 'lg', className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse bg-zinc-200/80', ROUNDED_CLASSES[rounded], className)}
      {...props}
    />
  );
}

/**
 * Precomposed card loading skeleton for dashboard KPI widgets and summary cards.
 */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('p-5 bg-white border border-zinc-200 rounded-2xl shadow-card space-y-3', className)}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-3.5 w-24" rounded="md" />
        <Skeleton className="h-7 w-7" rounded="lg" />
      </div>
      <Skeleton className="h-7 w-28" rounded="md" />
      <Skeleton className="h-3 w-40" rounded="md" />
    </div>
  );
}
