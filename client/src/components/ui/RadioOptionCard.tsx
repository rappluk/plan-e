import type { ReactNode } from 'react';

export type RadioOptionTone = 'amber' | 'indigo' | 'petrol';

export interface RadioOptionCardProps {
  name?: string;
  value?: string;
  tone?: RadioOptionTone;
  checked: boolean;
  onChange: () => void;
  icon?: ReactNode;
  title: ReactNode;
  helperText?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

const ACTIVE_CARD_CLASSES: Record<RadioOptionTone, string> = {
  amber: 'border-[var(--accent-honey)] bg-[#FFF8EB] shadow-[0_2px_0_#E6BE80]',
  indigo: 'border-[var(--accent-endsday)] bg-[#F3F2FC] shadow-[0_2px_0_#B8B2E3]',
  petrol:
    'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_var(--brand-petrol-border)]',
};

const ACTIVE_RING_CLASSES: Record<RadioOptionTone, string> = {
  amber: 'border-[var(--accent-honey)]',
  indigo: 'border-[var(--accent-endsday)]',
  petrol: 'border-[var(--brand-petrol)]',
};

const ACTIVE_DOT_CLASSES: Record<RadioOptionTone, string> = {
  amber: 'bg-[var(--accent-honey)]',
  indigo: 'bg-[var(--accent-endsday)]',
  petrol: 'bg-[var(--brand-petrol)]',
};

const ACTIVE_ICON_CLASSES: Record<RadioOptionTone, string> = {
  amber: 'text-[var(--accent-honey-deep)]',
  indigo: 'text-[var(--accent-endsday)]',
  petrol: 'text-[var(--brand-petrol)]',
};

export function RadioOptionCard({
  name,
  value,
  tone = 'amber',
  checked,
  onChange,
  icon,
  title,
  helperText,
  description,
  disabled = false,
  className = '',
}: RadioOptionCardProps) {
  const subtitle = helperText ?? description;

  return (
    <label
      className={[
        'relative flex w-full min-h-[68px] items-start gap-3.5 rounded-[14px] border-2 px-4 py-3.5 text-left transition-all duration-150',
        disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer',
        checked
          ? ACTIVE_CARD_CLASSES[tone]
          : 'border-[var(--border-default)] bg-[#FAF7F1] hover:border-[var(--border-strong)]',
        'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--brand-petrol)] has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-[var(--bg-card)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="sr-only"
      />

      <span
        aria-hidden="true"
        className={`mt-0.5 inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 bg-[#FFFFFF] transition-colors ${
          checked ? ACTIVE_RING_CLASSES[tone] : 'border-[#A89E8E]'
        }`}
      >
        {checked && (
          <span
            className={`h-[11px] w-[11px] rounded-full ${ACTIVE_DOT_CLASSES[tone]}`}
          />
        )}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {icon && (
            <span
              aria-hidden="true"
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center ${
                checked ? ACTIVE_ICON_CLASSES[tone] : 'text-[var(--ink-secondary)]'
              }`}
            >
              {icon}
            </span>
          )}
          <span className="text-[15.5px] font-bold leading-snug text-[var(--ink-primary)]">
            {title}
          </span>
        </div>
        {subtitle && (
          <p className="mt-1 text-[13.5px] font-medium leading-[1.42] text-[var(--ink-secondary)]">
            {subtitle}
          </p>
        )}
      </div>
    </label>
  );
}

export interface OrDividerProps {
  label?: string;
  className?: string;
}

export function OrDivider({ label = '-- ODER --', className = '' }: OrDividerProps) {
  return (
    <div
      role="separator"
      className={['my-2.5 flex items-center gap-3', className]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="h-px flex-1 bg-[var(--border-hairline)]" aria-hidden="true" />
      <span className="select-none text-[11.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
        {label}
      </span>
      <span className="h-px flex-1 bg-[var(--border-hairline)]" aria-hidden="true" />
    </div>
  );
}
