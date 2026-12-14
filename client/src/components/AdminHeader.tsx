import { ArrowLeft, Download, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { usePwaInstallPrompt } from '../hooks/usePwaInstallPrompt';

interface AdminHeaderProps {
  title?: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
}

export function AdminHeader({ title, subtitle, backTo, backLabel }: AdminHeaderProps) {
  const { t, i18n } = useTranslation();
  const { canInstall, promptInstall } = usePwaInstallPrompt();

  const toggleLanguage = () => {
    const next = i18n.language === 'de' ? 'en' : 'de';
    void i18n.changeLanguage(next);
    window.localStorage.setItem('plan-e:lang', next);
  };

  return (
    <header className="relative z-30 shrink-0 border-b border-slate-200 bg-white overscroll-none">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
        <div className="flex min-w-0 items-center gap-4">
          {title ? (
            <Link
              to="/admin"
              aria-label={t('app.title')}
              className="shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <img
                src="/plane.svg"
                alt={t('app.title')}
                className="h-8 w-auto select-none sm:h-9"
                draggable={false}
              />
            </Link>
          ) : null}
          {backTo && (
            <Link
              to={backTo}
              className="inline-flex shrink-0 items-center gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700 hover:border-slate-300 hover:bg-slate-100"
            >
              <ArrowLeft className="h-5 w-5" />
              <span>{backLabel ?? t('common.backToHome')}</span>
            </Link>
          )}
          <div className="min-w-0">
            {title ? (
              <h1 className="text-2xl font-black tracking-tight text-slate-900">{title}</h1>
            ) : (
              <h1 className="flex items-center">
                <img
                  src="/plane.svg"
                  alt={t('app.title')}
                  className="h-11 w-auto select-none sm:h-12"
                  draggable={false}
                />
              </h1>
            )}
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border-2 border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-bold text-teal-800 hover:bg-teal-100"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">{t('pwa.installApp')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            <Languages className="h-4 w-4" />
            <span>{i18n.language.toUpperCase()}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
