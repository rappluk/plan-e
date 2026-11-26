import type { DisplayRenderPayload, WsDisplayMessage } from '@plan-e/shared';
import { Clock, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { PersonAvatar } from '../components/PersonAvatar';
import { fetchDisplayRender } from '../lib/api';

const WEEKDAY_COLORS: Record<number, { bannerBg: string; border: string }> = {
  1: { bannerBg: 'bg-blue-700', border: 'border-blue-600' }, // Monday
  2: { bannerBg: 'bg-emerald-700', border: 'border-emerald-600' }, // Tuesday
  3: { bannerBg: 'bg-amber-600', border: 'border-amber-500' }, // Wednesday
  4: { bannerBg: 'bg-orange-600', border: 'border-orange-500' }, // Thursday
  5: { bannerBg: 'bg-rose-700', border: 'border-rose-600' }, // Friday
  6: { bannerBg: 'bg-purple-700', border: 'border-purple-600' }, // Saturday
  0: { bannerBg: 'bg-teal-700', border: 'border-teal-600' }, // Sunday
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

  // Local 30s clock for "Jetzt"-Indikator + midnight rollover check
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

  // Resilient WebSocket with exponential backoff + heartbeat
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

    // Initial HTTP fetch fallback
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
      {/* TEACCH Weekday Color Header */}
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

        {payload?.mode === 'structured' && (
          <div className="space-y-6">
            {payload.slots.map(({ slot, cards }) => {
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
                  ) : (
                    <div className="grid gap-5 md:grid-cols-2">
                      {cards.map((card) => (
                        <div
                          key={card.id}
                          className="flex flex-col gap-5 rounded-2xl border-2 border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-start"
                        >
                          {/* Primary (+ optional Alternative) Pictograms */}
                          <div className="flex shrink-0 items-center gap-3">
                            {card.symbols.map((symRef, idx) => (
                              <div
                                key={`${symRef.symbol.id}-${idx}`}
                                className="flex w-32 flex-col items-center rounded-2xl border-2 border-slate-300 bg-white p-3 text-center shadow-xs"
                              >
                                <img
                                  src={symRef.symbol.imageUrl}
                                  alt={symRef.symbol.label}
                                  className="h-20 w-20 object-contain"
                                />
                                <span className="mt-1.5 text-sm font-extrabold text-slate-900">
                                  {symRef.symbol.label}
                                </span>
                              </div>
                            ))}
                          </div>

                          {/* Assigned Staff & Clients */}
                          <div className="flex-1 space-y-3">
                            {card.label && (
                              <div className="text-lg font-bold text-slate-800">
                                {card.label}
                              </div>
                            )}

                            {card.staff.length > 0 && (
                              <div>
                                <div className="mb-1.5 text-xs font-bold tracking-wider text-slate-500 uppercase">
                                  {t('display.staffLabel')}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {card.staff.map((s) => (
                                    <PersonAvatar key={s.id} person={s} size="md" />
                                  ))}
                                </div>
                              </div>
                            )}

                            {card.clients.length > 0 && (
                              <div>
                                <div className="mb-1.5 text-xs font-bold tracking-wider text-slate-500 uppercase">
                                  {t('display.clientsLabel')}
                                </div>
                                <div className="flex flex-wrap gap-3">
                                  {card.clients.map(({ person, embeddedAppointments }) => (
                                    <div key={person.id} className="space-y-1.5">
                                      <PersonAvatar person={person} size="md" />
                                      {embeddedAppointments.map((appt) => (
                                        <div
                                          key={appt.id}
                                          className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900"
                                        >
                                          {appt.symbols[0] && (
                                            <img
                                              src={appt.symbols[0].symbol.imageUrl}
                                              alt={appt.symbols[0].symbol.label}
                                              className="h-6 w-6 object-contain"
                                            />
                                          )}
                                          <span>
                                            {appt.startTime}
                                            {appt.endTime ? `–${appt.endTime}` : ''}{' '}
                                            {appt.label ?? appt.symbols[0]?.symbol.label}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
