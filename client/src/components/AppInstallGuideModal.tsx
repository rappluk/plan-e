import { Download, Lock, Monitor, Share, Smartphone, Tablet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwaInstallPrompt } from '../hooks/usePwaInstallPrompt';
import {
  Button,
  Card,
  ModalShell,
  NoticeBanner,
  SegmentedTabs,
} from './ui';

interface AppInstallGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function AppInstallGuideModal({ open, onClose }: AppInstallGuideModalProps) {
  const { t } = useTranslation();
  const { canInstall, isStandalone, promptInstall } = usePwaInstallPrompt();
  const [activeTab, setActiveTab] = useState<'android' | 'ios'>('android');

  const renderStepCard = (
    title: string,
    icon: React.ReactNode,
    steps: string[]
  ) => (
    <Card variant="paper" padding="sm" className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] pb-2.5">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]">
          {icon}
        </span>
        <h3 className="font-display text-[17px] font-semibold leading-snug text-[var(--ink-primary)]">
          {title}
        </h3>
      </div>
      <ol className="space-y-2.5">
        {steps.map((step, index) => (
          <li key={index} className="flex items-start gap-2.5 text-[14px] font-medium leading-[1.45] text-[var(--ink-secondary)]">
            <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] border border-[#D7CCB7] bg-[var(--bg-well)] font-mono text-xs font-semibold text-[var(--ink-primary)] tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">{step}</span>
          </li>
        ))}
      </ol>
    </Card>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="md"
      title={t('pwa.guideTitle')}
      subtitle={t('pwa.guideSubtitle')}
      headerIcon={<Tablet className="h-5 w-5" />}
      headerIconTone="petrol"
      closeLabel={t('pwa.closeGuide')}
      bodyClassName="space-y-4 p-5 sm:p-6"
      footer={
        <div className="flex w-full justify-end">
          <Button variant="primary" onClick={onClose}>
            {t('pwa.closeGuide')}
          </Button>
        </div>
      }
    >
      {/* Native 1-click install banner if browser supports it */}
      {canInstall && (
        <NoticeBanner
          tone="info"
          title={t('pwa.directInstallTitle')}
          action={
            <Button
              variant="primary"
              size="sm"
              iconLeft={<Download className="h-4 w-4" />}
              onClick={() => void promptInstall()}
            >
              {t('pwa.installNowBtn')}
            </Button>
          }
        >
          {t('pwa.directInstallDesc')}
        </NoticeBanner>
      )}

      {isStandalone && (
        <NoticeBanner tone="success">
          {t('pwa.alreadyStandaloneNote')}
        </NoticeBanner>
      )}

      {/* Per-display tip */}
      <Card variant="well" padding="sm">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--brand-petrol-border)] bg-[var(--bg-card)] text-[var(--brand-petrol)]">
            <Monitor className="h-4 w-4" />
          </span>
          <div className="text-[13.5px] font-medium leading-[1.48] text-[var(--ink-secondary)]">
            <span className="font-bold text-[var(--ink-primary)]">
              {t('pwa.perDisplayHintTitle')}{' '}
            </span>
            {t('pwa.perDisplayHintDesc')}
          </div>
        </div>
      </Card>

      {/* Device Tabs */}
      <SegmentedTabs
        fullWidth
        ariaLabel={t('pwa.guideTitle')}
        value={activeTab}
        onChange={setActiveTab}
        options={[
          {
            value: 'android',
            label: t('pwa.tabAndroid'),
            icon: <Smartphone className="h-4 w-4" />,
          },
          {
            value: 'ios',
            label: t('pwa.tabIos'),
            icon: <Share className="h-4 w-4" />,
          },
        ]}
      />

      {activeTab === 'android' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {renderStepCard(
            t('pwa.androidInstallTitle'),
            <Download className="h-4 w-4" />,
            [t('pwa.androidStep1'), t('pwa.androidStep2'), t('pwa.androidStep3')]
          )}
          {renderStepCard(
            t('pwa.androidPinTitle'),
            <Lock className="h-4 w-4" />,
            [
              t('pwa.androidPinStep1'),
              t('pwa.androidPinStep2'),
              t('pwa.androidPinStep3'),
            ]
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {renderStepCard(
            t('pwa.iosInstallTitle'),
            <Share className="h-4 w-4" />,
            [t('pwa.iosStep1'), t('pwa.iosStep2'), t('pwa.iosStep3')]
          )}
          {renderStepCard(
            t('pwa.iosGuidedTitle'),
            <Lock className="h-4 w-4" />,
            [
              t('pwa.iosGuidedStep1'),
              t('pwa.iosGuidedStep2'),
              t('pwa.iosGuidedStep3'),
            ]
          )}
        </div>
      )}

      {/* Automatic Wake Lock & Fullscreen note */}
      <NoticeBanner tone="warning" title={t('pwa.kioskAutoTitle')}>
        {t('pwa.kioskAutoDesc')}
      </NoticeBanner>
    </ModalShell>
  );
}
