import { CheckCircle2, Download, Lock, Monitor, Share, Smartphone, Tablet, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePwaInstallPrompt } from '../hooks/usePwaInstallPrompt';

interface AppInstallGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function AppInstallGuideModal({ open, onClose }: AppInstallGuideModalProps) {
  const { t } = useTranslation();
  const { canInstall, isStandalone, promptInstall } = usePwaInstallPrompt();
  const [activeTab, setActiveTab] = useState<'android' | 'ios'>('android');

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-install-guide-title"
    >
      <div className="flex max-h-[90dvh] w-[90vw] max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white">
              <Tablet className="h-6 w-6" />
            </div>
            <div>
              <h2
                id="app-install-guide-title"
                className="text-xl font-black tracking-tight text-slate-900"
              >
                {t('pwa.guideTitle')}
              </h2>
              <p className="text-sm text-slate-600">{t('pwa.guideSubtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('pwa.closeGuide')}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto p-6">
          {/* Native 1-click install banner if browser supports it */}
          {canInstall && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-teal-300 bg-teal-50 p-4">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-teal-950">
                  {t('pwa.directInstallTitle')}
                </div>
                <p className="mt-0.5 text-xs font-medium text-teal-800">
                  {t('pwa.directInstallDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-teal-800"
              >
                <Download className="h-4 w-4" />
                <span>{t('pwa.installNowBtn')}</span>
              </button>
            </div>
          )}

          {isStandalone && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <span>{t('pwa.alreadyStandaloneNote')}</span>
            </div>
          )}

          {/* Per-display tip */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start gap-3">
              <Monitor className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
              <div className="text-sm text-slate-700">
                <span className="font-extrabold text-slate-900">
                  {t('pwa.perDisplayHintTitle')}{' '}
                </span>
                {t('pwa.perDisplayHintDesc')}
              </div>
            </div>
          </div>

          {/* Device Tabs */}
          <div className="flex gap-2 rounded-2xl bg-slate-100 p-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('android')}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === 'android'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="h-4 w-4" />
              <span>{t('pwa.tabAndroid')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ios')}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === 'ios'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Share className="h-4 w-4" />
              <span>{t('pwa.tabIos')}</span>
            </button>
          </div>

          {activeTab === 'android' ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-4">
                <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                  <Download className="h-4 w-4 text-teal-700" />
                  <span>{t('pwa.androidInstallTitle')}</span>
                </h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
                  <li>{t('pwa.androidStep1')}</li>
                  <li>{t('pwa.androidStep2')}</li>
                  <li>{t('pwa.androidStep3')}</li>
                </ol>
              </div>
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-4">
                <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                  <Lock className="h-4 w-4 text-teal-700" />
                  <span>{t('pwa.androidPinTitle')}</span>
                </h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
                  <li>{t('pwa.androidPinStep1')}</li>
                  <li>{t('pwa.androidPinStep2')}</li>
                  <li>{t('pwa.androidPinStep3')}</li>
                </ol>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-4">
                <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                  <Share className="h-4 w-4 text-teal-700" />
                  <span>{t('pwa.iosInstallTitle')}</span>
                </h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
                  <li>{t('pwa.iosStep1')}</li>
                  <li>{t('pwa.iosStep2')}</li>
                  <li>{t('pwa.iosStep3')}</li>
                </ol>
              </div>
              <div className="rounded-2xl border-2 border-slate-200 bg-white p-4">
                <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                  <Lock className="h-4 w-4 text-teal-700" />
                  <span>{t('pwa.iosGuidedTitle')}</span>
                </h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
                  <li>{t('pwa.iosGuidedStep1')}</li>
                  <li>{t('pwa.iosGuidedStep2')}</li>
                  <li>{t('pwa.iosGuidedStep3')}</li>
                </ol>
              </div>
            </div>
          )}

          {/* Automatic Wake Lock & Fullscreen note */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <div className="font-black">{t('pwa.kioskAutoTitle')}</div>
            <p className="mt-1 text-amber-900">{t('pwa.kioskAutoDesc')}</p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white hover:bg-slate-800"
          >
            {t('pwa.closeGuide')}
          </button>
        </div>
      </div>
    </div>
  );
}
