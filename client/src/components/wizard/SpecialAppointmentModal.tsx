import {
  ISO_WEEKDAYS,
  classifyAppointmentOverlap,
  getIsoWeekday,
  isNoteSymbolRef,
  timeToMinutes,
  type AssociationCard,
  type IsoWeekday,
  type Person,
  type RecurrenceType,
  type RecurringAppointment,
  type SymbolItem,
  type TemplateSlot,
} from '@plan-e/shared';
import {
  CalendarPlus,
  Check,
  Clock,
  ImagePlus,
  LogOut,
  Pencil,
  Plus,
  Repeat,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlwaysVisibleScrollArea } from '../AlwaysVisibleScrollArea';
import { FittedCardLabel } from '../FittedCardLabel';
import { PersonAvatar } from '../PersonAvatar';
import {
  Button,
  Card,
  ConfirmDialog,
  FormField,
  ModalShell,
  NoticeBanner,
  OrDivider,
  RadioOptionCard,
  TimeInput,
} from '../ui';
import { addMinutesToTime, getCardSymbolRefLabel } from './wizardDndTypes';

export function DeleteAppointmentConfirmDialog({
  appointment,
  symbolsById,
  onDeleteToday,
  onDeleteRecurring,
  onClose,
}: {
  appointment: AssociationCard | null;
  symbolsById: Map<string, SymbolItem>;
  onDeleteToday: (appointmentId: string) => void;
  onDeleteRecurring?: (
    appointmentId: string,
    recurringAppointmentId: string
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'choose' | 'confirm_series'>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStep('choose');
    setBusy(false);
    setError(null);
  }, [appointment]);

  if (!appointment) {
    return null;
  }

  const symLabel = getCardSymbolRefLabel(appointment.symbols[0], symbolsById);
  const title =
    symLabel || appointment.label || t('display.specialAppointmentBadge');
  const time = appointment.startTime
    ? appointment.endTime
      ? `${appointment.startTime} – ${appointment.endTime}`
      : appointment.startTime
    : '';
  const recurringId = appointment.recurringAppointmentId;

  if (!recurringId) {
    return (
      <ConfirmDialog
        open={Boolean(appointment)}
        title={t('wizard.appointmentDeleteConfirmTitle')}
        message={t('wizard.appointmentDeleteConfirmDesc', { title, time })}
        confirmLabel={t('wizard.appointmentDeleteConfirmBtn')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={onClose}
        onConfirm={() => {
          onDeleteToday(appointment.id);
          onClose();
        }}
      />
    );
  }

  if (step === 'confirm_series') {
    return (
      <ConfirmDialog
        open={Boolean(appointment)}
        title={t('wizard.appointmentDeleteSeriesConfirmTitle')}
        message={
          <div className="space-y-2.5">
            <p>{t('wizard.appointmentDeleteSeriesConfirmDesc', { title })}</p>
            {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
          </div>
        }
        confirmLabel={
          busy
            ? t('wizard.appointmentDeleteSeriesBusy')
            : t('wizard.appointmentDeleteSeriesConfirmBtn')
        }
        cancelLabel={t('wizard.appointmentDeleteSeriesBackBtn')}
        destructive
        loading={busy}
        onCancel={() => {
          if (!busy) setStep('choose');
        }}
        onConfirm={() => {
          if (!onDeleteRecurring || busy) return;
          setBusy(true);
          setError(null);
          void onDeleteRecurring(appointment.id, recurringId)
            .then(() => {
              onClose();
            })
            .catch((err) => {
              setError(err instanceof Error ? err.message : String(err));
              setBusy(false);
            });
        }}
      />
    );
  }

  return (
    <ModalShell
      open={Boolean(appointment)}
      onClose={onClose}
      size="sm"
      zIndexClass="z-[90]"
      title={t('wizard.appointmentDeleteRecurringTitle')}
      headerIcon={<Repeat className="h-5 w-5" />}
      headerIconTone="petrol"
      footer={
        <div className="ml-auto">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-[14.5px] font-medium leading-relaxed text-[var(--ink-secondary)]">
          {t('wizard.appointmentDeleteRecurringDesc', { title, time })}
        </p>

        <div className="flex flex-col gap-2.5">
          <Button
            variant="danger-soft"
            fullWidth
            iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            onClick={() => {
              onDeleteToday(appointment.id);
              onClose();
            }}
          >
            {t('wizard.appointmentDeleteTodayOnlyBtn')}
          </Button>
          {onDeleteRecurring && (
            <Button
              variant="danger"
              fullWidth
              iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setStep('confirm_series')}
            >
              {t('wizard.appointmentDeleteSeriesBtn')}
            </Button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

export function SpecialAppointmentPreviewCard({
  timeLabel,
  endsDay,
  symbol,
  noteText,
  clients,
  presentClientIds,
  badges,
  onClick,
  ariaLabel,
  compact = false,
}: {
  timeLabel: string;
  endsDay: boolean;
  symbol?: SymbolItem;
  noteText?: string;
  clients: Person[];
  presentClientIds?: Set<string>;
  badges?: React.ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const trimmedNote = noteText?.trim() ?? '';

  const renderClientPills = () => {
    if (clients.length === 0) {
      return (
        <span className="text-[12px] font-medium text-[var(--ink-muted)]">
          Noch kein Klient gewählt
        </span>
      );
    }

    if (clients.length === 1) {
      const client = clients[0]!;
      const isAbsent = presentClientIds ? !presentClientIds.has(client.id) : false;
      const initials = client.name
        .split(/\s+/)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .slice(0, 2)
        .join('');
      return (
        <div
          className={`inline-flex items-center justify-center ${
            isAbsent ? 'opacity-45 grayscale' : ''
          }`}
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-[#9EC1E8] bg-[#EAF2FB] py-0.5 pr-3.5 pl-0.5 text-[13px] font-bold text-[#184B82] shadow-2xs">
            <span
              title={client.name}
              className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#2162A8] bg-[#2162A8] text-[10.5px] font-extrabold text-[#FFFDF8]"
            >
              {client.photoUrl ? (
                <img
                  src={client.photoUrl}
                  alt={client.name}
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </span>
            <span className="max-w-[160px] truncate">{client.name}</span>
          </span>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {clients.map((client) => {
          const isAbsent = presentClientIds ? !presentClientIds.has(client.id) : false;
          const initials = client.name
            .split(/\s+/)
            .map((p) => p[0]?.toUpperCase() ?? '')
            .slice(0, 2)
            .join('');
          return (
            <div
              key={client.id}
              title={client.name}
              className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#2162A8] bg-[#2162A8] text-[11px] font-extrabold text-[#FFFDF8] shadow-2xs ${
                isAbsent ? 'opacity-45 grayscale' : ''
              }`}
            >
              {client.photoUrl ? (
                <img
                  src={client.photoUrl}
                  alt={client.name}
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const cardInner = (
    <>
      <div>
        <span
          className={[
            'font-mono tabular-nums inline-flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1 text-[12.5px] font-semibold',
            endsDay
              ? 'border-[var(--accent-endsday-border)] bg-[var(--accent-endsday-soft)] text-[var(--accent-endsday)]'
              : 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]',
          ].join(' ')}
        >
          {endsDay ? (
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {endsDay
              ? t('wizard.appointmentEndsDayBadge', { time: timeLabel })
              : timeLabel}
          </span>
        </span>
      </div>

      <div
        className={[
          'flex aspect-square shrink-0 flex-col items-center justify-between rounded-[12px] p-2 text-center',
          compact ? 'w-[104px]' : 'w-[124px]',
          symbol
            ? 'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3]'
            : trimmedNote
              ? 'border-[1.5px] border-[#E4C796] bg-[#FFF9EC] shadow-[0_2px_0_#DFC08A]'
              : 'justify-center gap-1.5 border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/80',
        ].join(' ')}
      >
        {symbol ? (
          <>
            <div className="flex min-h-0 w-full flex-1 items-center justify-center p-1">
              <img
                src={symbol.imageUrl}
                alt={symbol.label}
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            </div>
            <FittedCardLabel
              text={symbol.label}
              lang={i18n.language}
              baseFontPx={11.5}
              minFontPx={8.5}
              maxHeightPx={26}
              maxLines={2}
              className="font-bold text-[var(--ink-primary)]"
            />
          </>
        ) : trimmedNote ? (
          <>
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#F5E3BE] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-[#6E4912]">
              <StickyNote className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span>{t('symbolPicker.noteBadge')}</span>
            </span>
            <div className="flex min-h-0 w-full flex-1 items-center justify-center px-0.5">
              <FittedCardLabel
                text={trimmedNote}
                lang={i18n.language}
                baseFontPx={12.5}
                minFontPx={8.5}
                maxHeightPx={68}
                maxLines={4}
                className="font-bold text-[#4A3008]"
              />
            </div>
          </>
        ) : null}
      </div>

      {badges}

      <div className="w-full border-t border-[var(--border-hairline)] pt-2.5">
        {renderClientPills()}
      </div>
    </>
  );

  if (onClick) {
    return (
      <Card
        variant="interactive"
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        aria-label={ariaLabel}
        className={[
          'flex h-full flex-1 cursor-pointer flex-col items-center justify-between gap-2.5 p-3.5 text-center',
          endsDay
            ? 'border-[var(--accent-endsday-border)]'
            : 'border-[var(--accent-honey-border)]',
        ].join(' ')}
      >
        {cardInner}
      </Card>
    );
  }

  return (
    <Card
      variant="paper"
      className={[
        'flex h-full flex-1 flex-col items-center justify-between gap-2.5 p-3.5 text-center',
        endsDay
          ? 'border-[var(--accent-endsday-border)]'
          : 'border-[var(--accent-honey-border)]',
      ].join(' ')}
    >
      {cardInner}
    </Card>
  );
}

export function SpecialAppointmentModal({
  open,
  editingAppointment,
  draftSymbolId,
  draftNoteText,
  onOpenSymbolPicker,
  onEditDraftNote,
  isSymbolPickerOpen,
  presentClients,
  symbolsById,
  targetDate,
  onCreateRecurring,
  onSave,
  onDelete,
  onDeleteRecurring,
  onClose,
}: {
  open: boolean;
  editingAppointment: AssociationCard | null;
  draftSymbolId: string | null;
  draftNoteText: string | null;
  onOpenSymbolPicker: () => void;
  onEditDraftNote?: () => void;
  isSymbolPickerOpen: boolean;
  presentClients: Person[];
  symbolsById: Map<string, SymbolItem>;
  targetDate?: string;
  onCreateRecurring?: (input: {
    clientIds: string[];
    symbolId: string;
    startTime: string;
    endTime?: string;
    endsDay: boolean;
    recurrenceType: RecurrenceType;
    weekdays: IsoWeekday[];
  }) => Promise<RecurringAppointment[]>;
  onSave: (card: AssociationCard, isEdit: boolean) => void;
  onDelete?: (appointmentId: string) => void;
  onDeleteRecurring?: (
    appointmentId: string,
    recurringAppointmentId: string
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('');
  const [endsDay, setEndsDay] = useState(false);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [saveAsRecurring, setSaveAsRecurring] = useState(false);
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>('weekly');
  const [recurrenceWeekdays, setRecurrenceWeekdays] = useState<IsoWeekday[]>([1]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const draftSym = draftSymbolId ? symbolsById.get(draftSymbolId) : undefined;
  const legacyCustomLabel =
    !draftSym && !draftNoteText?.trim() && editingAppointment?.label?.trim()
      ? editingAppointment.label.trim()
      : null;
  const trimmedDraftNote = draftNoteText?.trim() || legacyCustomLabel;

  const initialSnapshot = useMemo(() => {
    const defaultDay: IsoWeekday = targetDate ? getIsoWeekday(targetDate) : 1;
    const initialRef = editingAppointment?.symbols[0];
    const initSymId = initialRef?.symbolId ?? null;
    const initNote = isNoteSymbolRef(initialRef)
      ? (initialRef?.noteText?.trim() ?? null)
      : !initSymId && editingAppointment?.label?.trim()
        ? editingAppointment.label.trim()
        : null;
    return {
      symbolId: initSymId,
      noteText: initNote,
      startTime: editingAppointment?.startTime ?? '14:00',
      endTime: editingAppointment?.endTime ?? '',
      endsDay: Boolean(editingAppointment?.endsDay),
      clientIds: editingAppointment ? [...editingAppointment.clientIds].sort() : [],
      saveAsRecurring: false,
      recurrenceType: 'weekly' as RecurrenceType,
      recurrenceWeekdays: [defaultDay] as IsoWeekday[],
    };
  }, [editingAppointment, targetDate]);

  const isDirty = useMemo(() => {
    if (draftSymbolId !== initialSnapshot.symbolId) return true;
    if ((trimmedDraftNote ?? null) !== initialSnapshot.noteText) return true;
    if (startTime !== initialSnapshot.startTime) return true;
    if (endTime !== initialSnapshot.endTime) return true;
    if (endsDay !== initialSnapshot.endsDay) return true;
    const sortedClients = [...selectedClientIds].sort();
    if (
      sortedClients.length !== initialSnapshot.clientIds.length ||
      sortedClients.some((id, idx) => id !== initialSnapshot.clientIds[idx])
    ) {
      return true;
    }
    if (!editingAppointment) {
      if (saveAsRecurring !== initialSnapshot.saveAsRecurring) return true;
      if (saveAsRecurring) {
        if (recurrenceType !== initialSnapshot.recurrenceType) return true;
        const sortedDays = [...recurrenceWeekdays].sort((a, b) => a - b);
        if (
          sortedDays.length !== initialSnapshot.recurrenceWeekdays.length ||
          sortedDays.some((d, idx) => d !== initialSnapshot.recurrenceWeekdays[idx])
        ) {
          return true;
        }
      }
    }
    return false;
  }, [
    draftSymbolId,
    trimmedDraftNote,
    startTime,
    endTime,
    endsDay,
    selectedClientIds,
    editingAppointment,
    saveAsRecurring,
    recurrenceType,
    recurrenceWeekdays,
    initialSnapshot,
  ]);

  const requestClose = useCallback(() => {
    if (submitting) return;
    if (isDirty) {
      setDiscardConfirmOpen(true);
    } else {
      onClose();
    }
  }, [isDirty, onClose, submitting]);

  useEffect(() => {
    if (!open) return;
    if (editingAppointment) {
      setStartTime(editingAppointment.startTime ?? '14:00');
      setEndTime(editingAppointment.endTime ?? '');
      setEndsDay(Boolean(editingAppointment.endsDay));
      setSelectedClientIds(editingAppointment.clientIds);
    } else {
      setStartTime('14:00');
      setEndTime('');
      setEndsDay(false);
      setSelectedClientIds([]);
    }
    setSaveAsRecurring(false);
    setRecurrenceType('weekly');
    setRecurrenceWeekdays([targetDate ? getIsoWeekday(targetDate) : 1]);
    setSubmitting(false);
    setFormError(null);
    setDiscardConfirmOpen(false);
    setDeleteConfirmOpen(false);
  }, [open, editingAppointment, targetDate]);

  if (!open) {
    return null;
  }

  const toggleClient = (cid: string) => {
    setSelectedClientIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const selectedClients = presentClients.filter((c) =>
    selectedClientIds.includes(c.id)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    if (
      !startTime ||
      selectedClientIds.length === 0 ||
      (!draftSymbolId && !trimmedDraftNote)
    ) {
      return;
    }
    if (!endsDay && endTime && timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setFormError(t('wizard.appointmentEndError'));
      return;
    }
    if (
      !editingAppointment &&
      saveAsRecurring &&
      draftSymbolId &&
      recurrenceType === 'weekly' &&
      recurrenceWeekdays.length === 0
    ) {
      setFormError('Bitte mindestens einen Wochentag auswählen.');
      return;
    }

    let createdRuleId: string | undefined;
    if (!editingAppointment && saveAsRecurring && draftSymbolId && onCreateRecurring) {
      setSubmitting(true);
      try {
        const created = await onCreateRecurring({
          clientIds: selectedClientIds,
          symbolId: draftSymbolId,
          startTime,
          endTime: endsDay ? undefined : endTime || undefined,
          endsDay,
          recurrenceType,
          weekdays: recurrenceType === 'daily' ? [] : recurrenceWeekdays,
        });
        if (created.length === 1) {
          createdRuleId = created[0].id;
        }
      } catch (err) {
        setFormError(err instanceof Error ? err.message : String(err));
        setSubmitting(false);
        return;
      } finally {
        setSubmitting(false);
      }
    }

    const nextCard: AssociationCard = {
      id:
        editingAppointment?.id ??
        `appt-${Math.random().toString(36).slice(2, 10)}`,
      symbols: trimmedDraftNote
        ? [{ kind: 'note', noteText: trimmedDraftNote, role: 'primary' }]
        : [{ symbolId: draftSymbolId!, role: 'primary' }],
      staffIds: [],
      clientIds: selectedClientIds,
      startTime,
      endTime: endsDay ? undefined : endTime || undefined,
      endsDay: endsDay || undefined,
      recurringAppointmentId:
        editingAppointment?.recurringAppointmentId ?? createdRuleId,
    };

    onSave(nextCard, Boolean(editingAppointment));
  };

  const canSubmit =
    !submitting &&
    Boolean(startTime) &&
    selectedClientIds.length > 0 &&
    Boolean(draftSymbolId || trimmedDraftNote);

  const previewTimeLabel = endsDay
    ? `Ab ${startTime || '14:00'} · Tag beendet`
    : endTime
      ? `${startTime || '14:00'}–${endTime}`
      : startTime || '14:00';

  const handlePreviewSymbolClick = () => {
    if (trimmedDraftNote && onEditDraftNote) {
      onEditDraftNote();
    } else {
      onOpenSymbolPicker();
    }
  };

  const leftPreviewPane = (
    <div className="flex h-full flex-col justify-between gap-4">
      <div>
        <div className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.09em] text-[var(--ink-muted)]">
          VORSCHAU AUF DEM PLAN
        </div>

        {/* Live laminated wall-card preview (compact horizontal on < md, stacked card on md+) */}
        <div
          className={[
            'flex items-center gap-3.5 rounded-[18px] border-[1.5px] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] md:flex-col md:text-center',
            endsDay
              ? 'border-[var(--accent-endsday-border)]'
              : 'border-[var(--accent-honey-border)]',
          ].join(' ')}
        >
          {/* Live IBM Plex Mono time badge (shown above on md+) */}
          <div className="hidden md:block">
            <span
              className={[
                'font-mono tabular-nums inline-flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1 text-[12.5px] font-semibold',
                endsDay
                  ? 'border-[var(--accent-endsday-border)] bg-[var(--accent-endsday-soft)] text-[var(--accent-endsday)]'
                  : 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]',
              ].join(' ')}
            >
              {endsDay ? (
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{previewTimeLabel}</span>
            </span>
          </div>

          {/* Square SymbolTile / NoteTile / Dashed Placeholder */}
          <button
            type="button"
            onClick={handlePreviewSymbolClick}
            className={[
              'group relative flex aspect-square w-[96px] shrink-0 cursor-pointer flex-col items-center justify-between rounded-[12px] p-2 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] md:w-[136px]',
              draftSym
                ? 'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3] hover:-translate-y-[1px] hover:border-[var(--brand-petrol)]'
                : trimmedDraftNote
                  ? 'border-[1.5px] border-[#E4C796] bg-[#FFF9EC] shadow-[0_2px_0_#DFC08A] hover:-translate-y-[1px] hover:border-[var(--accent-honey)]'
                  : 'justify-center gap-1.5 border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/80 hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/60',
            ].join(' ')}
          >
            {draftSym ? (
              <>
                <div className="flex min-h-0 w-full flex-1 items-center justify-center p-1">
                  <img
                    src={draftSym.imageUrl}
                    alt={draftSym.label}
                    draggable={false}
                    className="h-full w-full select-none object-contain"
                  />
                </div>
                <FittedCardLabel
                  text={draftSym.label}
                  lang={i18n.language}
                  baseFontPx={12}
                  minFontPx={9}
                  maxHeightPx={26}
                  maxLines={2}
                  className="font-bold text-[var(--ink-primary)]"
                />
              </>
            ) : trimmedDraftNote ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#F5E3BE] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-[#6E4912]">
                  <StickyNote className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  <span>{t('symbolPicker.noteBadge')}</span>
                </span>
                <div className="flex min-h-0 w-full flex-1 items-center justify-center px-0.5">
                  <FittedCardLabel
                    text={trimmedDraftNote}
                    lang={i18n.language}
                    baseFontPx={13}
                    minFontPx={8.5}
                    maxHeightPx={78}
                    maxLines={4}
                    className="font-bold text-[#4A3008]"
                  />
                </div>
              </>
            ) : (
              <>
                <ImagePlus
                  className="h-7 w-7 text-[var(--brand-petrol)] md:h-8 md:w-8"
                  aria-hidden="true"
                />
                <span className="text-[11.5px] font-bold leading-tight text-[var(--ink-secondary)]">
                  Symbol oder Notiz wählen
                </span>
              </>
            )}
          </button>

          {/* Compact right summary on < md & bottom client portraits on md+ */}
          <div className="flex min-w-0 flex-1 flex-col gap-2 md:w-full md:items-center md:border-t md:border-[var(--border-hairline)] md:pt-3">
            <div className="md:hidden">
              <span
                className={[
                  'font-mono tabular-nums inline-flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1 text-[12px] font-semibold',
                  endsDay
                    ? 'border-[var(--accent-endsday-border)] bg-[var(--accent-endsday-soft)] text-[var(--accent-endsday)]'
                    : 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]',
                ].join(' ')}
              >
                {endsDay ? (
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{previewTimeLabel}</span>
              </span>
            </div>

            {selectedClients.length === 1 ? (
              <div className="flex items-center justify-center">
                {(() => {
                  const client = selectedClients[0]!;
                  const initials = client.name
                    .split(/\s+/)
                    .map((p) => p[0]?.toUpperCase() ?? '')
                    .slice(0, 2)
                    .join('');
                  return (
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#9EC1E8] bg-[#EAF2FB] py-0.5 pr-3.5 pl-0.5 text-[13px] font-bold text-[#184B82] shadow-2xs">
                      <span
                        title={client.name}
                        className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#2162A8] bg-[#2162A8] text-[10.5px] font-extrabold text-[#FFFDF8]"
                      >
                        {client.photoUrl ? (
                          <img
                            src={client.photoUrl}
                            alt={client.name}
                            draggable={false}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{initials}</span>
                        )}
                      </span>
                      <span className="max-w-[160px] truncate">{client.name}</span>
                    </span>
                  );
                })()}
              </div>
            ) : selectedClients.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5 md:justify-center">
                {selectedClients.map((client) => {
                  const initials = client.name
                    .split(/\s+/)
                    .map((p) => p[0]?.toUpperCase() ?? '')
                    .slice(0, 2)
                    .join('');
                  return (
                    <div
                      key={client.id}
                      title={client.name}
                      className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#2162A8] bg-[#2162A8] text-[11px] font-extrabold text-[#FFFDF8] shadow-2xs"
                    >
                      {client.photoUrl ? (
                        <img
                          src={client.photoUrl}
                          alt={client.name}
                          draggable={false}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>{initials}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <span className="text-[12px] font-medium text-[var(--ink-muted)]">
                Noch kein Klient gewählt
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Button
          variant="secondary"
          fullWidth
          iconLeft={<ImagePlus className="h-4 w-4" aria-hidden="true" />}
          onClick={onOpenSymbolPicker}
        >
          Symbol / Notiz wählen
        </Button>
        {trimmedDraftNote && onEditDraftNote && (
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            iconLeft={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onEditDraftNote}
          >
            {t('symbolPicker.noteModalEditTitle')}
          </Button>
        )}
        <p className="text-center text-[12px] font-medium leading-snug text-[var(--ink-muted)]">
          Öffnet die Symbolauswahl (inkl. einmaliger Text-Notizkarte).
        </p>
      </div>
    </div>
  );

  const quickDurationChips = [
    { label: '+30 Min.', mins: 30 },
    { label: '+45 Min.', mins: 45 },
    { label: '+1:00 h', mins: 60 },
    { label: '+1:30 h', mins: 90 },
  ];

  return (
    <>
      <ModalShell
        open={open}
        onClose={requestClose}
        closeOnEscape={!isSymbolPickerOpen && !discardConfirmOpen && !deleteConfirmOpen}
        size="lg"
        zIndexClass="z-[60]"
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            <span>
              {editingAppointment
                ? t('wizard.appointmentEditTitle')
                : t('wizard.appointmentAddTitle')}
            </span>
            {editingAppointment?.recurringAppointmentId && (
              <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2 py-0.5 font-sans text-[11.5px] font-bold text-[var(--brand-petrol)]">
                <Repeat className="h-3 w-3" aria-hidden="true" />
                <span>{t('wizard.recurringBadge')}</span>
              </span>
            )}
          </span>
        }
        headerIcon={<CalendarPlus className="h-5 w-5" />}
        headerIconTone="honey"
        splitPreview={leftPreviewPane}
        bodyClassName="md:overflow-hidden"
        footer={
          <>
            <div className="flex items-center gap-2">
              {editingAppointment && onDelete ? (
                <Button
                  variant="danger-soft"
                  iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  {t('wizard.appointmentDeleteBtn')}
                </Button>
              ) : (
                <Button variant="secondary" onClick={requestClose}>
                  {t('common.cancel')}
                </Button>
              )}
            </div>

            <div className="ml-auto flex items-center gap-2.5">
              {editingAppointment && onDelete && (
                <Button variant="secondary" onClick={requestClose}>
                  {t('common.cancel')}
                </Button>
              )}
              <Button
                type="submit"
                form={formId}
                variant="primary"
                disabled={!canSubmit}
                loading={submitting}
                iconLeft={
                  !editingAppointment ? (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  ) : undefined
                }
              >
                {editingAppointment
                  ? t('wizard.appointmentSaveBtn')
                  : t('wizard.appointmentAddBtn')}
              </Button>
            </div>
          </>
        }
      >
        <AlwaysVisibleScrollArea className="min-h-0 flex-1">
          <form
            id={formId}
            noValidate
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-5 p-5 sm:p-6"
          >
            {/* 1. Art des Termins (Exact RadioOptionCard + -- ODER -- pattern, NO Bezeichnung input) */}
            <div>
              <div className="mb-2 text-[13.5px] font-bold text-[var(--ink-primary)]">
                Art des Termins
              </div>
              <RadioOptionCard
                name="appointment-mode"
                value="timeframe"
                tone="amber"
                checked={!endsDay}
                onChange={() => setEndsDay(false)}
                icon={<Clock className="h-5 w-5" />}
                title={t('wizard.appointmentModeTimeRangeTitle')}
                helperText={`(${t('wizard.appointmentModeTimeRangeHint')})`}
              />

              <OrDivider label="— ODER —" />

              <RadioOptionCard
                name="appointment-mode"
                value="endsDay"
                tone="indigo"
                checked={endsDay}
                onChange={() => {
                  setEndsDay(true);
                  setEndTime('');
                }}
                icon={<LogOut className="h-5 w-5" />}
                title={t('wizard.appointmentEndsDayLabel')}
                helperText={`(${t('wizard.appointmentEndsDayHint')})`}
              />
            </div>

            {/* 2. Uhrzeit & Dauer */}
            {!endsDay ? (
              <div className="space-y-3 rounded-[14px] border-[1.5px] border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-4">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <FormField
                    label={t('wizard.appointmentStartLabel').replace(/\s*\*$/, '')}
                    required
                  >
                    <TimeInput
                      step={300}
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </FormField>

                  <FormField
                    label={t('wizard.appointmentEndLabel').replace(/\s*\(.*\)$/, '')}
                    hint={
                      endTime ? (
                        <button
                          type="button"
                          onClick={() => setEndTime('')}
                          className="cursor-pointer font-bold text-[var(--brand-petrol)] hover:underline"
                        >
                          {t('wizard.appointmentClearEnd')}
                        </button>
                      ) : (
                        'optional'
                      )
                    }
                  >
                    <TimeInput
                      step={300}
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                    />
                  </FormField>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[12px] font-bold text-[var(--ink-muted)]">
                    Dauer:
                  </span>
                  {quickDurationChips.map((preset) => {
                    const targetEnd = addMinutesToTime(
                      startTime || '14:00',
                      preset.mins
                    );
                    const isChipActive = endTime === targetEnd;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setEndTime(targetEnd)}
                        className={[
                          'font-mono tabular-nums min-h-[44px] cursor-pointer rounded-[9px] border-[1.5px] px-3 text-[12.5px] font-semibold transition-all',
                          isChipActive
                            ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)] text-[#FFFDF8] shadow-[0_1.5px_0_#14434F]'
                            : 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-[0_1.5px_0_#CFC2AB] hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]',
                        ].join(' ')}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-[14px] border-[1.5px] border-[var(--accent-endsday-border)] bg-[var(--accent-endsday-soft)] p-4 sm:flex-row sm:items-center sm:gap-4">
                <div className="sm:w-44 shrink-0">
                  <FormField label="Ab Uhrzeit" required>
                    <TimeInput
                      step={300}
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </FormField>
                </div>
                <p className="text-[13px] font-medium leading-relaxed text-[#3D357C]">
                  Ab <strong className="font-mono tabular-nums">{startTime || '14:00'}</strong>{' '}
                  wird der Klient in nachfolgenden Angeboten automatisch als{' '}
                  <em>„Weg“</em> markiert und auf den Displays ausgeblendet.
                </p>
              </div>
            )}

            {/* 3. Betroffene Klienten */}
            <div>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                  Klienten ({selectedClientIds.length} ausgewählt)
                </span>
              </div>

              {presentClients.length === 0 ? (
                <div className="rounded-[14px] border-2 border-dashed border-[var(--border-default)] bg-[var(--bg-card-sub)] p-4 text-[13.5px] font-medium text-[var(--ink-muted)]">
                  {t('people.noClientsYet')}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5 rounded-[14px] border-[1.5px] border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-3 sm:grid-cols-4">
                  {presentClients.map((client) => {
                    const selected = selectedClientIds.includes(client.id);
                    return (
                      <button
                        key={client.id}
                        type="button"
                        aria-label={client.name}
                        aria-pressed={selected}
                        onClick={() => toggleClient(client.id)}
                        className={[
                          'relative flex cursor-pointer items-center justify-center rounded-[14px] p-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
                          selected
                            ? 'bg-[#EAF2FB] ring-2 ring-[#2162A8]'
                            : 'opacity-55 hover:opacity-85',
                        ].join(' ')}
                      >
                        <div aria-hidden="true" className="relative">
                          <PersonAvatar person={client} size="sm" />
                          {selected && (
                            <span
                              className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 flex h-5.5 w-5.5 items-center justify-center rounded-full border-2 border-[#FFFDF8] bg-[var(--sem-success)] text-[#FFFDF8] shadow-xs"
                            >
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Wiederholung (Serientermin) */}
            {!editingAppointment && !trimmedDraftNote && onCreateRecurring && (
              <div className="space-y-3 rounded-[14px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card-sub)] p-3.5">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={saveAsRecurring}
                    onChange={(e) => setSaveAsRecurring(e.target.checked)}
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[var(--brand-petrol)]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[14px] font-bold text-[var(--ink-primary)]">
                      <Repeat
                        className="h-4 w-4 text-[var(--brand-petrol)]"
                        aria-hidden="true"
                      />
                      <span>{t('wizard.saveAsRecurringToggle')}</span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] font-medium text-[var(--ink-secondary)]">
                      {t('wizard.saveAsRecurringHint')}
                    </p>
                  </div>
                </label>

                {saveAsRecurring && (
                  <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {(['daily', 'weekly'] as const).map((modeKey) => {
                        const active = recurrenceType === modeKey;
                        return (
                          <button
                            key={modeKey}
                            type="button"
                            onClick={() => setRecurrenceType(modeKey)}
                            className={[
                              'min-h-[44px] cursor-pointer rounded-[9px] border-[1.5px] px-3.5 text-[13px] font-bold transition-all',
                              active
                                ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)] text-[#FFFDF8] shadow-[0_1.5px_0_#14434F]'
                                : 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)] hover:border-[var(--brand-petrol)]',
                            ].join(' ')}
                          >
                            {t(
                              modeKey === 'daily'
                                ? 'people.recurringDaily'
                                : 'people.recurringWeekly'
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {recurrenceType === 'weekly' && (
                      <div className="flex flex-wrap gap-1.5">
                        {ISO_WEEKDAYS.map((day) => {
                          const active = recurrenceWeekdays.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() =>
                                setRecurrenceWeekdays((prev) =>
                                  active
                                    ? prev.filter((d) => d !== day)
                                    : [...prev, day].sort((a, b) => a - b)
                                )
                              }
                              className={[
                                'min-h-[44px] min-w-[44px] cursor-pointer rounded-[9px] border-[1.5px] px-2.5 text-[12.5px] font-bold transition-all',
                                active
                                  ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)] text-[#FFFDF8] shadow-[0_1.5px_0_#14434F]'
                                  : 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)] shadow-[0_1.5px_0_#CFC2AB] hover:border-[var(--brand-petrol)]',
                              ].join(' ')}
                            >
                              {t(`people.weekdaysShort.${day}`)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {formError && <NoticeBanner tone="danger">{formError}</NoticeBanner>}
          </form>
        </AlwaysVisibleScrollArea>
      </ModalShell>

      <ConfirmDialog
        open={discardConfirmOpen}
        title="Ungespeicherte Änderungen verwerfen?"
        message={t('wizard.appointmentDiscardDesc')}
        confirmLabel={t('wizard.appointmentDiscardConfirmBtn')}
        cancelLabel={t('wizard.appointmentDiscardKeepBtn')}
        destructive
        onCancel={() => setDiscardConfirmOpen(false)}
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          onClose();
        }}
      />

      {deleteConfirmOpen && editingAppointment && onDelete && (
        <DeleteAppointmentConfirmDialog
          appointment={editingAppointment}
          symbolsById={symbolsById}
          onDeleteToday={(apptId) => {
            setDeleteConfirmOpen(false);
            onDelete(apptId);
          }}
          onDeleteRecurring={
            onDeleteRecurring
              ? async (apptId, recurringId) => {
                  await onDeleteRecurring(apptId, recurringId);
                  setDeleteConfirmOpen(false);
                }
              : undefined
          }
          onClose={() => setDeleteConfirmOpen(false)}
        />
      )}
    </>
  );
}

export function SpecialAppointmentsStep({
  appointments,
  draftSymbolId,
  draftNoteText,
  onSetDraftSymbolId,
  onSetDraftNoteText,
  onOpenSymbolPicker,
  onEditDraftNote,
  isSymbolPickerOpen,
  presentClients,
  allClientsById,
  chronologySlots,
  symbolsById,
  targetDate,
  onCreateRecurring,
  onDeleteRecurring,
  onChangeAppointments,
}: {
  appointments: AssociationCard[];
  draftSymbolId: string | null;
  draftNoteText: string | null;
  onSetDraftSymbolId: (id: string | null) => void;
  onSetDraftNoteText: (text: string | null) => void;
  onOpenSymbolPicker: () => void;
  onEditDraftNote: () => void;
  isSymbolPickerOpen: boolean;
  presentClients: Person[];
  allClientsById: Map<string, Person>;
  chronologySlots: TemplateSlot[];
  symbolsById: Map<string, SymbolItem>;
  targetDate: string;
  onCreateRecurring: (input: {
    clientIds: string[];
    symbolId: string;
    startTime: string;
    endTime?: string;
    endsDay: boolean;
    recurrenceType: RecurrenceType;
    weekdays: IsoWeekday[];
  }) => Promise<RecurringAppointment[]>;
  onDeleteRecurring: (
    appointmentId: string,
    recurringAppointmentId: string
  ) => Promise<void>;
  onChangeAppointments: (next: AssociationCard[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] =
    useState<AssociationCard | null>(null);
  const [pendingDeleteAppt, setPendingDeleteAppt] =
    useState<AssociationCard | null>(null);

  const presentSet = useMemo(
    () => new Set(presentClients.map((c) => c.id)),
    [presentClients]
  );

  const sortedAppointments = useMemo(
    () =>
      appointments
        .slice()
        .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? '')),
    [appointments]
  );

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setEditingAppointment(null);
    onSetDraftSymbolId(null);
    onSetDraftNoteText(null);
  }, [onSetDraftSymbolId, onSetDraftNoteText]);

  const openNewModal = () => {
    setEditingAppointment(null);
    onSetDraftSymbolId(null);
    onSetDraftNoteText(null);
    setModalOpen(true);
  };

  const startEdit = (appt: AssociationCard) => {
    setEditingAppointment(appt);
    const firstRef = appt.symbols[0];
    if (isNoteSymbolRef(firstRef)) {
      onSetDraftSymbolId(null);
      onSetDraftNoteText(firstRef?.noteText ?? null);
    } else if (firstRef?.symbolId) {
      onSetDraftSymbolId(firstRef.symbolId);
      onSetDraftNoteText(null);
    } else {
      onSetDraftSymbolId(null);
      onSetDraftNoteText(appt.label ?? null);
    }
    setModalOpen(true);
  };

  const oneOffAppointments = useMemo(
    () => sortedAppointments.filter((a) => !a.recurringAppointmentId),
    [sortedAppointments]
  );
  const recurringAppointments = useMemo(
    () => sortedAppointments.filter((a) => Boolean(a.recurringAppointmentId)),
    [sortedAppointments]
  );

  const renderAppointmentGridCard = (appt: AssociationCard) => {
    const firstRef = appt.symbols[0];
    const isNote = isNoteSymbolRef(firstRef);
    const symId = firstRef?.symbolId;
    const sym = symId ? symbolsById.get(symId) : undefined;
    const hasAbsent = appt.clientIds.some((cid) => !presentSet.has(cid));
    const apptClients = appt.clientIds
      .map((cid) => allClientsById.get(cid))
      .filter((p): p is Person => Boolean(p));

    const overlaps = chronologySlots
      .map((slot) => ({
        slot,
        kind: classifyAppointmentOverlap(
          slot.startTime,
          slot.endTime,
          appt.startTime,
          appt.endTime
        ),
      }))
      .filter((x) => x.kind !== 'none');

    const timeLabel = `${appt.startTime ?? ''}${
      appt.endTime ? `–${appt.endTime}` : ''
    }`;

    return (
      <div key={appt.id} className="relative h-full">
        <SpecialAppointmentPreviewCard
          timeLabel={timeLabel}
          endsDay={Boolean(appt.endsDay)}
          symbol={sym}
          noteText={isNote ? firstRef?.noteText : appt.label}
          clients={apptClients}
          presentClientIds={presentSet}
          compact
          onClick={() => startEdit(appt)}
          ariaLabel={t('wizard.editStep')}
          badges={
            <div className="flex flex-wrap justify-center gap-1">
              {overlaps.length === 0 ? (
                <span className="rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--ink-secondary)]">
                  {t('wizard.appointmentOverlapBetween')}
                </span>
              ) : (
                overlaps.map(({ slot, kind }) => (
                  <span
                    key={slot.id}
                    className={[
                      'rounded-[7px] border px-2 py-0.5 text-[10.5px] font-bold',
                      kind === 'full'
                        ? 'border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] text-[var(--sem-warning-deep)]'
                        : 'border-[var(--role-client-border)] bg-[var(--role-client-soft)] text-[var(--role-client-deep)]',
                    ].join(' ')}
                  >
                    {kind === 'full'
                      ? t('wizard.appointmentOverlapFull', { slot: slot.title })
                      : t('wizard.appointmentOverlapPartial', {
                          slot: slot.title,
                        })}
                  </span>
                ))
              )}
              {hasAbsent && (
                <span className="rounded-[7px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--sem-danger-deep)]">
                  {t('wizard.appointmentAbsentWarning')}
                </span>
              )}
            </div>
          }
        />

        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
          <Button
            variant="secondary"
            aria-label={t('wizard.editStep')}
            title={t('wizard.editStep')}
            onClick={(e) => {
              e.stopPropagation();
              startEdit(appt);
            }}
            iconLeft={<Pencil className="h-4.5 w-4.5" aria-hidden="true" />}
            className="h-10 w-10 !px-0"
          />
          <Button
            variant="danger-soft"
            aria-label={t('common.delete')}
            title={t('common.delete')}
            onClick={(e) => {
              e.stopPropagation();
              setPendingDeleteAppt(appt);
            }}
            iconLeft={<Trash2 className="h-4.5 w-4.5" aria-hidden="true" />}
            className="h-10 w-10 !px-0"
          />
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* New-style Add Header matching People management */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 text-[11.5px] font-extrabold tracking-[0.09em] uppercase text-[var(--accent-honey-deep)]">
            {t('wizard.stepSpecialAppointmentsShort')}
          </div>
          <h2 className="font-display text-[24px] sm:text-[28px] font-semibold leading-[1.16] tracking-[-0.02em] text-[var(--ink-primary)]">
            {t('wizard.appointmentAddTileTitle')}
          </h2>
          <p className="mt-1 text-[14px] font-medium leading-[1.45] text-[var(--ink-secondary)]">
            {t('wizard.appointmentAddTileDesc')}
          </p>
        </div>

        <Button
          variant="primary"
          size="lg"
          iconLeft={<Plus className="h-5 w-5" aria-hidden="true" />}
          onClick={openNewModal}
          className="shrink-0"
        >
          {t('wizard.appointmentAddBtn')}
        </Button>
      </div>

      {sortedAppointments.length === 0 ? (
        <Card variant="paper" padding="md" className="text-center">
          <p className="py-4 text-[14.5px] font-medium text-[var(--ink-secondary)]">
            {t('wizard.appointmentEmptyList')}
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {oneOffAppointments.length > 0 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {oneOffAppointments.map(renderAppointmentGridCard)}
            </div>
          )}

          {recurringAppointments.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] pt-4 text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--brand-petrol)]">
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('wizard.recurringBadge')}</span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {recurringAppointments.map(renderAppointmentGridCard)}
              </div>
            </div>
          )}
        </div>
      )}

      <SpecialAppointmentModal
        open={modalOpen}
        editingAppointment={editingAppointment}
        draftSymbolId={draftSymbolId}
        draftNoteText={draftNoteText}
        onOpenSymbolPicker={onOpenSymbolPicker}
        onEditDraftNote={onEditDraftNote}
        isSymbolPickerOpen={isSymbolPickerOpen}
        presentClients={presentClients}
        symbolsById={symbolsById}
        targetDate={targetDate}
        onCreateRecurring={onCreateRecurring}
        onSave={(nextCard, isEdit) => {
          if (isEdit) {
            onChangeAppointments(
              appointments.map((a) => (a.id === nextCard.id ? nextCard : a))
            );
          } else {
            onChangeAppointments([...appointments, nextCard]);
          }
          closeModal();
        }}
        onDelete={(apptId) => {
          onChangeAppointments(appointments.filter((a) => a.id !== apptId));
          closeModal();
        }}
        onDeleteRecurring={async (apptId, recurringId) => {
          await onDeleteRecurring(apptId, recurringId);
          closeModal();
        }}
        onClose={closeModal}
      />

      <DeleteAppointmentConfirmDialog
        appointment={pendingDeleteAppt}
        symbolsById={symbolsById}
        onDeleteToday={(apptId) => {
          onChangeAppointments(appointments.filter((a) => a.id !== apptId));
          setPendingDeleteAppt(null);
        }}
        onDeleteRecurring={async (apptId, recurringId) => {
          await onDeleteRecurring(apptId, recurringId);
          setPendingDeleteAppt(null);
        }}
        onClose={() => setPendingDeleteAppt(null)}
      />
    </div>
  );
}
