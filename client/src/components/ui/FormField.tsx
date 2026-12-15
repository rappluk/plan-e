import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  forwardRef,
} from 'react';

export interface FormFieldProps {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  className = '',
  children,
}: FormFieldProps) {
  return (
    <div className={['flex flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      {(label != null || hint != null) && (
        <div className="flex items-baseline justify-between gap-2">
          {label != null && (
            <label
              htmlFor={htmlFor}
              className="text-[13.5px] font-bold leading-snug text-[var(--ink-primary)]"
            >
              {label}
              {required && (
                <span className="ml-0.5 text-[var(--sem-danger)]" aria-hidden="true">
                  *
                </span>
              )}
            </label>
          )}
          {hint != null && (
            <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">
              {hint}
            </span>
          )}
        </div>
      )}
      {children}
      {error != null && (
        <p className="text-[12.5px] font-semibold text-[var(--sem-danger-deep)]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const BASE_CONTROL_CLASSES =
  'min-h-[44px] w-full rounded-[11px] border-[1.5px] bg-[#FFFFFF] px-3.5 text-[15px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors duration-120 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[var(--bg-quiet)] disabled:opacity-60';

function borderClasses(hasError?: boolean): string {
  return hasError
    ? 'border-[var(--sem-danger)] focus:border-[var(--sem-danger)] focus:ring-[var(--sem-danger)]/20'
    : 'border-[var(--border-default)] hover:border-[var(--border-strong)] focus:border-[var(--brand-petrol)] focus:ring-[var(--brand-petrol)]/20';
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(
  function TextInput({ hasError = false, className = '', type = 'text', ...rest }, ref) {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={hasError || undefined}
        className={[BASE_CONTROL_CLASSES, 'py-2', borderClasses(hasError), className]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      />
    );
  }
);

export interface TimeInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  hasError?: boolean;
}

export const TimeInput = forwardRef<HTMLInputElement, TimeInputProps>(
  function TimeInput({ hasError = false, className = '', ...rest }, ref) {
    return (
      <input
        ref={ref}
        type="time"
        aria-invalid={hasError || undefined}
        className={[
          BASE_CONTROL_CLASSES,
          'font-mono tabular-nums py-2 font-semibold',
          borderClasses(hasError),
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      />
    );
  }
);

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(
  function SelectField({ hasError = false, className = '', children, ...rest }, ref) {
    return (
      <select
        ref={ref}
        aria-invalid={hasError || undefined}
        className={[BASE_CONTROL_CLASSES, 'py-2', borderClasses(hasError), className]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {children}
      </select>
    );
  }
);

export interface TextareaFieldProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(
  function TextareaField({ hasError = false, className = '', ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        aria-invalid={hasError || undefined}
        className={[
          BASE_CONTROL_CLASSES,
          'min-h-[96px] resize-y py-2.5 leading-relaxed',
          borderClasses(hasError),
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      />
    );
  }
);
