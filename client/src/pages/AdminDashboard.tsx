import {
  buildRandomizedDailyPlan,
  type BootstrapPayload,
} from '@plan-e/shared';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  Dices,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import {
  Button,
  Card,
  CardFooter,
  CardHeader,
  CardSubheader,
  ConfirmDialog,
  ListActionRow,
  NoticeBanner,
} from '../components/ui';
import { fetchBootstrap, fetchEnabledSymbols, resetDailyPlan, saveDailyPlan } from '../lib/api';

function getTimeOfDayGreeting(isEn: boolean): string {
  const hour = new Date().getHours();
  if (hour < 12) return isEn ? 'Good morning' : 'Guten Morgen';
  if (hour < 18) return isEn ? 'Good afternoon' : 'Guten Tag';
  return isEn ? 'Good evening' : 'Guten Abend';
}

export function AdminDashboard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isEn = i18n.language === 'en';

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmAdminArea, setConfirmAdminArea] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [creatingRandom, setCreatingRandom] = useState(false);
  const [randomError, setRandomError] = useState<string | null>(null);
  const [randomCreated, setRandomCreated] = useState(false);
  const randomTimerRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchBootstrap();
      setData(res);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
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
      const allSymbols = await fetchEnabledSymbols(data.todayDate);
      const plan = buildRandomizedDailyPlan({
        templates: data.templates,
        people: data.people,
        symbols: allSymbols,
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
      <div className="flex h-dvh flex-col overflow-hidden bg-magnet-dots">
        <AdminHeader />
        <div className="flex flex-1 items-center justify-center p-5 text-[15px] font-medium text-[var(--ink-secondary)]">
          {loadError ? (
            <div className="w-full max-w-md space-y-4">
              <NoticeBanner tone="danger">{loadError}</NoticeBanner>
              <div className="flex justify-center">
                <Button variant="primary" onClick={() => void load()}>
                  {isEn ? 'Retry' : 'Erneut versuchen'}
                </Button>
              </div>
            </div>
          ) : (
            t('common.loading')
          )}
        </div>
      </div>
    );
  }

  const hasPlanToday = data.todayPlan?.status === 'published';
  const hasDraftToday = data.todayPlan?.status === 'preplanned';
  const activeTemplate = data.todayPlan
    ? data.templates.find((tpl) => tpl.id === data.todayPlan?.templateId)
    : undefined;

  const greeting = getTimeOfDayGreeting(isEn);
  const statusLine = hasPlanToday
    ? isEn
      ? 'Today’s daily plan is running on the displays.'
      : 'Der heutige Tagesplan läuft auf den Displays.'
    : hasDraftToday
      ? isEn
        ? 'A draft for today is saved — not yet visible on the displays.'
        : 'Für heute ist ein Entwurf gespeichert — noch nicht auf den Displays sichtbar.'
      : isEn
        ? 'No daily plan has been published for today yet.'
        : 'Für heute ist noch kein Tagesplan veröffentlicht.';

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-magnet-dots">
      <AdminHeader />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-[780px] space-y-8 px-5 py-8 sm:py-10">
          {/* Warm Wohnzimmer Greeting Block */}
          <section className="space-y-1.5">
            <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--accent-terracotta)]">
              {isEn ? 'LIVING GROUP · TODAY' : 'WOHNGRUPPE · HEUTE'}
            </div>
            <h2 className="font-display text-[clamp(1.75rem,2.6vw,2.25rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink-primary)]">
              {greeting}
            </h2>
            <p className="text-[15px] font-medium leading-[1.45] text-[var(--ink-secondary)]">
              {statusLine}
            </p>
          </section>

          {loadError && (
            <NoticeBanner
              tone="danger"
              action={
                <Button variant="secondary" size="sm" onClick={() => void load()}>
                  {isEn ? 'Retry' : 'Erneut versuchen'}
                </Button>
              }
            >
              {loadError}
            </NoticeBanner>
          )}

          {/* Primary Hero Card: Heute planen / Tagesplan bearbeiten */}
          <section className="space-y-3">
            {!hasPlanToday ? (
              <Card variant="hero" heroTone="honey" padding="none">
                <CardHeader
                  kicker={isEn ? 'DAILY PLANNING' : 'TÄGLICHE PLANUNG'}
                  kickerTone="honey"
                  title={hasDraftToday ? t('dashboard.continueToday') : t('dashboard.planToday')}
                  icon={<CalendarPlus className="h-5 w-5" />}
                  iconTone="honey"
                />
                <CardSubheader>
                  <p>
                    {isEn
                      ? 'Choose a schedule, confirm attendance, and publish today’s activities to all displays.'
                      : 'Tagesablauf wählen, Anwesenheit festlegen und Angebote für heute auf alle Displays ausspielen.'}
                  </p>
                  {hasDraftToday && (
                    <p className="mt-2 text-[13px] font-semibold text-[var(--brand-petrol)]">
                      {isEn
                        ? 'Draft from today saved — you can continue right where you left off.'
                        : 'Entwurf von heute vorhanden — du kannst nahtlos weitermachen.'}
                    </p>
                  )}
                </CardSubheader>
                <CardFooter align="between">
                  {hasDraftToday ? (
                    <Button
                      variant="danger-soft"
                      size="md"
                      iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => {
                        setResetError(null);
                        setConfirmReset(true);
                      }}
                    >
                      {t('dashboard.resetToday')}
                    </Button>
                  ) : (
                    <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                      {activeTemplate
                        ? `${isEn ? 'Default schedule' : 'Standard-Ablauf'}: ${activeTemplate.name}`
                        : isEn
                          ? 'Ready in a few simple steps'
                          : 'In wenigen Schritten für heute bereit'}
                    </span>
                  )}
                  <Button
                    variant="warm"
                    size="lg"
                    iconRight={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => navigate(`/admin/plan/${data.todayDate}`)}
                  >
                    {hasDraftToday
                      ? isEn
                        ? 'Continue planning'
                        : 'Weiter planen'
                      : isEn
                        ? 'Plan now'
                        : 'Jetzt planen'}
                  </Button>
                </CardFooter>
              </Card>
            ) : (
              <Card variant="hero" heroTone="petrol" padding="none">
                <CardHeader
                  kicker={isEn ? 'ACTIVE TODAY' : 'HEUTE AKTIV'}
                  kickerTone="petrol"
                  title={
                    isEn ? 'Edit today’s daily plan' : 'Tagesplan für heute bearbeiten'
                  }
                  icon={<CheckCircle2 className="h-5 w-5" />}
                  iconTone="success"
                />
                <CardSubheader>
                  <p>
                    {isEn
                      ? 'Opens today’s overview to quickly adjust individual items or preview displays.'
                      : 'Öffnet die Tagesübersicht zum schnellen Ändern einzelner Punkte oder für eine Display-Vorschau.'}
                  </p>
                  {activeTemplate && (
                    <p className="mt-1.5 text-[13px] font-semibold text-[var(--ink-muted)]">
                      {isEn ? 'Schedule' : 'Vorlage'}: {activeTemplate.name}
                    </p>
                  )}
                </CardSubheader>
                <CardFooter align="between">
                  <Button
                    variant="danger-soft"
                    size="md"
                    iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => {
                      setResetError(null);
                      setConfirmReset(true);
                    }}
                  >
                    {t('dashboard.resetToday')}
                  </Button>
                  <Button
                    variant="primary"
                    size="lg"
                    iconRight={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => navigate(`/admin/plan/${data.todayDate}`)}
                  >
                    {isEn ? 'Open overview & edit' : 'Übersicht öffnen & anpassen'}
                  </Button>
                </CardFooter>
              </Card>
            )}

            {resetError && <NoticeBanner tone="danger">{resetError}</NoticeBanner>}
          </section>

          {/* Secondary Management Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
              <h3 className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                {isEn ? 'SETUP & MANAGEMENT' : 'EINRICHTEN & VERWALTEN'}
              </h3>
              <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">
                {isEn ? 'Not part of daily planning' : 'Nicht Teil der täglichen Planung'}
              </span>
            </div>

            <Card variant="paper" padding="none">
              <ListActionRow
                to="/admin/people-duties"
                icon={<Users className="h-5 w-5" />}
                iconTone="stone"
                title={isEn ? 'People & Duties' : 'Personen & Dienste'}
                hint={
                  isEn
                    ? 'Manage staff, clients, absences, recurring appointments, and duties.'
                    : 'Mitarbeiter, Klienten, Urlaube, Serientermine und feste Dienste pflegen.'
                }
              />
              <ListActionRow
                onClick={() => setConfirmAdminArea(true)}
                icon={<SlidersHorizontal className="h-5 w-5" />}
                iconTone="stone"
                title={t('dashboard.adminAreaMenuTitle')}
                hint={
                  isEn
                    ? 'For technical / admin staff only (not daily use): configure schedules, symbol libraries, and connected displays.'
                    : 'Nur für Technik / Leitung (nicht für den Alltag): Tagesabläufe, Symbolbibliotheken und Plan-Displays einrichten.'
                }
              />
            </Card>
          </section>

          {/* DEV-only quiet dashed utility row */}
          {import.meta.env.DEV && (
            <section>
              <Card variant="dashed" padding="sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border-[1.5px] border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]"
                    >
                      <Dices className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[14.5px] font-bold text-[var(--ink-primary)]">
                          {t('dashboard.devRandomPlanBtn')}
                        </span>
                        <span className="rounded-[6px] bg-[var(--bg-well)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase text-[var(--ink-muted)]">
                          {t('dashboard.devBadge')}
                        </span>
                      </div>
                      <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
                        {t('dashboard.devRandomPlanDesc')}
                      </p>
                      {randomError && (
                        <p className="mt-1 text-[12.5px] font-semibold text-[var(--sem-danger-deep)]">
                          {randomError}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {randomCreated && (
                      <span className="inline-flex items-center gap-1 rounded-[9px] bg-[var(--sem-success-soft)] px-2.5 py-1 text-xs font-bold text-[var(--sem-success-deep)]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('dashboard.devRandomPlanCreated')}
                      </span>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={creatingRandom}
                      disabled={data.templates.length === 0}
                      onClick={() => void handleCreateRandomPlan()}
                      className="min-h-[44px]"
                    >
                      {creatingRandom
                        ? t('dashboard.devRandomPlanCreating')
                        : t('dashboard.devRandomPlanBtn')}
                    </Button>
                  </div>
                </div>
              </Card>
            </section>
          )}
        </main>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title={t('dashboard.resetToday')}
        message={
          isEn
            ? 'Do you really want to reset today’s plan? All connected displays will immediately return to the waiting screen.'
            : 'Möchtest du den heutigen Tagesplan wirklich zurücksetzen? Alle angeschlossenen Displays wechseln sofort wieder in den Wartezustand.'
        }
        confirmLabel={resetting ? t('dashboard.resetting') : t('dashboard.resetToday')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={resetting}
        onConfirm={() => void handleResetToday()}
        onCancel={() => {
          setConfirmReset(false);
          setResetError(null);
        }}
      />

      <ConfirmDialog
        open={confirmAdminArea}
        title={isEn ? 'Open Administration Area?' : 'Administratorbereich öffnen?'}
        message={
          isEn
            ? 'This area is only intended for setup (schedules, symbol libraries, and displays) and should not be needed during normal daily operations. Do you want to continue?'
            : 'Dieser Bereich ist nur für die Einrichtung (Tagesabläufe, Symbolbibliotheken und Plan-Displays) gedacht und wird im normalen Tagesbetrieb nicht benötigt. Möchtest du trotzdem fortfahren?'
        }
        confirmLabel={isEn ? 'Open anyway' : 'Trotzdem öffnen'}
        cancelLabel={t('common.cancel')}
        destructive={false}
        onConfirm={() => {
          setConfirmAdminArea(false);
          navigate('/admin/system');
        }}
        onCancel={() => setConfirmAdminArea(false)}
      />
    </div>
  );
}
