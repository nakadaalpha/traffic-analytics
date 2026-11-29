'use client';

import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from './Button';
import { Input } from './Input';
import { cn } from './cn';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
};

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  size?: ModalSize;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  hideCloseButton?: boolean;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * Accessible dialog modal with Esc handling, backdrop click support, and body scroll locking.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  closeOnBackdrop = true,
  closeOnEsc = true,
  hideCloseButton = false,
  footer,
  className,
  children,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (closeOnEsc && event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeOnEsc, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-describedby={description ? descriptionId : undefined}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm animate-ui-fade-in"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={cn(
          'w-full bg-white border border-zinc-200 rounded-2xl shadow-modal overflow-hidden animate-ui-scale-in',
          SIZE_CLASSES[size],
          className
        )}
      >
        {(title || description || !hideCloseButton) && (
          <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-zinc-100">
            <div className="min-w-0 space-y-1">
              {title && (
                <h2 id={titleId} className="text-base font-bold text-zinc-900 tracking-tight">
                  {title}
                </h2>
              )}
              {description && (
                <p id={descriptionId} className="text-xs text-zinc-500 leading-relaxed">
                  {description}
                </p>
              )}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup dialog"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="px-6 py-5 max-h-[75vh] overflow-y-auto">{children}</div>

        {footer && (
          <div className="px-6 py-4 bg-zinc-50/80 border-t border-zinc-100 flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  isLoading?: boolean;
  /** Optional string the user must type verbatim before confirming (for irreversible actions). */
  requiredVerificationText?: string;
  verificationLabel?: string;
}

/**
 * Reusable confirmation modal for destructive or high-impact user actions.
 */
export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  variant = 'danger',
  isLoading = false,
  requiredVerificationText,
  verificationLabel,
}: ConfirmDialogProps) {
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (!isOpen) setTypedText('');
  }, [isOpen]);

  const isVerified =
    !requiredVerificationText || typedText.trim() === requiredVerificationText.trim();

  const iconClasses = {
    danger: 'bg-rose-50 border-rose-200 text-rose-600',
    warning: 'bg-amber-50 border-amber-200 text-amber-600',
    primary: 'bg-zinc-100 border-zinc-200 text-zinc-700',
  }[variant];

  const confirmVariant = variant === 'danger' ? 'danger' : 'primary';

  return (
    <Modal
      isOpen={isOpen}
      onClose={isLoading ? () => {} : onClose}
      closeOnBackdrop={!isLoading}
      closeOnEsc={!isLoading}
      hideCloseButton={isLoading}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            onClick={onConfirm}
            isLoading={isLoading}
            disabled={!isVerified}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
              iconClasses
            )}
          >
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h3 className="text-base font-bold text-zinc-900 tracking-tight">{title}</h3>
            <div className="text-xs text-zinc-600 leading-relaxed">{description}</div>
          </div>
        </div>

        {requiredVerificationText && (
          <Input
            label={
              verificationLabel || (
                <>
                  Ketik <code className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-900 font-mono">{requiredVerificationText}</code> untuk melanjutkan
                </>
              )
            }
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder={requiredVerificationText}
            autoComplete="off"
          />
        )}
      </div>
    </Modal>
  );
}
