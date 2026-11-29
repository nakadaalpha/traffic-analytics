import React from 'react';
import { cn } from './cn';

export type CardVariant = 'default' | 'subtle' | 'danger' | 'interactive';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'bg-white border border-zinc-200 shadow-card',
  subtle: 'bg-zinc-50 border border-zinc-200/80',
  danger: 'bg-rose-50/40 border border-rose-200',
  interactive:
    'bg-white border border-zinc-200 shadow-card transition-all hover:border-zinc-300 hover:shadow-card-hover',
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

/**
 * Surface container for grouping dashboard content, forms, and settings panels.
 */
export function Card({
  variant = 'default',
  padding = 'md',
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn('rounded-2xl', VARIANT_CLASSES[variant], PADDING_CLASSES[padding], className)}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * Header slot inside a Card with aligned title/description and right-hand actions.
 */
export function CardHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3', className)}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * Card heading typography helper.
 */
export function CardTitle({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn('text-sm sm:text-base font-semibold text-zinc-900 tracking-tight', className)}
      {...props}
    >
      {children}
    </h3>
  );
}

/**
 * Supporting muted subtitle inside a Card header.
 */
export function CardDescription({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn('text-xs text-zinc-500 leading-relaxed mt-1', className)} {...props}>
      {children}
    </p>
  );
}

/**
 * Main body wrapper inside a Card when using structured sections.
 */
export function CardContent({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('mt-4', className)} {...props}>
      {children}
    </div>
  );
}

/**
 * Footer bar inside a Card with top divider for actions or summary notes.
 */
export function CardFooter({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'mt-5 pt-4 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
