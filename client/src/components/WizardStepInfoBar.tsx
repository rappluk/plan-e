import { Info, Layers, ListChecks, StickyNote, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

export interface WizardStepInfoBarProps {
  stepTitle: string;
  flavorText: string;
  customNote?: { label: string; text: string } | null;
  howItWorks: string[];
  howItConnects: string[];
  className?: string;
}

export function WizardStepInfoBar({
  stepTitle,
  flavorText,
  customNote,
  howItWorks,
  howItConnects,
  className = '',
}: WizardStepInfoBarProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  return (
    <>
      <div
        className={`flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/90 px-3.5 py-2 text-sm text-slate-700 shadow-2xs ${className}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Info className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
          <p className="min-w-0 line-clamp-2 leading-snug font-semibold text-slate-700 sm:truncate" title={flavorText}>
            {flavorText}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('wizard.moreInfoBtn')}</span>
        </button>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="wizard-step-info-title"
              className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <Info className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2
                    id="wizard-step-info-title"
                    className="truncate text-lg font-black text-slate-900 sm:text-xl"
                  >
                    {stepTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t('wizard.infoModalClose')}
                  className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {customNote && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-black tracking-wide text-amber-900 uppercase">
                      <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{customNote.label}</span>
                    </div>
                    <p className="text-sm font-semibold text-amber-950">{customNote.text}</p>
                  </div>
                )}

                {howItWorks.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="flex items-center gap-2 text-xs font-black tracking-wider text-slate-500 uppercase">
                      <ListChecks className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      <span>{t('wizard.infoModalHowItWorks')}</span>
                    </h3>
                    <ul className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-sm font-medium text-slate-700">
                      {howItWorks.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {howItConnects.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className="flex items-center gap-2 text-xs font-black tracking-wider text-slate-500 uppercase">
                      <Layers className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      <span>{t('wizard.infoModalHowItConnects')}</span>
                    </h3>
                    <ul className="space-y-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-sm font-medium text-slate-700">
                      {howItConnects.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>

              <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50/70 px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-extrabold text-white transition hover:bg-slate-800"
                >
                  {t('wizard.infoModalClose')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
