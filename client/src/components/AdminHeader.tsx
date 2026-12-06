import { ArrowLeft, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

interface AdminHeaderProps {
  title?: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
}

export function AdminHeader({ title, subtitle, backTo, backLabel }: AdminHeaderProps) {
  const { t, i18n } = useTranslation();

  const toggleLanguage = () => {
    const next = i18n.language === 'de' ? 'en' : 'de';
    void i18n.changeLanguage(next);
    window.localStorage.setItem('plan-e:lang', next);
  };

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          {backTo && (
            <Link
              to={backTo}
              className="inline-flex items-center gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-700 hover:border-slate-300 hover:bg-slate-100"
            >
              <ArrowLeft className="h-5 w-5" />
              <span>{backLabel ?? t('common.backToHome')}</span>
            </Link>
          )}
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900">
              {title ?? t('app.title')}
            </h1>
            <p className="text-sm text-slate-500">{subtitle ?? t('app.subtitle')}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          <Languages className="h-4 w-4" />
          <span>{i18n.language.toUpperCase()}</span>
        </button>
      </div>
    </header>
  );
}
