import { ImagePlus, StickyNote, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

export interface NoteCardModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialText?: string;
  onConfirm: (text: string) => void;
  onClose: () => void;
  onReplaceWithSymbol?: () => void;
  onRemove?: () => void;
}

export function NoteCardModal({
  open,
  mode,
  initialText = '',
  onConfirm,
  onClose,
  onReplaceWithSymbol,
  onRemove,
}: NoteCardModalProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(initialText);

  useEffect(() => {
    if (open) {
      setText(initialText);
    }
  }, [open, initialText]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const trimmed = text.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onConfirm(trimmed);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-card-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-3xl border border-amber-200 bg-white p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <StickyNote className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3
              id="note-card-modal-title"
              className="truncate text-lg font-black text-slate-900"
            >
              {mode === 'edit'
                ? t('symbolPicker.noteModalEditTitle')
                : t('symbolPicker.noteModalTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.cancel')}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-xs font-semibold text-slate-600">
          {t('symbolPicker.noteModalHint')}
        </p>

        <input
          type="text"
          autoFocus
          required
          maxLength={160}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('symbolPicker.noteModalPlaceholder')}
          className="min-h-[48px] w-full rounded-2xl border-2 border-slate-300 bg-slate-50 px-4 py-3 text-base font-bold text-slate-900 placeholder:font-medium placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none"
        />

        {mode === 'edit' && (onReplaceWithSymbol || onRemove) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onReplaceWithSymbol && (
              <button
                type="button"
                onClick={onReplaceWithSymbol}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-extrabold text-indigo-800 transition hover:bg-indigo-100"
              >
                <ImagePlus className="h-4 w-4 shrink-0" />
                <span>{t('symbolPicker.noteModalReplaceWithSymbol')}</span>
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>{t('symbolPicker.noteModalRemove')}</span>
              </button>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!trimmed}
            className="min-h-[44px] rounded-xl bg-amber-500 px-5 py-2 text-sm font-black text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:opacity-45"
          >
            {mode === 'edit'
              ? t('symbolPicker.noteModalSave')
              : t('symbolPicker.noteModalConfirm')}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
