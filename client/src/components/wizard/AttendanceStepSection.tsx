import {
  formatLocalizedShortDate,
  getActiveAbsenceForDate,
  getIsoWeekday,
  isPersonDefaultPresentOnDate,
  type Person,
  type PersonRole,
} from '@plan-e/shared';
import {
  CalendarClock,
  Camera,
  Check,
  Plus,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { createPerson, uploadPersonPhoto } from '../../lib/api';
import { AlwaysVisibleScrollArea } from '../AlwaysVisibleScrollArea';
import { PersonAvatar } from '../PersonAvatar';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  FormField,
  ModalShell,
  NoticeBanner,
  TextInput,
} from '../ui';

export function OneDayPersonModal({
  open,
  role,
  targetDate,
  onCreated,
  onClose,
}: {
  open: boolean;
  role: PersonRole;
  targetDate: string;
  onCreated: (person: Person) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');
  const formId = useId();
  const nameInputId = useId();
  const expiryInputId = useId();
  const isStaff = role === 'staff';
  const [name, setName] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createdPersonRef = useRef<Person | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setExpiryDate('');
    setPhotoFile(null);
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setBusy(false);
    setError(null);
    createdPersonRef.current = null;
  }, [open]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const handleSelectPhoto = (file: File | null) => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
    setError(null);
  };

  const handleClose = () => {
    if (busy) return;
    if (createdPersonRef.current) {
      const pending = createdPersonRef.current;
      createdPersonRef.current = null;
      onCreated(pending);
      return;
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    if (expiryDate && expiryDate < targetDate) {
      setError(t('wizard.oneDayGuestExpiryHint'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let created = createdPersonRef.current;
      if (!created) {
        created = await createPerson({
          name: name.trim(),
          role,
          validForDate: targetDate,
          validUntilDate: expiryDate || null,
        });
        createdPersonRef.current = created;
      }
      if (photoFile) {
        created = await uploadPersonPhoto(created.id, photoFile);
      }
      createdPersonRef.current = null;
      onCreated(created);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (createdPersonRef.current && photoFile) {
        setError(`Person angelegt, Foto-Upload fehlgeschlagen: ${message}`);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={handleClose}
      size="sm"
      zIndexClass="z-[80]"
      title={t(isStaff ? 'wizard.addOneDayStaffTitle' : 'wizard.oneDayGuestSection')}
      subtitle={
        isEn
          ? isStaff
            ? 'Added for today, or optionally through an expiry date — removed automatically afterward.'
            : 'Name (and optional photo) for today or through an expiry date — removed automatically afterward.'
          : isStaff
            ? 'Für heute oder optional mit Ablaufdatum für mehrere Tage — wird danach automatisch entfernt.'
            : 'Name (und optionales Foto) für heute oder optional mit Ablaufdatum — wird danach automatisch entfernt.'
      }
      headerIcon={<UserPlus className="h-5 w-5" />}
      headerIconTone={isStaff ? 'staff' : 'client'}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={handleClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            disabled={!name.trim() || busy}
            loading={busy}
            iconLeft={<UserPlus className="h-4 w-4" aria-hidden="true" />}
          >
            {t(
              expiryDate
                ? 'wizard.oneDayAddGuestUntilSubmit'
                : 'wizard.oneDayAddSubmit'
            )}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 p-5 sm:p-6"
      >
        <FormField htmlFor={nameInputId} label="Name" required>
          <TextInput
            id={nameInputId}
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('wizard.oneDayNamePlaceholder')}
          />
        </FormField>

        <div className="space-y-2 rounded-[14px] border-[1.5px] border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-3.5">
          <FormField
            htmlFor={expiryInputId}
            label={t('wizard.oneDayGuestExpiryLabel')}
            hint={
              expiryDate ? (
                <button
                  type="button"
                  onClick={() => {
                    setExpiryDate('');
                    setError(null);
                  }}
                  className="cursor-pointer font-bold text-[var(--brand-petrol)] hover:underline"
                >
                  {t('wizard.oneDayGuestExpiryClear')}
                </button>
              ) : undefined
            }
          >
            <TextInput
              id={expiryInputId}
              type="date"
              min={targetDate}
              value={expiryDate}
              onChange={(e) => {
                setExpiryDate(e.target.value);
                setError(null);
              }}
              className="font-mono tabular-nums"
            />
          </FormField>
          <p className="text-[12px] font-medium leading-relaxed text-[var(--ink-secondary)]">
            {t('wizard.oneDayGuestExpiryHint')}
          </p>
        </div>

        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[12px] border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/75 px-3.5 py-2 text-[13px] font-bold text-[var(--ink-secondary)] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)] hover:text-[var(--brand-petrol-deep)]">
          {photoPreview ? (
            <img
              src={photoPreview}
              alt=""
              className="h-8 w-8 rounded-full object-cover"
            />
          ) : (
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{t('people.choosePhoto')}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleSelectPhoto(e.target.files?.[0] ?? null)}
          />
        </label>

        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
      </form>
    </ModalShell>
  );
}

export function AdjacentPeopleModal({
  open,
  role,
  adjacentPeople,
  presentPersonIds,
  onToggleAdjacent,
  onCreatedAdjacent,
  onClose,
}: {
  open: boolean;
  role: PersonRole;
  adjacentPeople: Person[];
  presentPersonIds: string[];
  onToggleAdjacent: (person: Person) => void;
  onCreatedAdjacent: (person: Person) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');
  const isStaff = role === 'staff';
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createdPersonRef = useRef<Person | null>(null);

  useEffect(() => {
    if (!open) return;
    setShowCreateForm(false);
    setNewName('');
    setPhotoFile(null);
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setBusy(false);
    setError(null);
    createdPersonRef.current = null;
  }, [open, role]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const handleSelectPhoto = (file: File | null) => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
    setError(null);
  };

  const handleCloseModal = () => {
    if (busy) return;
    if (createdPersonRef.current) {
      onCreatedAdjacent(createdPersonRef.current);
      createdPersonRef.current = null;
    }
    onClose();
  };

  const resetCreateForm = () => {
    if (createdPersonRef.current) {
      onCreatedAdjacent(createdPersonRef.current);
      createdPersonRef.current = null;
    }
    setNewName('');
    handleSelectPhoto(null);
    setError(null);
    setShowCreateForm(false);
  };

  const handleCreateAdjacent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      let created = createdPersonRef.current;
      if (!created) {
        created = await createPerson({
          name: newName.trim(),
          role,
          presenceMode: 'adjacent',
        });
        createdPersonRef.current = created;
      }
      if (photoFile) {
        created = await uploadPersonPhoto(created.id, photoFile);
      }
      createdPersonRef.current = null;
      onCreatedAdjacent(created);
      setNewName('');
      handleSelectPhoto(null);
      setShowCreateForm(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (createdPersonRef.current && photoFile) {
        setError(`Person angelegt, Foto-Upload fehlgeschlagen: ${message}`);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const presentSet = new Set(presentPersonIds);

  return (
    <ModalShell
      open={open}
      onClose={handleCloseModal}
      size="md"
      zIndexClass="z-[80]"
      title={t(
        isStaff ? 'wizard.adjacentModalStaffTitle' : 'wizard.adjacentModalClientTitle'
      )}
      headerIcon={<Users className="h-5 w-5" />}
      headerIconTone={isStaff ? 'staff' : 'client'}
      footer={
        <div className="ml-auto">
          <Button variant="primary" disabled={busy} onClick={handleCloseModal}>
            {isEn ? 'Done' : 'Fertig'}
          </Button>
        </div>
      }
    >
      <AlwaysVisibleScrollArea className="max-h-[68dvh]">
        <div className="space-y-4 p-5 sm:p-6">
          <NoticeBanner tone="info">
            {t(
              isStaff
                ? 'wizard.adjacentModalStaffExplain'
                : 'wizard.adjacentModalClientExplain'
            )}
          </NoticeBanner>

          {adjacentPeople.length === 0 ? (
            <div className="rounded-[14px] border-2 border-dashed border-[var(--border-default)] bg-[var(--bg-card-sub)] p-6 text-center text-[14px] font-medium text-[var(--ink-muted)]">
              {t(isStaff ? 'wizard.adjacentStaffEmpty' : 'wizard.adjacentClientsEmpty')}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5 rounded-[14px] border-[1.5px] border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-3.5">
              {adjacentPeople.map((person) => {
                const active = presentSet.has(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => onToggleAdjacent(person)}
                    className={[
                      'flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] p-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
                      active
                        ? isStaff
                          ? 'bg-[var(--role-staff-soft)] ring-2 ring-[#187958]'
                          : 'bg-[var(--role-client-soft)] ring-2 ring-[#2162A8]'
                        : 'bg-[var(--bg-card)] opacity-70 hover:opacity-100',
                    ].join(' ')}
                  >
                    <PersonAvatar person={person} size="md" />
                    <span
                      className={[
                        'inline-flex items-center gap-1 rounded-[8px] px-2.5 py-0.5 text-[11.5px] font-bold',
                        active
                          ? 'bg-[var(--sem-success)] text-[#FFFDF8]'
                          : 'bg-[var(--bg-well)] text-[var(--ink-secondary)]',
                      ].join(' ')}
                    >
                      {active && <Check className="h-3 w-3 stroke-[2.8]" />}
                      <span>{active ? t('wizard.present') : t('common.add')}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!showCreateForm ? (
            <Button
              variant="dashed"
              fullWidth
              iconLeft={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setShowCreateForm(true)}
            >
              {t(
                isStaff
                  ? 'wizard.adjacentCreateBtnStaff'
                  : 'wizard.adjacentCreateBtnClient'
              )}
            </Button>
          ) : (
            <form
              onSubmit={(e) => void handleCreateAdjacent(e)}
              className="space-y-3 rounded-[14px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card-sub)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
                  {t(
                    isStaff
                      ? 'wizard.adjacentCreateBtnStaff'
                      : 'wizard.adjacentCreateBtnClient'
                  )}
                </span>
                <button
                  type="button"
                  aria-label={t('common.cancel')}
                  onClick={resetCreateForm}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] text-[var(--ink-secondary)] hover:bg-[var(--bg-well)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="min-w-48 flex-1">
                  <TextInput
                    required
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t('wizard.oneDayNamePlaceholder')}
                  />
                </div>
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[11px] border-2 border-dashed border-[#BFB29A] bg-[#FFFFFF] px-3 text-[12.5px] font-bold text-[var(--ink-secondary)] hover:border-[var(--brand-petrol)]">
                  {photoPreview ? (
                    <img
                      src={photoPreview}
                      alt=""
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  ) : (
                    <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{t('people.choosePhoto')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleSelectPhoto(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!newName.trim() || busy}
                  loading={busy}
                  iconLeft={<UserPlus className="h-4 w-4" aria-hidden="true" />}
                >
                  {t('wizard.adjacentCreateSubmit')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </AlwaysVisibleScrollArea>
    </ModalShell>
  );
}

function NeutralStoneIcon({ variant }: { variant: 'adjacent' | 'one_day' }) {
  return (
    <div className="relative h-20 w-20">
      <div className="flex h-20 w-20 items-center justify-center rounded-full border-[2.5px] border-[#C9BCA7] bg-[#FFFFFF] text-[var(--ink-secondary)]">
        {variant === 'adjacent' ? (
          <Users className="h-9 w-9 stroke-[1.9]" aria-hidden="true" />
        ) : (
          <UserPlus className="h-9 w-9 stroke-[1.9]" aria-hidden="true" />
        )}
      </div>
      <span
        aria-hidden="true"
        className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#FFFDF8] bg-[#575046] text-[#FFFDF8] shadow-xs"
      >
        {variant === 'adjacent' ? (
          <Plus className="h-3.5 w-3.5 stroke-[2.8]" />
        ) : (
          <CalendarClock className="h-3.5 w-3.5 stroke-[2.3]" />
        )}
      </span>
    </div>
  );
}

export function AttendanceStepSection({
  role,
  allPeople,
  presentPersonIds,
  targetDate,
  onToggleAttendance,
  onOpenAdjacentModal,
  onOpenOneDayModal,
  onNavigateManage,
}: {
  role: PersonRole;
  allPeople: Person[];
  presentPersonIds: string[];
  targetDate: string;
  onToggleAttendance: (person: Person) => void;
  onOpenAdjacentModal: () => void;
  onOpenOneDayModal: () => void;
  onNavigateManage: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isStaff = role === 'staff';

  const getReasonPill = (person: Person): string | null => {
    if (person.validForDate) {
      if (person.validUntilDate) {
        return t('wizard.reasonGuestUntil', {
          date: formatLocalizedShortDate(person.validUntilDate, i18n.language),
        });
      }
      return t('wizard.reasonOneDay');
    }
    if (person.presenceMode === 'adjacent') return t('wizard.reasonAdjacent');
    if (person.presenceMode === 'irregular') return t('wizard.reasonSpringer');
    const abs = targetDate ? getActiveAbsenceForDate(person, targetDate) : null;
    if (abs) {
      return t('wizard.reasonAbsentUntil', {
        date: formatLocalizedShortDate(abs.endDate, i18n.language),
      });
    }
    if (
      targetDate &&
      person.regularWeekdays &&
      person.regularWeekdays.length > 0 &&
      !person.regularWeekdays.includes(getIsoWeekday(targetDate))
    ) {
      return t(
        isStaff ? 'wizard.reasonOffDay' : 'wizard.reasonOffDayClients'
      );
    }
    return null;
  };

  const adjacentPeople = allPeople.filter((p) => p.presenceMode === 'adjacent');
  const unaddedAdjacentCount = adjacentPeople.filter(
    (p) => !presentPersonIds.includes(p.id)
  ).length;
  const visiblePeople = allPeople.filter(
    (p) => p.presenceMode !== 'adjacent' || presentPersonIds.includes(p.id)
  );
  const defaultPresentPeople = visiblePeople.filter(
    (p) =>
      p.presenceMode === 'adjacent' ||
      isPersonDefaultPresentOnDate(p, targetDate)
  );
  const systemAbsentPeople = visiblePeople.filter(
    (p) =>
      p.presenceMode !== 'adjacent' &&
      !isPersonDefaultPresentOnDate(p, targetDate)
  );

  const renderPersonButton = (person: Person): ReactNode => {
    const isPresent = presentPersonIds.includes(person.id);
    const reasonPill = getReasonPill(person);
    return (
      <button
        key={person.id}
        type="button"
        aria-pressed={isPresent}
        onClick={() => onToggleAttendance(person)}
        className={[
          'group relative flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] p-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
          isPresent
            ? isStaff
              ? 'bg-[var(--role-staff-soft)] ring-2 ring-[#187958]'
              : 'bg-[var(--role-client-soft)] ring-2 ring-[#2162A8]'
            : 'bg-[var(--bg-well)]/45 opacity-80 hover:opacity-100',
        ].join(' ')}
      >
        <div className="relative">
          <div
            className={
              isPresent
                ? ''
                : 'opacity-60 grayscale transition-all group-hover:opacity-85 group-hover:grayscale-0'
            }
          >
            <PersonAvatar person={person} size="md" />
          </div>
          {isPresent && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 left-1 z-10 inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#FFFDF8] bg-[var(--sem-success)] text-[#FFFDF8] shadow-xs"
            >
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}
        </div>
        <span
          className={[
            'inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-0.5 text-[11.5px] font-bold',
            isPresent
              ? 'border-transparent bg-[var(--sem-success)] text-[#FFFDF8]'
              : 'border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)]',
          ].join(' ')}
        >
          {isPresent ? t('wizard.present') : t('wizard.absent')}
        </span>
        {reasonPill && (
          <span className="font-mono tabular-nums rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
            {reasonPill}
          </span>
        )}
      </button>
    );
  };

  const utilityCards = (
    <div className="flex shrink-0 flex-row flex-wrap gap-3 md:w-[176px] md:flex-col md:border-l md:border-[var(--border-hairline)] md:pl-5">
      <button
        type="button"
        onClick={onOpenAdjacentModal}
        className="flex min-h-[144px] flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-[#BFB29A] bg-[#FAF6EE] px-3 py-3 text-center transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] md:w-full md:flex-none"
      >
        <NeutralStoneIcon variant="adjacent" />
        <span className="text-[12.5px] font-bold leading-snug text-[var(--ink-primary)]">
          {t(
            isStaff
              ? 'wizard.adjacentCardStaffLabel'
              : 'wizard.adjacentCardClientLabel'
          )}
        </span>
        {unaddedAdjacentCount > 0 && (
          <span className="font-mono tabular-nums rounded-[7px] bg-[var(--bg-well)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-secondary)]">
            {t('wizard.adjacentAvailableCount', {
              count: unaddedAdjacentCount,
            })}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={onOpenOneDayModal}
        className="flex min-h-[144px] flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-[#BFB29A] bg-[#FAF6EE] px-3 py-3 text-center transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] md:w-full md:flex-none"
      >
        <NeutralStoneIcon variant="one_day" />
        <span className="text-[12.5px] font-bold leading-snug text-[var(--ink-primary)]">
          {t(
            isStaff
              ? 'wizard.oneDayCardStaffLabel'
              : 'wizard.oneDayCardClientLabel'
          )}
        </span>
        <span className="rounded-[7px] bg-[var(--bg-well)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-secondary)]">
          {t('wizard.reasonOneDay')}
        </span>
      </button>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Card variant="paper">
        <CardHeader
          icon={
            isStaff ? (
              <UserCheck className="h-5 w-5" />
            ) : (
              <Users className="h-5 w-5" />
            )
          }
          iconTone={isStaff ? 'staff' : 'client'}
          kicker={isStaff ? 'MITARBEITER' : 'KLIENTEN'}
          title={t(
            isStaff
              ? 'wizard.attendanceStaffTitle'
              : 'wizard.attendanceClientsTitle'
          )}
          action={
            <Button variant="ghost" size="sm" onClick={onNavigateManage}>
              {t(isStaff ? 'wizard.manageStaffLink' : 'wizard.manageClientsLink')} →
            </Button>
          }
        />
        <CardContent padding="md" className="pt-1">
          {visiblePeople.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-[240px] flex-1 rounded-[14px] border-2 border-dashed border-[var(--border-default)] bg-[var(--bg-card-sub)] p-8 text-center text-[14px] font-medium text-[var(--ink-muted)]">
                {t(isStaff ? 'people.noStaffYet' : 'people.noClientsYet')}
              </div>
              {utilityCards}
            </div>
          ) : defaultPresentPeople.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-[13.5px] font-medium text-[var(--ink-muted)]">
                Alle regulären Personen sind heute unter „Abwesend / Springer“ gelistet.
              </p>
              {utilityCards}
            </div>
          ) : (
            <div className="flex flex-col gap-5 md:flex-row md:items-start">
              <div className="flex min-w-0 flex-1 flex-wrap items-start gap-2.5">
                {defaultPresentPeople.map(renderPersonButton)}
              </div>
              {utilityCards}
            </div>
          )}
        </CardContent>
      </Card>

      {systemAbsentPeople.length > 0 && (
        <Card variant="well" padding="sm">
          <div className="mb-2.5 text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
            {t(
              isStaff
                ? 'wizard.attendanceSystemAbsentHeader'
                : 'wizard.attendanceSystemAbsentHeaderClients'
            )}
          </div>
          <div className="flex flex-wrap items-start gap-2.5">
            {systemAbsentPeople.map(renderPersonButton)}
          </div>
        </Card>
      )}
    </div>
  );
}
