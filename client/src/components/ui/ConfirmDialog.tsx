import { AlertTriangle, Trash2 } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { Button } from './Button';
import { ModalShell } from './ModalShell';

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Abbrechen',
  destructive = true,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const resolvedConfirmLabel =
    confirmLabel ?? (destructive ? 'Löschen' : 'Bestätigen');

  return (
    <ModalShell
      open={open}
      onClose={onCancel}
      size="sm"
      zIndexClass="z-[90]"
      ariaLabelledBy={titleId}
      hideCloseButton
      footer={
        <>
          <Button
            variant="secondary"
            data-modal-initial-focus="true"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            iconLeft={
              destructive ? (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              ) : undefined
            }
            loading={loading}
            onClick={onConfirm}
          >
            {resolvedConfirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-4 p-5 sm:p-6">
        <span
          aria-hidden="true"
          className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border-[1.5px] ${
            destructive
              ? 'border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger)]'
              : 'border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] text-[var(--sem-warning)]'
          }`}
        >
          {destructive ? (
            <Trash2 className="h-5 w-5" />
          ) : (
            <AlertTriangle className="h-5 w-5" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <h3
            id={titleId}
            className="font-display text-[20px] font-semibold leading-[1.25] tracking-[-0.015em] text-[var(--ink-primary)]"
          >
            {title}
          </h3>
          <div className="mt-2 text-[14.5px] font-medium leading-[1.5] text-[var(--ink-secondary)]">
            {message}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
