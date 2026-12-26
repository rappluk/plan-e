import { ImagePlus, StickyNote, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, FormField, ModalShell, TextInput } from './ui';

export interface NoteCardModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialText?: string;
  onConfirm: (text: string) => void;
  onClose: () => void;
  onReplaceWithSymbol?: () => void;
  onRemove?: () => void;
  zIndexClass?: string;
}

export function NoteCardModal({
  open,
  mode,
  initialText = '',
  onConfirm,
  onClose,
  onReplaceWithSymbol,
  onRemove,
  zIndexClass = 'z-[75]',
}: NoteCardModalProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(initialText);
  const [removeConfirmOpen, setRemoveConfirmOpen] = useState(false);
  const formId = useId();
  const inputId = useId();

  useEffect(() => {
    if (open) {
      setText(initialText);
      setRemoveConfirmOpen(false);
    }
  }, [open, initialText]);

  const trimmed = text.trim();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onConfirm(trimmed);
  };

  return (
    <>
    <ModalShell
      open={open}
      onClose={onClose}
      size="md"
      zIndexClass={zIndexClass}
      title={
        mode === 'edit'
          ? t('symbolPicker.noteModalEditTitle')
          : t('symbolPicker.noteModalTitle')
      }
      subtitle={t('symbolPicker.noteModalHint')}
      headerIcon={<StickyNote className="h-5 w-5" />}
      headerIconTone="honey"
      closeLabel={t('common.close')}
      footer={
        <>
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'edit' && onReplaceWithSymbol && (
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<ImagePlus className="h-4 w-4" aria-hidden="true" />}
                onClick={onReplaceWithSymbol}
              >
                {t('symbolPicker.noteModalReplaceWithSymbol')}
              </Button>
            )}
            {mode === 'edit' && onRemove && (
              <Button
                variant="danger-soft"
                size="sm"
                iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setRemoveConfirmOpen(true)}
              >
                {t('symbolPicker.noteModalRemove')}
              </Button>
            )}
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="warm"
              disabled={!trimmed}
            >
              {mode === 'edit'
                ? t('symbolPicker.noteModalSave')
                : t('symbolPicker.noteModalConfirm')}
            </Button>
          </div>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
        <div className="bg-magnet-dots flex flex-col items-center justify-center rounded-[16px] border-[1.5px] border-[var(--border-hairline)] p-4">
          <div className="flex min-h-[84px] w-full max-w-[260px] items-center justify-center rounded-[12px] border-[1.5px] border-[#E4C796] bg-[#FFF9EC] px-4 py-3 text-center shadow-[0_2px_0_#DFC08A]">
            <span
              className={`break-words text-[15px] font-bold leading-snug ${
                trimmed ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              {trimmed || t('symbolPicker.noteModalPlaceholder')}
            </span>
          </div>
        </div>

        <FormField
          htmlFor={inputId}
          label={t('symbolPicker.noteModalTitle')}
          hint={`${text.length} / 160`}
          required
        >
          <TextInput
            id={inputId}
            autoFocus
            required
            maxLength={160}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('symbolPicker.noteModalPlaceholder')}
          />
        </FormField>
      </form>
    </ModalShell>
    <ConfirmDialog
      open={removeConfirmOpen}
      title={t('symbolPicker.noteModalRemove')}
      message={
        trimmed
          ? `„${trimmed}“ wirklich entfernen?`
          : t('symbolPicker.noteModalHint')
      }
      confirmLabel={t('symbolPicker.noteModalRemove')}
      cancelLabel={t('common.cancel')}
      destructive
      onCancel={() => setRemoveConfirmOpen(false)}
      onConfirm={() => {
        setRemoveConfirmOpen(false);
        onRemove?.();
      }}
    />
  </>
  );
}
