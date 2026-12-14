import type { BootstrapPayload } from '@plan-e/shared';
import { ChevronRight, Images, ListTodo, Monitor, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { fetchBootstrap } from '../lib/api';

export function AdminAreaMenuPage() {
  const { t } = useTranslation();
  const [data, setData] = useState<BootstrapPayload | null>(null);

  const load = useCallback(async () => {
    const res = await fetchBootstrap();
    setData(res);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!data) {
    return (
      <div className="flex h-dvh items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const onlineDisplays = data.displays.filter((d) => (d.onlineCount ?? 0) > 0).length;
  const enabledLibrariesCount = data.libraries.filter((l) => l.enabled).length;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <AdminHeader
        backTo="/admin"
        title={t('dashboard.adminAreaMenuTitle')}
        subtitle={t('dashboard.adminAreaMenuSubtitlePlain')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <div className="flex items-start gap-3 rounded-2xl border border-slate-300 bg-slate-100/90 px-5 py-4 text-sm text-slate-700">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
          <p>
            {t('dashboard.adminAreaMenuSubtitleBefore')}
            <strong className="font-extrabold text-slate-900">
              {t('dashboard.adminAreaMenuSubtitleBold')}
            </strong>
            {t('dashboard.adminAreaMenuSubtitleAfter')}
          </p>
        </div>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Symbol Libraries Tile */}
          <Link
            to="/admin/libraries"
            className="group flex items-center justify-between gap-5 rounded-3xl border-4 border-indigo-400 bg-indigo-50/70 p-7 shadow-xs transition hover:-translate-y-0.5 hover:bg-indigo-50 hover:shadow-md"
          >
            <div className="flex items-center gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
                <Images className="h-11 w-11" />
              </div>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-indigo-200/80 px-3 py-0.5 text-xs font-extrabold text-indigo-950">
                  {t('dashboard.countLibraries', {
                    enabled: enabledLibrariesCount,
                    symbols: data.symbols.length,
                  })}
                </span>
                <h2 className="text-2xl font-black text-slate-900">
                  {t('dashboard.librariesTile')}
                </h2>
                <p className="text-sm text-slate-600">{t('dashboard.librariesTileDesc')}</p>
              </div>
            </div>
            <ChevronRight className="h-7 w-7 shrink-0 text-indigo-700 transition group-hover:translate-x-1" />
          </Link>

          {/* Templates (Tagesabläufe) Tile - Violet */}
          <Link
            to="/admin/templates"
            className="group flex items-center justify-between gap-5 rounded-3xl border-4 border-violet-400 bg-violet-50/70 p-7 shadow-xs transition hover:-translate-y-0.5 hover:bg-violet-50 hover:shadow-md"
          >
            <div className="flex items-center gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-sm">
                <ListTodo className="h-11 w-11" />
              </div>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-violet-200/80 px-3 py-0.5 text-xs font-extrabold text-violet-950">
                  {t('dashboard.countTemplates', { count: data.templates.length })}
                </span>
                <h2 className="text-2xl font-black text-slate-900">
                  {t('dashboard.templatesTile')}
                </h2>
                <p className="text-sm text-slate-600">{t('dashboard.templatesTileDesc')}</p>
              </div>
            </div>
            <ChevronRight className="h-7 w-7 shrink-0 text-violet-700 transition group-hover:translate-x-1" />
          </Link>

          {/* Plan-Displays Tile */}
          <Link
            to="/admin/displays"
            className="group flex items-center justify-between gap-5 rounded-3xl border-4 border-slate-300 bg-white p-7 shadow-xs transition hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-md md:col-span-2"
          >
            <div className="flex items-center gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
                <Monitor className="h-11 w-11" />
              </div>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-slate-200 px-3 py-0.5 text-xs font-extrabold text-slate-800">
                  {t('dashboard.countDisplaysOnline', {
                    online: onlineDisplays,
                    total: data.displays.length,
                  })}
                </span>
                <h2 className="text-2xl font-black text-slate-900">
                  {t('dashboard.displaysTileTitle')}
                </h2>
                <p className="text-sm text-slate-600">{t('dashboard.displaysTileDesc')}</p>
              </div>
            </div>
            <ChevronRight className="h-7 w-7 shrink-0 text-slate-700 transition group-hover:translate-x-1" />
          </Link>
        </section>
        </main>
      </div>
    </div>
  );
}
