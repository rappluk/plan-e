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
  type SymbolLibrary,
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
import { createPortal } from 'react-dom';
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

type AffiliationChoice = 'core' | 'adjacent' | 'ephemeral';
type AttendanceChoice = 'daily' | 'weekdays' | 'irregular';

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

function deriveChoicesFromPerson(person: Person): {
  affiliation: AffiliationChoice;
  attendance: AttendanceChoice;
  weekdays: IsoWeekday[];
} {
  if (person.validForDate) {
    return { affiliation: 'ephemeral', attendance: 'daily', weekdays: [1, 2, 3, 4, 5] };
  }
  if (person.presenceMode === 'adjacent') {
    return { affiliation: 'adjacent', attendance: 'daily', weekdays: [1, 2, 3, 4, 5] };
  }
  if (person.presenceMode === 'irregular') {
    return { affiliation: 'core', attendance: 'irregular', weekdays: [1, 2, 3, 4, 5] };
  }
  if (person.regularWeekdays && person.regularWeekdays.length > 0) {
    return {
      affiliation: 'core',
      attendance: 'weekdays',
      weekdays: person.regularWeekdays,
    };
  }
  return { affiliation: 'core', attendance: 'daily', weekdays: [1, 2, 3, 4, 5] };
}

function resolvePayloadFromChoices(
  affiliation: AffiliationChoice,
  attendance: AttendanceChoice,
  weekdays: IsoWeekday[],
  ephemeralDate: string,
  ephemeralUntilDate: string
): {
  presenceMode: PersonPresenceMode;
  regularWeekdays: IsoWeekday[] | null;
  validForDate: string | null;
  validUntilDate: string | null;
} {
  if (affiliation === 'ephemeral') {
    return {
      presenceMode: 'regular',
      regularWeekdays: null,
      validForDate: ephemeralDate,
      validUntilDate: ephemeralUntilDate || null,
    };
  }
  if (affiliation === 'adjacent') {
    return {
      presenceMode: 'adjacent',
      regularWeekdays: null,
      validForDate: null,
      validUntilDate: null,
    };
  }
  if (attendance === 'irregular') {
    return {
      presenceMode: 'irregular',
      regularWeekdays: null,
      validForDate: null,
      validUntilDate: null,
    };
  }
  if (attendance === 'weekdays') {
    return {
      presenceMode: 'regular',
      regularWeekdays: weekdays.length > 0 ? weekdays : null,
      validForDate: null,
      validUntilDate: null,
    };
  }
  return {
    presenceMode: 'regular',
    regularWeekdays: null,
    validForDate: null,
    validUntilDate: null,
  };
}

function PersonScheduleBoxes({
  isStaff,
  allowEphemeral,
  affiliation,
  attendance,
  weekdays,
  ephemeralDate,
  ephemeralUntilDate,
  onChangeAffiliation,
  onChangeAttendance,
  onToggleWeekday,
  onChangeEphemeralDate,
  onChangeEphemeralUntilDate,
}: {
  isStaff: boolean;
  allowEphemeral: boolean;
  affiliation: AffiliationChoice;
  attendance: AttendanceChoice;
  weekdays: IsoWeekday[];
  ephemeralDate: string;
  ephemeralUntilDate: string;
  onChangeAffiliation: (next: AffiliationChoice) => void;
  onChangeAttendance: (next: AttendanceChoice) => void;
  onToggleWeekday: (day: IsoWeekday) => void;
  onChangeEphemeralDate: (date: string) => void;
  onChangeEphemeralUntilDate: (date: string) => void;
}) {
  const { t } = useTranslation();
  const activeBorder = isStaff
    ? 'border-emerald-600 bg-emerald-50/70'
    : 'border-blue-600 bg-blue-50/70';
  const activeRadio = isStaff ? 'accent-emerald-600' : 'accent-blue-600';

  return (
    <div className="space-y-5">
      {/* 1. Zugehörigkeit (Affiliation) */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
        <div>
          <div className="text-xs font-extrabold tracking-wide text-slate-700 uppercase">
            {t('people.affiliationLabel')}
          </div>
          <p className="text-xs text-slate-500">{t('people.affiliationHint')}</p>
        </div>

        <div className="space-y-2">
          {/* Core */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onChangeAffiliation('core')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChangeAffiliation('core');
              }
            }}
            className={`cursor-pointer rounded-2xl border-2 p-3.5 transition ${
              affiliation === 'core'
                ? activeBorder
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="radio"
                checked={affiliation === 'core'}
                onChange={() => onChangeAffiliation('core')}
                className={`mt-0.5 h-4 w-4 shrink-0 ${activeRadio}`}
              />
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900">
                  {t(
                    isStaff
                      ? 'people.affiliationCoreStaffTitle'
                      : 'people.affiliationCoreClientTitle'
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {t(
                    isStaff
                      ? 'people.affiliationCoreStaffDesc'
                      : 'people.affiliationCoreClientDesc'
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Adjacent */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onChangeAffiliation('adjacent')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChangeAffiliation('adjacent');
              }
            }}
            className={`cursor-pointer rounded-2xl border-2 p-3.5 transition ${
              affiliation === 'adjacent'
                ? 'border-indigo-600 bg-indigo-50/70'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="radio"
                checked={affiliation === 'adjacent'}
                onChange={() => onChangeAffiliation('adjacent')}
                className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
              />
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900">
                  {t(
                    isStaff
                      ? 'people.affiliationAdjacentStaffTitle'
                      : 'people.affiliationAdjacentClientTitle'
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {t(
                    isStaff
                      ? 'people.affiliationAdjacentStaffDesc'
                      : 'people.affiliationAdjacentClientDesc'
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Ephemeral (only in Add modal) */}
          {allowEphemeral && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => onChangeAffiliation('ephemeral')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChangeAffiliation('ephemeral');
                }
              }}
              className={`cursor-pointer rounded-2xl border-2 p-3.5 transition ${
                affiliation === 'ephemeral'
                  ? 'border-amber-500 bg-amber-50/70'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  checked={affiliation === 'ephemeral'}
                  onChange={() => onChangeAffiliation('ephemeral')}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <div className="text-sm font-black text-slate-900">
                      {t('people.affiliationEphemeralTitle')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {t('people.affiliationEphemeralDesc')}
                    </p>
                  </div>

                  {affiliation === 'ephemeral' && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="space-y-2.5 pt-1"
                    >
                      <div className="flex flex-wrap gap-2">
                        <label className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 py-1.5">
                          <span className="text-xs font-bold text-slate-700">
                            {t('people.affiliationEphemeralDateLabel')}
                          </span>
                          <input
                            type="date"
                            required
                            value={ephemeralDate}
                            onChange={(e) => {
                              const next = e.target.value;
                              onChangeEphemeralDate(next);
                              if (ephemeralUntilDate && next && ephemeralUntilDate < next) {
                                onChangeEphemeralUntilDate('');
                              }
                            }}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900 tabular-nums"
                          />
                        </label>

                        <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 py-1.5">
                          <label className="inline-flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">
                              {t('people.affiliationEphemeralUntilLabel')}
                            </span>
                            <input
                              type="date"
                              min={ephemeralDate}
                              value={ephemeralUntilDate}
                              onChange={(e) => onChangeEphemeralUntilDate(e.target.value)}
                              className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900 tabular-nums"
                            />
                          </label>
                          {ephemeralUntilDate && (
                            <button
                              type="button"
                              onClick={() => onChangeEphemeralUntilDate('')}
                              className="text-xs font-bold text-slate-500 hover:text-rose-600"
                            >
                              {t('people.affiliationEphemeralUntilClear')}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] font-medium leading-relaxed text-slate-600">
                        {t('people.affiliationEphemeralUntilHint')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Anwesenheit (Attendance Schedule — only for Core affiliation) */}
      {affiliation === 'core' && (
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div>
            <div className="text-xs font-extrabold tracking-wide text-slate-700 uppercase">
              {t('people.attendanceSectionLabel')}
            </div>
            <p className="text-xs text-slate-500">{t('people.attendanceSectionHint')}</p>
          </div>

          <div className="space-y-2">
            {/* Daily */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => onChangeAttendance('daily')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChangeAttendance('daily');
                }
              }}
              className={`cursor-pointer rounded-2xl border-2 p-3.5 transition ${
                attendance === 'daily'
                  ? activeBorder
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  checked={attendance === 'daily'}
                  onChange={() => onChangeAttendance('daily')}
                  className={`mt-0.5 h-4 w-4 shrink-0 ${activeRadio}`}
                />
                <div className="min-w-0">
                  <div className="text-sm font-black text-slate-900">
                    {t('people.attendanceDailyTitle')}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {t('people.attendanceDailyDesc')}
                  </p>
                </div>
              </div>
            </div>

            {/* Specific Weekdays (inputs inside box) */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => onChangeAttendance('weekdays')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChangeAttendance('weekdays');
                }
              }}
              className={`cursor-pointer rounded-2xl border-2 p-3.5 transition ${
                attendance === 'weekdays'
                  ? activeBorder
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  checked={attendance === 'weekdays'}
                  onChange={() => onChangeAttendance('weekdays')}
                  className={`mt-0.5 h-4 w-4 shrink-0 ${activeRadio}`}
                />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <div className="text-sm font-black text-slate-900">
                      {t('people.attendanceWeekdaysTitle')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {t('people.attendanceWeekdaysDesc')}
                    </p>
                  </div>

                  {attendance === 'weekdays' && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-wrap gap-1.5 pt-0.5"
                    >
                      {ISO_WEEKDAYS.map((day) => {
                        const active = weekdays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => onToggleWeekday(day)}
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
                  )}
                </div>
              </div>
            </div>

            {/* Springer (Staff only) */}
            {isStaff && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => onChangeAttendance('irregular')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onChangeAttendance('irregular');
                  }
                }}
                className={`cursor-pointer rounded-2xl border-2 p-3.5 transition ${
                  attendance === 'irregular'
                    ? 'border-amber-500 bg-amber-50/70'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    checked={attendance === 'irregular'}
                    onChange={() => onChangeAttendance('irregular')}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-900">
                      {t('people.attendanceIrregularTitle')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {t('people.attendanceIrregularDesc')}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PersonManagementView({ role }: PersonManagementViewProps) {
  const { t, i18n } = useTranslation();
  const isStaff = role === 'staff';

  const [people, setPeople] = useState<Person[]>([]);
  const [recurringAppointments, setRecurringAppointments] = useState<
    RecurringAppointment[]
  >([]);
  const [symbols, setSymbols] = useState<SymbolItem[]>([]);
  const [libraries, setLibraries] = useState<SymbolLibrary[]>([]);
  const [symbolUsage, setSymbolUsage] = useState<SymbolUsageStat[]>([]);
  const [todayDate, setTodayDate] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<AffiliationChoice>('core');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [pendingDeletePerson, setPendingDeletePerson] = useState<Person | null>(null);

  const load = useCallback(async () => {
    const boot = await fetchBootstrap();
    setPeople(boot.people.filter((p) => p.role === role));
    setRecurringAppointments(boot.recurringAppointments ?? []);
    setSymbols(boot.symbols);
    setLibraries(boot.libraries ?? []);
    setSymbolUsage(boot.symbolUsage ?? []);
    setTodayDate(boot.todayDate);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setActiveTab('core');
    setPendingDeletePerson(null);
  }, [role]);

  useEffect(() => {
    if (!pendingDeletePerson) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setPendingDeletePerson(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeletePerson, busy]);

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

  const tabs = useMemo(() => {
    const core = people.filter((p) => !p.validForDate && p.presenceMode !== 'adjacent');
    const adjacent = people.filter((p) => !p.validForDate && p.presenceMode === 'adjacent');
    const ephemeral = people.filter((p) => Boolean(p.validForDate));

    return [
      {
        id: 'core' as const,
        label: t(isStaff ? 'people.tabCoreStaff' : 'people.tabCoreClients'),
        people: core,
        emptyText: t(isStaff ? 'people.noStaffCoreYet' : 'people.noClientsCoreYet'),
      },
      {
        id: 'adjacent' as const,
        label: t('people.tabAdjacent'),
        people: adjacent,
        emptyText: t(isStaff ? 'people.noStaffAdjacentYet' : 'people.noClientsAdjacentYet'),
      },
      {
        id: 'ephemeral' as const,
        label: t(isStaff ? 'people.tabEphemeralStaff' : 'people.tabEphemeralClients'),
        people: ephemeral,
        emptyText: t(isStaff ? 'people.noStaffEphemeralYet' : 'people.noClientsEphemeralYet'),
      },
    ];
  }, [people, isStaff, t]);

  const currentTab = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];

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
  const listBorder = isStaff ? 'border-emerald-200' : 'border-blue-200';
  const addTileColors = isStaff
    ? 'border-emerald-400 bg-gradient-to-br from-emerald-50 via-white to-teal-50 hover:border-emerald-500'
    : 'border-blue-400 bg-gradient-to-br from-sky-50 via-white to-indigo-50 hover:border-blue-500';
  const addIconColors = isStaff
    ? 'bg-emerald-600 text-white'
    : 'bg-blue-600 text-white';

  const formatWeekdaySummary = (days: IsoWeekday[] | null | undefined) => {
    if (!days || days.length === 0) return null;
    return days.map((d) => t(`people.weekdaysShort.${d}`)).join(', ');
  };

  return (
    <div className={`flex h-dvh flex-col overflow-hidden ${pageBg}`}>
      <AdminHeader
        backTo="/admin/people-duties"
        backLabel={t('dashboard.backToPeopleDuties')}
        title={t(isStaff ? 'people.staffPageTitle' : 'people.clientsPageTitle')}
        subtitle={t(isStaff ? 'people.staffPageSubtitle' : 'people.clientsPageSubtitle')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        {/* Big Popup Add Button (mirrors Special Appointments flow) */}
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className={`group flex min-h-[100px] w-full items-center justify-center gap-4 rounded-3xl border-3 border-dashed px-6 py-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md ${addTileColors}`}
        >
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center shadow-sm transition group-hover:scale-105 ${
              isStaff ? 'rounded-2xl' : 'rounded-full'
            } ${addIconColors}`}
          >
            {isStaff ? <UserPlus className="h-7 w-7" /> : <Users className="h-7 w-7" />}
          </div>
          <div className="min-w-0">
            <div className="text-lg font-black text-slate-900 sm:text-xl">
              {t(isStaff ? 'people.addStaffTitle' : 'people.addClientTitle')}
            </div>
            <div className="text-sm font-medium text-slate-600">
              {t(isStaff ? 'people.addStaffTileDesc' : 'people.addClientTileDesc')}
            </div>
          </div>
        </button>

        {/* People Grid */}
        <section className={`rounded-3xl border-2 ${listBorder} bg-white p-5 shadow-xs`}>
          <div className="mb-5 flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>{t('people.dsgvoHint')}</span>
          </div>

          {people.length > 0 && (
            <div
              role="tablist"
              aria-label={t(isStaff ? 'people.staffPageTitle' : 'people.clientsPageTitle')}
              className="mb-5 flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5"
            >
              {tabs.map((tab) => {
                const isSelected = activeTab === tab.id;
                const activeTabStyle = isStaff
                  ? 'bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-200'
                  : 'bg-white text-blue-800 shadow-xs ring-1 ring-blue-200';
                const badgeStyle = isSelected
                  ? isStaff
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-blue-100 text-blue-800'
                  : 'bg-slate-200/80 text-slate-600';

                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-extrabold transition ${
                      isSelected
                        ? activeTabStyle
                        : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span
                      className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-black tabular-nums ${badgeStyle}`}
                    >
                      {tab.people.length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {currentTab.people.length === 0 ? (
            <div
              role="tabpanel"
              className={`rounded-2xl border-2 border-dashed ${listBorder} p-10 text-center text-sm font-semibold text-slate-500`}
            >
              {people.length === 0
                ? t(isStaff ? 'people.noStaffYet' : 'people.noClientsYet')
                : currentTab.emptyText}
            </div>
          ) : (
            <div
              role="tabpanel"
              className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
            >
              {currentTab.people.map((person) => {
                const weekdayChip = formatWeekdaySummary(person.regularWeekdays);
                const activeAbsence = todayDate
                  ? getActiveAbsenceForDate(person, todayDate)
                  : null;
                const recurringCount = (recurringByClientId.get(person.id) ?? []).length;

                return (
                  <div
                    key={person.id}
                    className="relative flex flex-col items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 pt-4"
                  >
                    <button
                      type="button"
                      onClick={() => setPendingDeletePerson(person)}
                      aria-label={t('people.deletePersonAria', { name: person.name })}
                      title={t('people.deletePersonAria', { name: person.name })}
                      className="absolute top-2.5 right-2.5 z-10 flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 active:bg-rose-100"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>

                    <PersonAvatar person={person} size="lg" />

                    {/* Admin-only compact summary chips */}
                    <div className="flex min-h-6 flex-wrap items-center justify-center gap-1">
                      {person.validForDate && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                          {person.validUntilDate
                            ? t('people.ephemeralUntilBadge', {
                                date: formatLocalizedShortDate(
                                  person.validUntilDate,
                                  i18n.language
                                ),
                              })
                            : person.validForDate === todayDate
                              ? t('people.ephemeralBadge')
                              : formatLocalizedShortDate(person.validForDate, i18n.language)}
                        </span>
                      )}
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

                    <div className="mt-auto flex w-full flex-col gap-2 pt-1">
                      {person.photoUrl ? (
                        <div className="flex min-h-[44px] w-full items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white">
                          <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:bg-slate-200">
                            <Camera className="h-4 w-4 shrink-0" />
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
                          <div className="w-px bg-slate-200" />
                          <button
                            type="button"
                            onClick={() => void handleRemoveExistingPhoto(person.id)}
                            title={t('people.removePhoto')}
                            aria-label={t('people.removePhoto')}
                            className="flex min-w-[44px] shrink-0 items-center justify-center px-3 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 active:bg-rose-100"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:bg-slate-200">
                          <Camera className="h-4 w-4 shrink-0" />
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
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingPersonId(person.id)}
                        title={t('people.editPerson')}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:bg-slate-200"
                      >
                        <Pencil className="h-4 w-4 shrink-0" />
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
      </div>

      {addModalOpen && (
        <AddPersonModal
          role={role}
          todayDate={todayDate}
          onClose={() => setAddModalOpen(false)}
          onCreated={async (createdAffiliation) => {
            await load();
            setActiveTab(createdAffiliation);
          }}
        />
      )}

      {pendingDeletePerson &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-person-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy) {
                setPendingDeletePerson(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
          >
            <div className="max-h-[90%] w-[90vw] max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex flex-col items-center text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                  <Trash2 className="h-8 w-8" />
                </div>
                <h2
                  id="delete-person-dialog-title"
                  className="text-2xl font-black text-slate-900"
                >
                  {t('people.deleteConfirmTitle', { name: pendingDeletePerson.name })}
                </h2>
                <p className="mt-2 text-sm font-medium text-slate-600">
                  {t('people.deleteConfirmDesc', { name: pendingDeletePerson.name })}
                </p>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingDeletePerson(null)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const targetId = pendingDeletePerson.id;
                    void handleDelete(targetId).then(() => {
                      setPendingDeletePerson(null);
                    });
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t('people.deleteConfirmButton')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {editingPerson && (
        <PersonDetailModal
          person={editingPerson}
          recurringAppointments={recurringByClientId.get(editingPerson.id) ?? []}
          symbols={symbols}
          libraries={libraries}
          symbolsById={symbolsById}
          symbolUsage={symbolUsage}
          todayDate={todayDate}
          onSymbolCreated={(sym) => setSymbols((prev) => [...prev, sym])}
          onUsageRecorded={setSymbolUsage}
          onClose={() => setEditingPersonId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}

function AddPersonModal({
  role,
  todayDate,
  onClose,
  onCreated,
}: {
  role: PersonRole;
  todayDate: string;
  onClose: () => void;
  onCreated: (createdAffiliation: AffiliationChoice) => Promise<void>;
}) {
  const { t } = useTranslation();
  const isStaff = role === 'staff';

  const [name, setName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [affiliation, setAffiliation] = useState<AffiliationChoice>('core');
  const [attendance, setAttendance] = useState<AttendanceChoice>('daily');
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>([1, 2, 3, 4, 5]);
  const [ephemeralDate, setEphemeralDate] = useState(
    todayDate || new Date().toISOString().slice(0, 10)
  );
  const [ephemeralUntilDate, setEphemeralUntilDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  const handleSelectPhoto = (file: File | null) => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
  };

  const toggleWeekday = (day: IsoWeekday) => {
    setWeekdays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    if (affiliation === 'core' && attendance === 'weekdays' && weekdays.length === 0) {
      setErrorMsg('Bitte mindestens einen Wochentag auswählen.');
      return;
    }
    if (affiliation === 'ephemeral' && ephemeralUntilDate && ephemeralUntilDate < ephemeralDate) {
      setErrorMsg('Das Ablaufdatum darf nicht vor dem Besuchsdatum liegen.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const resolved = resolvePayloadFromChoices(
        affiliation,
        attendance,
        weekdays,
        ephemeralDate,
        ephemeralUntilDate
      );
      const created = await createPerson({
        name: name.trim(),
        role,
        presenceMode: resolved.presenceMode,
        regularWeekdays: resolved.regularWeekdays,
        validForDate: resolved.validForDate,
        validUntilDate: resolved.validUntilDate,
      });
      if (photoFile) {
        await uploadPersonPhoto(created.id, photoFile);
      }
      await onCreated(affiliation);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[90%] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center text-white ${
                isStaff ? 'rounded-xl bg-emerald-600' : 'rounded-full bg-blue-600'
              }`}
            >
              {isStaff ? <UserCheck className="h-5 w-5" /> : <Users className="h-5 w-5" />}
            </div>
            <h3 className="text-lg font-black text-slate-900">
              {t(isStaff ? 'people.addStaffTitle' : 'people.addClientTitle')}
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

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-4">
            <label className="min-w-52 flex-1 space-y-1.5">
              <span className="text-xs font-extrabold tracking-wide text-slate-600 uppercase">
                {t(isStaff ? 'people.staffNameLabel' : 'people.clientNameLabel')}
              </span>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t(
                  isStaff ? 'people.staffNamePlaceholder' : 'people.clientNamePlaceholder'
                )}
                className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt=""
                  className={`h-7 w-7 object-cover ${
                    isStaff ? 'rounded-lg' : 'rounded-full'
                  }`}
                />
              ) : (
                <Camera className="h-4 w-4 text-slate-500" />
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

          <PersonScheduleBoxes
            isStaff={isStaff}
            allowEphemeral
            affiliation={affiliation}
            attendance={attendance}
            weekdays={weekdays}
            ephemeralDate={ephemeralDate}
            ephemeralUntilDate={ephemeralUntilDate}
            onChangeAffiliation={setAffiliation}
            onChangeAttendance={setAttendance}
            onToggleWeekday={toggleWeekday}
            onChangeEphemeralDate={setEphemeralDate}
            onChangeEphemeralUntilDate={setEphemeralUntilDate}
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || saving}
            className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-extrabold text-white disabled:opacity-40 ${
              isStaff
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>
              {t(isStaff ? 'people.addStaffButton' : 'people.addClientButton')}
            </span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

function PersonDetailModal({
  person,
  recurringAppointments,
  symbols,
  libraries,
  symbolsById,
  symbolUsage,
  todayDate,
  onSymbolCreated,
  onUsageRecorded,
  onClose,
  onChanged,
}: {
  person: Person;
  recurringAppointments: RecurringAppointment[];
  symbols: SymbolItem[];
  libraries: SymbolLibrary[];
  symbolsById: Map<string, SymbolItem>;
  symbolUsage: SymbolUsageStat[];
  todayDate: string;
  onSymbolCreated: (sym: SymbolItem) => void;
  onUsageRecorded: (nextStats: SymbolUsageStat[]) => void;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const isStaff = person.role === 'staff';
  const initialChoices = deriveChoicesFromPerson(person);

  const [name, setName] = useState(person.name);
  const [affiliation, setAffiliation] = useState<AffiliationChoice>(
    initialChoices.affiliation
  );
  const [attendance, setAttendance] = useState<AttendanceChoice>(
    initialChoices.attendance
  );
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>(initialChoices.weekdays);
  const [ephemeralUntilDate, setEphemeralUntilDate] = useState(
    person.validUntilDate ?? ''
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
    const next = deriveChoicesFromPerson(person);
    setName(person.name);
    setAffiliation(next.affiliation);
    setAttendance(next.attendance);
    setWeekdays(next.weekdays);
    setEphemeralUntilDate(person.validUntilDate ?? '');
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
    if (person.validForDate) {
      if (ephemeralUntilDate && ephemeralUntilDate < person.validForDate) {
        setErrorMsg('Das Ablaufdatum darf nicht vor dem Startdatum liegen.');
        return;
      }
      setSaving(true);
      setErrorMsg(null);
      try {
        await updatePerson(person.id, {
          name: name.trim(),
          plannedAbsences,
          validUntilDate: ephemeralUntilDate || null,
        });
        await onChanged();
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
      return;
    }
    if (affiliation === 'core' && attendance === 'weekdays' && weekdays.length === 0) {
      setErrorMsg('Bitte mindestens einen Wochentag auswählen.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const resolved = resolvePayloadFromChoices(
        affiliation,
        attendance,
        weekdays,
        todayDate,
        ''
      );
      await updatePerson(person.id, {
        name: name.trim(),
        presenceMode: resolved.presenceMode,
        regularWeekdays: resolved.regularWeekdays,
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

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90%] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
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

          {person.validForDate ? (
            <div className="space-y-3 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-4">
              <div>
                <div className="text-sm font-black text-slate-900">
                  {t('people.affiliationEphemeralTitle')}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {t('people.affiliationEphemeralDesc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">
                  {t('people.affiliationEphemeralDateLabel')}:{' '}
                  <span className="font-black text-slate-900 tabular-nums">
                    {formatLocalizedShortDate(person.validForDate, i18n.language)}
                  </span>
                </div>
                <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 py-1.5">
                  <label className="inline-flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      {t('people.affiliationEphemeralUntilLabel')}
                    </span>
                    <input
                      type="date"
                      min={person.validForDate}
                      value={ephemeralUntilDate}
                      onChange={(e) => setEphemeralUntilDate(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900 tabular-nums"
                    />
                  </label>
                  {ephemeralUntilDate && (
                    <button
                      type="button"
                      onClick={() => setEphemeralUntilDate('')}
                      className="text-xs font-bold text-slate-500 hover:text-rose-600"
                    >
                      {t('people.affiliationEphemeralUntilClear')}
                    </button>
                  )}
                </div>
              </div>
              <p className="text-xs font-medium leading-relaxed text-slate-600">
                {t('people.affiliationEphemeralUntilHint')}
              </p>
            </div>
          ) : (
            <PersonScheduleBoxes
              isStaff={isStaff}
              allowEphemeral={false}
              affiliation={affiliation}
              attendance={attendance}
              weekdays={weekdays}
              ephemeralDate={todayDate}
              ephemeralUntilDate=""
              onChangeAffiliation={setAffiliation}
              onChangeAttendance={setAttendance}
              onToggleWeekday={toggleWeekday}
              onChangeEphemeralDate={() => {}}
              onChangeEphemeralUntilDate={() => {}}
            />
          )}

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
          libraries={libraries}
          selectedSymbolId={recDraft?.symbolId}
          initialCategory="appointments"
          usageStats={symbolUsage}
          onSymbolCreated={onSymbolCreated}
          onUsageRecorded={onUsageRecorded}
          onSelect={(sym) => {
            setRecDraft((prev) => (prev ? { ...prev, symbolId: sym.id } : prev));
            setRecPickerOpen(false);
          }}
          onClose={() => setRecPickerOpen(false)}
        />
      )}
    </div>,
    document.body
  );
}
