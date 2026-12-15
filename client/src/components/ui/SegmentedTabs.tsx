import type { ReactNode } from 'react';

export interface SegmentedTabOption<T extends string = string> {
  value: T;
  label: ReactNode;
  count?: number;
  badge?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string = string> {
  options: Array<SegmentedTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  fullWidth?: boolean;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  className?: string;
}

export function SegmentedTabs<T extends string = string>({
  options,
  value,
  onChange,
  fullWidth = false,
  size = 'md',
  ariaLabel,
  className = '',
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={[
        'inline-flex flex-wrap items-center gap-1 rounded-[13px] border-[1.5px] border-[#D7CCB7] bg-[var(--bg-well)] p-1',
        fullWidth ? 'flex w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={[
              'inline-flex cursor-pointer select-none items-center justify-center gap-2 rounded-[9px] border-[1.5px] font-bold transition-all duration-120',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
              'disabled:cursor-not-allowed disabled:opacity-45',
              size === 'sm'
                ? 'min-h-[38px] px-3 text-[13.5px]'
                : 'min-h-[44px] px-4 text-[14.5px]',
              fullWidth ? 'flex-1' : '',
              isActive
                ? 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-[0_2px_0_#CFC2AB]'
                : 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[#FFFDF8]/60 hover:text-[var(--ink-primary)]',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {option.icon && (
              <span className="inline-flex shrink-0 items-center" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span className="truncate">{option.label}</span>
            {option.count !== undefined && (
              <span
                className={`font-mono tabular-nums rounded-[6px] px-1.5 py-0.5 text-[11.5px] font-semibold leading-none ${
                  isActive
                    ? 'bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]'
                    : 'bg-[#DFD4C1] text-[var(--ink-secondary)]'
                }`}
              >
                {option.count}
              </span>
            )}
            {option.badge}
          </button>
        );
      })}
    </div>
  );
}
