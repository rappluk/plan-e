import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';

export type NoticeTone = 'info' | 'warning' | 'danger' | 'success';

export interface NoticeBannerProps {
  tone?: NoticeTone;
  icon?: ReactNode;
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<NoticeTone, string> = {
  info: 'bg-[var(--brand-petrol-soft)] border-[var(--brand-petrol-border)] text-[#164854]',
  warning: 'bg-[var(--sem-warning-soft)] border-[var(--sem-warning-border)] text-[#7C4805]',
  danger: 'bg-[var(--sem-danger-soft)] border-[var(--sem-danger-border)] text-[#87231E]',
  success: 'bg-[var(--sem-success-soft)] border-[var(--sem-success-border)] text-[#155734]',
};

const ICON_COLOR_CLASSES: Record<NoticeTone, string> = {
  info: 'text-[var(--brand-petrol)]',
  warning: 'text-[var(--sem-warning)]',
  danger: 'text-[var(--sem-danger)]',
  success: 'text-[var(--sem-success)]',
};

function DefaultToneIcon({ tone }: { tone: NoticeTone }) {
  switch (tone) {
    case 'warning':
      return <AlertTriangle className="h-[18px] w-[18px]" />;
    case 'danger':
      return <AlertCircle className="h-[18px] w-[18px]" />;
    case 'success':
      return <CheckCircle2 className="h-[18px] w-[18px]" />;
    case 'info':
    default:
      return <Info className="h-[18px] w-[18px]" />;
  }
}

export function NoticeBanner({
  tone = 'info',
  icon,
  title,
  children,
  action,
  className = '',
}: NoticeBannerProps) {
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={[
        'flex flex-wrap items-center justify-between gap-3 rounded-[13px] border-[1.5px] px-4 py-3 text-[13.5px] font-medium leading-[1.42]',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
        <span
          aria-hidden="true"
          className={`mt-0.5 inline-flex shrink-0 sm:mt-0 ${ICON_COLOR_CLASSES[tone]}`}
        >
          {icon ?? <DefaultToneIcon tone={tone} />}
        </span>
        <div className="min-w-0 flex-1">
          {title && <div className="font-bold leading-snug">{title}</div>}
          <div>{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
