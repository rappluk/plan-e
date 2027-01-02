import { Info, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownContent, stripInlineMarkdown } from './MarkdownContent';
import { Button, ModalShell, NoticeBanner } from './ui';

export interface WizardStepInfoBarProps {
  stepTitle: string;
  hintMarkdown: string;
  detailsMarkdown: string;
  customNote?: { label: string; markdown: string } | null;
  className?: string;
}

export function WizardStepInfoBar({
  stepTitle,
  hintMarkdown,
  detailsMarkdown,
  customNote,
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
              className="min-w-0 font-medium leading-snug text-[var(--ink-secondary)]"
              title={stripInlineMarkdown(hintMarkdown)}
            >
              <MarkdownContent content={hintMarkdown} variant="inline" />
            </p>
          </div>

          <Button
            variant="ghost"
            size="sm"
            iconLeft={<Info className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setOpen(true)}
            className="min-h-[44px] shrink-0 px-3 py-1.5 text-[12.5px]"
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
        closeLabel={t('common.close')}
        footer={
          <div className="ml-auto">
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t('wizard.infoModalClose')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 p-5 sm:p-6">
          {customNote && (
            <NoticeBanner
              tone="warning"
              icon={<StickyNote className="h-[18px] w-[18px]" />}
              title={customNote.label}
            >
              <MarkdownContent content={customNote.markdown} variant="inline" />
            </NoticeBanner>
          )}

          {detailsMarkdown.trim() && (
            <MarkdownContent content={detailsMarkdown} />
          )}
        </div>
      </ModalShell>
    </>
  );
}
