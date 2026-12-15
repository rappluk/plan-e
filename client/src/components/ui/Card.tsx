import type { HTMLAttributes, ReactNode } from 'react';

export type CardVariant = 'paper' | 'well' | 'hero' | 'dashed' | 'interactive';
export type CardPadding = 'none' | 'sm' | 'md';
export type CardHeroTone = 'honey' | 'petrol';

export type CardIconTone =
  | 'stone'
  | 'petrol'
  | 'honey'
  | 'terracotta'
  | 'staff'
  | 'client'
  | 'due'
  | 'success'
  | 'warning'
  | 'danger'
  | 'endsday';

export const ICON_TONE_CLASSES: Record<CardIconTone, string> = {
  stone: 'bg-[var(--bg-well)] text-[var(--ink-secondary)] border-[#D7CCB7]',
  petrol:
    'bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)] border-[var(--brand-petrol-border)]',
  honey:
    'bg-[var(--accent-honey-soft)] text-[var(--accent-honey)] border-[var(--accent-honey-border)]',
  terracotta:
    'bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] border-[var(--accent-terracotta-border)]',
  staff:
    'bg-[var(--role-staff-soft)] text-[var(--role-staff)] border-[var(--role-staff-border)]',
  client:
    'bg-[var(--role-client-soft)] text-[var(--role-client)] border-[var(--role-client-border)]',
  due: 'bg-[var(--role-due-soft)] text-[var(--role-due)] border-[var(--role-due-border)]',
  success:
    'bg-[var(--sem-success-soft)] text-[var(--sem-success)] border-[var(--sem-success-border)]',
  warning:
    'bg-[var(--sem-warning-soft)] text-[var(--sem-warning)] border-[var(--sem-warning-border)]',
  danger:
    'bg-[var(--sem-danger-soft)] text-[var(--sem-danger)] border-[var(--sem-danger-border)]',
  endsday:
    'bg-[var(--accent-endsday-soft)] text-[var(--accent-endsday)] border-[var(--accent-endsday-border)]',
};

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  heroTone?: CardHeroTone;
  padding?: CardPadding;
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
};

export function Card({
  variant = 'paper',
  heroTone = 'honey',
  padding = 'none',
  className = '',
  children,
  ...rest
}: CardProps) {
  let variantClasses = '';
  switch (variant) {
    case 'paper':
      variantClasses =
        'bg-[var(--bg-card)] border-[1.5px] border-[var(--border-default)] rounded-[18px] shadow-[var(--shadow-card)]';
      break;
    case 'hero':
      variantClasses =
        heroTone === 'petrol'
          ? 'bg-[var(--bg-card)] border-2 border-[var(--brand-petrol)] rounded-[18px] shadow-[0_4px_0_#9EC7D0,0_12px_26px_-14px_rgba(33,103,120,0.22)]'
          : 'bg-[var(--bg-card)] border-2 border-[var(--accent-honey)] rounded-[18px] shadow-[0_4px_0_#E0B574,0_12px_26px_-14px_rgba(164,95,12,0.25)]';
      break;
    case 'well':
      variantClasses =
        'bg-[var(--bg-well)] border-[1.5px] border-[#D7CCB7] rounded-[16px]';
      break;
    case 'dashed':
      variantClasses =
        'bg-[#FFFDF8]/70 border-2 border-dashed border-[#BFB29A] rounded-[18px] transition-colors duration-150 hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/60';
      break;
    case 'interactive':
      variantClasses =
        'bg-[var(--bg-card)] border-[1.5px] border-[var(--border-default)] rounded-[18px] shadow-[var(--shadow-card)] transition-[transform,border-color,box-shadow] duration-120 ease-out hover:border-[var(--brand-petrol)] hover:-translate-y-[1px] active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]';
      break;
  }

  return (
    <div
      className={[variantClasses, PADDING_CLASSES[padding], className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface CardHeaderProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  kicker?: ReactNode;
  kickerTone?: 'muted' | 'terracotta' | 'petrol' | 'honey';
  title: ReactNode;
  icon?: ReactNode;
  iconTone?: CardIconTone;
  action?: ReactNode;
}

const KICKER_TONE_CLASSES = {
  muted: 'text-[var(--ink-muted)]',
  terracotta: 'text-[var(--accent-terracotta)]',
  petrol: 'text-[var(--brand-petrol)]',
  honey: 'text-[var(--accent-honey-deep)]',
};

export function CardHeader({
  kicker,
  kickerTone = 'muted',
  title,
  icon,
  iconTone = 'stone',
  action,
  className = '',
  ...rest
}: CardHeaderProps) {
  return (
    <div
      className={['flex items-start justify-between gap-3.5 px-5 pt-[18px] pb-3.5', className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      <div className="flex min-w-0 items-start gap-3.5">
        {icon && (
          <span
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] ${ICON_TONE_CLASSES[iconTone]}`}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          {kicker && (
            <div
              className={`mb-0.5 text-[11px] font-extrabold uppercase tracking-[0.09em] leading-tight ${KICKER_TONE_CLASSES[kickerTone]}`}
            >
              {kicker}
            </div>
          )}
          <h2 className="font-display text-[19px] sm:text-[21px] font-semibold leading-[1.22] tracking-[-0.01em] text-[var(--ink-primary)]">
            {title}
          </h2>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export interface CardSubheaderProps extends HTMLAttributes<HTMLDivElement> {
  bordered?: boolean;
}

export function CardSubheader({
  bordered = false,
  className = '',
  children,
  ...rest
}: CardSubheaderProps) {
  return (
    <div
      className={[
        bordered
          ? 'border-y border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-5 py-2.5 text-[13.5px] font-medium leading-[1.45] text-[var(--ink-secondary)]'
          : 'px-5 pb-4 text-[14px] font-medium leading-[1.48] text-[var(--ink-secondary)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface CardContentProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'md' | 'sm' | 'none';
}

const CONTENT_PADDING_CLASSES = {
  md: 'p-5',
  sm: 'p-4',
  none: 'p-0',
};

export function CardContent({
  padding = 'md',
  className = '',
  children,
  ...rest
}: CardContentProps) {
  return (
    <div
      className={[CONTENT_PADDING_CLASSES[padding], className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {
  align?: 'between' | 'end' | 'start';
}

const FOOTER_ALIGN_CLASSES = {
  between: 'justify-between',
  end: 'justify-end',
  start: 'justify-start',
};

export function CardFooter({
  align = 'between',
  className = '',
  children,
  ...rest
}: CardFooterProps) {
  return (
    <div
      className={[
        'flex flex-wrap items-center gap-3 rounded-b-[16.5px] border-t border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-5 py-3.5',
        FOOTER_ALIGN_CLASSES[align],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}
