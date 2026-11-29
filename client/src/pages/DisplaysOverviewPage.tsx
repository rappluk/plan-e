import type {
  Display,
  DisplayViewAssignment,
  Person,
  TemplateView,
} from '@plan-e/shared';
import { Clock, Copy, ExternalLink, Monitor, RotateCcw, User } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { fetchBootstrap, updateDisplayAssignment } from '../lib/api';

const DEV_TIME_PRESETS = ['08:00', '10:30', '12:45', '13:45', '14:30', '16:15', '17:30'];

export function DisplaysOverviewPage() {
  const { t } = useTranslation();
  const [displays, setDisplays] = useState<Display[]>([]);
  const [views, setViews] = useState<TemplateView[]>([]);
  const [assignments, setAssignments] = useState<DisplayViewAssignment[]>([]);
  const [clients, setClients] = useState<Person[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savingDisplayId, setSavingDisplayId] = useState<string | null>(null);
  const [devTime, setDevTime] = useState<string>('');

  const load = useCallback(async () => {
    const boot = await fetchBootstrap();
    setDisplays(boot.displays);
    setViews(boot.views);
    setAssignments(boot.displayAssignments ?? []);
    setClients(boot.people.filter((p) => p.role === 'client'));
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  const viewsById = useMemo(() => new Map(views.map((v) => [v.id, v])), [views]);
  const assignmentsByDisplayId = useMemo(() => {
    const map = new Map<string, DisplayViewAssignment>();
    for (const a of assignments) {
      map.set(a.displayId, a);
    }
    return map;
  }, [assignments]);

  const buildDisplayHref = (displayId: string) => {
    const base = `/display/${displayId}`;
    if (import.meta.env.DEV && devTime) {
      return `${base}?time=${encodeURIComponent(devTime)}`;
    }
    return base;
  };

  const copyDisplayUrl = async (displayId: string) => {
    const fullUrl = `${window.location.origin}${buildDisplayHref(displayId)}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(displayId);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleTargetClientChange = async (
    displayId: string,
    templateId: string | undefined,
    targetClientId: string
  ) => {
    setSavingDisplayId(displayId);
    try {
      const updated = await updateDisplayAssignment(displayId, {
        templateId,
        targetClientId: targetClientId || null,
      });
      setAssignments((prev) => {
        const exists = prev.some(
          (a) => a.displayId === displayId && a.templateId === updated.templateId
        );
        return exists
          ? prev.map((a) =>
              a.displayId === displayId && a.templateId === updated.templateId
                ? updated
                : a
            )
          : [...prev, updated];
      });
    } finally {
      setSavingDisplayId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <AdminHeader
        backTo="/admin"
        title={t('displaysPage.title')}
        subtitle={t('displaysPage.subtitle')}
      />

      <main className="mx-auto max-w-5xl px-6 py-8">
        {import.meta.env.DEV && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/70 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-wide text-amber-900 uppercase">
                <Clock className="h-4 w-4" />
                <span>{t('displaysPage.devClockTitle')}</span>
              </span>
              <input
                type="time"
                value={devTime}
                onChange={(e) => setDevTime(e.target.value)}
                aria-label={t('displaysPage.devClockTitle')}
                className="rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-sm font-bold text-slate-900 tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5">
                {DEV_TIME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDevTime(preset)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold tabular-nums transition ${
                      devTime === preset
                        ? 'bg-amber-600 text-white'
                        : 'border border-amber-200 bg-white text-amber-950 hover:bg-amber-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {devTime && (
              <button
                type="button"
                onClick={() => setDevTime('')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('displaysPage.devClockRealtime')}</span>
              </button>
            )}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          {displays.map((disp) => {
            const isOnline = (disp.onlineCount ?? 0) > 0;
            const assignment = assignmentsByDisplayId.get(disp.id);
            const assignedView = assignment
              ? viewsById.get(assignment.viewId)
              : views.find((v) => v.isDefault);
            const isSingleClientView = assignedView?.viewType === 'single_client';
            const displayHref = buildDisplayHref(disp.id);

            return (
              <div
                key={disp.id}
                className="flex flex-col justify-between gap-5 rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="space-y-4">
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
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <code className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {displayHref}
                        </code>
                        {assignedView && (
                          <span className="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-extrabold text-blue-800">
                            {assignedView.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isSingleClientView && (
                    <div className="rounded-2xl border border-blue-200 bg-sky-50/60 p-3.5">
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-blue-900 uppercase">
                        <User className="h-3.5 w-3.5" />
                        <span>{t('displaysPage.targetClientLabel')}</span>
                        {savingDisplayId === disp.id && (
                          <span className="ml-auto text-[11px] font-bold text-blue-700 normal-case">
                            {t('displaysPage.savingAssignment')}
                          </span>
                        )}
                      </label>
                      <select
                        value={assignment?.targetClientId ?? ''}
                        disabled={savingDisplayId === disp.id}
                        onChange={(e) =>
                          void handleTargetClientChange(
                            disp.id,
                            assignment?.templateId,
                            e.target.value
                          )
                        }
                        className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="">{t('displaysPage.noClientSelected')}</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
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
                    to={displayHref}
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
