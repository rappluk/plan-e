import {
  buildChronologyTimeline,
  buildSingleClientTimeline,
  selectLunchRoomWindow,
  type DisplayRenderPayload,
  type ProjectedCard,
  type ProjectedSlot,
  type ProjectedSymbol,
  type WsDisplayMessage,
} from '@plan-e/shared';
import {
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  CloudRain,
  Coffee,
  Sparkles,
  UserCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import { PersonAvatar } from '../components/PersonAvatar';
import { fetchDisplayRender } from '../lib/api';

const WEEKDAY_COLORS: Record<number, { bannerBg: string; border: string }> = {
  1: { bannerBg: 'bg-blue-700', border: 'border-blue-600' },
  2: { bannerBg: 'bg-emerald-700', border: 'border-emerald-600' },
  3: { bannerBg: 'bg-amber-600', border: 'border-amber-500' },
  4: { bannerBg: 'bg-orange-600', border: 'border-orange-500' },
  5: { bannerBg: 'bg-rose-700', border: 'border-rose-600' },
  6: { bannerBg: 'bg-purple-700', border: 'border-purple-600' },
  0: { bannerBg: 'bg-teal-700', border: 'border-teal-600' },
};

function getLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getSlotTimeState(
  startTime: string | null,
  endTime: string | null,
  now: Date
): 'past' | 'now' | 'upcoming' {
  if (!startTime) return 'upcoming';
  const [sh, sm] = startTime.split(':').map(Number);
  const startMins = sh * 60 + sm;
  const endMins = endTime
    ? endTime
        .split(':')
        .map(Number)
        .reduce((h, m) => h * 60 + m)
    : startMins + 60;
  const nowMins = now.getHours() * 60 + now.getMinutes();

  if (nowMins >= startMins && nowMins < endMins) return 'now';
  if (nowMins >= endMins) return 'past';
  return 'upcoming';
}

function parseSimulatedTimeParam(raw: string | null): { hours: number; minutes: number; label: string } | null {
  if (!raw) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!match) return null;
  return {
    hours: Number(match[1]),
    minutes: Number(match[2]),
    label: `${match[1]}:${match[2]}`,
  };
}

export function PlanDisplayPage() {
  const { t, i18n } = useTranslation();
  const { displayId = 'disp-1' } = useParams<{ displayId: string }>();
  const [searchParams] = useSearchParams();
  const cacheKey = `plan-e:display-cache:${displayId}`;

  const [payload, setPayload] = useState<DisplayRenderPayload | null>(() => {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      return raw ? (JSON.parse(raw) as DisplayRenderPayload) : null;
    } catch {
      return null;
    }
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const wsRef = useRef<WebSocket | null>(null);
  const currentDateRef = useRef<string>(getLocalDateStr(new Date()));

  const simulatedTime = useMemo(
    () => parseSimulatedTimeParam(searchParams.get('time')),
    [searchParams]
  );

  const effectiveNow = useMemo(() => {
    if (!simulatedTime) return now;
    const d = new Date(now);
    d.setHours(simulatedTime.hours, simulatedTime.minutes, 0, 0);
    return d;
  }, [now, simulatedTime]);

  const nowMins = effectiveNow.getHours() * 60 + effectiveNow.getMinutes();

  useEffect(() => {
    const interval = window.setInterval(() => {
      const nextNow = new Date();
      setNow(nextNow);
      const nextDateStr = getLocalDateStr(nextNow);
      if (nextDateStr !== currentDateRef.current) {
        currentDateRef.current = nextDateStr;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'request_snapshot', date: nextDateStr })
          );
        } else {
          void fetchDisplayRender(displayId, nextDateStr).then(setPayload).catch(() => {});
        }
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [displayId]);

  useEffect(() => {
    let unmounted = false;
    let retryMs = 1000;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const updateState = (next: DisplayRenderPayload) => {
      if (unmounted) return;
      setPayload(next);
      try {
        window.localStorage.setItem(cacheKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
    };

    void fetchDisplayRender(displayId)
      .then(updateState)
      .catch(() => {});

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/displays?displayId=${encodeURIComponent(
        displayId
      )}`;
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (unmounted) return;
        setWsConnected(true);
        retryMs = 1000;
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as WsDisplayMessage;
          if (msg.type === 'display_snapshot') {
            updateState(msg.payload);
          }
        } catch {
          // Ignore invalid frames
        }
      };

      const scheduleReconnect = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        if (unmounted) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(() => {
          retryMs = Math.min(retryMs * 2, 15000);
          connect();
        }, retryMs);
      };

      socket.onclose = scheduleReconnect;
      socket.onerror = () => socket.close();
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      wsRef.current?.close();
    };
  }, [displayId, cacheKey]);

  const weekdayTheme = WEEKDAY_COLORS[effectiveNow.getDay()] ?? WEEKDAY_COLORS[1];
  const formattedDate = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-US' : 'de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(effectiveNow),
    [effectiveNow, i18n.language]
  );

  const formattedClock = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'de-DE', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(effectiveNow),
    [effectiveNow, i18n.language]
  );

  const isSingleClientView =
    payload?.mode === 'structured' &&
    (payload.view.viewType === 'single_client' ||
      payload.view.config.layoutMode === 'tablet_portrait');

  const isLunchRoomTvView =
    payload?.mode === 'structured' &&
    !isSingleClientView &&
    (payload.view.config.layoutMode === 'tv_landscape' ||
      payload.view.config.chronologyWindowMode === 'current_and_next');

  const hasPlanInfoContent = (s: ProjectedSlot) =>
    s.cards.some(
      (c) => c.symbols.length > 0 || Boolean(c.label?.trim()) || c.clients.length > 0
    );

  const isCompactTvSlot = (projSlot: ProjectedSlot) =>
    (projSlot.slot.slotType === 'meal' || projSlot.slot.slotType === 'simple_symbol') &&
    !projSlot.cards.some((c) => c.isSpecialAppointment);

  const renderActivityOrAppointmentCard = (
    card: ProjectedCard,
    options: {
      compact?: boolean;
      tvLayout?: boolean;
      singleCard?: boolean;
      clientBandLabel?: string;
    } = {}
  ) => {
    const compact = Boolean(options.compact);
    const tvLayout = Boolean(options.tvLayout);
    const singleCard = Boolean(options.singleCard);
    const isSpecial = Boolean(card.isSpecialAppointment);
    const primaryRef = card.symbols.find((s) => s.role === 'primary');
    const altRef = card.symbols.find((s) => s.role === 'alternative');
    const hasAltPair = Boolean(primaryRef && altRef && !isSpecial);

    const stackVertically = tvLayout || compact || hasAltPair;
    const avatarSize: 'sm' | 'md' | 'lg' = tvLayout
      ? singleCard
        ? 'md'
        : 'sm'
      : compact
        ? 'md'
        : 'lg';

    const iconSize = tvLayout
      ? hasAltPair
        ? 'h-16 w-16'
        : 'h-20 w-20'
      : compact
        ? 'h-20 w-20'
        : 'h-32 w-32';
    const singleIconSize = tvLayout
      ? 'h-20 w-20'
      : compact
        ? 'h-24 w-24'
        : 'h-36 w-36';
    const cardPadding = tvLayout ? 'p-3.5' : compact ? 'p-4' : 'p-5 sm:p-6';

    return (
      <div
        key={card.id}
        className={`flex flex-col gap-3 rounded-3xl border-2 ${cardPadding} ${
          stackVertically ? '' : 'sm:flex-row sm:items-start sm:gap-5'
        } ${
          isSpecial ? 'border-amber-400 bg-amber-50/50' : 'border-slate-200 bg-slate-50'
        }`}
      >
        {hasAltPair && primaryRef && altRef ? (
          <div
            className={
              tvLayout
                ? 'grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2'
                : 'flex shrink-0 flex-wrap items-center gap-2.5'
            }
          >
            <div
              className={`flex min-w-0 flex-col items-center rounded-2xl border-2 border-slate-300 bg-white text-center shadow-xs ${
                tvLayout ? 'p-2.5' : compact ? 'w-28 p-2.5' : 'w-44 p-3.5'
              }`}
            >
              <img
                src={primaryRef.symbol.imageUrl}
                alt={primaryRef.symbol.label}
                className={`${iconSize} object-contain`}
              />
              <span
                className={`mt-1.5 w-full break-words leading-tight font-black text-slate-900 ${
                  tvLayout || compact ? 'text-xs sm:text-sm' : 'text-lg'
                }`}
              >
                {primaryRef.symbol.label}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1 text-amber-700">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-1 text-[10px] font-black uppercase">
                <CloudRain className="h-3 w-3 shrink-0" />
                <span className="whitespace-nowrap">{t('display.alternativeBadge')}</span>
              </span>
            </div>

            <div
              className={`flex min-w-0 flex-col items-center rounded-2xl border-2 border-amber-300 bg-amber-50 text-center shadow-xs ${
                tvLayout ? 'p-2.5' : compact ? 'w-28 p-2.5' : 'w-44 p-3.5'
              }`}
            >
              <img
                src={altRef.symbol.imageUrl}
                alt={altRef.symbol.label}
                className={`${iconSize} object-contain`}
              />
              <span
                className={`mt-1.5 w-full break-words leading-tight font-black text-amber-950 ${
                  tvLayout || compact ? 'text-xs sm:text-sm' : 'text-lg'
                }`}
              >
                {altRef.symbol.label}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {card.symbols.map((symRef, idx) => (
              <div
                key={`${symRef.symbol.id}-${idx}`}
                className={`flex flex-col items-center rounded-2xl border-2 bg-white text-center shadow-xs ${
                  tvLayout
                    ? 'w-28 p-2.5'
                    : compact
                      ? 'w-32 p-3'
                      : 'w-48 p-4'
                } ${isSpecial ? 'border-amber-400' : 'border-slate-300'}`}
              >
                <img
                  src={symRef.symbol.imageUrl}
                  alt={symRef.symbol.label}
                  className={`${singleIconSize} object-contain`}
                />
                <span
                  className={`mt-1.5 w-full break-words leading-tight font-black text-slate-900 ${
                    tvLayout || compact ? 'text-sm' : 'text-lg'
                  }`}
                >
                  {symRef.symbol.label}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-2.5">
          {isSpecial && (
            <div className="flex flex-wrap items-center gap-2">
              {card.startTime && (
                <span className="rounded-xl bg-slate-900 px-3 py-1 text-base font-black text-white tabular-nums">
                  {card.startTime}
                  {card.endTime ? ` – ${card.endTime}` : ''}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-3 py-1 text-xs font-black tracking-wide text-amber-950 uppercase">
                <CalendarClock className="h-3.5 w-3.5" />
                {t('display.specialAppointmentBadge')}
              </span>
            </div>
          )}

          {card.label && (
            <div className="text-lg font-extrabold text-slate-900">{card.label}</div>
          )}

          <div
            className={
              tvLayout && !isSpecial && card.staff.length > 0 && card.clients.length > 0
                ? 'grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start'
                : 'space-y-2.5'
            }
          >
            {!isSpecial && card.staff.length > 0 && (
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 p-2">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-emerald-800 uppercase whitespace-nowrap">
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('display.staffLabel')}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {card.staff.map((s) => (
                    <PersonAvatar key={s.id} person={s} size={avatarSize} />
                  ))}
                </div>
              </div>
            )}

            {card.clients.length > 0 && (
              <div className="rounded-2xl border-2 border-blue-200 bg-sky-50/60 p-2">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-blue-800 uppercase whitespace-nowrap">
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>{options.clientBandLabel ?? t('display.clientsLabel')}</span>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  {card.clients.map(({ person, embeddedAppointments }) => (
                    <div key={person.id} className="flex flex-col items-center gap-1.5">
                      <PersonAvatar person={person} size={avatarSize} />
                      {embeddedAppointments.map((appt) => (
                        <div
                          key={appt.id}
                          className="flex w-32 flex-col items-center rounded-2xl border-2 border-amber-400 bg-amber-50 p-1.5 text-center shadow-2xs"
                        >
                          {appt.symbols[0] && (
                            <img
                              src={appt.symbols[0].symbol.imageUrl}
                              alt={appt.symbols[0].symbol.label}
                              className="h-12 w-12 object-contain"
                            />
                          )}
                          <span className="mt-1 text-xs font-black text-amber-950 tabular-nums">
                            {appt.startTime}
                            {appt.endTime ? `–${appt.endTime}` : ''}
                          </span>
                          {(appt.label || appt.symbols[0]?.symbol.label) && (
                            <span className="mt-0.5 w-full break-words leading-tight text-[11px] font-extrabold text-amber-900">
                              {appt.label ?? appt.symbols[0]?.symbol.label}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderMealCard = (cards: ProjectedCard[], compact = false, tvLayout = false) => {
    const mealCard = cards[0];
    if (!mealCard) return null;
    const extraApptCards = cards.slice(1);
    const anchorRef =
      mealCard.symbols.find((s) => s.role === 'primary') ?? mealCard.symbols[0];
    const foodRefs = mealCard.symbols.filter((s) => s.role === 'food');

    const isSlim = compact || tvLayout;

    return (
      <div className="space-y-4">
        <div
          className={`flex flex-wrap items-center gap-4 rounded-3xl border-2 border-amber-200 bg-amber-50/45 ${
            isSlim ? 'p-3.5' : 'p-5 sm:p-6'
          }`}
        >
          {anchorRef && (
            <div
              className={`flex flex-col items-center rounded-3xl border-2 border-amber-400 bg-white text-center shadow-xs ${
                isSlim ? 'w-36 p-3' : 'w-48 p-4'
              }`}
            >
              <img
                src={anchorRef.symbol.imageUrl}
                alt={anchorRef.symbol.label}
                className={isSlim ? 'h-24 w-24 object-contain' : 'h-36 w-36 object-contain'}
              />
              <span
                className={`mt-1.5 w-full break-words leading-tight font-black text-slate-900 ${
                  isSlim ? 'text-base' : 'text-xl'
                }`}
              >
                {anchorRef.symbol.label}
              </span>
            </div>
          )}

          {foodRefs.length > 0 && (
            <>
              <ArrowRight className="hidden h-8 w-8 shrink-0 text-amber-500 sm:block" />
              <div className="flex flex-wrap items-center gap-3">
                {foodRefs.map((symRef, idx) => {
                  const displayTitle = symRef.customLabel || symRef.symbol.label;
                  return (
                    <div
                      key={`${symRef.symbol.id}-${idx}`}
                      className={`flex flex-col items-center rounded-3xl border-2 border-slate-300 bg-white text-center shadow-xs ${
                        isSlim ? 'w-32 p-2.5' : 'w-44 p-4'
                      }`}
                    >
                      <img
                        src={symRef.symbol.imageUrl}
                        alt={displayTitle}
                        className={
                          isSlim ? 'h-20 w-20 object-contain' : 'h-32 w-32 object-contain'
                        }
                      />
                      <span
                        className={`mt-1.5 w-full break-words leading-tight font-extrabold text-slate-900 ${
                          isSlim ? 'text-sm' : 'text-lg'
                        }`}
                      >
                        {displayTitle}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {extraApptCards.length > 0 && (
          <div className="grid gap-4 xl:grid-cols-2">
            {extraApptCards.map((c) => renderActivityOrAppointmentCard(c, { compact, tvLayout }))}
          </div>
        )}
      </div>
    );
  };

  /**
   * Renders nested sub-steps replacing the parent slot's primary symbol card completely.
   * For meal slots, daily food icons attach onto the eating step (or beside the strip).
   */
  const renderSubStepsStrip = (projSlot: ProjectedSlot) => {
    const subSteps = projSlot.subSteps ?? [];
    const foodRefs: ProjectedSymbol[] =
      projSlot.slot.slotType === 'meal'
        ? (projSlot.cards[0]?.symbols.filter((s) => s.role === 'food') ?? [])
        : [];
    const extraApptCards = projSlot.cards.filter((c) => c.isSpecialAppointment);
    const anyAttachStep = subSteps.some((s) => s.attachDailyFood);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-stretch gap-3">
          {subSteps.map((step, idx) => {
            const attachedFoods = step.attachDailyFood ? foodRefs : [];
            return (
              <div
                key={step.id}
                className="flex items-center gap-2.5"
              >
                <div className="flex min-w-[136px] flex-col items-center justify-between rounded-3xl border-2 border-slate-300 bg-slate-50 p-3.5 text-center shadow-xs">
                  <div className="mb-1.5 flex w-full items-center justify-between gap-2">
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-slate-900 px-2 text-xs font-black text-white">
                      {idx + 1}
                    </span>
                    {step.durationLabel && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-950">
                        {step.durationLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <img
                      src={step.symbol.imageUrl}
                      alt={step.label}
                      className="h-24 w-24 object-contain"
                    />
                    {attachedFoods.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-1.5">
                        {attachedFoods.map((foodRef, fIdx) => {
                          const foodLabel = foodRef.customLabel || foodRef.symbol.label;
                          return (
                            <div
                              key={`${foodRef.symbol.id}-${fIdx}`}
                              className="flex flex-col items-center rounded-xl bg-white p-1.5 shadow-2xs"
                            >
                              <img
                                src={foodRef.symbol.imageUrl}
                                alt={foodLabel}
                                className="h-14 w-14 object-contain"
                              />
                              <span className="mt-0.5 max-w-[76px] truncate text-[11px] font-extrabold text-slate-800">
                                {foodLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <span className="mt-2 w-full break-words leading-tight text-base font-black text-slate-900">
                    {step.label}
                  </span>
                </div>

                {idx < subSteps.length - 1 && (
                  <ArrowRight className="hidden h-5 w-5 shrink-0 text-slate-400 sm:block" />
                )}
              </div>
            );
          })}

          {!anyAttachStep && foodRefs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-3xl border-2 border-amber-200 bg-amber-50/60 p-3">
              {foodRefs.map((foodRef, idx) => {
                const foodLabel = foodRef.customLabel || foodRef.symbol.label;
                return (
                  <div
                    key={`${foodRef.symbol.id}-${idx}`}
                    className="flex w-28 flex-col items-center rounded-2xl border border-amber-300 bg-white p-2.5 text-center shadow-2xs"
                  >
                    <img
                      src={foodRef.symbol.imageUrl}
                      alt={foodLabel}
                      className="h-18 w-18 object-contain"
                    />
                    <span className="mt-1 w-full break-words leading-tight text-xs font-extrabold text-slate-900">
                      {foodLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {extraApptCards.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {extraApptCards.map((c) => renderActivityOrAppointmentCard(c, { compact: true }))}
          </div>
        )}
      </div>
    );
  };

  const renderPlanInfoSlot = ({ slot, cards }: ProjectedSlot, compact = false) => (
    <section
      key={slot.id}
      className={`rounded-3xl border-4 border-slate-300 bg-white shadow-xs ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <h2
        className={`border-b-2 border-slate-100 font-black text-slate-900 ${
          compact ? 'mb-3 pb-2 text-lg' : 'mb-4 pb-3 text-xl'
        }`}
      >
        {slot.title}
      </h2>

      {cards.length === 0 ? (
        <div className="py-2 text-sm font-medium text-slate-400">
          {t('display.emptySlot')}
        </div>
      ) : (
        <div className="space-y-3">
          {cards.map((card) => (
            <div
              key={card.id}
              className={`flex flex-col items-center gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50 text-center ${
                compact ? 'p-3' : 'p-4'
              }`}
            >
              {card.symbols.map((symRef, idx) => (
                <div
                  key={`${symRef.symbol.id}-${idx}`}
                  className={`flex flex-col items-center rounded-2xl border-2 border-slate-300 bg-white shadow-xs ${
                    compact ? 'w-32 p-2.5' : 'w-44 p-3'
                  }`}
                >
                  <img
                    src={symRef.symbol.imageUrl}
                    alt={symRef.symbol.label}
                    className={compact ? 'h-20 w-20 object-contain' : 'h-28 w-28 object-contain'}
                  />
                  <span
                    className={`mt-1.5 w-full break-words leading-tight font-black text-slate-900 ${
                      compact ? 'text-base' : 'text-lg'
                    }`}
                  >
                    {symRef.symbol.label}
                  </span>
                </div>
              ))}

              {card.label && (
                <div className="text-base font-extrabold text-slate-900">{card.label}</div>
              )}

              {card.clients.length > 0 && (
                <div className="w-full rounded-2xl border-2 border-blue-200 bg-sky-50/70 p-2">
                  <div className="flex flex-wrap justify-center gap-2">
                    {card.clients.map(({ person }) => (
                      <PersonAvatar key={person.id} person={person} size={compact ? 'sm' : 'md'} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );

  const renderSlotContent = (
    projSlot: ProjectedSlot,
    options: { compact?: boolean; tvLayout?: boolean; clientBandLabel?: string } = {}
  ) => {
    const { slot, cards, subSteps, isFreeTime } = projSlot;

    if (isFreeTime) {
      return (
        <div className="flex items-center gap-4 rounded-3xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-200 text-slate-600">
            <Coffee className="h-9 w-9" />
          </div>
          <div>
            <div className="text-2xl font-black text-slate-800">
              {t('display.freeTimeTitle')}
            </div>
            <div className="text-sm font-semibold text-slate-500">
              {t('display.freeTimeSubtitle')}
            </div>
          </div>
        </div>
      );
    }

    if ((subSteps?.length ?? 0) > 0) {
      return renderSubStepsStrip(projSlot);
    }

    if (cards.length === 0) {
      return (
        <div className="py-3 text-lg font-medium text-slate-400">
          {t('display.emptySlot')}
        </div>
      );
    }

    if (slot.slotType === 'meal') {
      return renderMealCard(cards, Boolean(options.compact), Boolean(options.tvLayout));
    }

    return (
      <div
        className={`grid gap-4 ${
          options.tvLayout
            ? cards.length > 1
              ? 'md:grid-cols-2'
              : 'grid-cols-1'
            : 'xl:grid-cols-2'
        }`}
      >
        {cards.map((card) =>
          renderActivityOrAppointmentCard(card, {
            ...options,
            singleCard: cards.length === 1,
          })
        )}
      </div>
    );
  };

  const targetClientHeaderPerson =
    isSingleClientView && payload?.mode === 'structured' ? payload.targetClient : null;

  return (
    <div
      className={`min-h-screen select-none bg-slate-100 text-slate-900 ${
        isLunchRoomTvView ? 'flex flex-col lg:h-dvh lg:overflow-hidden' : ''
      }`}
    >
      <header
        className={`${weekdayTheme.bannerBg} shrink-0 text-white shadow-md ${
          isLunchRoomTvView ? 'px-6 py-3.5' : 'px-6 py-5 sm:px-8'
        }`}
      >
        <div
          className={`mx-auto flex items-center justify-between gap-4 ${
            isSingleClientView ? 'max-w-3xl' : 'max-w-7xl'
          }`}
        >
          {targetClientHeaderPerson ? (
            <div className="flex min-w-0 items-center gap-4">
              <div className="rounded-2xl bg-white/95 p-1.5 shadow-sm">
                <PersonAvatar person={targetClientHeaderPerson} size="md" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold opacity-90">
                  {payload?.display.name ?? displayId}
                </div>
                <h1 className="truncate text-2xl font-black tracking-tight sm:text-3xl">
                  {formattedDate}
                </h1>
              </div>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold opacity-90">
                {payload?.display.name ?? displayId}
              </div>
              <h1
                className={`truncate font-extrabold tracking-tight ${
                  isLunchRoomTvView ? 'text-2xl sm:text-3xl' : 'text-3xl'
                }`}
              >
                {formattedDate}
              </h1>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-3">
            {simulatedTime && (
              <div className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950 uppercase">
                {t('display.simulatedTimeBadge', { time: simulatedTime.label })}
              </div>
            )}
            {!wsConnected && (
              <div
                title={t('display.cachedOfflineHint')}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold"
              >
                <WifiOff className="h-4 w-4" />
              </div>
            )}
            <div
              className={`inline-flex items-center gap-2 rounded-2xl bg-white/15 font-black tabular-nums ${
                isLunchRoomTvView ? 'px-4 py-2 text-2xl' : 'px-5 py-2.5 text-3xl'
              }`}
            >
              <Clock className="h-6 w-6 sm:h-7 sm:w-7" />
              <span>{formattedClock}</span>
            </div>
          </div>
        </div>
      </header>

      <main
        className={
          isLunchRoomTvView
            ? 'mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-6 py-4 lg:min-h-0 lg:overflow-hidden'
            : isSingleClientView
              ? 'mx-auto w-full max-w-3xl px-5 py-6'
              : 'mx-auto max-w-7xl px-8 py-8'
        }
      >
        {(!payload || payload.mode === 'unplanned') && (
          <div className="mt-16 flex flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-16 text-center shadow-sm">
            <Clock className="mb-4 h-16 w-16 text-slate-400" />
            <h2 className="text-3xl font-extrabold text-slate-800">
              {t('display.waitingTitle')}
            </h2>
            <p className="mt-2 max-w-lg text-lg text-slate-500">
              {t('display.waitingSubtitle')}
            </p>
          </div>
        )}

        {/* 1. LUNCH ROOM TV VIEW (16:9 Current & Next + Full-Day Info/Duties) */}
        {payload?.mode === 'structured' && isLunchRoomTvView && (() => {
          const chronologySlots = payload.slots.filter(
            (s) => s.slot.section !== 'plan_info'
          );
          const planInfoSlots = payload.slots.filter(
            (s) => s.slot.section === 'plan_info' && hasPlanInfoContent(s)
          );
          const tvWindow = selectLunchRoomWindow(
            chronologySlots,
            payload.specialAppointments,
            nowMins
          );

          const primaryCompact = tvWindow.primarySlot
            ? isCompactTvSlot(tvWindow.primarySlot)
            : false;
          const secondaryCompact = tvWindow.secondarySlot
            ? isCompactTvSlot(tvWindow.secondarySlot)
            : false;

          let primarySizeClass = 'flex-1 min-h-0';
          let secondarySizeClass = 'flex-[2] min-h-0';
          if (tvWindow.primarySlot && tvWindow.secondarySlot) {
            if (primaryCompact && !secondaryCompact) {
              primarySizeClass = 'shrink-0';
              secondarySizeClass = 'flex-1 min-h-0';
            } else if (!primaryCompact && secondaryCompact) {
              primarySizeClass = 'flex-1 min-h-0';
              secondarySizeClass = 'shrink-0';
            } else if (primaryCompact && secondaryCompact) {
              primarySizeClass = 'shrink-0';
              secondarySizeClass = 'shrink-0';
            } else {
              primarySizeClass = 'flex-[3] min-h-0';
              secondarySizeClass = 'flex-[2] min-h-0';
            }
          } else if (tvWindow.primarySlot && primaryCompact) {
            primarySizeClass = 'shrink-0';
          }

          const renderTvChronologyPanel = (
            projSlot: ProjectedSlot,
            kind: 'now' | 'next' | 'following',
            sizeClass: string
          ) => {
            const isNow = kind === 'now';
            const badgeText =
              kind === 'now'
                ? t('display.now')
                : kind === 'next'
                  ? t('display.next')
                  : t('display.following');

            return (
              <section
                key={`${kind}-${projSlot.slot.id}`}
                className={`flex min-h-0 flex-col rounded-3xl border-4 bg-white p-4 sm:p-5 ${sizeClass} ${
                  isNow
                    ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                    : 'border-slate-300 shadow-xs'
                }`}
              >
                <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-2.5">
                  <div className="flex items-center gap-3">
                    {projSlot.slot.startTime && (
                      <span
                        className={`rounded-2xl bg-slate-900 px-3.5 py-1.5 font-black text-white tabular-nums ${
                          isNow ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
                        }`}
                      >
                        {projSlot.slot.startTime}
                        {projSlot.slot.endTime ? ` – ${projSlot.slot.endTime}` : ''}
                      </span>
                    )}
                    <h2
                      className={`font-extrabold text-slate-900 ${
                        isNow ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                      }`}
                    >
                      {projSlot.slot.title}
                    </h2>
                  </div>

                  <span
                    className={`rounded-full px-4 py-1 text-sm font-black tracking-wider uppercase ${
                      isNow
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {badgeText}
                  </span>
                </div>

                <div
                  className={
                    sizeClass === 'shrink-0'
                      ? ''
                      : 'min-h-0 flex-1 overflow-y-auto pr-1'
                  }
                >
                  {renderSlotContent(projSlot, {
                    compact: !isNow,
                    tvLayout: true,
                  })}
                </div>
              </section>
            );
          };

          return (
            <div
              className={
                planInfoSlots.length > 0
                  ? 'grid h-full min-h-0 gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]'
                  : 'flex h-full min-h-0 flex-col'
              }
            >
              <div className="flex h-full min-h-0 flex-col gap-4">
                {tvWindow.calloutAppointments.length > 0 && (
                  <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 shadow-2xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-3 py-1 text-xs font-black text-amber-950 uppercase">
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>{t('display.betweenAppointmentCallout')}</span>
                    </span>
                    {tvWindow.calloutAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5"
                      >
                        {appt.symbols[0] && (
                          <img
                            src={appt.symbols[0].symbol.imageUrl}
                            alt={appt.symbols[0].symbol.label}
                            className="h-8 w-8 object-contain"
                          />
                        )}
                        <span className="text-sm font-black text-slate-900 tabular-nums">
                          {appt.startTime}
                          {appt.endTime ? `–${appt.endTime}` : ''}
                        </span>
                        <span className="text-sm font-extrabold text-slate-800">
                          {appt.label || appt.symbols[0]?.symbol.label}
                        </span>
                        {appt.clients.length > 0 && (
                          <div className="flex items-center gap-1 pl-1">
                            {appt.clients.map(({ person }) => (
                              <span
                                key={person.id}
                                className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-900"
                              >
                                {person.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {tvWindow.state === 'day_complete' ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-emerald-200 bg-white p-12 text-center shadow-xs">
                    <Sparkles className="mb-4 h-16 w-16 text-emerald-600" />
                    <h2 className="text-3xl font-black text-slate-900">
                      {t('display.dayCompleteTitle')}
                    </h2>
                    <p className="mt-2 max-w-md text-lg font-medium text-slate-500">
                      {t('display.dayCompleteSubtitle')}
                    </p>
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col gap-4">
                    {tvWindow.primarySlot &&
                      tvWindow.primaryKind &&
                      renderTvChronologyPanel(
                        tvWindow.primarySlot,
                        tvWindow.primaryKind,
                        primarySizeClass
                      )}
                    {tvWindow.secondarySlot &&
                      tvWindow.secondaryKind &&
                      renderTvChronologyPanel(
                        tvWindow.secondarySlot,
                        tvWindow.secondaryKind,
                        secondarySizeClass
                      )}
                  </div>
                )}
              </div>

              {planInfoSlots.length > 0 && (
                <aside className="flex h-full min-h-0 flex-col gap-4 lg:overflow-y-auto">
                  {planInfoSlots.map((slot) => renderPlanInfoSlot(slot, true))}
                </aside>
              )}
            </div>
          );
        })()}

        {/* 2. CLIENT ROOM PORTRAIT TABLET VIEW */}
        {payload?.mode === 'structured' && isSingleClientView && (() => {
          if (payload.targetClientMissing) {
            return (
              <div className="mt-12 flex flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                <Users className="mb-4 h-16 w-16 text-blue-500" />
                <h2 className="text-3xl font-black text-slate-900">
                  {t('display.clientMissingTitle')}
                </h2>
                <p className="mt-2 max-w-md text-lg text-slate-500">
                  {t('display.clientMissingSubtitle')}
                </p>
              </div>
            );
          }

          if (payload.targetClientAbsent) {
            return (
              <div className="mt-12 flex flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                <Coffee className="mb-4 h-16 w-16 text-slate-400" />
                <h2 className="text-3xl font-black text-slate-900">
                  {t('display.clientAbsentTitle')}
                </h2>
                <p className="mt-2 max-w-md text-lg text-slate-500">
                  {t('display.clientAbsentSubtitle', {
                    name: payload.targetClient?.name ?? '',
                  })}
                </p>
              </div>
            );
          }

          const chronologySlots = payload.slots.filter(
            (s) => s.slot.section !== 'plan_info'
          );
          const planInfoSlots = payload.slots.filter(
            (s) => s.slot.section === 'plan_info' && hasPlanInfoContent(s)
          );
          const clientTimeline = buildSingleClientTimeline(
            chronologySlots,
            payload.specialAppointments
          );

          return (
            <div className="space-y-6">
              {/* Compact Top Plan-Info & "Dein Dienst" Strip */}
              {planInfoSlots.length > 0 && (
                <section className="grid gap-3 sm:grid-cols-2">
                  {planInfoSlots.map(({ slot, cards }) => {
                    const isDuty = slot.slotType === 'duty';
                    const firstCard = cards[0];
                    const sym = firstCard?.symbols[0]?.symbol;

                    return (
                      <div
                        key={slot.id}
                        className={`flex items-center gap-4 rounded-3xl border-2 p-4 shadow-xs ${
                          isDuty
                            ? 'border-teal-400 bg-teal-50/80'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {sym && (
                          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white p-2">
                            <img
                              src={sym.imageUrl}
                              alt={sym.label}
                              className="h-16 w-16 object-contain"
                            />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black tracking-wide text-slate-600 uppercase">
                              {slot.title}
                            </span>
                            {isDuty && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2.5 py-0.5 text-xs font-black text-white uppercase">
                                <Award className="h-3.5 w-3.5" />
                                {t('display.yourDutyBadge')}
                              </span>
                            )}
                          </div>
                          {firstCard?.label ? (
                            <div className="mt-1 text-lg font-extrabold text-slate-900">
                              {firstCard.label}
                            </div>
                          ) : sym ? (
                            <div className="mt-1 text-lg font-extrabold text-slate-900">
                              {sym.label}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Vertical Full-Day Personal Chronology */}
              <div className="space-y-4">
                {clientTimeline.map((item) => {
                  if (item.kind === 'appointment') {
                    const appt = item.appointment;
                    const apptState = payload.view.config.showNowIndicator
                      ? getSlotTimeState(appt.startTime ?? null, appt.endTime ?? null, effectiveNow)
                      : 'upcoming';

                    return (
                      <section
                        key={`client-appt-${appt.id}`}
                        className={`rounded-3xl border-4 border-amber-400 bg-white p-5 shadow-xs transition ${
                          apptState === 'past' ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-100 pb-2.5">
                          <div className="flex items-center gap-3">
                            {appt.startTime && (
                              <span className="rounded-2xl bg-slate-900 px-3.5 py-1.5 text-xl font-black text-white tabular-nums">
                                {appt.startTime}
                                {appt.endTime ? ` – ${appt.endTime}` : ''}
                              </span>
                            )}
                            <h2 className="text-xl font-extrabold text-slate-900">
                              {appt.label ||
                                appt.symbols[0]?.symbol.label ||
                                t('display.specialAppointmentBadge')}
                            </h2>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-3 py-1 text-xs font-black tracking-wider text-amber-950 uppercase">
                            <CalendarClock className="h-3.5 w-3.5" />
                            {t('display.specialAppointmentBadge')}
                          </span>
                        </div>
                        {renderActivityOrAppointmentCard(
                          { ...appt, isSpecialAppointment: true },
                          { compact: true, clientBandLabel: t('display.otherClientsLabel') }
                        )}
                      </section>
                    );
                  }

                  const { slot, cards, subSteps, isFreeTime } = item.slot;
                  const displayStart = item.displayStartTime;
                  const displayEnd = item.displayEndTime;
                  const timeState = payload.view.config.showNowIndicator
                    ? getSlotTimeState(displayStart, displayEnd, effectiveNow)
                    : 'upcoming';

                  if (timeState === 'past') {
                    const previewSym =
                      subSteps?.[0]?.symbol ?? cards[0]?.symbols[0]?.symbol ?? null;
                    return (
                      <section
                        key={slot.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border-2 border-slate-200 bg-white/80 px-4 py-3 opacity-60"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                          {displayStart && (
                            <span className="shrink-0 rounded-xl bg-slate-200 px-2.5 py-1 text-sm font-black text-slate-700 tabular-nums">
                              {displayStart}
                              {displayEnd ? ` – ${displayEnd}` : ''}
                            </span>
                          )}
                          <h2 className="truncate text-lg font-extrabold text-slate-700">
                            {slot.title}
                          </h2>
                        </div>
                        {previewSym && !isFreeTime && (
                          <img
                            src={previewSym.imageUrl}
                            alt={previewSym.label}
                            className="h-10 w-10 shrink-0 object-contain"
                          />
                        )}
                      </section>
                    );
                  }

                  return (
                    <section
                      key={slot.id}
                      className={`rounded-3xl border-4 bg-white p-5 transition ${
                        timeState === 'now'
                          ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                          : 'border-slate-300 shadow-xs'
                      }`}
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-3">
                        <div className="flex items-center gap-3">
                          {displayStart && (
                            <span className="rounded-2xl bg-slate-900 px-3.5 py-1.5 text-xl font-black text-white tabular-nums">
                              {displayStart}
                              {displayEnd ? ` – ${displayEnd}` : ''}
                            </span>
                          )}
                          <h2 className="text-2xl font-extrabold text-slate-900">
                            {slot.title}
                          </h2>
                        </div>

                        {timeState === 'now' && (
                          <span className="rounded-full bg-amber-400 px-4 py-1 text-sm font-black tracking-wider text-slate-950 uppercase">
                            {t('display.now')}
                          </span>
                        )}
                      </div>

                      <div className="space-y-4">
                        {renderSlotContent(item.slot, {
                          clientBandLabel: t('display.otherClientsLabel'),
                        })}

                        {item.interiorAppointments.length > 0 && (
                          <div className="space-y-2 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-3">
                            {item.interiorAppointments.map((appt) => (
                              <div
                                key={appt.id}
                                className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-white p-2.5"
                              >
                                {appt.symbols[0] && (
                                  <img
                                    src={appt.symbols[0].symbol.imageUrl}
                                    alt={appt.symbols[0].symbol.label}
                                    className="h-14 w-14 object-contain"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {appt.startTime && (
                                      <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-sm font-black text-white tabular-nums">
                                        {appt.startTime}
                                        {appt.endTime ? ` – ${appt.endTime}` : ''}
                                      </span>
                                    )}
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-black text-amber-950 uppercase">
                                      <CalendarClock className="h-3 w-3" />
                                      {t('display.specialAppointmentBadge')}
                                    </span>
                                  </div>
                                  <div className="mt-1 text-base font-extrabold text-slate-900">
                                    {appt.label || appt.symbols[0]?.symbol.label}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 3. STANDARD FALLBACK VIEW */}
        {payload?.mode === 'structured' && !isLunchRoomTvView && !isSingleClientView && (() => {
          const chronologySlots = payload.slots.filter(
            (s) => s.slot.section !== 'plan_info'
          );
          const planInfoSlots = payload.slots.filter(
            (s) => s.slot.section === 'plan_info' && hasPlanInfoContent(s)
          );
          const timelineItems = buildChronologyTimeline(
            chronologySlots,
            payload.specialAppointments
          );

          return (
            <div
              className={
                planInfoSlots.length > 0
                  ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]'
                  : ''
              }
            >
              <div className="space-y-6">
                {timelineItems.map((item) => {
                  if (item.kind === 'between_appointment') {
                    const appt = item.appointment;
                    return (
                      <section
                        key={`between-${appt.id}`}
                        className="rounded-3xl border-4 border-amber-400 bg-white p-6 shadow-xs"
                      >
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-amber-100 pb-3">
                          <div className="flex items-center gap-4">
                            {appt.startTime && (
                              <span className="rounded-2xl bg-slate-900 px-4 py-2 text-2xl font-black text-white tabular-nums">
                                {appt.startTime}
                                {appt.endTime ? ` – ${appt.endTime}` : ''}
                              </span>
                            )}
                            <h2 className="text-2xl font-extrabold text-slate-900">
                              {appt.label ||
                                appt.symbols[0]?.symbol.label ||
                                t('display.specialAppointmentBadge')}
                            </h2>
                          </div>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-4 py-1 text-xs font-black tracking-wider text-amber-950 uppercase">
                            <CalendarClock className="h-4 w-4" />
                            {t('display.specialAppointmentBadge')}
                          </span>
                        </div>

                        {renderActivityOrAppointmentCard({
                          ...appt,
                          isSpecialAppointment: true,
                        })}
                      </section>
                    );
                  }

                  const { slot } = item.slot;
                  const showNow = payload.view.config.showNowIndicator;
                  const timeState = showNow
                    ? getSlotTimeState(slot.startTime, slot.endTime, effectiveNow)
                    : 'upcoming';

                  return (
                    <section
                      key={slot.id}
                      className={`rounded-3xl border-4 bg-white p-6 transition ${
                        timeState === 'now'
                          ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                          : timeState === 'past'
                            ? 'border-slate-200 opacity-60'
                            : 'border-slate-300 shadow-xs'
                      }`}
                    >
                      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-4">
                        <div className="flex items-center gap-4">
                          {slot.startTime && (
                            <span className="rounded-2xl bg-slate-900 px-4 py-2 text-2xl font-black text-white tabular-nums">
                              {slot.startTime}
                              {slot.endTime ? ` – ${slot.endTime}` : ''}
                            </span>
                          )}
                          <h2 className="text-2xl font-extrabold text-slate-900">
                            {slot.title}
                          </h2>
                        </div>

                        {timeState === 'now' && (
                          <span className="rounded-full bg-amber-400 px-5 py-1.5 text-base font-black tracking-wider text-slate-950 uppercase">
                            {t('display.now')}
                          </span>
                        )}
                      </div>

                      {renderSlotContent(item.slot)}
                    </section>
                  );
                })}
              </div>

              {planInfoSlots.length > 0 && (
                <aside className="space-y-6">
                  {planInfoSlots.map((slot) => renderPlanInfoSlot(slot))}
                </aside>
              )}
            </div>
          );
        })()}
      </main>
    </div>
  );
}
