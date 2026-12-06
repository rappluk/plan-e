import {
  formatLocalizedShortDate,
  getActiveAbsenceForDate,
  ISO_WEEKDAYS,
  type IsoWeekday,
  type Person,
  type PersonPresenceMode,
  type PersonRole,
  type PlannedAbsence,
  type RecurrenceType,
  type RecurringAppointment,
  type SymbolItem,
  type SymbolUsageStat,
} from '@plan-e/shared';
import {
  Calendar,
  Camera,
  Check,
  ImagePlus,
  Pencil,
  Plus,
  Repeat,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createPerson,
  createRecurringAppointment,
  deletePerson,
  deletePersonPhoto,
  deleteRecurringAppointment,
  fetchBootstrap,
  updatePerson,
  updateRecurringAppointment,
  uploadPersonPhoto,
} from '../lib/api';
import { AdminHeader } from './AdminHeader';
import { PersonAvatar } from './PersonAvatar';
import { SymbolPickerModal } from './SymbolPickerModal';

interface PersonManagementViewProps {
  role: PersonRole;
}

interface RecurringDraft {
  id?: string;
  symbolId: string;
  label: string;
  endsDay: boolean;
  startTime: string;
  endTime: string;
  recurrenceType: RecurrenceType;
  weekdays: IsoWeekday[];
}

function emptyRecurringDraft(): RecurringDraft {
  return {
    symbolId: '',
    label: '',
    endsDay: false,
    startTime: '14:00',
    endTime: '15:00',
    recurrenceType: 'weekly',
    weekdays: [1],
  };
}

export function PersonManagementView({ role }: PersonManagementViewProps) {
  const { t, i18n } = useTranslation();
  const isStaff = role === 'staff';

  const [people, setPeople] = useState<Person[]>([]);
  const [recurringAppointments, setRecurringAppointments] = useState<
    RecurringAppointment[]
  >([]);
  const [symbols, setSymbols] = useState<SymbolItem[]>([]);
  const [symbolUsage, setSymbolUsage] = useState<SymbolUsageStat[]>([]);
  const [todayDate, setTodayDate] = useState<string>('');

  // Creation form
  const [name, setName] = useState('');
  const [createPresenceMode, setCreatePresenceMode] =
    useState<PersonPresenceMode>('regular');
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Detail modal state
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const boot = await fetchBootstrap();
    setPeople(boot.people.filter((p) => p.role === role && !p.validForDate));
    setRecurringAppointments(boot.recurringAppointments ?? []);
    setSymbols(boot.symbols);
    setSymbolUsage(boot.symbolUsage ?? []);
    setTodayDate(boot.todayDate);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (newPhotoPreview) URL.revokeObjectURL(newPhotoPreview);
    };
  }, [newPhotoPreview]);

  const symbolsById = useMemo(
    () => new Map(symbols.map((s) => [s.id, s])),
    [symbols]
  );

  const recurringByClientId = useMemo(() => {
    const map = new Map<string, RecurringAppointment[]>();
    for (const r of recurringAppointments) {
      const list = map.get(r.clientId) ?? [];
      list.push(r);
      map.set(r.clientId, list);
    }
    return map;
  }, [recurringAppointments]);

  const editingPerson = useMemo(
    () => people.find((p) => p.id === editingPersonId) ?? null,
    [people, editingPersonId]
  );

  const handleSelectCreatePhoto = (file: File | null) => {
    if (newPhotoPreview) URL.revokeObjectURL(newPhotoPreview);
    setNewPhotoFile(file);
    setNewPhotoPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const created = await createPerson({
        name: name.trim(),
        role,
        presenceMode: createPresenceMode,
      });
      if (newPhotoFile) {
        await uploadPersonPhoto(created.id, newPhotoFile);
      }
      setName('');
      setCreatePresenceMode('regular');
      handleSelectCreatePhoto(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadExistingPhoto = async (personId: string, file: File | null) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      await uploadPersonPhoto(personId, file);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveExistingPhoto = async (personId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await deletePersonPhoto(personId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await deletePerson(id);
      if (editingPersonId === id) {
        setEditingPersonId(null);
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const pageBg = isStaff ? 'bg-emerald-50/35' : 'bg-sky-50/35';
  const cardBorder = isStaff ? 'border-emerald-500' : 'border-blue-500';
  const listBorder = isStaff ? 'border-emerald-200' : 'border-blue-200';
  const iconBadge = isStaff
    ? 'rounded-2xl bg-emerald-600 text-white'
    : 'rounded-full bg-blue-600 text-white';
  const btnPrimary = isStaff
    ? 'bg-emerald-600 hover:bg-emerald-700'
    : 'bg-blue-600 hover:bg-blue-700';
  const inputFocus = isStaff ? 'focus:border-emerald-600' : 'focus:border-blue-600';

  const formatWeekdaySummary = (days: IsoWeekday[] | null | undefined) => {
    if (!days || days.length === 0) return null;
    return days.map((d) => t(`people.weekdaysShort.${d}`)).join(', ');
  };

  return (
    <div className={`min-h-screen ${pageBg}`}>
      <AdminHeader
        backTo="/admin/people-duties"
        backLabel={t('dashboard.backToPeopleDuties')}
        title={t(isStaff ? 'people.staffPageTitle' : 'people.clientsPageTitle')}
        subtitle={t(isStaff ? 'people.staffPageSubtitle' : 'people.clientsPageSubtitle')}
      />

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        {/* Creation Card */}
        <section className={`rounded-3xl border-4 ${cardBorder} bg-white p-7 shadow-xs`}>
          <div className="mb-5 flex items-center gap-3">
            <div className={`flex h-12 w-12 items-center justify-center ${iconBadge}`}>
              {isStaff ? <UserCheck className="h-6 w-6" /> : <Users className="h-6 w-6" />}
            </div>
            <h2 className="text-2xl font-black text-slate-900">
              {t(isStaff ? 'people.addStaffTitle' : 'people.addClientTitle')}
            </h2>
          </div>

          <form
            onSubmit={(e) => void handleCreate(e)}
            className="flex flex-wrap items-end gap-4"
          >
            <label className="min-w-60 flex-1 space-y-1.5">
              <span className="text-sm font-bold text-slate-700">
                {t(isStaff ? 'people.staffNameLabel' : 'people.clientNameLabel')}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t(
                  isStaff ? 'people.staffNamePlaceholder' : 'people.clientNamePlaceholder'
                )}
                className={`w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-base ${inputFocus} focus:outline-none`}
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-sm font-bold text-slate-700">
                {t('people.presenceModeLabel')}
              </span>
              <select
                value={createPresenceMode}
                onChange={(e) =>
                  setCreatePresenceMode(e.target.value as PersonPresenceMode)
                }
                className={`rounded-xl border-2 border-slate-300 bg-white px-3.5 py-3 text-sm font-bold text-slate-800 ${inputFocus} focus:outline-none`}
              >
                {isStaff ? (
                  <>
                    <option value="regular">{t('people.staffModeRegularAll')}</option>
                    <option value="irregular">{t('people.staffModeIrregular')}</option>
                  </>
                ) : (
                  <>
                    <option value="regular">{t('people.clientModeRegular')}</option>
                    <option value="adjacent">{t('people.clientModeAdjacent')}</option>
                  </>
                )}
              </select>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 hover:border-slate-400 hover:bg-slate-100">
              {newPhotoPreview ? (
                <img
                  src={newPhotoPreview}
                  alt=""
                  className={`h-8 w-8 object-cover ${
                    isStaff ? 'rounded-lg' : 'rounded-full'
                  }`}
                />
              ) : (
                <Camera className="h-5 w-5 text-slate-500" />
              )}
              <span>{t('people.choosePhoto')}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleSelectCreatePhoto(e.target.files?.[0] ?? null)}
              />
            </label>

            <button
              type="submit"
              disabled={busy || !name.trim()}
              className={`inline-flex items-center gap-2 rounded-2xl ${btnPrimary} px-6 py-3.5 text-base font-extrabold text-white shadow-sm disabled:opacity-50`}
            >
              <UserPlus className="h-5 w-5" />
              <span>
                {t(isStaff ? 'people.addStaffButton' : 'people.addClientButton')}
              </span>
            </button>
          </form>
        </section>

        {/* People Grid */}
        <section className={`rounded-3xl border-2 ${listBorder} bg-white p-5 shadow-xs`}>
          <div className="mb-5 flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>{t('people.dsgvoHint')}</span>
          </div>

          {people.length === 0 ? (
            <div
              className={`rounded-2xl border-2 border-dashed ${listBorder} p-10 text-center text-slate-500`}
            >
              {t(isStaff ? 'people.noStaffYet' : 'people.noClientsYet')}
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              {people.map((person) => {
                const weekdayChip = formatWeekdaySummary(person.regularWeekdays);
                const activeAbsence = todayDate
                  ? getActiveAbsenceForDate(person, todayDate)
                  : null;
                const recurringCount = (recurringByClientId.get(person.id) ?? []).length;

                return (
                  <div
                    key={person.id}
                    className="flex w-44 flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5"
                  >
                    <PersonAvatar
                      person={person}
                      size="lg"
                      onRemove={() => void handleDelete(person.id)}
                    />

                    {/* Admin-only compact summary chips */}
                    <div className="flex min-h-5 flex-wrap items-center justify-center gap-1">
                      {person.presenceMode === 'irregular' && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                          {t('people.staffModeIrregularBadge')}
                        </span>
                      )}
                      {person.presenceMode === 'adjacent' && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-900">
                          {t('people.clientModeAdjacentBadge')}
                        </span>
                      )}
                      {person.presenceMode === 'regular' && weekdayChip && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {weekdayChip}
                        </span>
                      )}
                      {activeAbsence && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                          {t('people.absenceChipUntil', {
                            date: formatLocalizedShortDate(
                              activeAbsence.endDate,
                              i18n.language
                            ),
                          })}
                        </span>
                      )}
                      {!isStaff && recurringCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                          <Repeat className="h-2.5 w-2.5" />
                          <span>
                            {t('people.recurringCountChip', { count: recurringCount })}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100">
                        <Camera className="h-3 w-3" />
                        <span>{t('people.changePhoto')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadExistingPhoto(
                              person.id,
                              e.target.files?.[0] ?? null
                            );
                            e.target.value = '';
                          }}
                        />
                      </label>

                      {person.photoUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveExistingPhoto(person.id)}
                          title={t('people.removePhoto')}
                          className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-1 text-slate-600 hover:border-rose-300 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingPersonId(person.id)}
                        title={t('people.editPerson')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>{t('people.editPerson')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {editingPerson && (
        <PersonDetailModal
          person={editingPerson}
          recurringAppointments={recurringByClientId.get(editingPerson.id) ?? []}
          symbols={symbols}
          symbolsById={symbolsById}
          symbolUsage={symbolUsage}
          todayDate={todayDate}
          onClose={() => setEditingPersonId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}

function PersonDetailModal({
  person,
  recurringAppointments,
  symbols,
  symbolsById,
  symbolUsage,
  todayDate,
  onClose,
  onChanged,
}: {
  person: Person;
  recurringAppointments: RecurringAppointment[];
  symbols: SymbolItem[];
  symbolsById: Map<string, SymbolItem>;
  symbolUsage: SymbolUsageStat[];
  todayDate: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const isStaff = person.role === 'staff';

  const [name, setName] = useState(person.name);
  const [presenceMode, setPresenceMode] = useState<PersonPresenceMode>(
    person.presenceMode ?? 'regular'
  );
  const [useWeekdays, setUseWeekdays] = useState<boolean>(
    Boolean(person.regularWeekdays && person.regularWeekdays.length > 0)
  );
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>(
    person.regularWeekdays ?? [1, 2, 3, 4, 5]
  );
  const [plannedAbsences, setPlannedAbsences] = useState<PlannedAbsence[]>(
    person.plannedAbsences ?? []
  );

  // Add absence inline inputs
  const [absStart, setAbsStart] = useState(todayDate || '');
  const [absEnd, setAbsEnd] = useState(todayDate || '');
  const [absReason, setAbsReason] = useState('');

  // Recurring appointment inline editor (clients only)
  const [recDraft, setRecDraft] = useState<RecurringDraft | null>(null);
  const [recPickerOpen, setRecPickerOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setName(person.name);
    setPresenceMode(person.presenceMode ?? 'regular');
    setUseWeekdays(Boolean(person.regularWeekdays && person.regularWeekdays.length > 0));
    setWeekdays(person.regularWeekdays ?? [1, 2, 3, 4, 5]);
    setPlannedAbsences(person.plannedAbsences ?? []);
  }, [person]);

  const toggleWeekday = (day: IsoWeekday) => {
    setWeekdays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b)
    );
  };

  const handleAddAbsence = () => {
    if (!absStart || !absEnd || absEnd < absStart) {
      setErrorMsg('Das Enddatum der Abwesenheit darf nicht vor dem Startdatum liegen.');
      return;
    }
    setErrorMsg(null);
    const id = `abs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setPlannedAbsences((prev) => [
      ...prev,
      {
        id,
        startDate: absStart,
        endDate: absEnd,
        reason: absReason.trim() || undefined,
      },
    ]);
    setAbsReason('');
  };

  const handleSavePerson = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const effectiveWeekdays =
        presenceMode === 'regular' && useWeekdays && weekdays.length > 0
          ? weekdays
          : null;
      await updatePerson(person.id, {
        name: name.trim(),
        presenceMode,
        regularWeekdays: effectiveWeekdays,
        plannedAbsences,
      });
      await onChanged();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRecurring = async () => {
    if (!recDraft || !recDraft.symbolId || saving) return;
    if (!recDraft.endsDay && recDraft.endTime && recDraft.endTime <= recDraft.startTime) {
      setErrorMsg(t('wizard.appointmentEndError'));
      return;
    }
    if (recDraft.recurrenceType === 'weekly' && recDraft.weekdays.length === 0) {
      setErrorMsg('Bitte mindestens einen Wochentag auswählen.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      if (recDraft.id) {
        await updateRecurringAppointment(recDraft.id, {
          symbolId: recDraft.symbolId,
          label: recDraft.label.trim() || null,
          startTime: recDraft.startTime,
          endTime: recDraft.endsDay ? null : recDraft.endTime || null,
          endsDay: recDraft.endsDay,
          recurrenceType: recDraft.recurrenceType,
          weekdays: recDraft.recurrenceType === 'daily' ? [] : recDraft.weekdays,
        });
      } else {
        await createRecurringAppointment({
          clientId: person.id,
          symbolId: recDraft.symbolId,
          label: recDraft.label.trim() || undefined,
          startTime: recDraft.startTime,
          endTime: recDraft.endsDay ? undefined : recDraft.endTime || undefined,
          endsDay: recDraft.endsDay,
          recurrenceType: recDraft.recurrenceType,
          weekdays: recDraft.recurrenceType === 'daily' ? [] : recDraft.weekdays,
        });
      }
      setRecDraft(null);
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecurring = async (id: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await deleteRecurringAppointment(id);
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  const selectedRecSymbol = recDraft?.symbolId ? symbolsById.get(recDraft.symbolId) : undefined;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <PersonAvatar person={person} size="sm" />
            <h3 className="text-lg font-black text-slate-900">
              {t('people.editPersonModalTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            aria-label={t('common.cancel')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Name & Photo */}
          <div className="flex flex-wrap items-end gap-4">
            <label className="min-w-52 flex-1 space-y-1">
              <span className="text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                {t(isStaff ? 'people.staffNameLabel' : 'people.clientNameLabel')}
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
              <Camera className="h-4 w-4" />
              <span>{t('people.changePhoto')}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void uploadPersonPhoto(person.id, file).then(() => onChanged());
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {/* Presence Mode */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-extrabold tracking-wide text-slate-500 uppercase">
              {t('people.presenceModeLabel')}
            </div>

            {isStaff ? (
              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setPresenceMode('regular');
                    setUseWeekdays(false);
                  }}
                  className={`rounded-xl border-2 px-3 py-2.5 text-left text-xs font-extrabold transition ${
                    presenceMode === 'regular' && !useWeekdays
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('people.staffModeRegularAll')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresenceMode('regular');
                    setUseWeekdays(true);
                    if (weekdays.length === 0) setWeekdays([1, 2, 3, 4, 5]);
                  }}
                  className={`rounded-xl border-2 px-3 py-2.5 text-left text-xs font-extrabold transition ${
                    presenceMode === 'regular' && useWeekdays
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('people.staffModeRegularWeekdays')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresenceMode('irregular');
                    setUseWeekdays(false);
                  }}
                  className={`rounded-xl border-2 px-3 py-2.5 text-left text-xs font-extrabold transition ${
                    presenceMode === 'irregular'
                      ? 'border-amber-500 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('people.staffModeIrregular')}
                </button>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPresenceMode('regular')}
                  className={`rounded-xl border-2 px-3 py-2.5 text-left text-xs font-extrabold transition ${
                    presenceMode === 'regular'
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('people.clientModeRegular')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresenceMode('adjacent');
                    setUseWeekdays(false);
                  }}
                  className={`rounded-xl border-2 px-3 py-2.5 text-left text-xs font-extrabold transition ${
                    presenceMode === 'adjacent'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('people.clientModeAdjacent')}
                </button>
              </div>
            )}

            {presenceMode === 'regular' && (isStaff ? useWeekdays : true) && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">
                    {t(isStaff ? 'people.weekdaysLabel' : 'people.clientWeekdaysLabel')}
                  </span>
                  {!isStaff && useWeekdays && (
                    <button
                      type="button"
                      onClick={() => setUseWeekdays(false)}
                      className="text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      {t('people.everyDayChip')}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ISO_WEEKDAYS.map((day) => {
                    const active = useWeekdays && weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => {
                          if (!useWeekdays) {
                            setUseWeekdays(true);
                            setWeekdays([day]);
                          } else {
                            toggleWeekday(day);
                          }
                        }}
                        className={`rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                          active
                            ? isStaff
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {t(`people.weekdaysShort.${day}`)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Planned Absences */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-slate-500 uppercase">
              <Calendar className="h-3.5 w-3.5" />
              <span>{t('people.absencesTitle')}</span>
            </div>

            {plannedAbsences.length === 0 ? (
              <p className="text-xs text-slate-500">{t('people.absencesEmpty')}</p>
            ) : (
              <div className="space-y-1.5">
                {plannedAbsences.map((abs) => (
                  <div
                    key={abs.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs"
                  >
                    <div className="font-bold text-rose-900">
                      {formatLocalizedShortDate(abs.startDate, i18n.language)} –{' '}
                      {formatLocalizedShortDate(abs.endDate, i18n.language)}
                      {abs.reason && (
                        <span className="ml-2 font-semibold text-rose-700">
                          ({abs.reason})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPlannedAbsences((prev) => prev.filter((a) => a.id !== abs.id))
                      }
                      className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-end gap-2 pt-1">
              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-600">
                  {t('people.absenceFrom')}
                </span>
                <input
                  type="date"
                  value={absStart}
                  onChange={(e) => setAbsStart(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-600">
                  {t('people.absenceTo')}
                </span>
                <input
                  type="date"
                  value={absEnd}
                  onChange={(e) => setAbsEnd(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                />
              </label>
              <input
                type="text"
                value={absReason}
                onChange={(e) => setAbsReason(e.target.value)}
                placeholder={t('people.absenceReasonPlaceholder')}
                className="min-w-36 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
              />
              <button
                type="button"
                onClick={handleAddAbsence}
                disabled={!absStart || !absEnd}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-slate-900 disabled:opacity-40"
              >
                {t('people.absenceAddBtn')}
              </button>
            </div>
          </div>

          {/* Recurring Appointments (Clients only) */}
          {!isStaff && (
            <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-blue-900 uppercase">
                  <Repeat className="h-3.5 w-3.5" />
                  <span>{t('people.recurringTitle')}</span>
                </div>
                {!recDraft && (
                  <button
                    type="button"
                    onClick={() => setRecDraft(emptyRecurringDraft())}
                    className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('people.recurringAddBtn')}</span>
                  </button>
                )}
              </div>

              {recurringAppointments.length === 0 && !recDraft && (
                <p className="text-xs text-slate-500">{t('people.recurringEmpty')}</p>
              )}

              {recurringAppointments.map((rule) => {
                const sym = symbolsById.get(rule.symbolId);
                return (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white p-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-1">
                        {sym && (
                          <img
                            src={sym.imageUrl}
                            alt={sym.label}
                            className="h-full w-full object-contain"
                          />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-black text-slate-900">
                          {rule.label || sym?.label || rule.symbolId}
                        </div>
                        <div className="text-[11px] font-bold text-slate-600 tabular-nums">
                          {rule.endsDay
                            ? t('wizard.appointmentEndsDayBadge', { time: rule.startTime })
                            : rule.endTime
                              ? `${rule.startTime}–${rule.endTime}`
                              : rule.startTime}
                          {' · '}
                          {rule.recurrenceType === 'daily'
                            ? t('people.recurringDaily')
                            : rule.weekdays
                                .map((d) => t(`people.weekdaysShort.${d}`))
                                .join(', ')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setRecDraft({
                            id: rule.id,
                            symbolId: rule.symbolId,
                            label: rule.label ?? '',
                            endsDay: rule.endsDay,
                            startTime: rule.startTime,
                            endTime: rule.endTime ?? '',
                            recurrenceType: rule.recurrenceType,
                            weekdays: rule.weekdays,
                          })
                        }
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecurring(rule.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {recDraft && (
                <div className="space-y-3 rounded-2xl border-2 border-blue-300 bg-white p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setRecPickerOpen(true)}
                      className="flex h-20 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-1.5 text-center hover:border-blue-500"
                    >
                      {selectedRecSymbol ? (
                        <>
                          <img
                            src={selectedRecSymbol.imageUrl}
                            alt={selectedRecSymbol.label}
                            className="h-11 w-11 object-contain"
                          />
                          <span className="line-clamp-1 text-[10px] font-bold text-slate-800">
                            {selectedRecSymbol.label}
                          </span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-6 w-6 text-slate-400" />
                          <span className="text-[10px] font-bold text-slate-600">
                            {t('wizard.pickSymbol')}
                          </span>
                        </>
                      )}
                    </button>

                    <div className="min-w-48 flex-1 space-y-2">
                      <input
                        type="text"
                        value={recDraft.label}
                        onChange={(e) =>
                          setRecDraft({ ...recDraft, label: e.target.value })
                        }
                        placeholder={t('people.recurringLabelPlaceholder')}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-700">
                          <input
                            type="radio"
                            checked={!recDraft.endsDay}
                            onChange={() => setRecDraft({ ...recDraft, endsDay: false })}
                          />
                          <span>{t('wizard.appointmentModeTimeRangeTitle')}</span>
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-700">
                          <input
                            type="radio"
                            checked={recDraft.endsDay}
                            onChange={() => setRecDraft({ ...recDraft, endsDay: true })}
                          />
                          <span>{t('wizard.appointmentEndsDayLabel')}</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="time"
                          step={300}
                          value={recDraft.startTime}
                          onChange={(e) =>
                            setRecDraft({ ...recDraft, startTime: e.target.value })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold"
                        />
                        {!recDraft.endsDay && (
                          <input
                            type="time"
                            step={300}
                            value={recDraft.endTime}
                            onChange={(e) =>
                              setRecDraft({ ...recDraft, endTime: e.target.value })
                            }
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setRecDraft({ ...recDraft, recurrenceType: 'daily' })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                        recDraft.recurrenceType === 'daily'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {t('people.recurringDaily')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRecDraft({
                          ...recDraft,
                          recurrenceType: 'weekly',
                          weekdays:
                            recDraft.weekdays.length > 0 ? recDraft.weekdays : [1],
                        })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                        recDraft.recurrenceType === 'weekly'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {t('people.recurringWeekly')}
                    </button>

                    {recDraft.recurrenceType === 'weekly' && (
                      <div className="flex flex-wrap gap-1">
                        {ISO_WEEKDAYS.map((day) => {
                          const active = recDraft.weekdays.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() =>
                                setRecDraft({
                                  ...recDraft,
                                  weekdays: active
                                    ? recDraft.weekdays.filter((d) => d !== day)
                                    : [...recDraft.weekdays, day].sort((a, b) => a - b),
                                })
                              }
                              className={`rounded-lg border px-2 py-1 text-[11px] font-extrabold ${
                                active
                                  ? 'border-blue-600 bg-blue-100 text-blue-900'
                                  : 'border-slate-200 bg-slate-50 text-slate-600'
                              }`}
                            >
                              {t(`people.weekdaysShort.${day}`)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRecDraft(null)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={!recDraft.symbolId || saving}
                      onClick={() => void handleSaveRecurring()}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-40"
                    >
                      {t('people.recurringSaveBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={!name.trim() || saving}
            onClick={() => void handleSavePerson()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-extrabold text-white disabled:opacity-40 ${
              isStaff
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <Check className="h-4 w-4" />
            <span>{t('common.save')}</span>
          </button>
        </div>
      </div>

      {recPickerOpen && (
        <SymbolPickerModal
          symbols={symbols}
          selectedSymbolId={recDraft?.symbolId}
          initialCategory="appointments"
          usageStats={symbolUsage}
          onSelect={(sym) => {
            setRecDraft((prev) => (prev ? { ...prev, symbolId: sym.id } : prev));
            setRecPickerOpen(false);
          }}
          onClose={() => setRecPickerOpen(false)}
        />
      )}
    </div>
  );
}
