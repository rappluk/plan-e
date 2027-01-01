import { resolveDateLocale } from '@plan-e/shared';
import { ArrowLeft, Download, Languages } from 'lucide-react';
import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { usePwaInstallPrompt } from '../hooks/usePwaInstallPrompt';
import { Button } from './ui';

interface AdminHeaderProps {
  title?: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  rightSlot?: ReactNode;
}

export function AdminHeader({
  title,
  subtitle,
  backTo,
  backLabel,
  onBack,
  rightSlot,
}: AdminHeaderProps) {
  const { t, i18n } = useTranslation();
  const { canInstall, promptInstall } = usePwaInstallPrompt();

  const toggleLanguage = () => {
    const next = i18n.language === 'de' ? 'en' : 'de';
    void i18n.changeLanguage(next);
    try {
      window.localStorage.setItem('plan-e:lang', next);
    } catch {
      // Ignore storage access errors (e.g. restricted kiosk/private contexts)
    }
  };

  const todayFormatted = useMemo(() => {
    const locale = resolveDateLocale(i18n.language);
    try {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date());
    } catch {
      return new Intl.DateTimeFormat('de-DE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date());
    }
  }, [i18n.language]);

  return (
    <header className="relative z-30 min-h-[64px] shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-card)] overscroll-none">
      <div className="mx-auto flex min-h-[64px] max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          {title ? (
            <Link
              to="/admin"
              aria-label={t('app.title')}
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-card)]"
            >
              <img
                src="/plane.svg"
                alt={t('app.title')}
                className="h-8 w-auto select-none sm:h-9"
                draggable={false}
              />
            </Link>
          ) : null}

          {backTo &&
            (onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[44px] shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-[10px] border-[1.5px] border-transparent px-3 text-sm font-bold text-[var(--ink-secondary)] transition-colors duration-100 hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)] active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-card)]"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{backLabel ?? t('common.backToHome')}</span>
              </button>
            ) : (
              <Link
                to={backTo}
                className="inline-flex min-h-[44px] shrink-0 select-none items-center gap-1.5 rounded-[10px] border-[1.5px] border-transparent px-3 text-sm font-bold text-[var(--ink-secondary)] transition-colors duration-100 hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)] active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-card)]"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{backLabel ?? t('common.backToHome')}</span>
              </Link>
            ))}

          <div className="min-w-0">
            {title ? (
              <h1 className="truncate font-display text-xl font-semibold leading-tight tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[24px]">
                {title}
              </h1>
            ) : (
              <h1 className="flex items-center">
                <img
                  src="/plane.svg"
                  alt={t('app.title')}
                  className="h-10 w-auto select-none sm:h-11"
                  draggable={false}
                />
              </h1>
            )}
            {subtitle && (
              <p className="text-[13px] font-medium leading-snug text-[var(--ink-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {rightSlot ??
            (!title && (
              <span className="hidden font-mono text-[13px] font-medium tabular-nums text-[var(--ink-muted)] sm:inline">
                {todayFormatted}
              </span>
            ))}

          {canInstall && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void promptInstall()}
              iconLeft={<Download className="h-4 w-4" aria-hidden="true" />}
            >
              <span className="hidden sm:inline">{t('pwa.installApp')}</span>
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleLanguage}
            iconLeft={<Languages className="h-4 w-4" aria-hidden="true" />}
            aria-label={i18n.language === 'de' ? 'Switch language to English' : 'Sprache auf Deutsch umstellen'}
            className="min-h-[44px] min-w-[44px]"
          >
            <span className="font-mono text-xs font-semibold">{i18n.language.toUpperCase()}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
