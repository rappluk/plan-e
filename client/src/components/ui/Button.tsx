import { Loader2 } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, forwardRef } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'warm'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'danger-soft'
  | 'dashed';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  fullWidth?: boolean;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--brand-petrol)] text-[#FFFDF8] border-[1.5px] border-[var(--brand-petrol-deep)] shadow-[var(--shadow-btn-petrol)] hover:bg-[#1C5B6B] active:translate-y-[1.5px] active:shadow-[0_1px_0_#14434F]',
  warm:
    'bg-[var(--accent-honey)] text-[#FFFDF8] border-[1.5px] border-[var(--accent-honey-deep)] shadow-[var(--shadow-btn-honey)] hover:bg-[#BD7012] active:translate-y-[1.5px] active:shadow-[0_1px_0_#8F5108]',
  secondary:
    'bg-[var(--bg-card)] text-[var(--ink-primary)] border-[1.5px] border-[#CFC2AB] shadow-[var(--shadow-btn-secondary)] hover:bg-[var(--bg-card-sub)] hover:border-[#B9AA8F] active:translate-y-[1.5px] active:shadow-[0_0.5px_0_#CFC2AB]',
  ghost:
    'bg-transparent text-[var(--ink-secondary)] border-[1.5px] border-transparent hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)] active:translate-y-[1px]',
  danger:
    'bg-[var(--sem-danger)] text-[#FFFDF8] border-[1.5px] border-[var(--sem-danger-deep)] shadow-[var(--shadow-btn-danger)] hover:bg-[#B4322C] active:translate-y-[1.5px] active:shadow-[0_1px_0_#8A221E]',
  'danger-soft':
    'bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] border-[1.5px] border-[var(--sem-danger-border)] shadow-[0_2px_0_#DF9B97] hover:bg-[#FADDDD] active:translate-y-[1.5px] active:shadow-[0_0.5px_0_#DF9B97]',
  dashed:
    'bg-[#FFFDF8]/75 text-[var(--ink-secondary)] border-2 border-dashed border-[#BFB29A] hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)] hover:text-[var(--brand-petrol-deep)] active:translate-y-[1px]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 text-sm rounded-[10px] gap-1.5',
  md: 'min-h-[44px] px-[18px] text-[15px] rounded-[12px] gap-2',
  lg: 'min-h-[52px] px-6 text-base rounded-[14px] gap-2.5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    iconLeft,
    iconRight,
    fullWidth = false,
    loading = false,
    disabled = false,
    type = 'button',
    className = '',
    children,
    ...rest
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        'inline-flex select-none items-center justify-center font-bold leading-snug',
        'cursor-pointer transition-[transform,background-color,border-color,box-shadow,color] duration-100 ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-card)]',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        iconLeft && <span className="inline-flex shrink-0 items-center">{iconLeft}</span>
      )}
      {children != null && <span className="truncate py-0.5">{children}</span>}
      {!loading && iconRight && (
        <span className="inline-flex shrink-0 items-center">{iconRight}</span>
      )}
    </button>
  );
});
