import { Info, Layers, ListChecks, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ModalShell, NoticeBanner } from './ui';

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

  return (
    <>
      <div
        className={[
          'shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-4 py-1.5 sm:px-6',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--ink-secondary)]">
            <Info
              className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]"
              aria-hidden="true"
            />
            <p
              className="min-w-0 truncate font-medium leading-snug text-[var(--ink-secondary)]"
              title={flavorText}
            >
              {flavorText}
            </p>
          </div>

          <Button
            variant="ghost"
            size="sm"
            iconLeft={<Info className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setOpen(true)}
            className="min-h-[34px] shrink-0 px-2.5 py-1 text-[12.5px]"
          >
            {t('wizard.moreInfoBtn')}
          </Button>
        </div>
      </div>

      <ModalShell
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title={stepTitle}
        headerIcon={<Info className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('wizard.infoModalClose')}
        footer={
          <div className="ml-auto">
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t('wizard.infoModalClose')}
            </Button>
          </div>
        }
      >
        <div className="space-y-5 p-5 sm:p-6">
          {customNote && (
            <NoticeBanner
              tone="warning"
              icon={<StickyNote className="h-[18px] w-[18px]" />}
              title={customNote.label}
            >
              {customNote.text}
            </NoticeBanner>
          )}

          {howItWorks.length > 0 && (
            <section className="space-y-2.5">
              <h4 className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <ListChecks
                  className="h-4 w-4 text-[var(--brand-petrol)]"
                  aria-hidden="true"
                />
                <span>{t('wizard.infoModalHowItWorks')}</span>
              </h4>
              <ul className="space-y-2 rounded-[14px] border-[1.5px] border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-4 text-[14px] font-medium leading-relaxed text-[var(--ink-secondary)]">
                {howItWorks.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand-petrol)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {howItConnects.length > 0 && (
            <section className="space-y-2.5">
              <h4 className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <Layers
                  className="h-4 w-4 text-[var(--role-staff)]"
                  aria-hidden="true"
                />
                <span>{t('wizard.infoModalHowItConnects')}</span>
              </h4>
              <ul className="space-y-2 rounded-[14px] border-[1.5px] border-[var(--role-staff-border)] bg-[var(--role-staff-soft)]/55 p-4 text-[14px] font-medium leading-relaxed text-[var(--ink-secondary)]">
                {howItConnects.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--role-staff)]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </ModalShell>
    </>
  );
}
