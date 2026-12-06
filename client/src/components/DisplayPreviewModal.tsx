import type {
  Display,
  DisplayRenderPayload,
  SaveDailyPlanInput,
} from '@plan-e/shared';
import { Clock, Eye, Monitor, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { previewDisplayPlan } from '../lib/api';
import { DisplayViewRenderer } from './DisplayViewRenderer';

const TIME_PRESETS = ['08:45', '10:30', '12:45', '14:30', '16:15', '17:30'];

export interface DisplayPreviewModalProps {
  date: string;
  displays: Display[];
  draftPlan: SaveDailyPlanInput;
  onClose: () => void;
}

export function DisplayPreviewModal({
  date,
  displays,
  draftPlan,
  onClose,
}: DisplayPreviewModalProps) {
  const { t } = useTranslation();
  const [selectedDisplayId, setSelectedDisplayId] = useState<string>(
    displays[0]?.id ?? ''
  );
  const [simTime, setSimTime] = useState<string>('12:45');
  const [payload, setPayload] = useState<DisplayRenderPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!selectedDisplayId) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    void previewDisplayPlan(selectedDisplayId, { date, plan: draftPlan })
      .then((res) => {
        if (!cancelled) setPayload(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDisplayId, date, draftPlan]);

  const effectiveNow = useMemo(() => {
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = simTime.split(':').map(Number);
    const dt = new Date(
      Number.isFinite(y) ? y : 2026,
      Number.isFinite(m) ? m - 1 : 0,
      Number.isFinite(d) ? d : 1,
      Number.isFinite(hh) ? hh : 12,
      Number.isFinite(mm) ? mm : 45,
      0,
      0
    );
    return dt;
  }, [date, simTime]);

  const selectedDisplay = displays.find((d) => d.id === selectedDisplayId);
  const isPortrait =
    payload?.mode === 'structured'
      ? payload.view.viewType === 'single_client' ||
        payload.view.config.layoutMode === 'tablet_portrait'
      : selectedDisplay?.viewType === 'single_client' ||
        selectedDisplay?.viewConfig.layoutMode === 'tablet_portrait';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-[90vw] max-w-7xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">
                {t('wizard.displayPreviewTitle')}
              </h2>
              <p className="text-xs font-medium text-slate-500">
                {t('wizard.displayPreviewSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
            aria-label={t('common.cancel')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Display Switcher & Time Simulator Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {displays.map((disp) => {
              const active = disp.id === selectedDisplayId;
              return (
                <button
                  key={disp.id}
                  type="button"
                  onClick={() => setSelectedDisplayId(disp.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                    active
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>{disp.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {disp.language}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-600">
              <Clock className="h-3.5 w-3.5" />
              <span>{t('wizard.displayPreviewTimeLabel')}:</span>
            </span>
            <input
              type="time"
              value={simTime}
              onChange={(e) => setSimTime(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-black text-slate-900 tabular-nums"
            />
            <div className="hidden flex-wrap gap-1 sm:flex">
              {TIME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSimTime(preset)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-extrabold tabular-nums ${
                    simTime === preset
                      ? 'bg-amber-500 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Preview Stage */}
        <div className="flex-1 overflow-auto bg-slate-200/80 p-4 sm:p-6">
          {loading ? (
            <div className="flex h-80 items-center justify-center text-sm font-bold text-slate-600">
              {t('wizard.displayPreviewLoading')}
            </div>
          ) : errorMsg ? (
            <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-sm font-bold text-rose-800">
              {errorMsg}
            </div>
          ) : (
            <div
              className={`mx-auto overflow-hidden rounded-3xl border-4 border-slate-800 bg-slate-100 shadow-xl ${
                isPortrait ? 'h-[70vh] aspect-[9/16] max-w-[460px]' : 'aspect-video w-full'
              }`}
            >
              <DisplayViewRenderer
                payload={payload}
                fallbackDisplayId={selectedDisplayId}
                effectiveNow={effectiveNow}
                wsConnected={true}
                simulatedTimeLabel={simTime}
                isPreview={true}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
