"use client";

import type { ReactNode } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
} from "@headlessui/react";
import { X } from "lucide-react";

interface DetailDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function DetailDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
}: DetailDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-[closed]:opacity-0"
      />

      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-6">
        <DialogPanel
          transition
          className="flex max-h-[90dvh] w-full max-w-2xl origin-center flex-col overflow-hidden rounded-t-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-[closed]:scale-95 data-[closed]:opacity-0 sm:rounded-2xl"
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <DialogTitle className="truncate font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
                {title}
              </DialogTitle>
              {subtitle && (
                <p className="mt-0.5 truncate font-mono text-xs text-[var(--muted)]">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail dialog"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--muted)] transition-[transform,color,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
            {children}
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
