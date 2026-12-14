import type { BootstrapPayload } from '@plan-e/shared';
import { ChevronRight, ClipboardCheck, Info, UserCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { fetchBootstrap } from '../lib/api';

export function PeopleDutiesMenuPage() {
  const { t } = useTranslation();
  const [data, setData] = useState<BootstrapPayload | null>(null);

  const load = useCallback(async () => {
    const res = await fetchBootstrap();
    setData(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return (
      <div className="flex h-dvh items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const staffCount = data.people.filter((p) => p.role === 'staff').length;
  const clientCount = data.people.filter((p) => p.role === 'client').length;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <AdminHeader
        backTo="/admin"
        title={t('dashboard.peopleDutiesMenuTitle')}
        subtitle={t('dashboard.peopleDutiesMenuSubtitlePlain')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-4 text-sm text-slate-700">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <p>
            {t('dashboard.peopleDutiesMenuSubtitleBefore')}
            <strong className="font-extrabold text-slate-900">
              {t('dashboard.peopleDutiesMenuSubtitleBold')}
            </strong>
            {t('dashboard.peopleDutiesMenuSubtitleAfter')}
          </p>
        </div>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Staff (Mitarbeiter) Tile - Emerald */}
          <Link
            to="/admin/staff"
            className="group flex items-center justify-between gap-5 rounded-3xl border-4 border-emerald-500 bg-emerald-50/70 p-7 shadow-xs transition hover:-translate-y-0.5 hover:bg-emerald-50 hover:shadow-md"
          >
            <div className="flex items-center gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <UserCheck className="h-11 w-11" />
              </div>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-emerald-200/80 px-3 py-0.5 text-xs font-extrabold text-emerald-950">
                  {t('dashboard.countStaff', { count: staffCount })}
                </span>
                <h2 className="text-2xl font-black text-slate-900">
                  {t('dashboard.staffTileTitle')}
                </h2>
                <p className="text-sm text-slate-600">{t('dashboard.staffTileDesc')}</p>
              </div>
            </div>
            <ChevronRight className="h-7 w-7 shrink-0 text-emerald-700 transition group-hover:translate-x-1" />
          </Link>

          {/* Clients (Klienten) Tile - Blue */}
          <Link
            to="/admin/clients"
            className="group flex items-center justify-between gap-5 rounded-3xl border-4 border-blue-500 bg-sky-50/70 p-7 shadow-xs transition hover:-translate-y-0.5 hover:bg-sky-50 hover:shadow-md"
          >
            <div className="flex items-center gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm">
                <Users className="h-11 w-11" />
              </div>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-blue-200/80 px-3 py-0.5 text-xs font-extrabold text-blue-950">
                  {t('dashboard.countClients', { count: clientCount })}
                </span>
                <h2 className="text-2xl font-black text-slate-900">
                  {t('dashboard.clientsTileTitle')}
                </h2>
                <p className="text-sm text-slate-600">{t('dashboard.clientsTileDesc')}</p>
              </div>
            </div>
            <ChevronRight className="h-7 w-7 shrink-0 text-blue-700 transition group-hover:translate-x-1" />
          </Link>

          {/* Duties (Dienste) Tile - Teal */}
          <Link
            to="/admin/duties"
            className="group flex items-center justify-between gap-5 rounded-3xl border-4 border-teal-500 bg-teal-50/70 p-7 shadow-xs transition hover:-translate-y-0.5 hover:bg-teal-50 hover:shadow-md md:col-span-2"
          >
            <div className="flex items-center gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm">
                <ClipboardCheck className="h-11 w-11" />
              </div>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-teal-200/80 px-3 py-0.5 text-xs font-extrabold text-teal-950">
                  {t('dashboard.countDuties', { count: data.duties.length })}
                </span>
                <h2 className="text-2xl font-black text-slate-900">
                  {t('dashboard.dutiesTileTitle')}
                </h2>
                <p className="text-sm text-slate-600">{t('dashboard.dutiesTileDesc')}</p>
              </div>
            </div>
            <ChevronRight className="h-7 w-7 shrink-0 text-teal-700 transition group-hover:translate-x-1" />
          </Link>
        </section>
        </main>
      </div>
    </div>
  );
}
