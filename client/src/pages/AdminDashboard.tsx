import {
  buildRandomizedDailyPlan,
  formatLocalizedDate,
  type BootstrapPayload,
} from '@plan-e/shared';
import {
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronRight,
  Dices,
  RotateCcw,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { fetchBootstrap, resetDailyPlan, saveDailyPlan } from '../lib/api';

export function AdminDashboard() {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [creatingRandom, setCreatingRandom] = useState(false);
  const [randomError, setRandomError] = useState<string | null>(null);
  const [randomCreated, setRandomCreated] = useState(false);
  const randomTimerRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetchBootstrap();
    setData(res);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    return () => {
      if (randomTimerRef.current !== null) {
        window.clearTimeout(randomTimerRef.current);
      }
    };
  }, []);

  const handleResetToday = async () => {
    if (!data) return;
    setResetting(true);
    setResetError(null);
    try {
      await resetDailyPlan(data.todayDate);
      setConfirmReset(false);
      await load();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : String(err));
    } finally {
      setResetting(false);
    }
  };

  const handleCreateRandomPlan = async () => {
    if (!data || data.templates.length === 0) return;
    setCreatingRandom(true);
    setRandomError(null);
    setConfirmReset(false);
    setResetError(null);
    try {
      const plan = buildRandomizedDailyPlan({
        templates: data.templates,
        people: data.people,
        symbols: data.symbols,
        duties: data.duties,
        todayDate: data.todayDate,
      });
      await saveDailyPlan(data.todayDate, plan);
      await load();
      setRandomCreated(true);
      if (randomTimerRef.current !== null) {
        window.clearTimeout(randomTimerRef.current);
      }
      randomTimerRef.current = window.setTimeout(() => {
        setRandomCreated(false);
        randomTimerRef.current = null;
      }, 2500);
    } catch (err) {
      setRandomError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingRandom(false);
    }
  };

  if (!data) {
    return (
      <div className="flex h-dvh items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const hasPlanToday = data.todayPlan?.status === 'published';
  const hasDraftToday = data.todayPlan?.status === 'preplanned';
  const formattedTodayDate = formatLocalizedDate(data.todayDate, i18n.language);
  const staffCount = data.people.filter((p) => p.role === 'staff').length;
  const clientCount = data.people.filter((p) => p.role === 'client').length;
  const enabledLibrariesCount = data.libraries.filter((l) => l.enabled).length;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <AdminHeader />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-10 px-6 py-8">
        {/* Big-Tile Non-Technical Navigation Grid */}
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Primary Hero Tile: Heute planen + optional Reset sibling control + DEV Random Plan */}
          <div className="col-span-1 flex flex-col gap-4 md:col-span-2 md:flex-row md:items-stretch">
            <div className="flex flex-1 flex-col justify-between rounded-3xl border-4 border-amber-400 bg-gradient-to-br from-amber-50 via-white to-orange-50 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
              <Link
                to={`/admin/plan/${data.todayDate}`}
                className="group flex flex-col justify-between rounded-3xl p-8"
              >
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-6">
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-amber-500 text-white shadow-md">
                      <CalendarCheck className="h-14 w-14" />
                    </div>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-extrabold text-white">
                          {formattedTodayDate}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                            hasPlanToday
                              ? 'bg-emerald-600 text-white'
                              : hasDraftToday
                                ? 'bg-blue-600 text-white'
                                : 'bg-amber-200 text-amber-950'
                          }`}
                        >
                          {hasPlanToday
                            ? t('dashboard.statusPublishedBadge')
                            : hasDraftToday
                              ? t('dashboard.statusDraftBadge')
                              : t('dashboard.statusUnplannedBadge')}
                        </span>
                      </div>
                      <h2 className="text-3xl font-black text-slate-900">
                        {hasPlanToday
                          ? t('dashboard.editToday')
                          : hasDraftToday
                            ? t('dashboard.continueToday')
                            : t('dashboard.planToday')}
                      </h2>
                      <p className="text-base text-slate-700">
                        {hasPlanToday
                          ? t('dashboard.todayTileDescPublished', { date: formattedTodayDate })
                          : hasDraftToday
                            ? t('dashboard.todayTileDescDraft', { date: formattedTodayDate })
                            : t('dashboard.todayTileDescUnplanned', { date: formattedTodayDate })}
                      </p>
                    </div>
                  </div>

                  <div className="flex h-14 w-14 shrink-0 items-center justify-center self-end rounded-2xl bg-amber-500/15 text-amber-800 transition group-hover:bg-amber-500 group-hover:text-white sm:self-center">
                    <ChevronRight className="h-8 w-8" />
                  </div>
                </div>
              </Link>

              {data.todayPlan !== null && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-200/80 px-8 py-4">
                  {resetError ? (
                    <p className="text-sm font-semibold text-rose-700">{resetError}</p>
                  ) : (
                    <span />
                  )}

                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => {
                        setResetError(null);
                        setConfirmReset(true);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-white/90 px-4 py-2 text-sm font-bold text-amber-900 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800"
                    >
                      <RotateCcw className="h-4 w-4" />
                      {t('dashboard.resetToday')}
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-rose-800">
                        {t('dashboard.resetTodayConfirm')}
                      </span>
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={() => void handleResetToday()}
                        className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                      >
                        <RotateCcw className="h-4 w-4" />
                        {resetting ? t('dashboard.resetting') : t('dashboard.resetToday')}
                      </button>
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={() => {
                          setConfirmReset(false);
                          setResetError(null);
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {import.meta.env.DEV && (
              <button
                type="button"
                disabled={creatingRandom || data.templates.length === 0}
                onClick={() => void handleCreateRandomPlan()}
                className="group flex flex-col justify-between gap-4 rounded-3xl border-2 border-dashed border-amber-400 bg-amber-50/75 p-6 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-amber-500 hover:bg-amber-100/70 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 md:w-72 md:shrink-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-800 transition group-hover:bg-amber-500 group-hover:text-white">
                    <Dices className="h-7 w-7" />
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {randomCreated && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-extrabold text-white">
                        <Check className="h-3.5 w-3.5" />
                        {t('dashboard.devRandomPlanCreated')}
                      </span>
                    )}
                    <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-black tracking-wide text-amber-950 uppercase">
                      {t('dashboard.devBadge')}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <h3 className="text-xl font-black text-slate-900">
                    {creatingRandom
                      ? t('dashboard.devRandomPlanCreating')
                      : t('dashboard.devRandomPlanBtn')}
                  </h3>
                  <p className="text-sm text-slate-700">{t('dashboard.devRandomPlanDesc')}</p>
                  {randomError && (
                    <p className="pt-1 text-xs font-semibold text-rose-700">{randomError}</p>
                  )}
                </div>
              </button>
            )}
          </div>

          {/* Sub-menu 1: Personen und Dienste verwalten */}
          <Link
            to="/admin/people-duties"
            className="group flex items-start justify-between gap-5 rounded-3xl border-2 border-slate-200 bg-white p-7 shadow-xs transition hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50/30 hover:shadow-md"
          >
            <div className="flex items-start gap-5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700 transition group-hover:bg-emerald-600 group-hover:text-white">
                <Users className="h-9 w-9" />
              </div>
              <div className="space-y-1.5">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-0.5 text-xs font-extrabold text-slate-700">
                  {t('dashboard.peopleDutiesSummary', {
                    staff: staffCount,
                    clients: clientCount,
                    duties: data.duties.length,
                  })}
                </span>
                <h3 className="text-xl font-black text-slate-900">
                  {t('dashboard.peopleDutiesMenuTitle')}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  {t('dashboard.peopleDutiesMenuSubtitleBefore')}
                  <strong className="font-extrabold text-slate-900">
                    {t('dashboard.peopleDutiesMenuSubtitleBold')}
                  </strong>
                  {t('dashboard.peopleDutiesMenuSubtitleAfter')}
                </p>
              </div>
            </div>
            <ChevronRight className="mt-1 h-7 w-7 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-emerald-700" />
          </Link>

          {/* Sub-menu 2: Administratorbereich */}
          <Link
            to="/admin/system"
            className="group flex items-start justify-between gap-5 rounded-3xl border-2 border-slate-200 bg-white p-7 shadow-xs transition hover:-translate-y-0.5 hover:border-slate-400 hover:bg-slate-50/70 hover:shadow-md"
          >
            <div className="flex items-start gap-5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-900/10 text-slate-700 transition group-hover:bg-slate-900 group-hover:text-white">
                <SlidersHorizontal className="h-9 w-9" />
              </div>
              <div className="space-y-1.5">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-0.5 text-xs font-extrabold text-slate-700">
                  {t('dashboard.adminAreaSummary', {
                    libraries: enabledLibrariesCount,
                    templates: data.templates.length,
                    displays: data.displays.length,
                  })}
                </span>
                <h3 className="text-xl font-black text-slate-900">
                  {t('dashboard.adminAreaMenuTitle')}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  {t('dashboard.adminAreaMenuSubtitleBefore')}
                  <strong className="font-extrabold text-slate-900">
                    {t('dashboard.adminAreaMenuSubtitleBold')}
                  </strong>
                  {t('dashboard.adminAreaMenuSubtitleAfter')}
                </p>
              </div>
            </div>
            <ChevronRight className="mt-1 h-7 w-7 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-slate-800" />
          </Link>
        </section>

        {/* Upcoming Phases Preview Tiles */}
        <section className="space-y-4">
          <h3 className="text-sm font-extrabold tracking-wider text-slate-400 uppercase">
            {t('dashboard.upcomingSectionTitle')}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              {
                icon: CalendarClock,
                title: t('dashboard.planAhead'),
                desc: t('dashboard.planAheadDesc'),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  aria-disabled="true"
                  className="flex cursor-not-allowed items-center gap-4 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-100/80 p-5 opacity-65"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-500">
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-700">{item.title}</span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 uppercase">
                        {t('dashboard.planAheadSoon')}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-500">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        </main>
      </div>
    </div>
  );
}
