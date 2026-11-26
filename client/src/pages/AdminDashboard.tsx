import type { BootstrapPayload, PersonRole } from '@plan-e/shared';
import {
  CalendarCheck,
  CalendarClock,
  Copy,
  ExternalLink,
  Languages,
  Monitor,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PersonAvatar } from '../components/PersonAvatar';
import { createPerson, deletePerson, fetchBootstrap } from '../lib/api';

export function AdminDashboard() {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<PersonRole>('client');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetchBootstrap();
    setData(res);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [load]);

  const toggleLanguage = () => {
    const next = i18n.language === 'de' ? 'en' : 'de';
    void i18n.changeLanguage(next);
    window.localStorage.setItem('plan-e:lang', next);
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || busy) return;
    setBusy(true);
    try {
      await createPerson({ name: newName.trim(), role: newRole });
      setNewName('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePerson = async (id: string) => {
    setBusy(true);
    try {
      await deletePerson(id);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const copyDisplayUrl = async (displayId: string) => {
    const fullUrl = `${window.location.origin}/display/${displayId}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(displayId);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const hasPlanToday = data.todayPlan?.status === 'published';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {t('app.title')}
            </h1>
            <p className="text-sm text-slate-500">{t('app.subtitle')}</p>
          </div>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Languages className="h-4 w-4" />
            <span>{i18n.language.toUpperCase()}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {/* Hero CTA: Heute planen + Vorausplanen placeholder */}
        <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xs">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                <CalendarCheck className="h-4 w-4" />
                <span>{data.todayDate}</span>
              </div>
              <h2 className="text-3xl font-bold text-slate-900">
                {hasPlanToday ? t('dashboard.editToday') : t('dashboard.planToday')}
              </h2>
              <p className="text-slate-600">
                {hasPlanToday
                  ? t('dashboard.todayStatusPublished', { date: data.todayDate })
                  : t('dashboard.todayStatusUnplanned', { date: data.todayDate })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={`/admin/plan/${data.todayDate}`}
                className="inline-flex items-center gap-2.5 rounded-2xl bg-blue-600 px-6 py-4 text-lg font-bold text-white shadow-sm transition hover:bg-blue-700"
              >
                <CalendarCheck className="h-5 w-5" />
                <span>
                  {hasPlanToday ? t('dashboard.editToday') : t('dashboard.planToday')}
                </span>
              </Link>

              <button
                type="button"
                disabled
                title={t('dashboard.planAheadSoon')}
                className="inline-flex cursor-not-allowed items-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 px-5 py-4 text-base font-semibold text-slate-400"
              >
                <CalendarClock className="h-5 w-5" />
                <span>{t('dashboard.planAhead')}</span>
                <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs text-slate-500">
                  {t('dashboard.planAheadSoon')}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Live Plan-Displays */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-xl font-bold text-slate-900">
              {t('dashboard.displaysTitle')}
            </h3>
            <p className="text-sm text-slate-500">{t('dashboard.displaysHint')}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.displays.map((disp) => {
              const isOnline = (disp.onlineCount ?? 0) > 0;
              return (
                <div
                  key={disp.id}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                      <Monitor className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{disp.name}</div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${
                            isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                        <span>
                          {isOnline
                            ? `${t('common.online')} (${disp.onlineCount})`
                            : t('common.offline')}
                        </span>
                        <span>•</span>
                        <code className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-700">
                          /display/{disp.id}
                        </code>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyDisplayUrl(disp.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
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
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      <span>{t('dashboard.openDisplay')}</span>
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* People Quick Manager (Phase 1 thin slice) */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-xl font-bold text-slate-900">
              {t('dashboard.peopleTitle')}
            </h3>
            <p className="text-sm text-slate-500">{t('dashboard.peopleDsgvoHint')}</p>
          </div>

          <form onSubmit={(e) => void handleAddPerson(e)} className="mb-6 flex flex-wrap gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('dashboard.personNamePlaceholder')}
              className="min-w-60 flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-base focus:border-blue-600 focus:outline-none"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as PersonRole)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base font-medium text-slate-800"
            >
              <option value="client">{t('common.clients')}</option>
              <option value="staff">{t('common.staff')}</option>
            </select>
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              <span>
                {newRole === 'client'
                  ? t('dashboard.addClient')
                  : t('dashboard.addStaff')}
              </span>
            </button>
          </form>

          {data.people.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
              {t('dashboard.noPeopleYet')}
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              {data.people.map((person) => (
                <div key={person.id} className="group relative inline-flex items-center">
                  <PersonAvatar
                    person={person}
                    onRemove={() => void handleDeletePerson(person.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
