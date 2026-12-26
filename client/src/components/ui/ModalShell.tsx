import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { type CardIconTone, ICON_TONE_CLASSES } from './Card';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  size?: ModalSize;
  title?: ReactNode;
  subtitle?: ReactNode;
  headerIcon?: ReactNode;
  headerIconTone?: CardIconTone;
  footer?: ReactNode;
  splitPreview?: ReactNode;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  hideCloseButton?: boolean;
  closeLabel?: string;
  ariaLabelledBy?: string;
  zIndexClass?: string;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-[1060px]',
};

let openModalCount = 0;
let initialBodyOverflow = '';
let nextEscapeHandlerId = 0;
const escapeStack: Array<{ id: string; close: () => void }> = [];
let escapeListenerAttached = false;

function handleGlobalEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || escapeStack.length === 0) return;
  const top = escapeStack[escapeStack.length - 1];
  if (!top) return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  top.close();
}

export function registerEscapeHandler(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const id = `esc-${++nextEscapeHandlerId}`;
  escapeStack.push({ id, close: handler });
  if (!escapeListenerAttached) {
    window.addEventListener('keydown', handleGlobalEscape, true);
    escapeListenerAttached = true;
  }
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const idx = escapeStack.findIndex((item) => item.id === id);
    if (idx !== -1) escapeStack.splice(idx, 1);
    if (escapeStack.length === 0 && escapeListenerAttached) {
      window.removeEventListener('keydown', handleGlobalEscape, true);
      escapeListenerAttached = false;
    }
  };
}

export function ModalShell({
  open,
  onClose,
  size = 'md',
  title,
  subtitle,
  headerIcon,
  headerIconTone = 'stone',
  footer,
  splitPreview,
  closeOnBackdrop = true,
  closeOnEscape = true,
  hideCloseButton = false,
  closeLabel = 'Schließen',
  ariaLabelledBy,
  zIndexClass = 'z-[70]',
  className = '',
  bodyClassName = '',
  children,
}: ModalShellProps) {
  const autoTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;

    if (dialog && !dialog.contains(document.activeElement)) {
      const preferred = dialog.querySelector<HTMLElement>(
        '[data-modal-initial-focus="true"]:not([disabled])'
      );
      const fallback = dialog.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (preferred ?? fallback ?? dialog).focus({ preventScroll: true });
    }

    return () => {
      if (prevFocused && prevFocused.isConnected) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    if (openModalCount === 0) {
      initialBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = initialBodyOverflow;
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || !closeOnEscape) return;
    return registerEscapeHandler(() => onCloseRef.current());
  }, [open, closeOnEscape]);

  if (!open || typeof document === 'undefined') return null;

  const resolvedTitleId = ariaLabelledBy ?? (title != null ? autoTitleId : undefined);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={resolvedTitleId}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-[#23201B]/45 p-3 sm:p-5 backdrop-blur-[3px]`}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={[
          'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-[22px]',
          'border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-modal)] focus:outline-none',
          SIZE_CLASSES[size],
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {title != null && (
          <ModalHeader
            titleId={resolvedTitleId}
            title={title}
            subtitle={subtitle}
            icon={headerIcon}
            iconTone={headerIconTone}
            onClose={hideCloseButton ? undefined : onClose}
            closeLabel={closeLabel}
          />
        )}

        {splitPreview != null ? (
          <div className="pe-modal-scroll flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
            <aside className="bg-magnet-dots pe-modal-scroll shrink-0 border-b border-[var(--border-hairline)] p-5 md:w-[310px] md:overflow-y-auto md:border-r md:border-b-0 lg:w-[340px]">
              {splitPreview}
            </aside>
            <div
              className={[
                'pe-modal-scroll flex min-h-0 flex-1 flex-col bg-[var(--bg-card)] md:overflow-y-auto',
                bodyClassName,
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {children}
            </div>
          </div>
        ) : (
          <div
            className={['pe-modal-scroll min-h-0 flex-1 overflow-y-auto', bodyClassName]
              .filter(Boolean)
              .join(' ')}
          >
            {children}
          </div>
        )}

        {footer != null && <ModalFooter>{footer}</ModalFooter>}
      </div>
    </div>,
    document.body
  );
}

export interface ModalHeaderProps {
  titleId?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  iconTone?: CardIconTone;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}

export function ModalHeader({
  titleId,
  title,
  subtitle,
  icon,
  iconTone = 'stone',
  onClose,
  closeLabel = 'Schließen',
  className = '',
}: ModalHeaderProps) {
  return (
    <div
      className={[
        'flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-card)] px-5 py-4 sm:px-6',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span
            aria-hidden="true"
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] ${ICON_TONE_CLASSES[iconTone]}`}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h3
            id={titleId}
            className="font-display text-[20px] sm:text-[22px] font-semibold leading-[1.2] tracking-[-0.015em] text-[var(--ink-primary)]"
          >
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-[13.5px] font-medium leading-[1.4] text-[var(--ink-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export interface ModalFooterProps {
  align?: 'between' | 'end';
  className?: string;
  children: ReactNode;
}

export function ModalFooter({
  align = 'between',
  className = '',
  children,
}: ModalFooterProps) {
  return (
    <div
      className={[
        'flex shrink-0 flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-5 py-3.5 sm:px-6',
        align === 'end' ? 'justify-end' : 'justify-between',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}
