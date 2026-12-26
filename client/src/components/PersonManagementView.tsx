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
  CalendarClock,
  Camera,
  Check,
  Clock,
  ImagePlus,
  LogOut,
  Pencil,
  Plus,
  Repeat,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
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
import {
  Button,
  Card,
  ConfirmDialog,
  FormField,
  ModalShell,
  NoticeBanner,
  RadioOptionCard,
  SegmentedTabs,
  TextInput,
  TimeInput,
} from './ui';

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
  const fieldIdPrefix = useId();
  const ephDateId = `${fieldIdPrefix}-eph-date`;
  const ephUntilId = `${fieldIdPrefix}-eph-until`;

  return (
    <div className="space-y-5">
      {/* 1. Zugehörigkeit (Affiliation) */}
      <Card variant="well" padding="sm" className="space-y-3">
        <div>
          <div className="text-[11.5px] font-extrabold tracking-[0.08em] text-[var(--ink-secondary)] uppercase">
            {t('people.affiliationLabel')}
          </div>
          <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-muted)]">
            {t('people.affiliationHint')}
          </p>
        </div>

        <div className="space-y-2.5">
          <RadioOptionCard
            name="person-affiliation"
            value="core"
            tone="petrol"
            checked={affiliation === 'core'}
            onChange={() => onChangeAffiliation('core')}
            title={t(
              isStaff
                ? 'people.affiliationCoreStaffTitle'
                : 'people.affiliationCoreClientTitle'
            )}
            description={t(
              isStaff
                ? 'people.affiliationCoreStaffDesc'
                : 'people.affiliationCoreClientDesc'
            )}
          />

          <RadioOptionCard
            name="person-affiliation"
            value="adjacent"
            tone="indigo"
            checked={affiliation === 'adjacent'}
            onChange={() => onChangeAffiliation('adjacent')}
            title={t(
              isStaff
                ? 'people.affiliationAdjacentStaffTitle'
                : 'people.affiliationAdjacentClientTitle'
            ).replace(/^andere Gruppe/i, 'Nachbargruppe')}
            description={t(
              isStaff
                ? 'people.affiliationAdjacentStaffDesc'
                : 'people.affiliationAdjacentClientDesc'
            )}
          />

          {allowEphemeral && (
            <div className="space-y-2">
              <RadioOptionCard
                name="person-affiliation"
                value="ephemeral"
                tone="amber"
                checked={affiliation === 'ephemeral'}
                onChange={() => onChangeAffiliation('ephemeral')}
                title={t('people.affiliationEphemeralTitle')}
                description={t('people.affiliationEphemeralDesc')}
              />

              {affiliation === 'ephemeral' && (
                <div className="space-y-2.5 rounded-[13px] border-[1.5px] border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] p-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField
                      label={t('people.affiliationEphemeralDateLabel')}
                      htmlFor={ephDateId}
                      required
                    >
                      <TextInput
                        id={ephDateId}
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
                        className="font-mono tabular-nums"
                      />
                    </FormField>

                    <FormField
                      label={t('people.affiliationEphemeralUntilLabel')}
                      htmlFor={ephUntilId}
                      hint={
                        ephemeralUntilDate ? (
                          <button
                            type="button"
                            onClick={() => onChangeEphemeralUntilDate('')}
                            className="cursor-pointer font-bold text-[var(--sem-danger-deep)] hover:underline"
                          >
                            {t('people.affiliationEphemeralUntilClear')}
                          </button>
                        ) : undefined
                      }
                    >
                      <TextInput
                        id={ephUntilId}
                        type="date"
                        min={ephemeralDate}
                        value={ephemeralUntilDate}
                        onChange={(e) => onChangeEphemeralUntilDate(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </FormField>
                  </div>
                  <p className="text-[12.5px] font-medium leading-relaxed text-[var(--ink-secondary)]">
                    {t('people.affiliationEphemeralUntilHint')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* 2. Anwesenheit (Attendance Schedule — only for Core affiliation) */}
      {affiliation === 'core' && (
        <Card variant="well" padding="sm" className="space-y-3">
          <div>
            <div className="text-[11.5px] font-extrabold tracking-[0.08em] text-[var(--ink-secondary)] uppercase">
              {t('people.attendanceSectionLabel')}
            </div>
            <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-muted)]">
              {t('people.attendanceSectionHint')}
            </p>
          </div>

          <div className="space-y-2.5">
            <RadioOptionCard
              name="person-attendance"
              value="daily"
              tone="petrol"
              checked={attendance === 'daily'}
              onChange={() => onChangeAttendance('daily')}
              title={t('people.attendanceDailyTitle')}
              description={t('people.attendanceDailyDesc')}
            />

            <div className="space-y-2">
              <RadioOptionCard
                name="person-attendance"
                value="weekdays"
                tone="petrol"
                checked={attendance === 'weekdays'}
                onChange={() => onChangeAttendance('weekdays')}
                title={t('people.attendanceWeekdaysTitle')}
                description={t('people.attendanceWeekdaysDesc')}
              />

              {attendance === 'weekdays' && (
                <div className="flex flex-wrap gap-2 rounded-[13px] border-[1.5px] border-[var(--brand-petrol-border)] bg-[var(--bg-card)] p-3">
                  {ISO_WEEKDAYS.map((day) => {
                    const active = weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => onToggleWeekday(day)}
                        className={`min-h-[40px] min-w-[46px] cursor-pointer rounded-[9px] border-[1.5px] px-3 py-1.5 text-[13.5px] font-bold transition-all ${
                          active
                            ? isStaff
                              ? 'border-[#105A41] bg-[#187958] text-[#FFFDF8] shadow-[0_2px_0_#105A41]'
                              : 'border-[#184B82] bg-[#2162A8] text-[#FFFDF8] shadow-[0_2px_0_#184B82]'
                            : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {t(`people.weekdaysShort.${day}`)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {isStaff && (
              <RadioOptionCard
                name="person-attendance"
                value="irregular"
                tone="amber"
                checked={attendance === 'irregular'}
                onChange={() => onChangeAttendance('irregular')}
                title={t('people.attendanceIrregularTitle')}
                description={t('people.attendanceIrregularDesc')}
              />
            )}
          </div>
        </Card>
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AffiliationChoice>('core');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [pendingDeletePerson, setPendingDeletePerson] = useState<Person | null>(null);
  const [pendingDeletePhotoPerson, setPendingDeletePhotoPerson] = useState<Person | null>(
    null
  );

  const load = useCallback(async () => {
    try {
      const boot = await fetchBootstrap();
      setPeople(boot.people.filter((p) => p.role === role));
      setRecurringAppointments(boot.recurringAppointments ?? []);
      setSymbols(boot.symbols);
      setLibraries(boot.libraries ?? []);
      setSymbolUsage(boot.symbolUsage ?? []);
      setTodayDate(boot.todayDate);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setActiveTab('core');
    setPendingDeletePerson(null);
    setPendingDeletePhotoPerson(null);
  }, [role]);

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
    setActionError(null);
    try {
      await uploadPersonPhoto(personId, file);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveExistingPhoto = async (personId: string) => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await deletePersonPhoto(personId);
      setPendingDeletePhotoPerson(null);
      await load();
    } catch (err) {
      setPendingDeletePhotoPerson(null);
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await deletePerson(id);
      if (editingPersonId === id) {
        setEditingPersonId(null);
      }
      setPendingDeletePerson(null);
      await load();
    } catch (err) {
      setPendingDeletePerson(null);
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const formatWeekdaySummary = (days: IsoWeekday[] | null | undefined) => {
    if (!days || days.length === 0) return null;
    return days.map((d) => t(`people.weekdaysShort.${d}`)).join(', ');
  };

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden">
      <AdminHeader
        backTo="/admin/people-duties"
        backLabel={t('dashboard.backToPeopleDuties')}
        title={t(isStaff ? 'people.staffPageTitle' : 'people.clientsPageTitle')}
        subtitle={t(isStaff ? 'people.staffPageSubtitle' : 'people.clientsPageSubtitle')}
      />

      <div className="pe-scroll min-h-0 flex-1 overscroll-y-contain">
        <main className="mx-auto max-w-5xl space-y-6 px-5 py-7 sm:px-6 sm:py-8">
          {/* Top Header Row: Fraunces Title/Intro + Primary Add Button */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="font-display text-[26px] sm:text-[30px] font-semibold leading-[1.16] tracking-[-0.02em] text-[var(--ink-primary)]">
                {t(isStaff ? 'people.addStaffTitle' : 'people.addClientTitle')}
              </h2>
              <p className="mt-1 text-[14.5px] font-medium leading-[1.45] text-[var(--ink-secondary)]">
                {t(isStaff ? 'people.addStaffTileDesc' : 'people.addClientTileDesc')}
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              iconLeft={<Plus className="h-5 w-5" />}
              onClick={() => setAddModalOpen(true)}
              className="shrink-0"
            >
              {t(isStaff ? 'people.addStaffButton' : 'people.addClientButton')}
            </Button>
          </div>

          {loadError && (
            <NoticeBanner
              tone="danger"
              action={
                <Button variant="secondary" size="sm" onClick={() => void load()}>
                  Erneut versuchen
                </Button>
              }
            >
              {loadError}
            </NoticeBanner>
          )}

          {actionError && (
            <NoticeBanner tone="danger">{actionError}</NoticeBanner>
          )}

          <NoticeBanner tone="info" icon={<ShieldAlert className="h-[18px] w-[18px]" />}>
            {t('people.dsgvoHint')}
          </NoticeBanner>

          {/* Segmented Affiliation Tabs */}
          {people.length > 0 && (
            <SegmentedTabs
              value={activeTab}
              onChange={setActiveTab}
              fullWidth
              ariaLabel={t(isStaff ? 'people.staffPageTitle' : 'people.clientsPageTitle')}
              className={
                isStaff
                  ? '[&_[aria-selected=true]>span:last-of-type]:!bg-[var(--role-staff-soft)] [&_[aria-selected=true]>span:last-of-type]:!text-[var(--role-staff-deep)]'
                  : ''
              }
              options={tabs.map((tab) => ({
                value: tab.id,
                label: tab.label,
                count: tab.people.length,
              }))}
            />
          )}

          {/* Responsive Card Grid */}
          {currentTab.people.length === 0 ? (
            <Card
              variant="dashed"
              padding="md"
              role="tabpanel"
              className="py-12 text-center text-[15px] font-semibold text-[var(--ink-muted)]"
            >
              {people.length === 0
                ? t(isStaff ? 'people.noStaffYet' : 'people.noClientsYet')
                : currentTab.emptyText}
            </Card>
          ) : (
            <div
              role="tabpanel"
              className="grid auto-rows-fr grid-cols-1 items-stretch gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
            >
              {currentTab.people.map((person) => {
                const weekdayChip = formatWeekdaySummary(person.regularWeekdays);
                const activeAbsence = todayDate
                  ? getActiveAbsenceForDate(person, todayDate)
                  : null;
                const recurringCount = (recurringByClientId.get(person.id) ?? []).length;

                return (
                  <Card
                    key={person.id}
                    variant="paper"
                    padding="sm"
                    className="flex h-full flex-col items-center gap-3 pt-3"
                  >
                    {/* Dedicated top row so delete never overlaps the circular portrait */}
                    <div className="flex w-full items-center justify-end">
                      <button
                        type="button"
                        onClick={() => setPendingDeletePerson(person)}
                        aria-label={t('people.deletePersonAria', { name: person.name })}
                        title={t('people.deletePersonAria', { name: person.name })}
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[11px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] shadow-[0_2px_0_#DF9B97] transition-all hover:bg-[#FADDDD] active:translate-y-[1px]"
                      >
                        <Trash2 className="h-4.5 w-4.5" />
                      </button>
                    </div>

                    <PersonAvatar person={person} size="lg" />

                    {/* Schedule / Absence Hint Line */}
                    <div className="flex min-h-[26px] flex-wrap items-center justify-center gap-1.5 text-center">
                      {person.validForDate && (
                        <span className="font-mono tabular-nums rounded-[9px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--accent-honey-deep)]">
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
                        <span className="rounded-[9px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--accent-honey-deep)]">
                          {t('people.staffModeIrregularBadge')}
                        </span>
                      )}
                      {person.presenceMode === 'adjacent' && (
                        <span className="rounded-[9px] border border-[var(--accent-endsday-border)] bg-[var(--accent-endsday-soft)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--accent-endsday)]">
                          {t('people.clientModeAdjacentBadge')}
                        </span>
                      )}
                      {person.presenceMode === 'regular' && weekdayChip && (
                        <span className="font-mono tabular-nums rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-well)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                          {weekdayChip}
                        </span>
                      )}
                      {activeAbsence && (
                        <span className="font-mono tabular-nums rounded-[9px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--sem-danger-deep)]">
                          {t('people.absenceChipUntil', {
                            date: formatLocalizedShortDate(
                              activeAbsence.endDate,
                              i18n.language
                            ),
                          })}
                        </span>
                      )}
                      {!isStaff && recurringCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--role-client-border)] bg-[var(--role-client-soft)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--role-client-deep)]">
                          <Repeat className="h-3 w-3" />
                          <span>
                            {i18n.language === 'en'
                              ? `${recurringCount} recurring`
                              : recurringCount === 1
                                ? '1 Serientermin'
                                : `${recurringCount} Serientermine`}
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Full-width Magnettafel Action Buttons */}
                    <div className="mt-auto flex w-full flex-col gap-2 pt-1">
                      {person.photoUrl ? (
                        <div className="flex min-h-[44px] w-full items-stretch overflow-hidden rounded-[12px] border-[1.5px] border-[#CFC2AB] bg-[var(--bg-card)] shadow-[var(--shadow-btn-secondary)]">
                          <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 px-3 py-2 text-[14px] font-bold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-card-sub)]">
                            <Camera className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                            <span className="truncate">{t('people.changePhoto')}</span>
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
                          <div className="w-[1.5px] bg-[var(--border-hairline)]" />
                          <button
                            type="button"
                            onClick={() => setPendingDeletePhotoPerson(person)}
                            title={t('people.removePhoto')}
                            aria-label={t('people.removePhoto')}
                            className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center bg-transparent px-3 text-[var(--ink-muted)] transition-colors hover:bg-[var(--sem-danger-soft)] hover:text-[var(--sem-danger-deep)] focus-visible:bg-[var(--sem-danger-soft)] focus-visible:text-[var(--sem-danger-deep)] focus-visible:outline-none"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] border-[1.5px] border-[#CFC2AB] bg-[var(--bg-card)] px-3 py-2 text-[14px] font-bold text-[var(--ink-primary)] shadow-[var(--shadow-btn-secondary)] transition-colors hover:bg-[var(--bg-card-sub)]">
                          <Camera className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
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

                      <Button
                        variant="secondary"
                        fullWidth
                        iconLeft={<Pencil className="h-4 w-4" />}
                        onClick={() => setEditingPersonId(person.id)}
                        title={t('people.editPerson')}
                      >
                        {t('people.editPerson')}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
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

      <ConfirmDialog
        open={pendingDeletePerson !== null}
        title={
          pendingDeletePerson
            ? t('people.deleteConfirmTitle', { name: pendingDeletePerson.name })
            : ''
        }
        message={
          pendingDeletePerson
            ? t('people.deleteConfirmDesc', { name: pendingDeletePerson.name })
            : ''
        }
        confirmLabel={t('people.deleteConfirmButton')}
        cancelLabel={t('common.cancel')}
        loading={busy}
        onCancel={() => {
          if (!busy) setPendingDeletePerson(null);
        }}
        onConfirm={() => {
          if (pendingDeletePerson) {
            void handleDelete(pendingDeletePerson.id);
          }
        }}
      />

      <ConfirmDialog
        open={pendingDeletePhotoPerson !== null}
        title={t('people.removePhoto')}
        message={
          pendingDeletePhotoPerson
            ? `Soll das Foto von „${pendingDeletePhotoPerson.name}“ wirklich entfernt werden?`
            : ''
        }
        confirmLabel={t('people.removePhoto')}
        cancelLabel={t('common.cancel')}
        loading={busy}
        onCancel={() => {
          if (!busy) setPendingDeletePhotoPerson(null);
        }}
        onConfirm={() => {
          if (pendingDeletePhotoPerson) {
            void handleRemoveExistingPhoto(pendingDeletePhotoPerson.id);
          }
        }}
      />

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
  const addNameInputId = useId();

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
    if (
      affiliation === 'ephemeral' &&
      ephemeralUntilDate &&
      ephemeralUntilDate < ephemeralDate
    ) {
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

  return (
    <ModalShell
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      size="md"
      title={t(isStaff ? 'people.addStaffTitle' : 'people.addClientTitle')}
      headerIcon={isStaff ? <UserCheck className="h-5 w-5" /> : <Users className="h-5 w-5" />}
      headerIconTone={isStaff ? 'staff' : 'client'}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="add-person-form"
            variant="primary"
            iconLeft={<UserPlus className="h-4 w-4" />}
            loading={saving}
            disabled={!name.trim()}
          >
            {t(isStaff ? 'people.addStaffButton' : 'people.addClientButton')}
          </Button>
        </>
      }
    >
      <form
        id="add-person-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5 p-5 sm:p-6"
      >
        {errorMsg && <NoticeBanner tone="danger">{errorMsg}</NoticeBanner>}

        <div className="flex flex-wrap items-end gap-4">
          <FormField
            label={t(isStaff ? 'people.staffNameLabel' : 'people.clientNameLabel')}
            htmlFor={addNameInputId}
            required
            className="min-w-52 flex-1"
          >
            <TextInput
              id={addNameInputId}
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t(
                isStaff ? 'people.staffNamePlaceholder' : 'people.clientNamePlaceholder'
              )}
            />
          </FormField>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[12px] border-2 border-dashed border-[#BFB29A] bg-[#FAF6EE] px-4 py-2 text-[14px] font-bold text-[var(--ink-secondary)] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)] hover:text-[var(--brand-petrol-deep)]">
            {photoPreview ? (
              <img
                src={photoPreview}
                alt=""
                className="h-7 w-7 rounded-full border-2 object-cover"
                style={{
                  borderColor: isStaff ? 'var(--role-staff)' : 'var(--role-client)',
                }}
              />
            ) : (
              <Camera className="h-4 w-4" />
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
      </form>
    </ModalShell>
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
  const isEn = i18n.language === 'en';
  const isStaff = person.role === 'staff';
  const detailIdPrefix = useId();
  const detailNameId = `${detailIdPrefix}-name`;
  const detailEphUntilId = `${detailIdPrefix}-eph-until`;
  const absStartId = `${detailIdPrefix}-abs-start`;
  const absEndId = `${detailIdPrefix}-abs-end`;
  const absReasonId = `${detailIdPrefix}-abs-reason`;
  const recLabelId = `${detailIdPrefix}-rec-label`;
  const recStartId = `${detailIdPrefix}-rec-start`;
  const recEndId = `${detailIdPrefix}-rec-end`;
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

  // Pending delete confirmations
  const [pendingDeleteAbsence, setPendingDeleteAbsence] = useState<PlannedAbsence | null>(
    null
  );
  const [pendingDeleteRecurring, setPendingDeleteRecurring] =
    useState<RecurringAppointment | null>(null);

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
    setErrorMsg(null);
    try {
      await deleteRecurringAppointment(id);
      setPendingDeleteRecurring(null);
      await onChanged();
    } catch (err) {
      setPendingDeleteRecurring(null);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const selectedRecSymbol = recDraft?.symbolId ? symbolsById.get(recDraft.symbolId) : undefined;

  return (
    <>
      <ModalShell
        open
        onClose={() => {
          if (!saving) onClose();
        }}
        size="lg"
        title={t('people.editPersonModalTitle')}
        subtitle={person.name}
        headerIcon={
          isStaff ? <UserCheck className="h-5 w-5" /> : <Users className="h-5 w-5" />
        }
        headerIconTone={isStaff ? 'staff' : 'client'}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              iconLeft={<Check className="h-4 w-4" />}
              loading={saving}
              disabled={!name.trim()}
              onClick={() => void handleSavePerson()}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="space-y-6 p-5 sm:p-6">
          {errorMsg && <NoticeBanner tone="danger">{errorMsg}</NoticeBanner>}

          {/* Name & Photo */}
          <div className="flex flex-wrap items-center gap-4">
            <PersonAvatar person={person} size="sm" showLabel={false} />

            <FormField
              label={t(isStaff ? 'people.staffNameLabel' : 'people.clientNameLabel')}
              htmlFor={detailNameId}
              required
              className="min-w-52 flex-1"
            >
              <TextInput
                id={detailNameId}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </FormField>

            <label className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[12px] border-[1.5px] border-[#CFC2AB] bg-[var(--bg-card)] px-4 py-2 text-[14px] font-bold text-[var(--ink-primary)] shadow-[var(--shadow-btn-secondary)] transition-colors hover:bg-[var(--bg-card-sub)]">
              <Camera className="h-4 w-4 text-[var(--ink-secondary)]" />
              <span>{t('people.changePhoto')}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setErrorMsg(null);
                    void uploadPersonPhoto(person.id, file)
                      .then(() => onChanged())
                      .catch((err) => {
                        setErrorMsg(err instanceof Error ? err.message : String(err));
                      });
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {person.validForDate ? (
            <div className="space-y-3 rounded-[16px] border-[1.5px] border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] p-4">
              <div>
                <div className="text-[15px] font-bold text-[var(--ink-primary)]">
                  {t('people.affiliationEphemeralTitle')}
                </div>
                <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-secondary)]">
                  {t('people.affiliationEphemeralDesc')}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label={t('people.affiliationEphemeralDateLabel')}>
                  <div className="font-mono tabular-nums flex min-h-[44px] items-center rounded-[11px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] px-3.5 text-[14.5px] font-semibold text-[var(--ink-primary)]">
                    {formatLocalizedShortDate(person.validForDate, i18n.language)}
                  </div>
                </FormField>

                <FormField
                  label={t('people.affiliationEphemeralUntilLabel')}
                  htmlFor={detailEphUntilId}
                  hint={
                    ephemeralUntilDate ? (
                      <button
                        type="button"
                        onClick={() => setEphemeralUntilDate('')}
                        className="cursor-pointer font-bold text-[var(--sem-danger-deep)] hover:underline"
                      >
                        {t('people.affiliationEphemeralUntilClear')}
                      </button>
                    ) : undefined
                  }
                >
                  <TextInput
                    id={detailEphUntilId}
                    type="date"
                    min={person.validForDate}
                    value={ephemeralUntilDate}
                    onChange={(e) => setEphemeralUntilDate(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </FormField>
              </div>
              <p className="text-[12.5px] font-medium leading-relaxed text-[var(--ink-secondary)]">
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
          <Card variant="well" padding="sm" className="space-y-3">
            <div className="flex items-center gap-2 text-[11.5px] font-extrabold tracking-[0.08em] text-[var(--ink-secondary)] uppercase">
              <Calendar className="h-4 w-4" />
              <span>{t('people.absencesTitle')}</span>
            </div>

            {plannedAbsences.length === 0 ? (
              <p className="text-[13.5px] font-medium text-[var(--ink-muted)]">
                {t('people.absencesEmpty')}
              </p>
            ) : (
              <div className="space-y-2">
                {plannedAbsences.map((abs) => (
                  <div
                    key={abs.id}
                    className="flex items-center justify-between gap-3 rounded-[12px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0 text-[13.5px] font-bold text-[var(--sem-danger-deep)]">
                      <span className="font-mono tabular-nums">
                        {formatLocalizedShortDate(abs.startDate, i18n.language)} –{' '}
                        {formatLocalizedShortDate(abs.endDate, i18n.language)}
                      </span>
                      {abs.reason && (
                        <span className="ml-2 font-semibold text-[var(--ink-secondary)]">
                          ({abs.reason})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteAbsence(abs)}
                      aria-label={t('common.delete')}
                      className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--sem-danger-border)] bg-[#FFFFFF] text-[var(--sem-danger-deep)] transition-colors hover:bg-[var(--sem-danger)] hover:text-[#FFFDF8]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <FormField label={t('people.absenceFrom')} htmlFor={absStartId}>
                  <TextInput
                    id={absStartId}
                    type="date"
                    value={absStart}
                    onChange={(e) => setAbsStart(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </FormField>
                <FormField label={t('people.absenceTo')} htmlFor={absEndId}>
                  <TextInput
                    id={absEndId}
                    type="date"
                    value={absEnd}
                    onChange={(e) => setAbsEnd(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </FormField>
              </div>
              <div className="flex flex-wrap items-end gap-2.5">
                <FormField
                  label={isEn ? 'Reason (optional)' : 'Grund (optional)'}
                  htmlFor={absReasonId}
                  className="min-w-[200px] flex-1"
                >
                  <TextInput
                    id={absReasonId}
                    value={absReason}
                    onChange={(e) => setAbsReason(e.target.value)}
                    placeholder={
                      isEn ? 'e.g. vacation, appointment' : 'z. B. Urlaub, Arzttermin'
                    }
                  />
                </FormField>
                <Button
                  variant="secondary"
                  iconLeft={<Plus className="h-4 w-4" />}
                  onClick={handleAddAbsence}
                  disabled={!absStart || !absEnd}
                >
                  {t('people.absenceAddBtn').replace(/^\+\s*/, '')}
                </Button>
              </div>
            </div>
          </Card>

          {/* Recurring Appointments (Clients only) */}
          {!isStaff && (
            <Card variant="well" padding="sm" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11.5px] font-extrabold tracking-[0.08em] text-[var(--role-client-deep)] uppercase">
                  <Repeat className="h-4 w-4" />
                  <span>{t('people.recurringTitle')}</span>
                </div>
                {!recDraft && (
                  <Button
                    variant="primary"
                    size="sm"
                    iconLeft={<Plus className="h-4 w-4" />}
                    onClick={() => setRecDraft(emptyRecurringDraft())}
                  >
                    {t('people.recurringAddBtn').replace(/^\+\s*/, '')}
                  </Button>
                )}
              </div>

              {recurringAppointments.length === 0 && !recDraft && (
                <p className="text-[13.5px] font-medium text-[var(--ink-muted)]">
                  {t('people.recurringEmpty')}
                </p>
              )}

              {recurringAppointments.map((rule) => {
                const sym = symbolsById.get(rule.symbolId);
                return (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 rounded-[13px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] p-3 shadow-[0_2px_0_#D4C8B3]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-1 shadow-[0_2px_0_#D4C8B3]">
                        {sym ? (
                          <img
                            src={sym.imageUrl}
                            alt={sym.label}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <CalendarClock
                            className="h-6 w-6 text-[var(--ink-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[14.5px] font-bold text-[var(--ink-primary)]">
                          {rule.label ||
                            sym?.label ||
                            (isEn
                              ? 'Symbol no longer available'
                              : 'Symbol nicht mehr verfügbar')}
                        </div>
                        <div className="mt-0.5 text-[12.5px] font-semibold text-[var(--ink-secondary)]">
                          <span className="font-mono tabular-nums">
                            {rule.endsDay
                              ? t('wizard.appointmentEndsDayBadge', { time: rule.startTime })
                              : rule.endTime
                                ? `${rule.startTime}–${rule.endTime}`
                                : rule.startTime}
                          </span>
                          {' · '}
                          {rule.recurrenceType === 'daily'
                            ? t('people.recurringDaily')
                            : rule.weekdays
                                .map((d) => t(`people.weekdaysShort.${d}`))
                                .join(', ')}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={t('people.editPerson')}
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
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="danger-soft"
                        size="sm"
                        aria-label={t('common.delete')}
                        onClick={() => setPendingDeleteRecurring(rule)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}

              {recDraft && (
                <Card variant="paper" padding="sm" className="space-y-4">
                  <div className="flex flex-wrap items-start gap-4">
                    <button
                      type="button"
                      onClick={() => setRecPickerOpen(true)}
                      className="flex h-24 w-24 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-[12px] border-2 border-dashed border-[#BFB29A] bg-[#FFFFFF] p-2 text-center shadow-[0_2px_0_#D4C8B3] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]"
                    >
                      {selectedRecSymbol ? (
                        <>
                          <img
                            src={selectedRecSymbol.imageUrl}
                            alt={selectedRecSymbol.label}
                            className="h-14 w-14 object-contain"
                          />
                          <span className="line-clamp-1 text-[11px] font-bold text-[var(--ink-primary)]">
                            {selectedRecSymbol.label}
                          </span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-6 w-6 text-[var(--ink-muted)]" />
                          <span className="text-[11px] font-bold text-[var(--ink-secondary)]">
                            {t('wizard.pickSymbol')}
                          </span>
                        </>
                      )}
                    </button>

                    <div className="min-w-52 flex-1 space-y-3">
                      <FormField
                        label={t('people.recurringLabelPlaceholder')}
                        htmlFor={recLabelId}
                      >
                        <TextInput
                          id={recLabelId}
                          value={recDraft.label}
                          onChange={(e) =>
                            setRecDraft({ ...recDraft, label: e.target.value })
                          }
                          placeholder={t('people.recurringLabelPlaceholder')}
                        />
                      </FormField>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <RadioOptionCard
                          name="recurring-mode"
                          value="range"
                          tone="amber"
                          checked={!recDraft.endsDay}
                          onChange={() => setRecDraft({ ...recDraft, endsDay: false })}
                          icon={<Clock className="h-4 w-4" />}
                          title={t('wizard.appointmentModeTimeRangeTitle')}
                          className="min-h-[52px] py-2.5"
                        />
                        <RadioOptionCard
                          name="recurring-mode"
                          value="endsDay"
                          tone="indigo"
                          checked={recDraft.endsDay}
                          onChange={() => setRecDraft({ ...recDraft, endsDay: true })}
                          icon={<LogOut className="h-4 w-4" />}
                          title={t('wizard.appointmentEndsDayLabel')}
                          className="min-h-[52px] py-2.5"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <FormField label="Beginn" htmlFor={recStartId} className="w-36">
                          <TimeInput
                            id={recStartId}
                            step={300}
                            value={recDraft.startTime}
                            onChange={(e) =>
                              setRecDraft({ ...recDraft, startTime: e.target.value })
                            }
                          />
                        </FormField>
                        {!recDraft.endsDay && (
                          <FormField label="Ende" htmlFor={recEndId} className="w-36">
                            <TimeInput
                              id={recEndId}
                              step={300}
                              value={recDraft.endTime}
                              onChange={(e) =>
                                setRecDraft({ ...recDraft, endTime: e.target.value })
                              }
                            />
                          </FormField>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <SegmentedTabs<RecurrenceType>
                      size="sm"
                      value={recDraft.recurrenceType}
                      onChange={(nextType) =>
                        setRecDraft({
                          ...recDraft,
                          recurrenceType: nextType,
                          weekdays:
                            nextType === 'weekly' && recDraft.weekdays.length === 0
                              ? [1]
                              : recDraft.weekdays,
                        })
                      }
                      options={[
                        { value: 'daily', label: t('people.recurringDaily') },
                        { value: 'weekly', label: t('people.recurringWeekly') },
                      ]}
                    />

                    {recDraft.recurrenceType === 'weekly' && (
                      <div className="flex flex-wrap gap-1.5">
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
                              className={`min-h-[44px] min-w-[44px] cursor-pointer rounded-[9px] border-[1.5px] px-2.5 py-1 text-[12.5px] font-bold transition-all ${
                                active
                                  ? 'border-[#184B82] bg-[#2162A8] text-[#FFFDF8] shadow-[0_2px_0_#184B82]'
                                  : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                              }`}
                            >
                              {t(`people.weekdaysShort.${day}`)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setRecDraft(null)}
                    >
                      {t('common.cancel')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!recDraft.symbolId}
                      loading={saving}
                      onClick={() => void handleSaveRecurring()}
                    >
                      {t('people.recurringSaveBtn')}
                    </Button>
                  </div>
                </Card>
              )}
            </Card>
          )}
        </div>
      </ModalShell>

      <ConfirmDialog
        open={pendingDeleteAbsence !== null}
        title={t('people.absencesTitle')}
        message={
          pendingDeleteAbsence
            ? `Soll die geplante Abwesenheit (${formatLocalizedShortDate(
                pendingDeleteAbsence.startDate,
                i18n.language
              )} – ${formatLocalizedShortDate(
                pendingDeleteAbsence.endDate,
                i18n.language
              )}) wirklich entfernt werden?`
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onCancel={() => setPendingDeleteAbsence(null)}
        onConfirm={() => {
          if (pendingDeleteAbsence) {
            setPlannedAbsences((prev) =>
              prev.filter((a) => a.id !== pendingDeleteAbsence.id)
            );
            setPendingDeleteAbsence(null);
          }
        }}
      />

      <ConfirmDialog
        open={pendingDeleteRecurring !== null}
        title={t('people.recurringTitle')}
        message={
          pendingDeleteRecurring
            ? `Soll der Serientermin „${
                pendingDeleteRecurring.label ||
                symbolsById.get(pendingDeleteRecurring.symbolId)?.label ||
                (isEn ? 'Symbol no longer available' : 'Symbol nicht mehr verfügbar')
              }“ wirklich dauerhaft gelöscht werden?`
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        loading={saving}
        onCancel={() => {
          if (!saving) setPendingDeleteRecurring(null);
        }}
        onConfirm={() => {
          if (pendingDeleteRecurring) {
            void handleDeleteRecurring(pendingDeleteRecurring.id);
          }
        }}
      />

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
            if (!symbols.some((s) => s.id === sym.id)) {
              onSymbolCreated(sym);
            }
            setRecDraft((prev) => (prev ? { ...prev, symbolId: sym.id } : prev));
            setRecPickerOpen(false);
          }}
          onClose={() => setRecPickerOpen(false)}
        />
      )}
    </>
  );
}
