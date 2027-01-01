import {
  deriveCompositionCapabilities,
  resolveEffectiveViewComposition,
  type Display,
  type DisplayRenderPayload,
  type SaveDailyPlanInput,
} from '@plan-e/shared';
import { Clock, Eye, Loader2, Monitor } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { previewDisplayPlan } from '../lib/api';
import { ScaledDisplayPreview } from './ScaledDisplayPreview';
import {
  Button,
  FormField,
  ModalShell,
  NoticeBanner,
  SelectField,
  TimeInput,
} from './ui';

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
  const activeViewType =
    payload?.mode === 'structured'
      ? payload.view.viewType
      : selectedDisplay?.viewType;
  const activeViewConfig =
    payload?.mode === 'structured'
      ? payload.view.config
      : selectedDisplay?.viewConfig;
  const effectiveComposition = activeViewConfig?.composition
    ? resolveEffectiveViewComposition(
        activeViewType ?? 'group_overview',
        activeViewConfig
      )
    : null;
  const isPortrait = effectiveComposition
    ? deriveCompositionCapabilities(effectiveComposition).isPortrait
    : activeViewType === 'single_client' ||
      activeViewConfig?.layoutMode === 'tablet_portrait';

  return (
    <ModalShell
      open={true}
      onClose={onClose}
      size="xl"
      title={t('wizard.displayPreviewTitle')}
      subtitle={t('wizard.displayPreviewSubtitle')}
      headerIcon={<Eye className="h-5 w-5" />}
      headerIconTone="petrol"
      closeLabel={t('pwa.closeGuide')}
      bodyClassName="flex flex-col overflow-hidden"
      footer={
        <div className="flex w-full justify-end">
          <Button variant="secondary" onClick={onClose}>
            {t('pwa.closeGuide')}
          </Button>
        </div>
      }
    >
      {/* Display Switcher & Simulated Clock Bar */}
      <div className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <FormField
            label={
              <span className="inline-flex items-center gap-1.5">
                <Monitor className="h-3.5 w-3.5 text-[var(--brand-petrol)]" />
                <span>{t('displaysPage.title')}</span>
              </span>
            }
            htmlFor="preview-display-select"
            className="min-w-[220px] flex-1 sm:max-w-[320px]"
          >
            <SelectField
              id="preview-display-select"
              name="preview-display-select"
              value={selectedDisplayId}
              onChange={(e) => setSelectedDisplayId(e.target.value)}
            >
              {displays.map((disp) => (
                <option key={disp.id} value={disp.id}>
                  {disp.name} ({disp.language.toUpperCase()})
                </option>
              ))}
            </SelectField>
          </FormField>

          <div className="flex flex-wrap items-end gap-3">
            <FormField
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent-honey)]" />
                  <span>{t('wizard.displayPreviewTimeLabel')}</span>
                </span>
              }
              htmlFor="preview-sim-time"
              className="w-[148px]"
            >
              <TimeInput
                id="preview-sim-time"
                value={simTime}
                onChange={(e) => setSimTime(e.target.value)}
              />
            </FormField>

            <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
              {TIME_PRESETS.map((preset) => (
                <Button
                  key={preset}
                  size="sm"
                  variant={simTime === preset ? 'warm' : 'secondary'}
                  onClick={() => setSimTime(preset)}
                  className="font-mono tabular-nums px-2.5"
                >
                  {preset}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Warm Dotted Canvas Preview Stage (preserves AutoFitContainer) */}
      <div className="bg-magnet-dots flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6">
        {loading ? (
          <div className="flex h-72 flex-col items-center justify-center gap-3 rounded-[18px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] px-8 py-6 text-sm font-bold text-[var(--ink-secondary)] shadow-[var(--shadow-card)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-petrol)]" />
            <span>{t('wizard.displayPreviewLoading')}</span>
          </div>
        ) : errorMsg ? (
          <NoticeBanner tone="danger" className="max-w-lg">
            {errorMsg}
          </NoticeBanner>
        ) : (
          <div
            className={`mx-auto overflow-hidden rounded-[22px] bg-[#F3EDE2] ring-[5px] ring-[#23201B] shadow-[var(--shadow-modal)] ${
              isPortrait
                ? 'aspect-[9/16] h-[min(58dvh,560px)] max-w-[420px]'
                : 'aspect-video w-full max-w-[min(960px,calc(58dvh*16/9))]'
            }`}
          >
            <ScaledDisplayPreview
              isPortrait={isPortrait}
              payload={payload}
              fallbackDisplayId={selectedDisplayId}
              effectiveNow={effectiveNow}
              wsConnected={true}
              simulatedTimeLabel={simTime}
            />
          </div>
        )}
      </div>
    </ModalShell>
  );
}
