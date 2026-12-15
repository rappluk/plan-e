import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface FloatingToastProps {
  open: boolean;
  message: ReactNode;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}

export function FloatingToast({
  open,
  message,
  icon,
  actionLabel,
  onAction,
  onClose,
  closeLabel = 'Schließen',
  className = '',
}: FloatingToastProps) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-[80] flex justify-center px-4"
    >
      <div
        className={[
          'pointer-events-auto flex max-w-xl items-center gap-3 rounded-[16px] border border-[#3E3930] bg-[#23201B] px-4 py-3 text-[14px] font-medium text-[#FFFDF8] shadow-[0_14px_34px_-10px_rgba(35,32,27,0.48)]',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {icon && (
          <span className="inline-flex shrink-0 text-[var(--accent-honey-border)]" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1 leading-snug">{message}</div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="min-h-[36px] shrink-0 cursor-pointer rounded-[9px] bg-[var(--accent-honey)] px-3 py-1.5 text-[13px] font-bold text-[#FFFDF8] transition-colors hover:bg-[#BD7012] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EBB96F]"
          >
            {actionLabel}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-[#CFC6B8] transition-colors hover:bg-[#3A352D] hover:text-[#FFFDF8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EBB96F]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
