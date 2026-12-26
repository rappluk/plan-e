import type { DisplayRenderPayload, WsDisplayMessage } from '@plan-e/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { DisplayViewRenderer } from '../components/DisplayViewRenderer';
import { useDisplayKiosk } from '../hooks/useDisplayKiosk';
import { fetchDisplayRender } from '../lib/api';

function getLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseSimulatedTimeParam(
  raw: string | null
): { hours: number; minutes: number; label: string } | null {
  if (!raw) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!match) return null;
  return {
    hours: Number(match[1]),
    minutes: Number(match[2]),
    label: `${match[1]}:${match[2]}`,
  };
}

function readCachedPayload(cacheKey: string): DisplayRenderPayload | null {
  try {
    const raw = window.localStorage.getItem(cacheKey);
    return raw ? (JSON.parse(raw) as DisplayRenderPayload) : null;
  } catch {
    return null;
  }
}

export function PlanDisplayPage() {
  const { displayId = 'disp-1' } = useParams<{ displayId: string }>();
  const [searchParams] = useSearchParams();
  const cacheKey = `plan-e:display-cache:v2:${displayId}`;
  const legacyCacheKey = `plan-e:display-cache:${displayId}`;

  const [cacheState, setCacheState] = useState<{
    key: string;
    payload: DisplayRenderPayload | null;
  }>(() => ({
    key: cacheKey,
    payload: readCachedPayload(cacheKey),
  }));
  const payload =
    cacheState.key === cacheKey ? cacheState.payload : readCachedPayload(cacheKey);
  const [wsConnected, setWsConnected] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const wsRef = useRef<WebSocket | null>(null);
  const currentDateRef = useRef<string>(getLocalDateStr(new Date()));

  useEffect(() => {
    try {
      window.localStorage.removeItem(legacyCacheKey);
    } catch {
      // Ignore storage errors
    }
    setCacheState((prev) =>
      prev.key === cacheKey ? prev : { key: cacheKey, payload: readCachedPayload(cacheKey) }
    );
  }, [cacheKey, legacyCacheKey]);

  useDisplayKiosk({
    displayId,
    displayName: payload?.display.name,
  });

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

  useEffect(() => {
    const html = document.documentElement;
    const prevLang = html.lang;
    html.lang = payload?.display.language ?? 'de';

    return () => {
      html.lang = prevLang;
    };
  }, [payload?.display.language]);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevOverscroll = body.style.overscrollBehavior;
    const prevHtmlBg = html.style.backgroundColor;
    const prevBodyBg = body.style.backgroundColor;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    html.style.backgroundColor = '#F3EDE2';
    body.style.backgroundColor = '#F3EDE2';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevOverscroll;
      html.style.backgroundColor = prevHtmlBg;
      body.style.backgroundColor = prevBodyBg;
    };
  }, []);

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
          void fetchDisplayRender(displayId, nextDateStr)
            .then((next) =>
              setCacheState((prev) =>
                prev.key === cacheKey ? { key: cacheKey, payload: next } : prev
              )
            )
            .catch(() => {});
        }
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [displayId, cacheKey]);

  useEffect(() => {
    let unmounted = false;
    let retryMs = 1000;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const updateState = (next: DisplayRenderPayload) => {
      if (unmounted) return;
      setCacheState({ key: cacheKey, payload: next });
      try {
        window.localStorage.removeItem(legacyCacheKey);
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
  }, [displayId, cacheKey, legacyCacheKey]);

  return (
    <DisplayViewRenderer
      payload={payload}
      fallbackDisplayId={displayId}
      effectiveNow={effectiveNow}
      wsConnected={wsConnected}
      simulatedTimeLabel={simulatedTime?.label ?? null}
    />
  );
}
