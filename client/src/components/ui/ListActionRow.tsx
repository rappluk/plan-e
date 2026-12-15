import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { type CardIconTone, ICON_TONE_CLASSES } from './Card';

export type ListActionRowStatusDot = 'warning' | 'success' | 'danger' | 'petrol';

export interface ListActionRowProps {
  to?: string;
  onClick?: () => void;
  icon?: ReactNode;
  iconTone?: CardIconTone;
  title: ReactNode;
  hint?: ReactNode;
  badge?: ReactNode;
  statusDot?: ListActionRowStatusDot;
  hideChevron?: boolean;
  disabled?: boolean;
  className?: string;
}

const STATUS_DOT_CLASSES: Record<ListActionRowStatusDot, string> = {
  warning: 'bg-[var(--sem-warning)]',
  success: 'bg-[var(--sem-success)]',
  danger: 'bg-[var(--sem-danger)]',
  petrol: 'bg-[var(--brand-petrol)]',
};

export function ListActionRow({
  to,
  onClick,
  icon,
  iconTone = 'stone',
  title,
  hint,
  badge,
  statusDot,
  hideChevron = false,
  disabled = false,
  className = '',
}: ListActionRowProps) {
  const sharedClasses = [
    'group flex w-full min-h-[68px] items-center justify-between gap-4',
    'border-b border-[var(--border-hairline)] last:border-b-0',
    'px-5 py-4 text-left transition-colors duration-150',
    'first:rounded-t-[16.5px] last:rounded-b-[16.5px]',
    disabled
      ? 'cursor-not-allowed opacity-55'
      : 'cursor-pointer hover:bg-[var(--bg-card-sub)] active:bg-[#F3EBD9]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand-petrol)]',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <div className="flex min-w-0 items-center gap-3.5">
        {icon && (
          <span
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] ${ICON_TONE_CLASSES[iconTone]}`}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="text-[16px] font-bold leading-snug text-[var(--ink-primary)]">
            {title}
          </div>
          {hint && (
            <div className="mt-0.5 text-[13.5px] font-medium leading-[1.38] text-[var(--ink-secondary)]">
              {hint}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {statusDot && (
          <span
            className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT_CLASSES[statusDot]}`}
            aria-hidden="true"
          />
        )}
        {badge}
        {!hideChevron && (
          <ChevronRight
            className="h-5 w-5 shrink-0 text-[var(--ink-muted)] transition-[transform,color] duration-150 group-hover:translate-x-[2px] group-hover:text-[var(--brand-petrol)]"
            aria-hidden="true"
          />
        )}
      </div>
    </>
  );

  if (to && !disabled) {
    return (
      <Link to={to} onClick={onClick} className={sharedClasses}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={sharedClasses}
    >
      {content}
    </button>
  );
}
