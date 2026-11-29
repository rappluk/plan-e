import {
  buildChronologyTimeline,
  type DisplayRenderPayload,
  type ProjectedCard,
  type ProjectedSlot,
  type WsDisplayMessage,
} from '@plan-e/shared';
import {
  ArrowRight,
  CalendarClock,
  Clock,
  CloudRain,
  UserCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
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

export function PlanDisplayPage() {
  const { t, i18n } = useTranslation();
  const { displayId = 'disp-1' } = useParams<{ displayId: string }>();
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

  const weekdayTheme = WEEKDAY_COLORS[now.getDay()] ?? WEEKDAY_COLORS[1];
  const formattedDate = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-US' : 'de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(now),
    [now, i18n.language]
  );

  const formattedClock = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'de-DE', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(now),
    [now, i18n.language]
  );

  return (
    <div className="min-h-screen select-none bg-slate-100 text-slate-900">
      <header className={`${weekdayTheme.bannerBg} px-8 py-5 text-white shadow-md`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <div className="text-sm font-semibold opacity-90">
              {payload?.display.name ?? displayId}
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight">{formattedDate}</h1>
          </div>

          <div className="flex items-center gap-4">
            {!wsConnected && (
              <div
                title={t('display.cachedOfflineHint')}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold"
              >
                <WifiOff className="h-4 w-4" />
              </div>
            )}
            <div className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-5 py-2.5 text-3xl font-black tabular-nums">
              <Clock className="h-7 w-7" />
              <span>{formattedClock}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-8 py-8">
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

        {payload?.mode === 'structured' && (() => {
          const chronologySlots = payload.slots.filter(
            (s) => s.slot.section !== 'plan_info'
          );
          const planInfoSlots = payload.slots.filter(
            (s) => s.slot.section === 'plan_info'
          );
          const timelineItems = buildChronologyTimeline(
            chronologySlots,
            payload.specialAppointments
          );

          const renderActivityOrAppointmentCard = (card: ProjectedCard) => {
            const isSpecial = Boolean(card.isSpecialAppointment);
            const primaryRef = card.symbols.find((s) => s.role === 'primary');
            const altRef = card.symbols.find((s) => s.role === 'alternative');
            const hasAltPair = Boolean(primaryRef && altRef && !isSpecial);

            return (
              <div
                key={card.id}
                className={`flex flex-col gap-6 rounded-3xl border-2 p-6 sm:flex-row sm:items-start ${
                  isSpecial
                    ? 'border-amber-400 bg-amber-50/50'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                {/* Giant Visual-First Pictograms */}
                {hasAltPair && primaryRef && altRef ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    <div className="flex w-44 flex-col items-center rounded-3xl border-2 border-slate-300 bg-white p-3.5 text-center shadow-xs">
                      <img
                        src={primaryRef.symbol.imageUrl}
                        alt={primaryRef.symbol.label}
                        className="h-32 w-32 object-contain"
                      />
                      <span className="mt-2 text-lg font-black text-slate-900">
                        {primaryRef.symbol.label}
                      </span>
                    </div>

                    <div className="flex flex-col items-center gap-1 text-amber-700">
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-[11px] font-black uppercase">
                        <CloudRain className="h-3.5 w-3.5" />
                        <span>{t('display.alternativeBadge')}</span>
                      </span>
                    </div>

                    <div className="flex w-44 flex-col items-center rounded-3xl border-2 border-amber-300 bg-amber-50 p-3.5 text-center shadow-xs">
                      <img
                        src={altRef.symbol.imageUrl}
                        alt={altRef.symbol.label}
                        className="h-32 w-32 object-contain"
                      />
                      <span className="mt-2 text-lg font-black text-amber-950">
                        {altRef.symbol.label}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    {card.symbols.map((symRef, idx) => (
                      <div
                        key={`${symRef.symbol.id}-${idx}`}
                        className={`flex w-48 flex-col items-center rounded-3xl border-2 bg-white p-4 text-center shadow-xs ${
                          isSpecial ? 'border-amber-400' : 'border-slate-300'
                        }`}
                      >
                        <img
                          src={symRef.symbol.imageUrl}
                          alt={symRef.symbol.label}
                          className="h-36 w-36 object-contain"
                        />
                        <span className="mt-2 text-lg font-black text-slate-900">
                          {symRef.symbol.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Details + Strictly Separated Staff (Top) & Client (Bottom) Zones */}
                <div className="flex-1 space-y-4">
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
                    <div className="text-xl font-extrabold text-slate-900">
                      {card.label}
                    </div>
                  )}

                  {!isSpecial && card.staff.length > 0 && (
                    <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 p-2">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-emerald-800 uppercase">
                        <UserCheck className="h-4 w-4" />
                        <span>{t('display.staffLabel')}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {card.staff.map((s) => (
                          <PersonAvatar key={s.id} person={s} size="lg" />
                        ))}
                      </div>
                    </div>
                  )}

                  {card.clients.length > 0 && (
                    <div className="rounded-2xl border-2 border-blue-200 bg-sky-50/60 p-2">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-blue-800 uppercase">
                        <Users className="h-4 w-4" />
                        <span>{t('display.clientsLabel')}</span>
                      </div>
                      <div className="flex flex-wrap items-start gap-2.5">
                        {card.clients.map(({ person, embeddedAppointments }) => (
                          <div key={person.id} className="flex flex-col items-center gap-2">
                            <PersonAvatar person={person} size="lg" />
                            {embeddedAppointments.map((appt) => (
                              <div
                                key={appt.id}
                                className="flex w-36 flex-col items-center rounded-2xl border-2 border-amber-400 bg-amber-50 p-2 text-center shadow-2xs"
                              >
                                {appt.symbols[0] && (
                                  <img
                                    src={appt.symbols[0].symbol.imageUrl}
                                    alt={appt.symbols[0].symbol.label}
                                    className="h-14 w-14 object-contain"
                                  />
                                )}
                                <span className="mt-1 text-sm font-black text-amber-950 tabular-nums">
                                  {appt.startTime}
                                  {appt.endTime ? `–${appt.endTime}` : ''}
                                </span>
                                {(appt.label || appt.symbols[0]?.symbol.label) && (
                                  <span className="mt-0.5 w-full truncate text-xs font-extrabold text-amber-900">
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
            );
          };

          const renderPlanInfoSlot = ({ slot, cards }: ProjectedSlot) => (
            <section
              key={slot.id}
              className="rounded-3xl border-4 border-slate-300 bg-white p-5 shadow-xs"
            >
              <h2 className="mb-4 border-b-2 border-slate-100 pb-3 text-xl font-black text-slate-900">
                {slot.title}
              </h2>

              {cards.length === 0 ? (
                <div className="py-3 text-base font-medium text-slate-400">
                  {t('display.emptySlot')}
                </div>
              ) : (
                <div className="space-y-4">
                  {cards.map((card) => (
                    <div
                      key={card.id}
                      className="flex flex-col items-center gap-4 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4 text-center"
                    >
                      {card.symbols.map((symRef, idx) => (
                        <div
                          key={`${symRef.symbol.id}-${idx}`}
                          className="flex w-44 flex-col items-center rounded-2xl border-2 border-slate-300 bg-white p-3 shadow-xs"
                        >
                          <img
                            src={symRef.symbol.imageUrl}
                            alt={symRef.symbol.label}
                            className="h-28 w-28 object-contain"
                          />
                          <span className="mt-1.5 text-lg font-black text-slate-900">
                            {symRef.symbol.label}
                          </span>
                        </div>
                      ))}

                      {card.label && (
                        <div className="text-lg font-extrabold text-slate-900">
                          {card.label}
                        </div>
                      )}

                      {card.clients.length > 0 && (
                        <div className="w-full rounded-2xl border-2 border-blue-200 bg-sky-50/70 p-2.5">
                          <div className="flex flex-wrap justify-center gap-2">
                            {card.clients.map(({ person }) => (
                              <PersonAvatar key={person.id} person={person} size="md" />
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

          return (
            <div
              className={
                planInfoSlots.length > 0
                  ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]'
                  : ''
              }
            >
              {/* Main Chronology (with incorporated Special Appointments) */}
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

                  const { slot, cards } = item.slot;
                  const showNow = payload.view.config.showNowIndicator;
                  const timeState = showNow
                    ? getSlotTimeState(slot.startTime, slot.endTime, now)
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

                      {cards.length === 0 ? (
                        <div className="py-4 text-lg font-medium text-slate-400">
                          {t('display.emptySlot')}
                        </div>
                      ) : slot.slotType === 'meal' ? (
                        (() => {
                          const mealCard = cards[0];
                          const extraApptCards = cards.slice(1);
                          const anchorRef =
                            mealCard.symbols.find((s) => s.role === 'primary') ??
                            mealCard.symbols[0];
                          const foodRefs = mealCard.symbols.filter(
                            (s) => s.role === 'food'
                          );

                          return (
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center gap-5 rounded-3xl border-2 border-amber-200 bg-amber-50/45 p-6">
                                {anchorRef && (
                                  <div className="flex w-48 flex-col items-center rounded-3xl border-2 border-amber-400 bg-white p-4 text-center shadow-xs">
                                    <img
                                      src={anchorRef.symbol.imageUrl}
                                      alt={anchorRef.symbol.label}
                                      className="h-36 w-36 object-contain"
                                    />
                                    <span className="mt-2 text-xl font-black text-slate-900">
                                      {anchorRef.symbol.label}
                                    </span>
                                  </div>
                                )}

                                {foodRefs.length > 0 && (
                                  <>
                                    <ArrowRight className="hidden h-9 w-9 shrink-0 text-amber-500 sm:block" />
                                    <div className="flex flex-wrap items-center gap-4">
                                      {foodRefs.map((symRef, idx) => {
                                        const displayTitle =
                                          symRef.customLabel || symRef.symbol.label;
                                        return (
                                          <div
                                            key={`${symRef.symbol.id}-${idx}`}
                                            className="flex w-44 flex-col items-center rounded-3xl border-2 border-slate-300 bg-white p-4 text-center shadow-xs"
                                          >
                                            <img
                                              src={symRef.symbol.imageUrl}
                                              alt={displayTitle}
                                              className="h-32 w-32 object-contain"
                                            />
                                            <span className="mt-2 text-lg font-extrabold text-slate-900">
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
                                <div className="grid gap-6 xl:grid-cols-2">
                                  {extraApptCards.map(renderActivityOrAppointmentCard)}
                                </div>
                              )}
                            </div>
                          );
                        })()
                      ) : (
                        <div className="grid gap-6 xl:grid-cols-2">
                          {cards.map(renderActivityOrAppointmentCard)}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>

              {/* Plan-Infos Sidebar (Duties & Simple Info Slots) */}
              {planInfoSlots.length > 0 && (
                <aside className="space-y-6">
                  {planInfoSlots.map(renderPlanInfoSlot)}
                </aside>
              )}
            </div>
          );
        })()}
      </main>
    </div>
  );
}
