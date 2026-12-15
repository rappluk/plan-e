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
const escapeStack: Array<{ id: string; close: () => void }> = [];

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
  const modalId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    openModalCount += 1;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || !closeOnEscape || typeof window === 'undefined') return;

    const entry = {
      id: modalId,
      close: () => onCloseRef.current(),
    };
    escapeStack.push(entry);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const top = escapeStack[escapeStack.length - 1];
      if (!top || top.id !== modalId) return;
      event.preventDefault();
      event.stopPropagation();
      top.close();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      const idx = escapeStack.findIndex((item) => item.id === modalId);
      if (idx !== -1) escapeStack.splice(idx, 1);
    };
  }, [open, closeOnEscape, modalId]);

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
        onClick={(e) => e.stopPropagation()}
        className={[
          'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-[22px]',
          'border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-modal)]',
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
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
            <aside className="bg-magnet-dots shrink-0 border-b border-[var(--border-hairline)] p-5 md:w-[310px] md:overflow-y-auto md:border-r md:border-b-0 lg:w-[340px]">
              {splitPreview}
            </aside>
            <div
              className={[
                'flex min-h-0 flex-1 flex-col bg-[var(--bg-card)] md:overflow-y-auto',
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
            className={['min-h-0 flex-1 overflow-y-auto', bodyClassName]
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
