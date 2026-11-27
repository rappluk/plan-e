import type { Display } from '@plan-e/shared';
import { Copy, ExternalLink, Monitor } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { fetchBootstrap } from '../lib/api';

export function DisplaysOverviewPage() {
  const { t } = useTranslation();
  const [displays, setDisplays] = useState<Display[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const boot = await fetchBootstrap();
    setDisplays(boot.displays);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  const copyDisplayUrl = async (displayId: string) => {
    const fullUrl = `${window.location.origin}/display/${displayId}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(displayId);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <AdminHeader
        backTo="/admin"
        title={t('displaysPage.title')}
        subtitle={t('displaysPage.subtitle')}
      />

      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="grid gap-5 md:grid-cols-2">
          {displays.map((disp) => {
            const isOnline = (disp.onlineCount ?? 0) > 0;
            return (
              <div
                key={disp.id}
                className="flex flex-col justify-between gap-5 rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
                    <Monitor className="h-8 w-8" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-xl font-black text-slate-900">
                      {disp.name}
                    </h2>
                    <div className="mt-1 flex items-center gap-2 text-sm text-slate-600">
                      <span
                        className={`inline-block h-3 w-3 rounded-full ${
                          isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <span className="font-semibold">
                        {isOnline
                          ? `${t('common.online')} (${disp.onlineCount})`
                          : t('common.offline')}
                      </span>
                    </div>
                    <code className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      /display/{disp.id}
                    </code>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void copyDisplayUrl(disp.id)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-4 w-4" />
                    <span>
                      {copiedId === disp.id
                        ? t('dashboard.copied')
                        : t('dashboard.copyUrl')}
                    </span>
                  </button>
                  <Link
                    to={`/display/${disp.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
                  >
                    <span>{t('dashboard.openDisplay')}</span>
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
